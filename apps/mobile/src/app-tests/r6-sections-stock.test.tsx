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

const KEMI = '+2348098880000'; // busy physical seller
const RANGE = { range: '30d', compare: true } as const;
const FLAGS = { vendorAnalytics: true, physicalProducts: true, physicalOrders: true };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

const find = (id: string) => screen.findByTestId(id, {}, { timeout: 10_000 });
const has = (value: string) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

function setup(flags: Record<string, boolean> = FLAGS) {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useAnalyticsRange.setState({ key: '30d', from: null, to: null, compare: true });
    useHideAmounts.setState({ hidden: false, loaded: true });
    useFlagOverrides.setState({ overrides: flags });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {});
  });
  afterAll(async () => {
    useFlagOverrides.setState({ overrides: {} });
    await queryClient.cancelQueries();
    queryClient.clear();
  });
}

describe('vendor analytics: sales, stock and areas (R6)', () => {
  setup();

  it('overview: physical default layout and grouped sections, with the server’s words', async () => {
    await signInAs(KEMI);
    await openApp('/seller/analytics');
    const summary = await api.getAnalyticsSummary(['px_gross_sales'], RANGE);
    expect(await find('analytics-widget-px_gross_sales-value')).toHaveTextContent(
      has(formatKobo(summary.metrics[0]!.value)),
    );
    expect(await find('analytics-group-physical')).toBeOnTheScreen();
    for (const key of ['physical_sales', 'stock', 'areas', 'sources_links', 'returns']) {
      expect(screen.getByTestId(`analytics-section-${key}`)).toBeOnTheScreen();
    }
  });

  it('stock: restock list in the server’s order; a row opens that item’s stock', async () => {
    await signInAs(KEMI);
    await openApp('/seller/analytics/stock');
    const restock = await api.getAnalyticsRestock();
    expect(restock.data.length).toBeGreaterThan(0);
    const first = restock.data[0]!;
    const row = await find(`restock-${first.variantId ?? first.productId}`);
    expect(row).toHaveTextContent(has(first.label));
    const push = jest.spyOn(appRouter, 'push').mockImplementation(() => {});
    await fireEvent.press(row);
    expect(push).toHaveBeenCalledWith({
      pathname: '/seller/inventory/[id]',
      params: { id: first.productId },
    });
  });

  it('products and variants: the server sorts; variants open under a product', async () => {
    await signInAs(KEMI);
    const list = jest.spyOn(api, 'listAnalyticsProducts');
    await openApp('/seller/analytics/products?scope=physical');
    const page = await api.listAnalyticsProducts({
      ...RANGE,
      scope: 'physical',
      sort: 'item_sales',
      order: 'desc',
    });
    const top = page.data[0]!;
    expect(await find(`products-row-${top.productId}`)).toHaveTextContent(
      has(formatKobo(top.physical!.itemSales.amountKobo)),
    );
    await fireEvent.press(screen.getByTestId(`products-row-${top.productId}-variants-toggle`));
    const v = top.physical!.variants[0]!;
    expect(await find(`products-row-${top.productId}-variants-${v.variantId}`)).toHaveTextContent(
      has(v.daysLeftLabel),
    );
    await fireEvent.press(screen.getByTestId('products-sort-days_left'));
    await waitFor(() =>
      expect(list.mock.calls.at(-1)![0]).toMatchObject({
        scope: 'physical',
        sort: 'days_left',
        order: 'asc',
      }),
    );
  });

  it('areas: ranked states, then LGAs inside one, and back', async () => {
    await signInAs(KEMI);
    await openApp('/seller/analytics/areas');
    const states = await api.getAnalyticsAreas({ range: '30d' });
    const top = states.rows[0]!;
    const row = await find(`area-${top.key}`);
    expect(row).toHaveTextContent(has(`${top.share}%`));
    await fireEvent.press(row);
    const inside = await api.getAnalyticsAreas({ range: '30d', state: top.key });
    expect(await find(`area-${inside.rows[0]!.key}`)).toHaveTextContent(has(inside.rows[0]!.label));
    await fireEvent.press(screen.getByTestId('areas-all-states'));
    expect(await find(`area-${top.key}`)).toBeOnTheScreen();
  });
});
