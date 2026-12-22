import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useAnalyticsRange } from '@/features/analytics/range-store';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const KEMI = '+2348098880000'; // busy physical seller

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

const find = (id: string) => screen.findByTestId(id, {}, { timeout: 10_000 });

function setup(flags: Record<string, boolean>) {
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

describe('vendor analytics with vendorAnalytics off (R6)', () => {
  setup({ physicalProducts: true, physicalOrders: true });

  it('the overview is as before and a physical section says it isn’t available', async () => {
    await signInAs(KEMI);
    await openApp('/seller/analytics');
    expect(await find('analytics-section-revenue')).toBeOnTheScreen();
    expect(screen.queryByTestId('analytics-group-physical')).toBeNull();
    expect(screen.queryByTestId('analytics-widget-px_gross_sales')).toBeNull();
    await act(async () => appRouter.push('/seller/analytics/stock' as never));
    expect(await find('analytics-section-unavailable')).toBeOnTheScreen();
  });
});
