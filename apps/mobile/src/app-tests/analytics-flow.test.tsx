import type { AnalyticsRangeQuery, CallOptions, EarningsTransaction } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useAnalyticsRange } from '@/features/analytics/range-store';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567'; // busy seller: 12 months of history
const lagosDate = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10);

let calls: { keys: string[]; range: AnalyticsRangeQuery }[] = [];
const realSummary = api.getAnalyticsSummary;

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function tick(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

const widgetValue = async (key: string) =>
  (await screen.findByTestId(`analytics-widget-${key}-value`, {}, { timeout: 10_000 })).props
    .children as string;

async function allTransactions() {
  const out: EarningsTransaction[] = [];
  let cursor: string | undefined;
  do {
    const page = await api.listEarningsTransactions({ cursor, limit: 50 });
    out.push(...page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return out.filter((t) => t.type !== 'payout');
}

describe('seller analytics (F11)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useAnalyticsRange.setState({ key: '30d', from: null, to: null, compare: true });
    useHideAmounts.setState({ hidden: false, loaded: true });
    calls = [];
    jest
      .spyOn(api, 'getAnalyticsSummary')
      .mockImplementation((keys: string[], range: AnalyticsRangeQuery, call?: CallOptions) => {
        calls.push({ keys, range });
        return realSummary(keys, range, call);
      });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {});
  });

  // Analytics queries are many and heavy: drop them so nothing outlives the file.
  afterAll(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
  });

  it('shows the server’s figures; money matches Earnings to the kobo; estimated is labelled', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics');
    const shown = await widgetValue('net_earnings');

    // What Earnings (F7) lists for the same 30 Lagos days, added up here in the test.
    const s = await realSummary(['net_earnings', 'gross_sales'], { range: '30d' });
    const inRange = (await allTransactions()).filter((t) => {
      const d = lagosDate(t.createdAt);
      return d >= s.range.from && d <= s.range.to;
    });
    const net = inRange.reduce((a, t) => a + t.net.amountKobo, 0);
    expect(shown).toBe(formatKobo(net));
    expect(await widgetValue('gross_sales')).toBe(
      formatKobo(
        inRange.filter((t) => t.type === 'sale').reduce((a, t) => a + t.gross.amountKobo, 0),
      ),
    );

    expect(screen.getByTestId('analytics-widget-store_views-estimated')).toBeOnTheScreen();
    expect(screen.queryByTestId('analytics-widget-net_earnings-estimated')).not.toBeOnTheScreen();
    expect(screen.getByTestId('analytics-widget-net_earnings-change')).toHaveTextContent(
      /vs previous 30 days/,
    );
  });

  it('sends the chosen range and compare setting with every request', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics');
    await widgetValue('orders');
    await fireEvent.press(screen.getByTestId('analytics-range-7d'));
    await waitFor(() => expect(calls.at(-1)!.range).toEqual({ range: '7d', compare: true }));
    await fireEvent(screen.getByTestId('analytics-range-compare'), 'valueChange', false);
    await waitFor(() => expect(calls.at(-1)!.range).toEqual({ range: '7d', compare: false }));
    await fireEvent.press(screen.getByTestId('analytics-range-all'));
    await waitFor(() => expect(calls.at(-1)!.range).toEqual({ range: 'all', compare: false }));
    await waitFor(() =>
      expect(screen.getByTestId('analytics-range-label')).toHaveTextContent(/All time/),
    );
  });

  it('picks a custom range in the calendar, and shows the server’s message for one that is too long', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics');
    await widgetValue('orders');
    await fireEvent.press(screen.getByTestId('analytics-range-custom'));
    await tick(700);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
    const first = `${today.slice(0, 8)}01`;
    await fireEvent.press(screen.getByTestId(`calendar-day-${first}`));
    await fireEvent.press(screen.getByTestId(`calendar-day-${today}`));
    await fireEvent.press(screen.getByTestId('calendar-apply'));
    await waitFor(() =>
      expect(calls.at(-1)!.range).toEqual({
        range: 'custom',
        from: first,
        to: today,
        compare: true,
      }),
    );
    // Future days can't be chosen.
    await fireEvent.press(screen.getByTestId('analytics-range-custom'));
    await tick(700);
    await fireEvent.press(screen.getByTestId('calendar-next'));
    const next = screen.queryAllByTestId(/^calendar-day-/).at(-1)!;
    expect(next.props.accessibilityState).toMatchObject({ disabled: true });

    await act(async () => useAnalyticsRange.getState().setCustom('2020-01-01', '2026-01-01'));
    expect(await screen.findByTestId('analytics-error', {}, { timeout: 10_000 })).toHaveTextContent(
      /up to 2 years/,
    );
  });

  it('edits the dashboard: remove, move, add (flagged figures only when on) and save', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics');
    await widgetValue('net_earnings');
    await fireEvent.press(screen.getByTestId('analytics-edit'));
    await fireEvent.press(screen.getByTestId('analytics-widget-refund_rate-remove'));
    await fireEvent.press(screen.getByTestId('analytics-widget-gross_sales-up'));
    await fireEvent.press(screen.getByTestId('analytics-add'));
    await tick(700);
    expect(screen.queryByTestId('analytics-add-mrr')).not.toBeOnTheScreen(); // R3 flag off
    await fireEvent.press(screen.getByTestId('analytics-add-followers_gained'));
    await fireEvent.press(screen.getByTestId('analytics-edit-save'));
    // Let the save finish, then ask the server (no async waitFor: it keeps Jest alive).
    await tick(500);
    expect((await api.getAnalyticsDashboard()).widgets.map((w) => w.metric)).toEqual([
      'gross_sales',
      'net_earnings',
      'orders',
      'store_views',
      'conversion_rate',
      'new_buyers',
      'aov',
      'followers_gained',
    ]);
    expect(await screen.findByTestId('analytics-widget-followers_gained')).toBeOnTheScreen();
    expect(screen.queryByTestId('analytics-widget-refund_rate')).not.toBeOnTheScreen();
  });
});
