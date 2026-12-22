import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { seedServiceOrders } from '@nexa/mocks';

import { api, mockEarnings, mockOrders, mockServer, mockServices } from '@/lib/api/client';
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

const seed = () =>
  seedServiceOrders({ auth: mockServer!, orders: mockOrders!, services: mockServices! });

async function start() {
  await resetAppState();
  await mockServer!.reset();
  queryClient.clear();
  useFlagOverrides.setState({ overrides: {} });
  useFlagOverrides.getState().setOverride('services', true);
}

async function finish() {
  await act(async () => {});
  useFlagOverrides.setState({ overrides: {} });
}

const HOUR = 3_600_000;

/** R9 Part B: a problem with a delivery, a late seller, and giving an order back. */
describe('problems on a service order (R9)', () => {
  beforeEach(async () => {
    await start();
    await seed();
  });
  afterEach(finish);

  it('the buyer reports a problem: the server’s reasons, then the money stays held', async () => {
    await signInAs(CHIDI);
    await openApp('/orders/ord_sv_delivered');
    await fireEvent.press(await screen.findByTestId('service-order-report', {}, T));
    expect(await screen.findByTestId('report-problem-note', {}, T)).toHaveTextContent(/stays held/);
    expect(screen.queryByTestId('report-reason-cant_open')).toBeNull();
    await fireEvent.press(screen.getByTestId('report-reason-poor_quality'));
    await waitFor(() => expect(screen.getByTestId('report-problem-send')).toBeEnabled(), T);
    await fireEvent.press(screen.getByTestId('report-problem-send'));
    await fireEvent.press(await screen.findByTestId('report-problem-see', {}, T));
    expect(await screen.findByTestId('dispute-next', {}, T)).toHaveTextContent(/money stays held/);
    expect((await mockEarnings!.escrowOf('ord_sv_delivered'))!.inEscrow).toBe(true);
    const o = await api.getOrder('ord_sv_delivered');
    expect(o.status).toBe('disputed');
  });

  it('a late order can be cancelled for a full refund', async () => {
    await mockServices!.devMakeLate('ord_sv_working');
    await signInAs(CHIDI);
    await openApp('/orders/ord_sv_working');
    expect(await screen.findByTestId('service-order-due', {}, T)).toHaveTextContent(/cancel now/);
    await fireEvent.press(screen.getByTestId('service-order-cancel-late'));
    await elapse(700);
    expect(screen.getByTestId('service-cancel-late-amount')).toHaveTextContent(/15,000/);
    await fireEvent.press(screen.getByTestId('service-cancel-late-yes'));
    await elapse(500);
    await waitFor(
      () => expect(screen.getByTestId('service-order-stage')).toHaveTextContent(/Refunded/),
      T,
    );
  });

  it('while a problem is open, nothing says the money releases after 72 hours', async () => {
    await signInAs(CHIDI);
    await openApp('/orders/ord_sv_delivered');
    expect(await screen.findByTestId('service-order-protection', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('service-order-report'));
    await fireEvent.press(await screen.findByTestId('report-reason-other', {}, T));
    await waitFor(() => expect(screen.getByTestId('report-problem-send')).toBeEnabled(), T);
    await fireEvent.press(screen.getByTestId('report-problem-send'));
    await screen.findByTestId('report-problem-see', {}, T);
    await act(async () => appRouter.navigate('/orders/ord_sv_delivered'));
    expect(await screen.findByTestId('service-order-problem', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('service-order-protection')).toBeNull();
  });
});
