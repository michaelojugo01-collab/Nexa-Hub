import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { api, mockEarnings, mockServer } from '@/lib/api/client';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/**
 * F12 Part C on the phone: when the team pauses or freezes a payout, or approves an adjustment,
 * the seller sees the server's own words. The app decides nothing.
 */
const ADAEZE = '+2348031234567';
const FINANCE = { id: 'adm_femi', name: 'Femi Ojo', role: 'finance' as const };
const NOTE = 'Checking the bank details with the seller first.';

async function openApp(url: string) {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
}

describe('payout notices and adjustments from the admin panel', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useHideAmounts.setState({ hidden: false, loaded: false });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('a paused payout shows the server’s notice on Earnings and on the payout', async () => {
    await signInAs(ADAEZE);
    await act(async () => mockEarnings!.advanceDays(8));
    const scheduled = await mockEarnings!.scheduleTestPayout('usr_adaeze');
    expect(scheduled).not.toBeNull();
    const paused = await mockEarnings!.adminPayoutAction(scheduled!.id, 'pause', FINANCE, NOTE);
    expect('payout' in paused).toBe(true);
    const summary = await api.getEarningsSummary();
    expect(summary.nextPayout?.notice).toBeTruthy();

    await openApp('/seller/earnings');
    expect(
      await screen.findByTestId('earnings-next-payout-notice', {}, { timeout: 10_000 }),
    ).toHaveTextContent(summary.nextPayout!.notice!);
    expect(screen.queryByText(NOTE)).toBeNull(); // the admin's reason is never shown

    await act(async () => appRouter.push(`/seller/payout-history/${scheduled!.id}`));
    expect(
      await screen.findByTestId('payout-detail-notice', {}, { timeout: 10_000 }),
    ).toHaveTextContent((await api.getPayout(scheduled!.id)).notice!);
  });

  it('a frozen payout explains itself; an approved credit shows as an Adjustment line', async () => {
    await signInAs(ADAEZE);
    await act(async () => mockEarnings!.advanceDays(8));
    const scheduled = await mockEarnings!.scheduleTestPayout('usr_adaeze');
    await mockEarnings!.adminPayoutAction(scheduled!.id, 'freeze', FINANCE, NOTE);
    await mockEarnings!.applyAdjustment({
      id: 'adj_test_1',
      debit: { account: 'marketing_budget', sellerId: null },
      credit: { account: 'seller_available', sellerId: 'usr_adaeze' },
      amountKobo: 250_000,
      sellerNote: 'Goodwill credit for a late payout',
      reason: NOTE,
    });
    const summary = await api.getEarningsSummary();
    expect(summary.noPayoutReason).toBe('frozen');

    await openApp('/seller/earnings');
    expect(
      await screen.findByTestId('earnings-no-payout-message', {}, { timeout: 10_000 }),
    ).toHaveTextContent(summary.noPayoutMessage!);
    const tx = (await api.listEarningsTransactions({})).data.find((t) => t.type === 'adjustment')!;
    const row = await screen.findByTestId(`tx-row-${tx.id}`, {}, { timeout: 10_000 });
    expect(row).toHaveTextContent(/Adjustment/);
    expect(row).toHaveTextContent(/Goodwill credit for a late payout/);
    expect(screen.getByTestId(`tx-row-${tx.id}-net`)).toHaveTextContent('₦2,500');
    expect(screen.queryByTestId(`tx-row-${tx.id}-breakdown`)).toBeNull();
  });
});
