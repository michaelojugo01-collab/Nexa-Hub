import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { isFixtureOrderId } from '@nexa/mocks';

import { resetOpenOrders } from '@/features/checkout/open-orders';
import { rememberLinkDestination } from '@/features/guest/remember-link';
import { useReturnTo } from '@/features/stores/return-to';
import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const T = { timeout: 10_000 };

async function openApp(url?: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  if (url) await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('stage 4: links and dead ends', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    resetOpenOrders();
    queryClient.clear();
    useReturnTo.setState({ path: null });
    useFlagOverrides.setState({ overrides: {} });
  });
  afterEach(async () => {
    useMockControl.setState({ offline: false });
    await act(async () => {});
  });

  it('B-11: a link to an order opened signed out comes back after signing in', async () => {
    const app = await openApp();
    rememberLinkDestination('/orders');
    await act(async () => {
      await signInAs(CHIDI);
    });
    await waitFor(() => expect(app.getPathname()).toBe('/orders'));
    expect(useReturnTo.getState().path).toBeNull();
  });

  it('B-11: a link opened while already signed in is not kept for later', async () => {
    await signInAs(CHIDI);
    useReturnTo.setState({ path: '/orders' }); // remembered while the session was being read
    await openApp();
    expect(useReturnTo.getState().path).toBeNull();
    rememberLinkDestination('/orders');
    expect(useReturnTo.getState().path).toBeNull();
  });

  it('B-12: an order that doesn’t exist says so and offers a way back, not Try again', async () => {
    await signInAs(CHIDI);
    const app = await openApp('/orders/ord_nothing_here');
    expect(await screen.findByText('We can’t find this', {}, T)).toBeTruthy();
    expect(screen.queryByText('Try again')).toBeNull();
    await fireEvent.press(screen.getByText('Go back'));
    await waitFor(() => expect(app.getPathname()).toBe('/'));
  });

  it('B-14: the status page of an old paid order opens the order, with no celebration', async () => {
    await signInAs(CHIDI);
    const page = await api.listOrders({ limit: 50 });
    const old = page.data.find((o) => o.status === 'fulfilled' && isFixtureOrderId(o.id))!;
    const app = await openApp(`/orders/${old.id}/status`);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000);
    });
    await waitFor(() => expect(app.getPathname()).toBe(`/orders/${old.id}`), T);
    expect(screen.queryByTestId('order-success-moment')).toBeNull();
  });

  it('B-15: an analytics address that doesn’t exist is "not available", not "coming soon"', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/analytics/nonsense');
    expect(await screen.findByTestId('not-available-state', {}, T)).toBeTruthy();
  });

  it('B-10: opening New bundle and leaving makes no draft; Next does', async () => {
    useFlagOverrides.getState().setOverride('bundles', true);
    await signInAs(ADAEZE);
    const before = (await api.listMyBundles({})).data.length;
    const app = await openApp('/seller/bundles/new');
    const rows = await screen.findAllByTestId(/^bundle-candidate-/, {}, T);
    expect((await api.listMyBundles({})).data).toHaveLength(before);
    const open = rows.filter((r) => !r.props.accessibilityState?.disabled).slice(0, 2);
    for (const r of open) await fireEvent.press(r);
    await fireEvent.press(screen.getByTestId('bundle-next'));
    await waitFor(() => expect(app.getPathname()).toMatch(/^\/seller\/bundles\/bdl_/), T);
    expect((await api.listMyBundles({})).data).toHaveLength(before + 1);
  });
});
