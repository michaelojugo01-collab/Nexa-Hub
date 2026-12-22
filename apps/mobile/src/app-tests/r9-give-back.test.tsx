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

const ADAEZE = '+2348031234567';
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

/** R9 Part B: the seller gives an order back, or answers a problem. */
describe('a seller gives an order back (R9)', () => {
  beforeEach(async () => {
    await start();
    await seed();
    await signInAs(ADAEZE);
  });
  afterEach(finish);

  it('declines a new order with a reason: the buyer is refunded in full', async () => {
    await openApp('/seller/services/ord_sv_brief');
    await fireEvent.press(await screen.findByTestId('service-sale-decline', {}, T));
    await elapse(700);
    expect(screen.getByTestId('service-decline-yes')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('service-decline-too_busy'));
    await fireEvent.press(screen.getByTestId('service-decline-yes'));
    await elapse(500);
    await waitFor(
      () => expect(screen.getByTestId('service-sale-stage')).toHaveTextContent(/Refunded/),
      T,
    );
    expect((await mockEarnings!.escrowOf('ord_sv_brief'))!.inEscrow).toBe(false);
  });

  it('cancels when the brief never came', async () => {
    await mockServices!.devNoBrief('ord_sv_brief');
    await openApp('/seller/services/ord_sv_brief');
    await fireEvent.press(await screen.findByTestId('service-sale-no-brief', {}, T));
    await elapse(700);
    await fireEvent.press(screen.getByTestId('service-no-brief-yes'));
    await elapse(500);
    await waitFor(
      async () => expect((await api.getServiceSale('ord_sv_brief')).status).toBe('refunded'),
      T,
    );
  });
});
