import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useCheckoutDraft } from '@/features/physical-checkout/draft-store';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

// Real sizes for lists: without them Jest draws every Home rail at once (React's update limit).
require('@shopify/flash-list/jestSetup');
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(120_000);

const CHIDI = '+2348055550000';
const TEMI = '+2348081110000';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('campus checkout (R7)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useCheckoutDraft.getState().reset();
    useFlagOverrides.setState({
      overrides: { studentMarketplace: true, physicalProducts: true, physicalOrders: true },
    });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('hostel delivery asks for a hostel and room, charges the seller’s fee and forgets them after', async () => {
    await signInAs(CHIDI);
    await api.clearCart();
    await api.addCartItem({ productId: 'prd_c02', quantity: 1 });
    await openApp('/checkout/physical');
    await screen.findByTestId('checkout-safety', {}, T);
    expect(screen.getByTestId('checkout-no-address-needed')).toBeTruthy();
    await fireEvent.press(screen.getByText(/^Hostel delivery at/));

    await fireEvent.press(screen.getByTestId('checkout-continue'));
    expect(await screen.findByTestId('checkout-hostel-error', {}, T)).toBeTruthy();
    expect(screen.getByText('Add your room number.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Jaja Hall'));
    await fireEvent.changeText(screen.getByTestId('checkout-hostel-room-field'), 'B204');
    await fireEvent.press(screen.getByTestId('checkout-continue'));
    await elapse(700);
    await fireEvent.press(await screen.findByTestId('checkout-trust-sheet-continue', {}, T));
    await elapse(500);

    expect(await screen.findByTestId('pay-filled', {}, T)).toBeTruthy();
    expect(screen.getByTestId('pay-summary-delivery')).toHaveTextContent('₦500');
    expect(screen.getByTestId('pay-summary-hostel')).toHaveTextContent(/Jaja Hall, room B204/);
    expect(useCheckoutDraft.getState()).toMatchObject({ hostel: null, room: '' });
  });

  it('a pickup point order shows its code and safety tips to the buyer', async () => {
    await signInAs(CHIDI);
    await api.clearCart();
    await api.addCartItem({ productId: 'prd_c02', quantity: 1 });
    const quotes = await api.quoteDelivery({ addressId: null });
    const point = quotes.data.find((q) => q.campus?.kind === 'campus_pickup')!;
    const order = await api.createPhysicalOrder(
      { cartVersion: quotes.cartVersion, quoteId: point.id, addressId: null },
      'r7-pickup-order-0001',
    );
    const { paymentId } = await api.payOrder(order.id, 'card');
    await mockOrders!.simulateCheckout(paymentId, 'card_success');
    // The seller prepares it; then the buyer gets a code to show at the point.
    await signInAs(TEMI);
    await api.acceptPhysicalSale(order.id, 'r7-accept-0000001');
    await api.packPhysicalSale(order.id);
    await api.dispatchPhysicalSale(order.id, { method: 'pickup' }, 'r7-dispatch-0000001');
    await signInAs(CHIDI);
    await openApp(`/orders/${order.id}`);
    expect(await screen.findByTestId('physical-order-code-value', {}, T)).toHaveTextContent(
      /^\d{6}$/,
    );
    expect(screen.getByTestId('physical-order-safety')).toBeTruthy();
    expect(screen.getByTestId('physical-order-summary-pickup')).toHaveTextContent(/UNILAG/);
  });
});
