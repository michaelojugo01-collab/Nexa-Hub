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

describe('a buyer’s service order (R9)', () => {
  beforeEach(async () => {
    await start();
    await seed();
    await signInAs(CHIDI);
  });
  afterEach(finish);

  it('delivered: countdown, a revision, and the money stays held', async () => {
    await openApp('/orders/ord_sv_delivered');
    expect(await screen.findByTestId('service-order-countdown', {}, T)).toHaveTextContent(
      /Auto-approves in (3d 0h|2d 23h)/,
    );
    expect(screen.getByTestId('service-order-delivery-message')).toHaveTextContent(/your logo/);
    expect(screen.getByTestId('service-order-revisions-left')).toHaveTextContent(/1/);

    await fireEvent.press(screen.getByTestId('service-order-revise'));
    await elapse(700);
    await fireEvent.changeText(screen.getByTestId('service-revise-text-field'), 'Bigger');
    expect(screen.getByTestId('service-revise-send')).toBeDisabled();
    await fireEvent.changeText(
      screen.getByTestId('service-revise-text-field'),
      'Please make the name bigger.',
    );
    await fireEvent.press(screen.getByTestId('service-revise-send'));
    await elapse(500);
    await waitFor(
      () => expect(screen.getByTestId('service-order-stage')).toHaveTextContent(/Changes/),
      T,
    );
    expect(screen.queryByTestId('service-order-countdown')).toBeNull();
    expect(screen.queryByTestId('service-order-approve')).toBeNull();
    expect((await api.getOrder('ord_sv_delivered')).service?.money.state).toBe('in_escrow');
  });

  it('approve asks first; only Yes releases the money', async () => {
    await openApp('/orders/ord_sv_delivered');
    await fireEvent.press(await screen.findByTestId('service-order-approve', {}, T));
    await elapse(700);
    expect(screen.getByTestId('service-approve-amount')).toHaveTextContent('₦15,000');
    await fireEvent.press(screen.getByTestId('service-approve-no'));
    await elapse(700);
    expect((await api.getOrder('ord_sv_delivered')).service?.money.state).toBe('in_escrow');

    await fireEvent.press(screen.getByTestId('service-order-approve'));
    await elapse(700);
    await fireEvent.press(screen.getByTestId('service-approve-yes'));
    await elapse(500);
    await waitFor(
      () => expect(screen.getByTestId('service-order-stage')).toHaveTextContent(/Completed/),
      T,
    );
    expect(screen.queryByTestId('service-order-approve')).toBeNull();
    expect((await api.getOrder('ord_sv_delivered')).status).toBe('released');
  });

  it('silence for 72 hours: the server approves and the screen follows', async () => {
    await openApp('/orders/ord_sv_delivered');
    expect(await screen.findByTestId('service-order-countdown', {}, T)).toBeTruthy();
    await mockEarnings!.advanceTime(70 * HOUR);
    await elapse(31_000);
    expect(screen.getByTestId('service-order-countdown')).toHaveTextContent(/1h \d+m|2h 0m/);
    await mockEarnings!.advanceTime(3 * HOUR);
    await elapse(31_000);
    await waitFor(
      () => expect(screen.getByTestId('service-order-stage')).toHaveTextContent(/Completed/),
      T,
    );
    expect(screen.getByTestId('service-order-timeline')).toHaveTextContent(/automatically/i);
  });

  it('a note goes in the record, and orders show the service stage', async () => {
    await openApp('/orders/ord_sv_working');
    await fireEvent.press(await screen.findByTestId('service-order-note', {}, T));
    await elapse(700);
    await fireEvent.changeText(
      screen.getByTestId('service-note-text-field'),
      'The interview is on Friday.',
    );
    await fireEvent.press(screen.getByTestId('service-note-send'));
    await elapse(500);
    await waitFor(
      () =>
        expect(screen.getByTestId('service-order-timeline')).toHaveTextContent(
          /The interview is on Friday/,
        ),
      T,
    );
    await act(async () => appRouter.push('/orders'));
    expect(await screen.findByTestId('order-row-ord_sv_delivered-status', {}, T)).toHaveTextContent(
      /Delivered/,
    );
  });
});
