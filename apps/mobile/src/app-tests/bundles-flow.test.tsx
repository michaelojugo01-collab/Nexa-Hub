import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { isFixtureOrderId } from '@nexa/mocks';

import { resetBuyAttempts } from '@/features/checkout/BuySheet';
import { resetOpenOrders } from '@/features/checkout/open-orders';
import { mockLibrary, mockOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const AMAKA = '+2348077770000';
const KIT = '/bundle/adaezeprints/fashion-business-kit'; // Chidi owns 2 of 3
const BRAND = '/bundle/kolacreates/brand-in-a-box'; // 5 items, Chidi owns none
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('bundles (R1)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    resetOpenOrders();
    resetBuyAttempts();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('flag off: no bundles on the store page and the bundle link says unavailable', async () => {
    await signInAs(CHIDI);
    await openApp('/store/adaezeprints');
    await screen.findByTestId('store-header', {}, T);
    await elapse(500);
    expect(screen.queryByTestId('store-bundles')).toBeNull();
    await act(async () => appRouter.push(KIT as never));
    expect(await screen.findByTestId('bundle-unavailable', {}, T)).toBeTruthy();
  });

  it('flag on: the page shows the server’s worth, savings and what the buyer owns', async () => {
    useFlagOverrides.getState().setOverride('bundles', true);
    await signInAs(CHIDI);
    await openApp(KIT);
    expect(await screen.findByTestId('bundle-worth', {}, T)).toHaveTextContent(/^Worth ₦/);
    expect(screen.getByTestId('bundle-savings')).toHaveTextContent(/Save \d+%/);
    expect(screen.getByTestId('bundle-ownership')).toHaveTextContent(/You own 2 of 3/);
    expect(screen.getByTestId('bundle-price-note')).toHaveTextContent(/stays the same/);
  });

  it('buying a bundle unlocks every item and the library groups them', async () => {
    useFlagOverrides.getState().setOverride('bundles', true);
    await signInAs(CHIDI);
    await openApp(BRAND);
    await fireEvent.press(await screen.findByTestId('bundle-buy', {}, T));
    expect(await screen.findByTestId('buy-sheet-price', {}, T)).toHaveTextContent('₦20,000');
    await fireEvent.press(screen.getByTestId('buy-sheet-pay'));
    const outcome = await screen.findByTestId('mock-checkout-card_success', {}, T);
    await elapse(600);
    await fireEvent.press(outcome);
    expect(await screen.findByTestId('order-success-bundle', {}, T)).toHaveTextContent(
      '5 items are in your library.',
    );
    const order = (await mockOrders!.allOrders()).find((o) => !isFixtureOrderId(o.id))!;
    expect(order).toMatchObject({ type: 'bundle', status: 'fulfilled' });
    const owned = (await mockLibrary!.entitlementsOf('usr_chidi')).filter(
      (e) => e.bundle?.orderId === order.id && !e.revokedAt,
    );
    expect(owned).toHaveLength(5);

    await fireEvent.press(screen.getByTestId('order-success-open'));
    const group = await screen.findByTestId(`library-bundle-${order.id}`, {}, T);
    expect(group).toHaveTextContent(/Brand in a box/);
    await fireEvent.press(group);
    await waitFor(() =>
      expect(screen.getAllByTestId(/^library-row-[a-z0-9_]+$/).length).toBeGreaterThanOrEqual(2),
    );
  });

  it('a seller builds and publishes a bundle; the server works out worth and savings', async () => {
    useFlagOverrides.getState().setOverride('bundles', true);
    await signInAs('+2348031234567'); // Adaeze
    await openApp('/seller/bundles');
    await fireEvent.press(await screen.findByTestId('my-bundles-new', {}, T));
    await screen.findByTestId('bundle-step-items', {}, T);
    expect(screen.getByTestId('bundle-next')).toBeDisabled();
    await fireEvent.press(await screen.findByTestId('bundle-candidate-prd_007', {}, T));
    await fireEvent.press(screen.getByTestId('bundle-candidate-prd_019'));
    await fireEvent.press(screen.getByTestId('bundle-next'));
    await fireEvent.changeText(await screen.findByTestId('bundle-title', {}, T), 'Starter set');
    await fireEvent.changeText(screen.getByTestId('bundle-price-input'), '5000');
    await elapse(2_000);
    expect(await screen.findByTestId('bundle-worth-label', {}, T)).toHaveTextContent(/^Worth ₦/);
    expect(await screen.findByTestId('bundle-savings-label', {}, T)).toHaveTextContent(
      /Buyers save \d+%/,
    );
    await fireEvent.press(screen.getByTestId('bundle-next'));
    await screen.findByTestId('bundle-step-cover', {}, T);
    await fireEvent.press(screen.getByTestId('bundle-next'));
    await fireEvent.press(await screen.findByTestId('bundle-publish', {}, T));
    expect(await screen.findByTestId('bundle-published', {}, T)).toBeTruthy();
  });

  it('a seller with no bundles sees the empty state', async () => {
    useFlagOverrides.getState().setOverride('bundles', true);
    await signInAs(AMAKA);
    await openApp('/seller/bundles');
    expect(await screen.findByTestId('my-bundles-empty', {}, T)).toBeTruthy();
  });
});
