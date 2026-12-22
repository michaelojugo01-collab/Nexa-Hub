import { seedPhysicalOrders } from '@nexa/mocks';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockOrders, mockPhysicalOrders, mockServer } from '@/lib/api/client';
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

async function press(id: string) {
  await fireEvent.press(await screen.findByTestId(id, {}, T));
  await elapse(300);
}

async function openSheet(id: string) {
  await fireEvent.press(await screen.findByTestId(id, {}, T));
  await elapse(700);
}

describe('buyer courier, WhatsApp and problems (R5 Part B)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    for (const key of [
      'physicalProducts',
      'physicalOrders',
      'courierDelivery',
      'whatsappOrderMessages',
    ] as const) {
      useFlagOverrides.getState().setOverride(key, true);
    }
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('checkout: a courier option, WhatsApp updates, and the trust sheet before Pay', async () => {
    await signInAs(CHIDI);
    await api.addCartItem({ productId: 'prd_p01', quantity: 1 });
    await api.createAddress({
      name: 'Chidi Okafor',
      phone: '08055550000',
      street: '4 Admiralty Way',
      state: 'lagos',
      lga: 'Eti-Osa',
      isDefault: true,
    });
    await openApp('/checkout/physical');
    expect(await screen.findByTestId('checkout-filled', {}, T)).toBeTruthy();
    await waitFor(
      () => expect(screen.getByTestId('checkout-options')).toHaveTextContent(/Mock Express/),
      T,
    );
    // The courier's price is the server's quote, chosen by its words.
    await fireEvent.press(screen.getByText('Mock Express · Standard'));

    // "How buying things works" can be opened from the screen too.
    await openSheet('checkout-how-it-works');
    expect(await screen.findByTestId('checkout-trust-sheet', {}, T)).toHaveTextContent(
      /How buying things works/,
    );
    await press('checkout-trust-sheet-continue');
    await elapse(500);

    // WhatsApp updates are off until the buyer turns them on.
    expect((await api.getOrderUpdates()).whatsapp).toBe(false);
    await fireEvent(screen.getByTestId('checkout-whatsapp-toggle'), 'valueChange', true);
    // Seen once: Continue goes straight to Pay.
    await press('checkout-continue');
    expect(await screen.findByTestId('pay-filled', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('checkout-trust-sheet-continue')).toBeNull();
    await waitFor(async () => expect((await api.getOrderUpdates()).whatsapp).toBe(true), T);
    const pending = (await mockPhysicalOrders!.devOrders()).find((o) => o.state === 'pending');
    expect(pending).toBeTruthy();
  });

  it('reports a problem on a sent order, then turns on WhatsApp updates in settings', async () => {
    await seedPhysicalOrders({
      auth: mockServer!,
      orders: mockOrders!,
      physicalOrders: mockPhysicalOrders!,
    });
    await signInAs(CHIDI);
    await openApp('/orders/ord_px_dispatched');
    await openSheet('physical-order-report');
    await fireEvent.press(await screen.findByTestId('physical-order-problem-not_received', {}, T));
    await fireEvent.changeText(
      screen.getByTestId('physical-order-problem-note-field'),
      'The rider never called.',
    );
    await press('physical-order-problem-send');
    const card = await screen.findByTestId('physical-order-problem', {}, T);
    await waitFor(() => expect(card).toHaveTextContent(/It never arrived/), T);
    expect(screen.getByTestId('physical-order-problem-status')).toHaveTextContent(
      /Nexa is looking at it/,
    );
    // One report per order: the server takes the option away.
    expect(screen.queryByTestId('physical-order-report')).toBeNull();

    await act(async () => appRouter.push('/account/order-updates'));
    expect(await screen.findByTestId('order-updates-toggle', {}, T)).toBeTruthy();
    await fireEvent(screen.getByTestId('order-updates-toggle'), 'valueChange', true);
    await fireEvent.changeText(screen.getByTestId('order-updates-phone-field'), '08055550000');
    await press('order-updates-save');
    await waitFor(async () => expect((await api.getOrderUpdates()).whatsapp).toBe(true), T);
  });
});
