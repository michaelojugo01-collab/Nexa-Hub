import type { EarningsSummary } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { api, mockEarnings, mockOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useAuthStore } from '@/stores/auth-store';
import { keychainValue, resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const AMAKA = '+2348077770000'; // seller of prd_006, no sales yet
const TUNDE = '+2348066660000'; // one first sale, no bank account
const ADAEZE = '+2348031234567'; // busy seller with a GTBank account
const fs = () => (jest.requireMock('expo-file-system') as { __fs: Map<string, Uint8Array> }).__fs;

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function press(id: string) {
  await fireEvent.press(await screen.findByTestId(id, {}, { timeout: 10_000 }));
}

/** Buy prd_006 (₦2,500) as Chidi through the F6 mock checkout. */
async function chidiBuysShea() {
  await signInAs(CHIDI);
  const order = await api.createOrder(
    { productId: 'prd_006', expectedPrice: { amountKobo: 250000, currency: 'NGN' } },
    'ord-key-earnings-0001',
  );
  const { paymentId } = await api.payOrder(order.id, 'card');
  await mockOrders!.simulateCheckout(paymentId, 'card_success');
  return order;
}

/** Every amount the screen shows for the summary must be the API's, formatted. */
function expectSummaryOnScreen(s: EarningsSummary) {
  expect(screen.getByTestId('earnings-available')).toHaveTextContent(
    formatKobo(s.available.amountKobo),
  );
  expect(screen.getByTestId('earnings-pending')).toHaveTextContent(
    formatKobo(s.pending.amountKobo),
  );
  expect(screen.getByTestId('earnings-paid')).toHaveTextContent(
    formatKobo(s.paidToDate.amountKobo),
  );
}

async function refreshEarnings() {
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
  });
}

/** Adds a payout account through the API (the UI flow has its own tests). */
async function addAccountByApi(accountNumber = '0234567891') {
  const r = await api.resolvePayoutAccount({ bankCode: '057', accountNumber });
  const { challengeId } = await api.requestStepUpOtp('sms');
  const grant = await api.verifyStepUpOtp({ challengeId, code: '123456', deviceId: 'dev_test' });
  return api.putPayoutAccount({ resolveId: r.resolveId }, grant.stepUpToken);
}

describe('earnings and payouts (F7)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    fs().clear();
    useHideAmounts.setState({ hidden: false, loaded: false });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('a long-time seller on a new phone is not congratulated on a first sale from months ago', async () => {
    await signInAs(ADAEZE);
    const s = await api.getEarningsSummary();
    expect(Date.now() - Date.parse(s.firstSale!.at)).toBeGreaterThan(7 * 24 * 60 * 60 * 1000);
    await openApp('/seller/earnings');
    await screen.findByTestId('earnings-available', {}, { timeout: 10_000 });
    expect(screen.queryByTestId('earnings-first-sale')).toBeNull();
  });

  it('a buyer’s purchase shows up for the seller at once: gross, fee, net and the date', async () => {
    const order = await chidiBuysShea();
    await signInAs(AMAKA);
    await openApp('/seller/earnings');

    // First-sale moment, with the breakdown.
    expect(
      await screen.findByTestId('earnings-first-sale', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/You made your first sale!/);
    const s = await api.getEarningsSummary();
    expectSummaryOnScreen(s);
    expect(s.pending.amountKobo).toBe(236500); // ₦2,500 − (5% + ₦10)
    const tx = (await api.listEarningsTransactions()).data[0]!;
    expect(tx).toMatchObject({
      type: 'sale',
      status: 'pending',
      gross: { amountKobo: 250000 },
      fee: { amountKobo: 13500 },
      net: { amountKobo: 236500 },
      buyerFirstName: 'Chidi',
      order: { id: order.id },
    });
    expect(
      await screen.findByTestId(`tx-row-${tx.id}-breakdown`, {}, { timeout: 10_000 }),
    ).toHaveTextContent(/₦2,500.*₦135.*₦2,365/);
    expect(screen.getByTestId(`tx-row-${tx.id}`)).toHaveTextContent(/from Chidi/);
    // No bank account yet: the reason, with the way to fix it.
    expect(screen.getByTestId('earnings-no-payout-no_payout_account')).toBeTruthy();

    // Seen once only.
    await press('earnings-first-sale-dismiss');
    expect(screen.queryByTestId('earnings-first-sale')).toBeNull();
    expect(keychainValue('nexa.earnings.firstSaleSeen')).toBe(s.firstSale!.transactionId);

    // Sale detail: the fee with its label from the server, and when it becomes available.
    await press(`tx-row-${tx.id}`);
    expect(await screen.findByTestId('sale-detail-fee')).toHaveTextContent('₦135');
    expect(screen.getByText('Nexa fee (5% + ₦10)')).toBeTruthy();
    expect(screen.getByTestId('sale-detail-net')).toHaveTextContent('₦2,365');
    expect(screen.getByTestId('sale-detail-status')).toHaveTextContent('Pending');
  });

  it('advance time and run the payout: pending → available → paid, matching everywhere', async () => {
    await chidiBuysShea();
    await signInAs(AMAKA);
    await addAccountByApi();
    await openApp('/seller/earnings');
    await screen.findByTestId('earnings-balances', {}, { timeout: 10_000 });
    expectSummaryOnScreen(await api.getEarningsSummary());

    await act(async () => mockEarnings!.advanceDays(3));
    await refreshEarnings();
    await waitFor(() =>
      expect(screen.getByTestId('earnings-available')).toHaveTextContent('₦2,365'),
    );
    const before = await api.getEarningsSummary();
    expectSummaryOnScreen(before);
    expect(screen.getByTestId('earnings-next-payout-amount')).toHaveTextContent('₦2,365');

    const { payout } = await mockEarnings!.runPayout('usr_amaka', 'paid');
    expect(payout!.amount).toEqual(before.nextPayout!.amount);
    await refreshEarnings();
    await waitFor(() => expect(screen.getByTestId('earnings-paid')).toHaveTextContent('₦2,365'));
    expectSummaryOnScreen(await api.getEarningsSummary());

    await act(async () => appRouter.push('/seller/payout-history'));
    expect(
      await screen.findByTestId(`payout-row-${payout!.id}-chip`, {}, { timeout: 10_000 }),
    ).toHaveTextContent('Paid');
    expect(screen.getByTestId(`payout-row-${payout!.id}`)).toHaveTextContent(/•••• 7891/);
    await press(`payout-row-${payout!.id}`);
    expect(await screen.findByTestId('payout-detail-amount')).toHaveTextContent('₦2,365');
    expect(screen.getByTestId('payout-detail-entries')).toHaveTextContent(
      /Shea Butter Skincare Guide/,
    );
  });

  it('add a bank account: 10 digits, the server’s name, confirm, OTP, saved and masked', async () => {
    await signInAs(TUNDE);
    await openApp('/seller/bank-account');
    expect(await screen.findByTestId('bank-none', {}, { timeout: 10_000 })).toBeTruthy();
    await press('bank-start');
    await fireEvent.changeText(await screen.findByTestId('bank-search'), 'zenith');
    await press('bank-option-057');

    // Validated as you type.
    await fireEvent.changeText(screen.getByTestId('bank-number'), '012345678');
    expect(screen.getByText('1 more digit')).toBeTruthy();
    expect(screen.getByTestId('bank-lookup')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('bank-number'), '01234a6789');
    expect(screen.getByText('Numbers only')).toBeTruthy();
    // A number the bank can't find.
    await fireEvent.changeText(screen.getByTestId('bank-number'), '0123451111');
    await press('bank-lookup');
    expect(await screen.findByText(/We couldn’t find that account/)).toBeTruthy();
    // A good one.
    await fireEvent.changeText(screen.getByTestId('bank-number'), '0123456789');
    await press('bank-lookup');
    expect(await screen.findByTestId('bank-confirm-name')).toHaveTextContent('TUNDE BAKARE');
    // The only place the full number shows.
    expect(screen.getByTestId('bank-confirm-number')).toHaveTextContent('0123456789');

    // Saving needs a fresh OTP (step-up).
    await press('bank-confirm-yes');
    expect(await screen.findByTestId('bank-otp', {}, { timeout: 10_000 })).toHaveTextContent(
      /\+234 806 \*\*\* 0000/,
    );
    await fireEvent.changeText(screen.getByTestId('bank-otp-input'), '000000');
    expect(await screen.findByTestId('bank-otp-notice')).toHaveTextContent(/not right/);
    await fireEvent.changeText(screen.getByTestId('bank-otp-input'), '123456');
    expect(await screen.findByTestId('bank-saved', {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.getByTestId('bank-current-number')).toHaveTextContent('Zenith Bank •••• 6789');
    // First account: no safety hold.
    expect(screen.queryByTestId('bank-current-hold')).toBeNull();
    expect(screen.queryByText('0123456789')).toBeNull();
    // Nothing the app keeps on the phone holds the number. (nexa-mock-* files are the pretend
    // backend's own storage, which stands in for the server.)
    for (const [path, bytes] of fs()) {
      if (path.includes('/nexa-mock-')) continue;
      expect(new TextDecoder().decode(bytes)).not.toContain('0123456789');
    }
    const { __keychain } = jest.requireMock('@/lib/auth/keychain') as {
      __keychain: Map<string, string>;
    };
    for (const key of __keychain.keys()) expect(keychainValue(key)).not.toContain('0123456789');
    // The API itself only ever returns it masked.
    expect((await api.getPayoutAccount()).accountNumberMasked).toBe('•••• 6789');
  });

  it('name mismatch: a warning needs confirming, a block can’t be saved', async () => {
    await signInAs(TUNDE);
    await openApp('/seller/bank-account');
    await press('bank-start');
    await press('bank-option-058');
    await fireEvent.changeText(screen.getByTestId('bank-number'), '0123459999');
    await press('bank-lookup');
    expect(await screen.findByTestId('bank-confirm-check')).toHaveTextContent(/isn’t in your name/);
    expect(screen.queryByTestId('bank-confirm-yes')).toBeNull();
    expect(screen.getByTestId('bank-confirm-blocked')).toBeTruthy();

    await fireEvent.press(screen.getByText('No, go back'));
    await fireEvent.changeText(screen.getByTestId('bank-number'), '0123450000');
    await press('bank-lookup');
    expect(await screen.findByTestId('bank-confirm-check')).toHaveTextContent(/a little different/);
    expect(screen.getByTestId('bank-confirm-yes')).toBeDisabled();
    await press('bank-confirm-accept');
    expect(screen.getByTestId('bank-confirm-yes')).not.toBeDisabled();
  });

  it('changing the account requires OTP and holds payouts for 24 hours', async () => {
    await signInAs(ADAEZE);
    // Without a step-up token the server refuses.
    const r = await api.resolvePayoutAccount({ bankCode: '044', accountNumber: '0987654321' });
    await expect(api.putPayoutAccount({ resolveId: r.resolveId })).rejects.toMatchObject({
      code: 'STEP_UP_REQUIRED',
    });

    await openApp('/seller/bank-account');
    expect(
      await screen.findByTestId('bank-current-number', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/•••• 6789$/);
    await press('bank-start');
    await press('bank-option-044');
    await fireEvent.changeText(screen.getByTestId('bank-number'), '0987654321');
    await press('bank-lookup');
    await press('bank-confirm-yes');
    await fireEvent.changeText(
      await screen.findByTestId('bank-otp-input', {}, { timeout: 10_000 }),
      '123456',
    );
    expect(
      await screen.findByTestId('bank-current-hold', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/payouts are paused until/);
    const s = await api.getEarningsSummary();
    expect(s.noPayoutReason).toBe('account_change_hold');
  });

  it('failed → retrying → paid, and failed twice → frozen, display correctly', async () => {
    await signInAs(ADAEZE);
    await act(async () => mockEarnings!.advanceDays(1));
    const { payout } = await mockEarnings!.runPayout('usr_adaeze', 'failed_then_paid');
    expect(payout!.status).toBe('failed');
    await openApp(`/seller/payout-history/${payout!.id}`);
    expect(
      await screen.findByTestId('payout-detail-chip', {}, { timeout: 10_000 }),
    ).toHaveTextContent('Failed');
    expect(screen.getByTestId('payout-detail-reason')).toHaveTextContent(/account is closed/);
    expect(screen.getByTestId('payout-detail-help')).toBeTruthy();

    // An hour later it is retrying…
    await act(async () => mockEarnings!.advanceDays(0.05));
    await refreshEarnings();
    await waitFor(() =>
      expect(screen.getByTestId('payout-detail-chip')).toHaveTextContent('Retrying'),
    );
    // …and the retry is paid.
    await act(async () => mockEarnings!.advanceDays(1));
    await refreshEarnings();
    await waitFor(() => expect(screen.getByTestId('payout-detail-chip')).toHaveTextContent('Paid'));
    expect(screen.getByTestId('payout-detail-reason')).toHaveTextContent(/Paid on the retry/);

    // Next week, a payout that fails twice is frozen.
    await act(async () => mockEarnings!.advanceDays(7));
    const frozen = (await mockEarnings!.runPayout('usr_adaeze', 'failed_twice_frozen')).payout!;
    await act(async () => mockEarnings!.advanceDays(1.1));
    await act(async () => appRouter.push(`/seller/payout-history/${frozen.id}`));
    expect(
      await screen.findByTestId('payout-detail-chip', {}, { timeout: 10_000 }),
    ).toHaveTextContent('Frozen');
    expect(screen.getByTestId('payout-detail-reason')).toHaveTextContent(/paused this payout/);
    expect((await api.getEarningsSummary()).noPayoutReason).toBe('frozen');
  });

  it.each([
    ['no_payout_account', TUNDE, async () => {}],
    [
      'below_minimum',
      AMAKA,
      async () => {
        await mockEarnings!.addTestSale('usr_amaka', 50_000); // ₦500 → ₦465 net
        await mockEarnings!.advanceDays(3);
        await addAccountByApi();
      },
    ],
    [
      'tier_limit',
      AMAKA,
      async () => {
        await mockEarnings!.addTestSale('usr_amaka', 6_000_000); // net above ₦50,000
        await mockEarnings!.advanceDays(3);
        await addAccountByApi();
      },
    ],
    [
      'payouts_disabled',
      ADAEZE,
      async () => {
        await mockEarnings!.setPayoutsDisabled(true);
      },
    ],
  ] as const)('shows the “no payout” reason: %s', async (reason, phone, arrange) => {
    await signInAs(phone);
    await arrange();
    await openApp('/seller/earnings');
    await screen.findByTestId(`earnings-no-payout-${reason}`, {}, { timeout: 10_000 });
    const s = await api.getEarningsSummary();
    expect(s.noPayoutReason).toBe(reason);
    expect(screen.getByTestId('earnings-no-payout-message')).toHaveTextContent(s.noPayoutMessage!);
    if (reason === 'tier_limit') {
      expect(screen.getByTestId('earnings-tier-text')).toHaveTextContent(
        'You can receive up to ₦50,000 until you verify your identity.',
      );
      await press('earnings-tier-action');
      expect(await screen.findByTestId('verification-hub')).toBeTruthy();
    }
  });

  it('Hide amounts masks every figure and is remembered', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/earnings');
    await screen.findByTestId('earnings-balances', {}, { timeout: 10_000 });
    const first = (await api.listEarningsTransactions()).data[0]!;
    await screen.findByTestId(`tx-row-${first.id}`, {}, { timeout: 10_000 });
    expect(screen.queryAllByText(/₦\d/).length).toBeGreaterThan(5);
    await press('earnings-hide-toggle');
    // Only the fee rule label ("5% + ₦10") still has a ₦ and a digit: it isn't an amount.
    await waitFor(() =>
      expect(
        screen.queryAllByText(/₦\d/).filter((n) => n.props.testID !== 'earnings-fee-note'),
      ).toHaveLength(0),
    );
    expect(screen.getAllByText('₦ ••••').length).toBeGreaterThan(5);
    expect(keychainValue('nexa.earnings.hideAmounts')).toBe('1');
    // "Restart": the setting comes back from the phone.
    useHideAmounts.setState({ hidden: false, loaded: false });
    await useHideAmounts.getState().load();
    expect(useHideAmounts.getState().hidden).toBe(true);
  });

  it('empty state for a seller with no sales offers to share the store', async () => {
    await signInAs(AMAKA);
    await openApp('/seller/earnings');
    expect(await screen.findByTestId('earnings-empty', {}, { timeout: 10_000 })).toHaveTextContent(
      /No sales yet/,
    );
    expect(
      await screen.findByTestId('earnings-empty-action', {}, { timeout: 10_000 }),
    ).toBeTruthy();
  });

  it('a statement downloads into the app’s cache and opens the share sheet (CSV and PDF)', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/statement');
    await press('statement-range-last_month');
    await press('statement-format-csv');
    await press('statement-get');
    const Sharing = jest.requireMock('expo-sharing') as { shareAsync: jest.Mock };
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled(), { timeout: 10_000 });
    const [uri, opts] = Sharing.shareAsync.mock.calls.at(-1)!;
    expect(uri).toMatch(/^file:\/\/\/cache\/statements\/nexa-statement-.*\.csv$/);
    expect(opts.mimeType).toBe('text/csv');
    const csv = new TextDecoder().decode(fs().get(uri));
    expect(csv.split('\n')[0]).toBe(
      'date,type,product,buyer,gross_ngn,fee_ngn,net_ngn,status,available_from,payout',
    );
    expect(csv.split('\n').length).toBeGreaterThan(2);

    await press('statement-format-pdf');
    await press('statement-get');
    const Print = jest.requireMock('expo-print') as { printToFileAsync: jest.Mock };
    await waitFor(() => expect(Print.printToFileAsync).toHaveBeenCalled(), { timeout: 10_000 });
    await waitFor(() =>
      expect(Sharing.shareAsync.mock.calls.at(-1)![1].mimeType).toBe('application/pdf'),
    );
  });

  it('Home shows today’s sales and the next payout for sellers', async () => {
    await chidiBuysShea();
    await signInAs(AMAKA);
    await openApp('/');
    const s = await api.getEarningsSummary();
    expect(
      await screen.findByTestId('home-seller-today', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/1 sale/);
    expect(screen.getByTestId('home-seller-today-net')).toHaveTextContent(
      formatKobo(s.today.net.amountKobo),
    );
  });

  it('a buyer never sees the seller card', async () => {
    await signInAs(CHIDI);
    await openApp('/');
    await screen.findByTestId('home-screen', {}, { timeout: 10_000 });
    expect(screen.queryByTestId('home-seller-today')).toBeNull();
  });
});
