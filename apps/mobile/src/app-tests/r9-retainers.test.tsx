import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockMemberships, mockOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(120_000);

const CHIDI = '+2348055550000';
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

async function start() {
  await resetAppState();
  await mockServer!.reset();
  queryClient.clear();
  useFlagOverrides.setState({ overrides: {} });
  useFlagOverrides.getState().setOverride('services', true);
  useFlagOverrides.getState().setOverride('memberships', true);
  useFlagOverrides.getState().setOverride('retainers', true);
}

async function finish() {
  await act(async () => {});
  useFlagOverrides.setState({ overrides: {} });
}

const PKG = 'pkg_s03_2'; // Monthly coaching, ₦50,000
const PAGE = '/product/adaezeprints/one-hour-business-coaching-call';

async function join() {
  const r = await api.subscribeToTier(
    PKG,
    { expectedPrice: { amountKobo: 5_000_000, currency: 'NGN' }, method: 'card' },
    'r9-retainer-join-0001',
  );
  const { paymentId } = await api.payOrder(r.order.id, 'card');
  await mockOrders!.simulateCheckout(paymentId, 'card_success');
  return r.subscription.id;
}

/** R9-D12: a monthly package on the service page, and its months in Manage. */
describe('monthly retainers (R9)', () => {
  beforeEach(async () => {
    await start();
    await signInAs(CHIDI);
  });
  afterEach(finish);

  it('the service page starts a monthly package, at the server’s price', async () => {
    await openApp(PAGE);
    await fireEvent.press(await screen.findByTestId(`service-view-package-${PKG}`, {}, T));
    expect(screen.getByTestId('service-view-order')).toHaveTextContent(/Start monthly/);
    await fireEvent.press(screen.getByTestId('service-view-order'));
    await elapse(700);
    expect(screen.getByTestId('retainer-join-price')).toHaveTextContent(/50,000/);
    expect(screen.getByTestId('retainer-join-pay')).toHaveTextContent(/Start for ₦50,000 a month/);
  });

  it('retainers off: only one-off packages', async () => {
    useFlagOverrides.getState().setOverride('retainers', false);
    await openApp(PAGE);
    expect(await screen.findByTestId('service-view-order', {}, T)).toHaveTextContent(/Order/);
    expect(screen.queryByTestId(`service-view-package-${PKG}`)).toBeNull();
  });

  it('Manage shows each month; a failed renewal asks to pay and adds none', async () => {
    const id = await join();
    await mockMemberships!.devRenewNow(id);
    await openApp(`/memberships/${id}`);
    expect(await screen.findByTestId('retainer-months-2', {}, T)).toHaveTextContent(/Month 2/);
    expect(screen.getByTestId('retainer-months-1')).toBeTruthy();
    expect(screen.queryByTestId('manage-change-tier')).toBeNull();
    await mockMemberships!.devSetNextOutcome(id, 'insufficient_funds');
    await mockMemberships!.devRenewNow(id);
    await act(async () => void queryClient.invalidateQueries());
    expect(await screen.findByTestId('manage-action-pay_now', {}, T)).toBeTruthy();
    expect(screen.getByTestId('manage-notice')).toHaveTextContent(/retainer/);
    expect(screen.queryByTestId('retainer-months-3')).toBeNull();
    // A month opens its own order, which leads back here.
    await fireEvent.press(screen.getByTestId('retainer-months-2'));
    expect(await screen.findByTestId('service-order-month', {}, T)).toHaveTextContent(/Month 2/);
  });

  it('cancelling uses the retainer’s own words', async () => {
    const id = await join();
    await openApp(`/memberships/${id}`);
    await fireEvent.press(await screen.findByTestId('manage-cancel', {}, T));
    await elapse(700);
    expect(screen.getByText(/The work you already paid for carries on/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('manage-cancel-confirm'));
    await elapse(500);
    await waitFor(
      () => expect(screen.getByTestId('manage-status')).toHaveTextContent(/Cancelled/),
      T,
    );
  });
});
