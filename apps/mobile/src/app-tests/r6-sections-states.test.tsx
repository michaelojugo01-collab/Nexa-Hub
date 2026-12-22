import { ApiError } from '@nexa/api-contract';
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

const TUNDE = '+2348066660000'; // seller without physical products

describe('vendor analytics: states and who sees it (R6)', () => {
  setup();

  it('processing: one card for the whole section', async () => {
    await signInAs(KEMI);
    jest
      .spyOn(api, 'getAnalyticsSummary')
      .mockRejectedValue(new ApiError(409, { code: 'DATA_NOT_READY', message: 'Preparing.' }));
    await openApp('/seller/analytics/returns');
    expect(await find('section-processing')).toBeOnTheScreen();
    expect(screen.queryByTestId('section-list')).toBeNull();
  });

  it('a new store sees "Share your store" instead of empty blocks', async () => {
    await signInAs(KEMI);
    const real = await api.getAnalyticsSummary(['px_orders'], RANGE);
    jest.spyOn(api, 'getAnalyticsSummary').mockResolvedValue({ ...real, hasActivity: false });
    await openApp('/seller/analytics/physical_sales');
    expect(await find('analytics-empty-share')).toBeOnTheScreen();
  });

  it('a seller with no physical products has no physical sections', async () => {
    await signInAs(TUNDE);
    await openApp('/seller/analytics');
    expect(await find('analytics-section-revenue')).toBeOnTheScreen();
    expect(screen.queryByTestId('analytics-group-physical')).toBeNull();
  });
});
