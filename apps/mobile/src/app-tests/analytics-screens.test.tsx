import type { AnalyticsRangeQuery, CallOptions } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { useAnalyticsRange } from '@/features/analytics/range-store';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567'; // busy seller: 12 months of history
const AMAKA = '+2348077770000'; // seller with no sales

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

describe('seller analytics screens (F11)', () => {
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

  it('shows one failing figure’s error without breaking the others', async () => {
    jest.restoreAllMocks();
    jest.spyOn(api, 'getAnalyticsSummary').mockImplementation(async (keys, range, call) => {
      const s = await realSummary(keys, range, call);
      return {
        ...s,
        metrics: s.metrics.filter((m) => m.key !== 'aov'),
        errors: [{ key: 'aov', code: 'INTERNAL_ERROR', message: 'This figure couldn’t load.' }],
      };
    });
    await signInAs(ADAEZE);
    await openApp('/seller/analytics');
    expect(
      await screen.findByTestId('analytics-widget-aov-error', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/couldn’t load/);
    expect(await widgetValue('orders')).toMatch(/^\d/);
  });

  it('hides every money figure when Hide amounts is on, and keeps counts', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics');
    const orders = await widgetValue('orders');
    await fireEvent.press(screen.getByTestId('analytics-hide-amounts'));
    await waitFor(() =>
      expect(screen.getByTestId('analytics-widget-net_earnings-value')).toHaveTextContent('₦ ••••'),
    );
    expect(screen.getByTestId('analytics-widget-gross_sales-value')).toHaveTextContent('₦ ••••');
    expect(screen.getByTestId('analytics-widget-orders-value')).toHaveTextContent(orders);
  });

  it('shows customers by first name and a masked reference, never a phone or email', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics/customers');
    const top = await screen.findByTestId('customers-top', {}, { timeout: 10_000 });
    expect(within(top).getByTestId('top-buyer-0')).toHaveTextContent(/^\w+ ••[0-9A-Z]{3}/);
    expect(screen.queryAllByText(/\+234|0803|@example|@gmail/)).toEqual([]);
  });

  it('opens a metric with its chart, buckets and info, and Revenue and Sales sections', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics/metric/store_views');
    expect(
      await screen.findByTestId('metric-estimated', {}, { timeout: 10_000 }),
    ).toBeOnTheScreen();
    expect(await screen.findByTestId('metric-chart')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('metric-info-open'));
    await tick(700);
    expect(screen.getByTestId('metric-info')).toHaveTextContent(/Estimated from how people use/);

    await act(async () => appRouter.push('/seller/analytics/sales' as never));
    expect(
      await screen.findByTestId(
        'breakdown-payments_attempted-payment_status',
        {},
        { timeout: 10_000 },
      ),
    ).toHaveTextContent(/Paid/);
  });

  it('exports a CSV through the share sheet', async () => {
    const Sharing = jest.requireMock('expo-sharing') as { shareAsync: jest.Mock };
    await signInAs(ADAEZE);
    await openApp('/seller/analytics');
    await widgetValue('orders');
    await fireEvent.press(screen.getByTestId('analytics-export'));
    await tick(700);
    await fireEvent.press(screen.getByTestId('analytics-export-run'));
    await waitFor(() => expect(Sharing.shareAsync.mock.calls.at(-1)![1].mimeType).toBe('text/csv'));
    expect(String(Sharing.shareAsync.mock.calls.at(-1)![0])).toMatch(/nexa-analytics-.*\.csv$/);
  });

  it('shows a new store what it will see, with Share store', async () => {
    await signInAs(AMAKA);
    await openApp('/seller/analytics');
    expect(await screen.findByTestId('analytics-empty', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(screen.getByTestId('analytics-empty-share')).toBeOnTheScreen();
  });

  it('Home shows today’s net sales equal to the Earnings card', async () => {
    await signInAs(ADAEZE);
    await openApp('/');
    const value = await screen.findByTestId(
      'home-analytics-net_sales-value',
      {},
      { timeout: 10_000 },
    );
    const f7 = await api.getEarningsSummary();
    expect(value).toHaveTextContent(formatKobo(f7.today.net.amountKobo));
  });
});
