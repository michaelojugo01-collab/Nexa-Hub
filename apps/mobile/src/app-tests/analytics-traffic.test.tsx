import { formatKobo } from '@nexa/ui';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useAnalyticsRange } from '@/features/analytics/range-store';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567'; // busy seller: 12 months of history
const AMAKA = '+2348077770000'; // seller with no sales
const RANGE = { range: '30d', compare: true } as const;

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

const find = (id: string) => screen.findByTestId(id, {}, { timeout: 10_000 });

describe('seller analytics: traffic, timing and flagged sections (F11)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useAnalyticsRange.setState({ key: '30d', from: null, to: null, compare: true });
    useHideAmounts.setState({ hidden: false, loaded: true });
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {});
  });

  afterAll(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
  });

  it('traffic: the server’s funnel, sources and web links; revenue hidden with amounts', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics/traffic');
    const funnel = await api.getAnalyticsFunnel(RANGE);
    for (const step of funnel.steps) {
      expect(await find(`traffic-funnel-step-${step.key}`)).toHaveTextContent(
        new RegExp(step.value.toLocaleString('en-NG')),
      );
    }
    expect(screen.getByTestId('traffic-funnel-estimated')).toBeOnTheScreen();
    expect(screen.getByTestId('traffic-funnel-worst')).toBeOnTheScreen();

    const sources = await api.getAnalyticsSources(RANGE);
    const first = sources.rows[0]!;
    const row = await find(`traffic-source-${first.source}-${first.webPlatform ?? 'all'}`);
    expect(row).toHaveTextContent(new RegExp(first.label));
    expect(row).toHaveTextContent(formatKobo(first.revenue.amountKobo), { exact: false });
    expect(await find('traffic-web-visitors')).toHaveTextContent(
      new RegExp(sources.webLinks.visitors.toLocaleString('en-NG')),
    );

    await act(async () => useHideAmounts.setState({ hidden: true }));
    await waitFor(() => expect(row).toHaveTextContent(/••••/));
    expect(row).not.toHaveTextContent(/\d,\d{3}\.\d{2}/);
  });

  it('timing: the server’s best time; switching to gross sales asks the server', async () => {
    const spy = jest.spyOn(api, 'getAnalyticsHeatmap');
    await signInAs(ADAEZE);
    await openApp('/seller/analytics/timing');
    const heat = await api.getAnalyticsHeatmap({ ...RANGE, metric: 'orders' });
    expect(await find('timing-heatmap-best')).toHaveTextContent(heat.best!);
    const busiest = heat.cells.find((c) => c.level === 4)!;
    expect(
      screen.getByTestId(`timing-heatmap-cell-${busiest.day}-${busiest.hour}`),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('timing-metric-gross_sales'));
    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith(
        expect.objectContaining({ metric: 'gross_sales' }),
        expect.anything(),
      ),
    );
    await fireEvent.press(await find('timing-heatmap-frame-toggle'));
    expect(await find('timing-heatmap-table')).toBeOnTheScreen();
  });

  it('a seller with no sales sees empty blocks, not zeros dressed up as data', async () => {
    await signInAs(AMAKA);
    await openApp('/seller/analytics/timing');
    expect(await find('timing-heatmap-none')).toBeOnTheScreen();
  });

  it('release-module sections stay hidden until their flag is on', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics');
    expect(await find('analytics-section-traffic')).toBeOnTheScreen();
    expect(screen.getByTestId('analytics-section-timing')).toBeOnTheScreen();
    expect(screen.queryByTestId('analytics-section-tips')).not.toBeOnTheScreen();

    await act(async () => appRouter.push('/seller/analytics/tips' as never));
    expect(await find('analytics-section-unavailable')).toBeOnTheScreen();

    await act(async () => useFlagOverrides.getState().setOverride('tips', true));
    expect(await find('section-widget-tips_received')).toBeOnTheScreen();
  });
});
