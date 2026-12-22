import { ApiError } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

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

describe('vendor analytics: sources, delivery and cart (R6)', () => {
  setup();

  it('sources: exact orders and money per source, clicks marked estimated; Hide amounts', async () => {
    await signInAs(KEMI);
    await openApp('/seller/analytics/sources_links');
    const { attributed } = await api.getAnalyticsSources(RANGE);
    const wa = attributed!.find((r) => r.source === 'whatsapp')!;
    const row = await find('attributed-whatsapp');
    expect(row).toHaveTextContent(has(formatKobo(wa.revenue.amountKobo)));
    expect(row).toHaveTextContent(/Clicks \(est\.\)/);
    expect(await find('tracking-links-entry')).toBeOnTheScreen();
    await act(async () => useHideAmounts.setState({ hidden: true }));
    expect(screen.getByTestId('attributed-whatsapp')).not.toHaveTextContent(
      has(formatKobo(wa.revenue.amountKobo)),
    );
  });

  it('delivery: the server’s durations, on-time words and tips', async () => {
    await signInAs(KEMI);
    await openApp('/seller/analytics/delivery');
    const d = await api.getAnalyticsDelivery(RANGE);
    expect(await find('delivery-stage-dispatch')).toHaveTextContent(
      has(d.stages.find((s) => s.key === 'dispatch')!.medianLabel),
    );
    expect(screen.getByTestId('delivery-on-time')).toHaveTextContent(d.onTimeLabel);
    for (const t of d.tips) {
      expect(screen.getByTestId(`delivery-tip-${t.id}`)).toHaveTextContent(t.text);
    }
  });

  it('one block’s error stays in that block, with retry', async () => {
    await signInAs(KEMI);
    jest
      .spyOn(api, 'getAnalyticsDelivery')
      .mockRejectedValue(new ApiError(400, { code: 'BAD', message: 'Delivery didn’t load.' }));
    await openApp('/seller/analytics/delivery');
    expect(await find('delivery-error')).toHaveTextContent(/Delivery didn’t load/);
    expect(screen.getByTestId('section-widget-px_on_time_rate')).toBeOnTheScreen();
  });

  it('cart: view to paid funnel, marked estimated', async () => {
    await signInAs(KEMI);
    await openApp('/seller/analytics/cart');
    const f = await api.getAnalyticsFunnel({ ...RANGE, funnel: 'cart' });
    for (const s of f.steps) {
      expect(await find(`cart-funnel-step-${s.key}`)).toHaveTextContent(
        has(s.value.toLocaleString('en-NG')),
      );
    }
    expect(screen.getByTestId('cart-funnel-estimated')).toBeOnTheScreen();
  });
});
