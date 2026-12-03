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
const AMAKA = '+2348077770000'; // seller with no sales
const RANGE = { range: '30d', compare: true } as const;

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

const find = (id: string) => screen.findByTestId(id, {}, { timeout: 10_000 });

describe('seller analytics: products (F11)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useAnalyticsRange.setState({ key: '30d', from: null, to: null, compare: true });
    useHideAmounts.setState({ hidden: false, loaded: true });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {});
  });

  afterAll(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
  });

  it('lists products in the server’s order; sorting and search are asked of the server', async () => {
    const spy = jest.spyOn(api, 'listAnalyticsProducts');
    await signInAs(ADAEZE);
    await openApp('/seller/analytics/products');
    const page = await api.listAnalyticsProducts({
      ...RANGE,
      sort: 'gross',
      order: 'desc',
      limit: 20,
    });
    const top = page.data[0]!;
    expect(await find(`products-row-${top.productId}`)).toHaveTextContent(
      formatKobo(top.gross.amountKobo),
      { exact: false },
    );
    expect(screen.getByTestId(`products-row-${top.productId}-tags-best_seller`)).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('products-sort-title'));
    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'title', order: 'asc' }),
        expect.anything(),
      ),
    );
    await fireEvent.press(screen.getByTestId('products-sort-title'));
    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'title', order: 'desc' }),
        expect.anything(),
      ),
    );

    await fireEvent.changeText(screen.getByTestId('products-search-field'), 'zzzz-nothing');
    await tick(400);
    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'zzzz-nothing' }),
        expect.anything(),
      ),
    );
    expect(await find('products-no-match')).toBeOnTheScreen();
  });

  it('one product: the server’s figures, funnel and where buyers stop', async () => {
    await signInAs(ADAEZE);
    const page = await api.listAnalyticsProducts({
      ...RANGE,
      sort: 'gross',
      order: 'desc',
      limit: 1,
    });
    const id = page.data[0]!.productId;
    const detail = await api.getAnalyticsProduct(id, RANGE);
    await openApp('/seller/analytics/products');
    await fireEvent.press(await find(`products-row-${id}`));
    expect(await find('product-title')).toHaveTextContent(detail.product.title);
    const gross = detail.metrics.find((m) => m.key === 'gross_sales')!;
    expect(await find('product-widget-gross_sales-value')).toHaveTextContent(
      formatKobo(gross.value),
    );
    expect(screen.getByTestId('product-widget-product_views-estimated')).toBeOnTheScreen();
    expect(screen.getByTestId('product-funnel-step-paid')).toBeOnTheScreen();
    expect(screen.getByTestId('product-dropoff-label')).toHaveTextContent(
      detail.engagement!.dropOffLabel!,
    );
    expect(screen.getByTestId('product-engagement-estimated')).toBeOnTheScreen();
  });

  it('a product nobody bought, and a product that isn’t yours', async () => {
    await signInAs(AMAKA);
    const page = await api.listAnalyticsProducts({
      ...RANGE,
      sort: 'gross',
      order: 'desc',
      limit: 1,
    });
    const id = page.data[0]!.productId; // Amaka has products but no sales
    await openApp(`/seller/analytics/product/${id}`);
    expect(await find('product-engagement-empty')).toBeOnTheScreen();
    expect(screen.getByTestId('product-funnel-block')).toBeOnTheScreen();
    await act(async () => appRouter.push('/seller/analytics/product/not-mine' as never));
    expect(await find('product-error')).toHaveTextContent(/Product not found/);
  });

  it('content engagement: estimated opens and completion, then a product’s drop-off', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics/content');
    expect(await find('section-widget-content_opens-estimated')).toBeOnTheScreen();
    expect(screen.getByTestId('section-widget-average_completion')).toBeOnTheScreen();
    const page = await api.listAnalyticsProducts({
      ...RANGE,
      sort: 'sales',
      order: 'desc',
      limit: 1,
    });
    await fireEvent.press(await find(`content-product-${page.data[0]!.productId}`));
    expect(await find('product-dropoff')).toBeOnTheScreen();
  });
});
