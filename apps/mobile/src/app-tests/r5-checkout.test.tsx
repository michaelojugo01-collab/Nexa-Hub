import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import type { Cart } from '@nexa/api-contract';
import { seedPhysicalOrders } from '@nexa/mocks';

import { api, mockOrders, mockPhysicalOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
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

describe('physical checkout (R5)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('physicalProducts', true);
    useFlagOverrides.getState().setOverride('physicalOrders', true);
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('address, delivery (with an unavailable option), hold countdown, Pay, then the tracker', async () => {
    await signInAs(CHIDI);
    await api.addCartItem({ productId: 'prd_p01', quantity: 1 });
    await api.createAddress({
      name: 'Chidi Okafor',
      phone: '08055550000',
      street: '12 Port Harcourt Road',
      state: 'rivers',
      lga: 'Port Harcourt',
      isDefault: true,
    });
    await openApp('/checkout/physical');
    expect(await screen.findByTestId('checkout-filled', {}, T)).toBeTruthy();
    // Rivers: the seller doesn't deliver there; pickup still works.
    await waitFor(
      () => expect(screen.getByTestId('checkout-options')).toHaveTextContent(/Not available/),
      T,
    );
    expect(screen.getByTestId('checkout-options')).toHaveTextContent(/doesn’t deliver to Rivers/);

    // A Lagos address from the form.
    await fireEvent.press(screen.getByTestId('checkout-add-address'));
    expect(await screen.findByTestId('address-form', {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('address-name-field'), 'Chidi Okafor');
    await fireEvent.changeText(screen.getByTestId('address-street-field'), '4 Admiralty Way');
    await fireEvent.press(screen.getByTestId('address-state'));
    await elapse(700);
    await fireEvent.press(await screen.findByTestId('address-picker-lagos', {}, T));
    await elapse(700);
    await fireEvent.press(screen.getByTestId('address-lga'));
    await elapse(700);
    await fireEvent.press(await screen.findByTestId('address-picker-eti-osa', {}, T));
    await elapse(700);
    await fireEvent.press(screen.getByTestId('address-save'));
    await elapse(300);

    expect(await screen.findByTestId('checkout-filled', {}, T)).toBeTruthy();
    const quotes = await waitFor(async () => {
      const list = await api.listAddresses();
      const lagos = list.data.find((a) => a.state === 'lagos');
      expect(lagos).toBeTruthy();
      return lagos!;
    }, T);
    await waitFor(
      () => expect(screen.getByTestId('checkout-options')).toHaveTextContent(/₦2,500/),
      T,
    );
    expect(quotes.lga).toBe('Eti-Osa');
    // Quote ids change with each quote, so choose the ₦2,500 row by its words.
    await fireEvent.press(screen.getByText('₦2,500'));
    await fireEvent.press(screen.getByTestId('checkout-continue'));
    await elapse(700);
    // Part B: "How buying things works" comes before the first physical buy.
    await fireEvent.press(await screen.findByTestId('checkout-trust-sheet-continue', {}, T));
    await elapse(300);

    expect(await screen.findByTestId('pay-filled', {}, T)).toBeTruthy();
    expect(screen.getByTestId('pay-hold')).toHaveTextContent(/Items held for you: 1[45]:\d\d/);
    expect(screen.getByTestId('pay-summary-total')).toHaveTextContent('₦11,000');
    expect(screen.getByTestId('pay-summary-protection')).toBeTruthy();
    await elapse(2_000);
    expect(screen.getByTestId('pay-hold')).toHaveTextContent(/1[45]:\d\d/);

    expect((await mockPhysicalOrders!.devOrders()).some((o) => o.state === 'pending')).toBe(true);
    await fireEvent.press(screen.getByTestId('pay-button'));
    const success = await screen.findByTestId('mock-checkout-card_success', {}, T);
    await elapse(600);
    await fireEvent.press(success);
    await elapse(500);
    expect(await screen.findByTestId('physical-success-track', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('physical-success-track'));
    await elapse(300);
    expect(await screen.findByTestId('physical-order-stage', {}, T)).toHaveTextContent(/Waiting/i);
    const cart = await api.getCart();
    expect(cart.lines).toHaveLength(0);
    // The app asks again too: its cached cart (the Home bag) is empty, not the old lines.
    await waitFor(
      () => expect(queryClient.getQueryData<Cart>(queryKeys.cart)?.lines).toHaveLength(0),
      T,
    );
  });

  it('a delivered order: the buyer confirms they got it and the money is released', async () => {
    await seedPhysicalOrders({
      auth: mockServer!,
      orders: mockOrders!,
      physicalOrders: mockPhysicalOrders!,
    });
    await signInAs(CHIDI);
    await openApp('/orders/ord_px_delivered');
    expect(await screen.findByTestId('physical-order-stage', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('physical-order-received'));
    await elapse(700);
    await fireEvent.press(await screen.findByTestId('physical-order-confirm-yes', {}, T));
    await elapse(500);
    await waitFor(
      () => expect(screen.getByTestId('physical-order-stage')).toHaveTextContent(/Completed/),
      T,
    );
    expect(screen.queryByTestId('physical-order-received')).toBeNull();
    expect((await mockPhysicalOrders!.stateOf('ord_px_delivered'))?.state).toBe('confirmed');
  });
});
