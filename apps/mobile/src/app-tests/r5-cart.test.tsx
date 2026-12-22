import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockProducts, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };
const TOTE = 'prd_p01';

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

describe('cart (R5)', () => {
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

  it('Add to cart fills the badge; the cart shows the server’s totals, changes quantity and empties', async () => {
    await signInAs(CHIDI);
    await openApp('/product/adaezeprints/ankara-tote-bag');
    expect(await screen.findByTestId('physical-view-add-to-cart', {}, T)).toBeTruthy();
    expect(screen.getByTestId('physical-view-buy-now')).toBeTruthy();
    expect(screen.queryByTestId('physical-view-order-later')).toBeNull();

    await fireEvent.press(screen.getByTestId('physical-view-add-to-cart'));
    await elapse(100);
    await waitFor(() => expect(screen.getByTestId('product-cart-badge')).toHaveTextContent('1'), T);

    await act(async () => appRouter.push('/cart'));
    expect(await screen.findByTestId('cart-filled', {}, T)).toBeTruthy();
    expect(screen.getByTestId('cart-store')).toHaveTextContent(/Adaeze/);
    const cart = await api.getCart();
    const id = `cart-line-${cart.lines[0]!.id}`;
    expect(screen.getByTestId(`${id}-total`)).toHaveTextContent('₦8,500');
    expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('₦8,500');

    await fireEvent.press(screen.getByTestId(`${id}-more`));
    await elapse(100);
    await waitFor(() => expect(screen.getByTestId(`${id}-quantity`)).toHaveTextContent('2'), T);
    expect(screen.getByTestId(`${id}-total`)).toHaveTextContent('₦17,000');
    expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('₦17,000');

    await fireEvent.press(screen.getByTestId(`${id}-remove`));
    await elapse(100);
    expect(await screen.findByTestId('cart-empty', {}, T)).toBeTruthy();
  });

  it('a cart from another store asks before starting a new one', async () => {
    await signInAs(CHIDI);
    // Put the tote in Chidi's cart while it belongs to another store, then move it back.
    const tote = (await mockProducts!.record(TOTE))!;
    tote.storeSlug = 'studysmartabuja';
    await api.addCartItem({ productId: TOTE, quantity: 1 });
    tote.storeSlug = 'adaezeprints';

    await openApp('/product/adaezeprints/hand-dyed-adire-fabric-2-yards');
    expect(await screen.findByTestId('physical-view-add-to-cart', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('physical-view-add-to-cart'));
    await elapse(700);
    expect(await screen.findByTestId('physical-view-switch-message', {}, T)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('physical-view-switch-replace'));
    await elapse(200);
    await waitFor(async () => {
      const cart = await api.getCart();
      expect(cart.store?.slug).toBe('adaezeprints');
      expect(cart.lines).toHaveLength(1);
    }, T);
  });
});
