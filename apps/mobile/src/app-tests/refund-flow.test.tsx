import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import {
  api,
  mockDisputes,
  mockEarnings,
  mockLibrary,
  mockOrders,
  mockServer,
} from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

// The photo picker and image shrinking are native: stand-ins the tests can steer.
const mockPick = jest.fn();
const mockPrepare = jest.fn();
jest.mock('@/features/stores/images/pick-image', () => ({
  pickImage: (...args: unknown[]) => mockPick(...args),
}));
jest.mock('@/features/stores/images/prepare-image', () => ({
  outputSize: {},
  prepareImage: (...args: unknown[]) => mockPrepare(...args),
}));

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const NGOZI = '+2348044440000';

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

/** Same app, another person: sign in, forget the last person's data, go to `url`. */
async function switchTo(phone: string, url: string) {
  await act(async () => {
    await signInAs(phone);
    queryClient.clear();
    appRouter.push(url as never);
  });
}

async function find(id: string) {
  return screen.findByTestId(id, {}, { timeout: 10_000 });
}

/** Counts the buyer's taps: the "3 taps" promise. */
let taps = 0;
async function tap(id: string) {
  taps += 1;
  await fireEvent.press(await find(id));
}

/** Lets a sheet's open animation (fake timers) finish before pressing inside it. */
async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('refunds and disputes (F8)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    taps = 0;
    mockPick.mockReset().mockResolvedValue({
      status: 'picked',
      image: { uri: 'file:///cache/photo.jpg', width: 1200, height: 900 },
    });
    mockPrepare.mockReset().mockResolvedValue({
      uri: 'file:///cache/evidence.jpg',
      width: 1200,
      height: 900,
      sizeBytes: 200_000,
      contentType: 'image/jpeg',
    });
  });

  afterEach(async () => {
    await act(async () => {});
    jest.restoreAllMocks();
  });

  it('reports a problem in 3 taps: Report → reason → Send, then shows the status', async () => {
    await signInAs(CHIDI);
    await openApp('/orders/ord_fx_c_inside');
    await tap('order-detail-report');
    await tap('report-reason-cant_open');
    // "Try this first" for can't-open, never blocking.
    expect(await find('report-problem-try-first')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('report-problem-send')).toBeEnabled());
    await tap('report-problem-send');
    expect(await find('report-problem-sent')).toBeTruthy();
    expect(taps).toBe(3);

    const mine = (await mockDisputes!.allDisputes()).filter((d) => d.orderId === 'ord_fx_c_inside');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ status: 'requested', reason: 'cant_open' });

    await fireEvent.press(screen.getByTestId('report-problem-see'));
    expect(await find('dispute-now')).toHaveTextContent(
      /The seller has until \w{3} \d{2}:\d{2} to respond\./,
    );
    expect(screen.getByTestId('dispute-next')).toHaveTextContent(/ask Nexa to review/);
    expect(screen.getByTestId('dispute-cancel')).toBeTruthy();
    expect(screen.getByTestId('dispute-timeline-0-meta')).toHaveTextContent(/^You · /);
  });

  it.each([
    [
      'window closed',
      CHIDI,
      'ord_fx_c_outside',
      null,
      'refund_window_closed',
      /within 7 days; this order was on \d+ \w{3}\./,
    ],
    [
      'heavily used',
      CHIDI,
      'ord_fx_c_used',
      'not_as_described',
      'content_substantially_used',
      /10 of 12 pages/,
    ],
    [
      'already requested',
      CHIDI,
      'ord_fx_c_waiting',
      null,
      'refund_already_requested',
      /already asked/,
    ],
    ['abuse limit', NGOZI, 'ord_fx_n_new', null, 'refund_not_allowed', /^[^0-9]*Get help[^0-9]*$/],
  ] as const)(
    'not eligible (%s): the server’s message, other ways out, and nothing is sent',
    async (_, phone, orderId, reason, code, message) => {
      const send = jest.spyOn(api, 'createRefundRequest');
      await signInAs(phone);
      await openApp(`/orders/${orderId}/report`);
      if (reason) await fireEvent.press(await find(`report-reason-${reason}`));
      const text = await find(`report-problem-not-eligible-${code}`);
      expect(text).toHaveTextContent(message);
      expect(screen.queryByTestId('report-problem-send')).toBeNull();
      expect(screen.getByTestId('report-problem-help')).toBeTruthy();
      if (code === 'refund_already_requested') {
        expect(screen.getByTestId('report-problem-see-existing')).toBeTruthy();
      } else {
        expect(screen.getByTestId('report-problem-report-content')).toBeTruthy();
      }
      if (code === 'refund_not_allowed') {
        // Never a hint at the limit.
        expect(text).not.toHaveTextContent(/limit|rate|too many|times|refunds you/i);
      }
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('approve: the order is refunded, the library item is revoked, earnings get one negative entry, every step on the timeline', async () => {
    await signInAs(ADAEZE);
    const before = await api.getEarningsSummary();
    await openApp('/disputes/dsp_fx_waiting');
    expect(await find('seller-usage')).toHaveTextContent(/not downloaded/);
    const effect = await find('seller-earnings-effect');
    expect(effect).toHaveTextContent(/₦14,240 will be removed from your earnings/);
    await fireEvent.press(screen.getByTestId('seller-approve'));
    await elapse(600);
    await fireEvent.press(await find('seller-approve-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('dispute-now')).toHaveTextContent('The buyer was refunded.'),
    );
    expect(screen.getByTestId('seller-earnings-effect')).toHaveTextContent(
      /₦14,240 was removed from your earnings\./,
    );

    // Order, library and earnings agree, with the server's numbers.
    const order = (await mockOrders!.allOrders()).find((o) => o.id === 'ord_fx_c_waiting')!;
    expect(order.status).toBe('refunded');
    expect((await mockLibrary!.entitlement('ent_f06'))!.revokedAt).not.toBeNull();
    const entries = await mockEarnings!.entriesForOrder('ord_fx_c_waiting');
    expect(entries.map((e) => [e.type, e.netKobo]).sort()).toEqual([
      ['refund', -1_424_000],
      ['sale', 1_424_000],
    ]);
    const after = await api.getEarningsSummary();
    expect(before.pending.amountKobo - after.pending.amountKobo).toBe(1_424_000);
    const refunds = await api.listEarningsTransactions({ type: 'refund' });
    expect(refunds.data[0]).toMatchObject({ type: 'refund', net: { amountKobo: -1_424_000 } });

    // The buyer: refunded outcome, removed from the library, the whole timeline.
    await switchTo(CHIDI, '/disputes/dsp_fx_waiting');
    expect(await find('dispute-refunded')).toBeTruthy();
    expect(screen.getByTestId('dispute-refund-amount')).toHaveTextContent('₦15,000');
    expect(screen.getByTestId('dispute-refund-destination')).toHaveTextContent(
      'the card you paid with',
    );
    expect(screen.getByTestId('dispute-refund-timing')).toHaveTextContent(/working days/);
    await act(async () => appRouter.push('/orders/ord_fx_c_waiting'));
    expect(await find('order-detail-chip')).toHaveTextContent('Refunded');
    const types = screen.getAllByTestId(/^order-timeline-\d+-type$/).map((n) => n.props.children);
    expect(types).toEqual([
      'Order placed',
      'Payment received',
      'Added to the library',
      'Refund requested',
      'Seller approved the refund',
      'Refund started',
      'Refund sent',
      'Removed from the library',
    ]);
    for (const meta of screen.getAllByTestId(/^order-timeline-\d+-meta$/)) {
      expect(meta).toHaveTextContent(/^(You|Seller|Nexa Hub|Nexa) · \d+ \w{3}, \d{2}:\d{2}$/);
    }
    await act(async () => appRouter.push('/library/ent_f06'));
    expect(await screen.findByText(/You were refunded/, {}, { timeout: 10_000 })).toBeTruthy();
  });

  it('decline → the buyer asks Nexa → Nexa decides: the right final screen on both sides', async () => {
    await signInAs(ADAEZE);
    await openApp('/disputes/dsp_fx_waiting');
    await fireEvent.press(await find('seller-decline'));
    await elapse(600);
    await fireEvent.changeText(
      await find('seller-decline-reason'),
      'The ZIP opens fine in the Files app.',
    );
    await fireEvent.press(screen.getByTestId('seller-decline-confirm'));
    expect(await find('seller-after-decline')).toHaveTextContent(/its decision is final/);

    await switchTo(CHIDI, '/disputes/dsp_fx_waiting');
    expect(await find('dispute-now')).toHaveTextContent('The seller declined your request.');
    expect(screen.getByTestId('dispute-decline-reason')).toHaveTextContent(/Files app/);
    expect(screen.getByTestId('dispute-escalate-until')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('dispute-escalate'));
    await elapse(600);
    await fireEvent.changeText(await find('note-sheet-input'), 'It still says damaged.');
    await fireEvent.press(screen.getByTestId('note-sheet-save'));
    await waitFor(() =>
      expect(screen.getByTestId('dispute-now')).toHaveTextContent(
        'Nexa is reviewing your request.',
      ),
    );
    expect((await mockOrders!.allOrders()).find((o) => o.id === 'ord_fx_c_waiting')!.status).toBe(
      'disputed',
    );

    await act(async () => {
      await mockDisputes!.adminDecide(
        'dsp_fx_waiting',
        'no_refund',
        'The file opens on every device we tried.',
      );
      await queryClient.invalidateQueries();
    });
    await waitFor(() =>
      expect(screen.getByTestId('dispute-now')).toHaveTextContent(
        'Nexa reviewed your request and decided there’s no refund.',
      ),
    );
    expect(screen.getByTestId('dispute-decision-note')).toHaveTextContent(/every device/);
    expect(screen.queryByTestId('dispute-cancel')).toBeNull();
    expect(screen.queryByTestId('dispute-add-note')).toBeNull();

    await switchTo(ADAEZE, '/disputes/dsp_fx_waiting');
    expect(await find('dispute-now')).toHaveTextContent('Nexa decided there’s no refund.');
    expect(screen.getByTestId('seller-earnings-effect')).toHaveTextContent(
      /Nothing was removed from your earnings\./,
    );

    // And a refund decision on the case already with Nexa.
    await act(async () => {
      await mockDisputes!.adminDecide('dsp_fx_review', 'refund', 'The videos are broken.');
      appRouter.push('/disputes/dsp_fx_review');
    });
    expect(await find('dispute-now')).toHaveTextContent('The buyer was refunded.');
  });

  it('the seller’s 48 hours pass: auto-escalated, and answering late is refused', async () => {
    await signInAs(ADAEZE);
    await openApp('/disputes/dsp_fx_waiting');
    await fireEvent.press(await find('seller-approve'));
    await elapse(600);
    await act(async () => {
      await mockEarnings!.advanceDays(2);
    });
    await fireEvent.press(await find('seller-approve-confirm'));
    expect(await find('seller-deadline-passed')).toHaveTextContent(
      /48 hours to answer have passed/,
    );
    await waitFor(() =>
      expect(screen.getByTestId('dispute-now')).toHaveTextContent(
        'Nexa is reviewing this request.',
      ),
    );
    expect(screen.queryByTestId('seller-approve')).toBeNull();
    expect(screen.getAllByText('Sent to Nexa: no answer in time')).toHaveLength(1);
  });

  it('the badge, the list and time left, and bank disputes marked apart', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/requests');
    expect(await find('dispute-row-dsp_fx_waiting-left')).toHaveTextContent(/Answer within 3\d h/);
    await fireEvent.press(screen.getByTestId('seller-requests-tab-escalated'));
    expect(await find('dispute-row-dsp_fx_chargeback-chip')).toHaveTextContent('Bank dispute open');
    await fireEvent.press(screen.getByTestId('dispute-row-dsp_fx_chargeback'));
    expect(await find('seller-chargeback')).toHaveTextContent(/The buyer’s bank opened a dispute/);
    expect(screen.getByTestId('seller-earnings-effect')).toHaveTextContent(/₦4,265 is on hold/);
    expect(screen.queryByTestId('seller-approve')).toBeNull();
    expect(screen.getByTestId('dispute-add-photos')).toBeTruthy();
    await act(async () => appRouter.navigate('/(tabs)/store'));
    expect(await find('dashboard-attention-count')).toHaveTextContent(
      '2 refund requests or disputes',
    );
  });

  it('chargeback lost → reversal; refund failed at the provider → retrying → refunded', async () => {
    await signInAs(ADAEZE);
    expect((await api.getEarningsSummary()).onHold?.amountKobo).toBe(426_500);
    await mockDisputes!.resolveChargeback('dsp_fx_chargeback', 'lost');
    expect((await api.getEarningsSummary()).onHold).toBeNull();
    expect(
      (await mockEarnings!.entriesForOrder('ord_fx_n_chargeback')).map((e) => e.type).sort(),
    ).toEqual(['reversal', 'sale']);

    await mockDisputes!.setRefundFailsNext(true);
    await openApp('/disputes/dsp_fx_waiting');
    await fireEvent.press(await find('seller-approve'));
    await elapse(600);
    await fireEvent.press(await find('seller-approve-confirm'));
    expect(await find('dispute-refund-failed')).toHaveTextContent(/trying again automatically/);
    expect(await mockEarnings!.entriesForOrder('ord_fx_c_waiting')).toHaveLength(1);

    await switchTo(CHIDI, '/disputes/dsp_fx_waiting');
    expect(await find('dispute-now')).toHaveTextContent('Your refund is delayed. We’re retrying.');
    await act(async () => {
      await mockDisputes!.retryRefund('dsp_fx_waiting');
      await queryClient.invalidateQueries();
    });
    await waitFor(() =>
      expect(screen.getByTestId('dispute-now')).toHaveTextContent('You were refunded.'),
    );
    expect(await mockEarnings!.entriesForOrder('ord_fx_c_waiting')).toHaveLength(2);
  });

  it('evidence: type and size limits, a failed upload with Try again, then sent with the request', async () => {
    const send = jest.spyOn(api, 'createRefundRequest');
    await signInAs(CHIDI);
    await openApp('/orders/ord_fx_c_inside/report');
    await fireEvent.press(await find('report-reason-not_as_described'));
    await waitFor(() => expect(screen.getByTestId('report-problem-send')).toBeEnabled());

    // A GIF or video: refused before anything uploads.
    mockPick.mockResolvedValueOnce({ status: 'unsupported' });
    await fireEvent.press(screen.getByTestId('report-evidence-add'));
    expect(await find('report-evidence-pick-error')).toHaveTextContent(/JPEG, PNG or WebP/);

    // Too big even after shrinking: no retry offered.
    mockPrepare.mockResolvedValueOnce({
      uri: 'file:///cache/huge.jpg',
      width: 1600,
      height: 1200,
      sizeBytes: 11 * 1024 * 1024,
      contentType: 'image/jpeg',
    });
    await fireEvent.press(screen.getByTestId('report-evidence-add'));
    expect(await find('report-evidence-item-0-error')).toHaveTextContent(
      'Each photo can be up to 10 MB.',
    );
    expect(screen.queryByTestId('report-evidence-item-0-retry')).toBeNull();
    await fireEvent.press(screen.getByTestId('report-evidence-item-0-remove'));

    // The upload fails, then works on Try again.
    useMockControl.setState({ uploadsFail: true });
    await fireEvent.press(screen.getByTestId('report-evidence-add'));
    expect(await find('report-evidence-item-0-error')).toHaveTextContent(/Upload failed/);
    useMockControl.setState({ uploadsFail: false });
    await fireEvent.press(screen.getByTestId('report-evidence-item-0-retry'));
    expect(await find('report-evidence-item-0-done')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('report-problem-send'));
    expect(await find('report-problem-sent')).toBeTruthy();
    expect(send).toHaveBeenCalledTimes(1);
    const d = await api.listDisputes({ role: 'buyer', status: 'open' });
    const created = d.data.find((x) => x.orderId === 'ord_fx_c_inside')!;
    expect(created.evidence).toHaveLength(1);
    expect(created.timeline[0]).toMatchObject({ actor: 'buyer', type: 'refund_requested' });
    expect(created.timeline[0]!.evidence).toHaveLength(1);
  });
});
