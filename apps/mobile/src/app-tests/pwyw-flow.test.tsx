import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { isFixtureOrderId } from '@nexa/mocks';

import { resetBuyAttempts } from '@/features/checkout/BuySheet';
import { resetOpenOrders } from '@/features/checkout/open-orders';
import { mockEarnings, mockOrders, mockProducts, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const PWYW = '/product/adaezeprints/adire-colouring-pages'; // prd_040: from ₦500, suggested ₦1,500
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

describe('pay what you want (R1)', () => {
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

  it('flag off: the product sells at a fixed price (the suggested one), no amount picker', async () => {
    await signInAs(CHIDI);
    await openApp(PWYW);
    await screen.findByTestId('product-view-buy', {}, T);
    expect(screen.queryByTestId('product-view-price-label')).toBeNull();
    await fireEvent.press(screen.getByTestId('product-view-buy'));
    expect(await screen.findByTestId('buy-sheet-price', {}, T)).toHaveTextContent('₦1,500');
    expect(screen.queryByTestId('buy-sheet-amount')).toBeNull();
  });

  it('flag on: suggested preselected, minimum enforced, the server charges the chosen amount', async () => {
    useFlagOverrides.getState().setOverride('payWhatYouWant', true);
    await signInAs(CHIDI);
    await openApp(PWYW);
    expect(await screen.findByTestId('product-view-price-label', {}, T)).toHaveTextContent(
      'Pay what you want · from ₦500',
    );
    await fireEvent.press(screen.getByTestId('product-view-buy'));
    await screen.findByTestId('buy-sheet-amount', {}, T);
    await elapse(600);
    // The server's quick picks; its suggestion is preselected.
    expect(screen.getByTestId('buy-sheet-amount-picker-pick-150000')).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ selected: true }),
    );
    // Other amount below the minimum: a hint, and Continue stays off.
    await fireEvent.press(screen.getByTestId('buy-sheet-amount-picker-other'));
    await fireEvent.changeText(screen.getByTestId('buy-sheet-amount-picker-input'), '300');
    expect(await screen.findByText('The minimum is ₦500')).toBeTruthy();
    expect(screen.getByTestId('buy-sheet-amount-continue')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('buy-sheet-amount-picker-input'), '2,000');
    await fireEvent.press(screen.getByTestId('buy-sheet-amount-continue'));

    // The server confirms the amount before Pay.
    expect(await screen.findByTestId('buy-sheet-price', {}, T)).toHaveTextContent('₦2,000');
    await fireEvent.press(screen.getByTestId('buy-sheet-pay'));
    const outcome = await screen.findByTestId('mock-checkout-card_success', {}, T);
    await elapse(600);
    await fireEvent.press(outcome);
    await screen.findByTestId('order-success', {}, T);

    const order = (await mockOrders!.allOrders()).find((o) => !isFixtureOrderId(o.id))!;
    expect(order).toMatchObject({ productId: 'prd_040', priceKobo: 200_000, status: 'fulfilled' });
    // The fee is the server's, worked out on what the buyer paid (₦2,000).
    const [entry] = await mockEarnings!.entriesForOrder(order.id);
    expect(entry).toMatchObject({ type: 'sale', grossKobo: 200_000 });
  });

  it('the seller edits pay what you want prices and sees the server’s fee line', async () => {
    useFlagOverrides.getState().setOverride('payWhatYouWant', true);
    await signInAs(ADAEZE);
    await openApp('/seller/products/prd_040?step=details');
    expect(await screen.findByTestId('product-pwyw', {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('product-minimum-price'), '1000');
    await fireEvent.changeText(screen.getByTestId('product-suggested-price'), '4500');
    await elapse(500);
    await waitFor(() =>
      expect(screen.getByTestId('product-fee')).toHaveTextContent(
        /You’ll receive about ₦4,2\d\d at the suggested price/,
      ),
    );
    // Autosave sends the pricing; the server sets the listed "from" price to the minimum.
    await elapse(3_000);
    expect(await mockProducts!.record('prd_040')).toMatchObject({
      pricingMode: 'pwyw',
      minimumPriceKobo: 100_000,
      suggestedPriceKobo: 450_000,
      price: { amountKobo: 100_000 },
    });
  });

  it('a product in a bundle can’t switch to pay what you want (the server says why)', async () => {
    useFlagOverrides.getState().setOverride('payWhatYouWant', true);
    useFlagOverrides.getState().setOverride('bundles', true);
    await signInAs(ADAEZE);
    await openApp('/seller/products/prd_001?step=details');
    await fireEvent.press(await screen.findByTestId('product-pricing-mode-pwyw', {}, T));
    await fireEvent.changeText(screen.getByTestId('product-minimum-price'), '1000');
    await elapse(3_000);
    expect(await screen.findByText(/in a bundle/, {}, T)).toBeTruthy();
    expect(await mockProducts!.record('prd_001')).not.toMatchObject({ pricingMode: 'pwyw' });
  });
});
