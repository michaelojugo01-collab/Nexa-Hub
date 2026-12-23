import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AppState } from 'react-native';
import { isFixtureOrderId } from '@nexa/mocks';

import { resetBuyAttempts } from '@/features/checkout/BuySheet';
import { OrderWatcher } from '@/features/checkout/OrderWatcher';
import { resetOpenOrders, useOpenOrders } from '@/features/checkout/open-orders';
import { finishMockCheckout } from '@/features/checkout/payment-browser';
import { setAnalyticsSender } from '@/lib/analytics';
import { api, mockLibrary, mockOrders, mockProducts, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { renderWithProviders } from '@/test/render';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const SHEA = '/product/amakaskincare/shea-butter-skincare-guide'; // prd_006, ₦2,500
const fs = () => (jest.requireMock('expo-file-system') as { __fs: Map<string, Uint8Array> }).__fs;
const events: { event: string; props: Record<string, unknown> }[] = [];

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

/** renderRouter uses Jest's fake timers: move the clock and run what is due. */
async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** Tap 1 (Buy) and tap 2 (Pay), counting taps. Returns the mock checkout screen. */
async function buyAndPay(method?: 'card' | 'bank_transfer' | 'ussd') {
  let taps = 0;
  const tap = async (id: string) => {
    taps += 1;
    await fireEvent.press(await screen.findByTestId(id, {}, { timeout: 10_000 }));
  };
  await tap('product-view-buy');
  await screen.findByTestId('buy-sheet-pay', {}, { timeout: 10_000 });
  if (method) await fireEvent.press(screen.getByTestId(`buy-sheet-method-${method}`));
  await tap('buy-sheet-pay');
  await screen.findByTestId('mock-checkout-banner', {}, { timeout: 10_000 });
  return taps;
}

async function choose(outcome: string) {
  const button = await screen.findByTestId(`mock-checkout-${outcome}`);
  await elapse(600); // let the modal's open animation (fake timers) finish
  await fireEvent.press(button);
}

/** Orders made in this test (the F8 refund fixtures are left out). */
async function newOrders() {
  return (await mockOrders!.allOrders()).filter((o) => !isFixtureOrderId(o.id));
}

async function onlyOrder() {
  const all = await newOrders();
  expect(all).toHaveLength(1);
  return all[0]!;
}

async function owned(productId: string) {
  return (await mockLibrary!.entitlementsOf('usr_chidi')).filter(
    (e) => e.productId === productId && !e.revokedAt,
  );
}

describe('checkout (F6)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    fs().clear();
    resetOpenOrders();
    resetBuyAttempts();
    events.length = 0;
    setAnalyticsSender((event, props) => events.push({ event, props }));
    await signInAs(CHIDI);
  });

  afterEach(async () => {
    await act(async () => {});
    jest.restoreAllMocks();
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  });

  it('pays in two taps, shows Success only from the server, and opens the content', async () => {
    await openApp(SHEA);
    const taps = await buyAndPay('card');
    expect(taps).toBe(2);
    // The sheet showed the server's snapshot price (₦2,500).
    // (F11 adds product_view and checkout_started for seller analytics.)
    expect(
      events.map((e) => e.event).filter((e) => e === 'buy_tapped' || e === 'checkout_opened'),
    ).toEqual(['buy_tapped', 'checkout_opened']);
    expect(events.map((e) => e.event)).toContain('checkout_started');
    await choose('card_success');
    expect(await screen.findByTestId('order-success', {}, { timeout: 10_000 })).toBeTruthy();
    const order = await onlyOrder();
    expect(order.status).toBe('fulfilled');
    expect(await owned('prd_006')).toHaveLength(1);
    expect(useOpenOrders.getState().ids).toEqual([]);
    expect(events.some((e) => e.event === 'payment_succeeded')).toBe(true);

    await fireEvent.press(screen.getByTestId('order-success-open'));
    expect(await screen.findByTestId('reader-screen', {}, { timeout: 10_000 })).toBeTruthy();
  });

  it('a double tap on Pay (and reopening the sheet) makes exactly one order and one payment', async () => {
    await openApp(SHEA);
    await fireEvent.press(await screen.findByTestId('product-view-buy', {}, { timeout: 10_000 }));
    await screen.findByTestId('buy-sheet-pay', {}, { timeout: 10_000 });
    // Close and reopen: the same buy attempt, the same order.
    await fireEvent.press(
      screen.getByTestId('buy-sheet-backdrop', { includeHiddenElements: true }),
    );
    await fireEvent.press(screen.getByTestId('product-view-buy'));
    const pay = await screen.findByTestId('buy-sheet-pay', {}, { timeout: 10_000 });
    await act(async () => {
      void fireEvent.press(pay);
      void fireEvent.press(pay);
    });
    await screen.findByTestId('mock-checkout-banner', {}, { timeout: 10_000 });
    const order = await onlyOrder();
    expect(await mockOrders!.paymentsOf(order.id)).toHaveLength(1);
    await choose('card_success');
    await screen.findByTestId('order-success', {}, { timeout: 10_000 });
    expect(await owned('prd_006')).toHaveLength(1);
  });

  it('a “success” redirect without a real payment never shows Success', async () => {
    await openApp(SHEA);
    await buyAndPay();
    const order = await onlyOrder();
    // The browser comes back with ?status=successful, but nothing was paid.
    await elapse(600);
    await act(async () => {
      finishMockCheckout({
        type: 'redirect',
        url: `nexahub://checkout/return?order=${order.id}&status=successful`,
      });
      appRouter.back();
    });
    expect(await screen.findByTestId('order-processing', {}, { timeout: 10_000 })).toBeTruthy();
    await elapse(12_000);
    expect(screen.queryByTestId('order-success')).toBeNull();
    expect(await screen.findByTestId('order-failed-title')).toHaveTextContent(
      'You didn’t finish paying',
    );
    expect(await owned('prd_006')).toHaveLength(0);
  });

  it('the browser closed before the redirect: processing, then the right final state', async () => {
    await openApp(SHEA);
    await buyAndPay();
    await choose('success_then_close');
    expect(await screen.findByTestId('order-success', {}, { timeout: 10_000 })).toBeTruthy();
    expect(await owned('prd_006')).toHaveLength(1);
  });

  it('closing the checkout with × shows “You didn’t finish paying” and Pay again works', async () => {
    await openApp(SHEA);
    await buyAndPay();
    await fireEvent.press(screen.getByTestId('mock-checkout-close'));
    await elapse(12_000);
    expect(await screen.findByTestId('order-failed-title')).toHaveTextContent(
      'You didn’t finish paying',
    );
    await fireEvent.press(screen.getByTestId('order-failed-pay-again'));
    await choose('card_success');
    expect(await screen.findByTestId('order-success', {}, { timeout: 10_000 })).toBeTruthy();
    const order = await onlyOrder();
    expect(await mockOrders!.paymentsOf(order.id)).toHaveLength(2);
  });

  it('card failed → plain reason → Pay again with another method works', async () => {
    await openApp(SHEA);
    await buyAndPay('card');
    await choose('card_insufficient_funds');
    expect(
      await screen.findByTestId('order-failed-title', {}, { timeout: 10_000 }),
    ).toHaveTextContent('Not enough money in the account');
    expect(screen.getByTestId('order-failed-reason')).toHaveTextContent(/insufficient funds/);
    expect(events.find((e) => e.event === 'payment_failed')?.props.reason).toBe(
      'insufficient_funds',
    );
    await fireEvent.press(screen.getByTestId('order-failed-other-method'));
    await fireEvent.press(screen.getByTestId('order-failed-method-ussd'));
    expect(events.some((e) => e.event === 'pay_again_tapped')).toBe(true);
    await choose('card_success');
    expect(await screen.findByTestId('order-success', {}, { timeout: 10_000 })).toBeTruthy();
    const order = await onlyOrder();
    expect(order.status).toBe('fulfilled');
  });

  it('cancelled by the buyer → Failed with Pay again', async () => {
    await openApp(SHEA);
    await buyAndPay();
    await choose('cancelled');
    expect(
      await screen.findByTestId('order-failed-title', {}, { timeout: 10_000 }),
    ).toHaveTextContent('You cancelled the payment');
    expect(screen.getByTestId('order-failed-pay-again')).toBeTruthy();
  });

  it('duplicate and out-of-order events: one order, one fulfilment, one entitlement', async () => {
    await openApp(SHEA);
    await buyAndPay();
    await choose('duplicate_events');
    await screen.findByTestId('order-success', {}, { timeout: 10_000 });
    const order = await onlyOrder();
    expect(await mockOrders!.fulfilmentCount(order.id)).toBe(1);
    expect(await owned('prd_006')).toHaveLength(1);
  });

  it('a pending transfer turns ready by itself while the app is in the background', async () => {
    const listeners: ((s: string) => void)[] = [];
    // AppState is a Jest mock here: keep its "change" listeners so the test can switch.
    jest.spyOn(AppState, 'addEventListener').mockImplementation((type, cb) => {
      if (type === 'change') listeners.push(cb as (s: string) => void);
      return { remove: () => {} } as ReturnType<typeof AppState.addEventListener>;
    });
    await openApp(SHEA);
    await buyAndPay('bank_transfer');
    await choose('transfer_confirms'); // confirms after 120 s
    // About a minute of processing, then the Pending screen.
    await elapse(61_000);
    expect(await screen.findByTestId('order-pending', {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.getByTestId('order-pending-promise')).toHaveTextContent(
      /We’ll add it to your library as soon as it’s confirmed/,
    );
    expect(events.some((e) => e.event === 'payment_pending')).toBe(true);
    const order = await onlyOrder();
    expect(useOpenOrders.getState().ids).toEqual([order.id]);

    // The buyer leaves and puts the app in the background.
    await fireEvent.press(screen.getByTestId('order-pending-leave'));
    Object.defineProperty(AppState, 'currentState', { value: 'background', configurable: true });
    await act(async () => listeners.forEach((l) => l('background')));
    await elapse(90_000); // the transfer confirms meanwhile (120 s); the app doesn't ask
    expect(useOpenOrders.getState().ids).toEqual([order.id]);
    expect(useToastStore.getState().current?.message ?? '').not.toMatch(/ready/);

    // Back to the foreground: the open order is checked, the library refreshed, a toast shown.
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    await act(async () => listeners.forEach((l) => l('active')));
    await waitFor(() => expect(useOpenOrders.getState().ids).toEqual([]), { timeout: 10_000 });
    expect(useToastStore.getState().current?.message).toMatch(/Your purchase is ready/);
    const lib = await api.listLibrary({ limit: 1 });
    expect(lib.data[0]!.product.id).toBe('prd_006');
  });

  it('the app killed during payment: reopened later, the order and library are right', async () => {
    useMockControl.setState({ fastTransfers: true }); // confirms after 15 s
    await openApp(SHEA);
    await buyAndPay('ussd');
    await choose('transfer_confirms');
    await screen.findByTestId('order-processing', {}, { timeout: 10_000 });
    const order = await onlyOrder();

    // Killed: memory gone, only the phone's storage (open order ids) survives. (The test
    // leaves the screen instead of unmounting the router, which Jest can't render twice.)
    await act(async () => appRouter.replace('/'));
    queryClient.clear();
    resetOpenOrders();
    await elapse(20_000);

    // "Reopened": the start-up check runs again with empty memory. (A second full router
    // render in one Jest test doesn't come up, so only the app's start-up part is remounted.)
    await renderWithProviders(<OrderWatcher />, { queryClient });
    await waitFor(
      () => expect(useToastStore.getState().current?.message).toMatch(/Your purchase is ready/),
      { timeout: 10_000 },
    );
    expect((await api.getOrder(order.id)).status).toBe('fulfilled');
    expect(await owned('prd_006')).toHaveLength(1);
    expect(useOpenOrders.getState().ids).toEqual([]);
  });

  it('a transfer that never confirms expires → Failed → Pay again', async () => {
    await openApp(SHEA);
    await buyAndPay('bank_transfer');
    await choose('transfer_never_confirms');
    await elapse(61_000);
    await screen.findByTestId('order-pending', {}, { timeout: 10_000 });
    await elapse(31 * 60_000); // the pending screen keeps asking every 10 s
    expect(
      await screen.findByTestId('order-failed-title', {}, { timeout: 10_000 }),
    ).toHaveTextContent('The payment timed out');
    await fireEvent.press(screen.getByTestId('order-failed-pay-again'));
    await choose('card_success');
    expect(await screen.findByTestId('order-success', {}, { timeout: 10_000 })).toBeTruthy();
  });

  it('already owned: “Open in library” instead of Buy', async () => {
    await openApp('/product/studysmartabuja/jamb-physics-study-guide-topics-and-formulas');
    expect(await screen.findByTestId('product-open-library', {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.queryByTestId('product-view-buy')).toBeNull();
  });

  it('own product: no Buy button', async () => {
    await act(async () => useAuthStore.setState({ status: 'signedOut' }));
    await resetAppState();
    await signInAs(ADAEZE);
    await openApp('/product/adaezeprints/ankara-print-pattern-pack-40-designs');
    expect(await screen.findByTestId('product-own', {}, { timeout: 10_000 })).toHaveTextContent(
      'This is your product',
    );
    expect(screen.queryByTestId('product-view-buy')).toBeNull();
  });

  it('price changed: shows the new price and asks again', async () => {
    await openApp(SHEA);
    await screen.findByTestId('product-view-buy', {}, { timeout: 10_000 });
    (await mockProducts!.record('prd_006'))!.price = { amountKobo: 300000, currency: 'NGN' };
    await fireEvent.press(screen.getByTestId('product-view-buy'));
    expect(
      await screen.findByTestId('buy-sheet-error-price-changed', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/₦3,000/);
    await fireEvent.press(screen.getByTestId('buy-sheet-error-accept-price'));
    expect(await screen.findByTestId('buy-sheet-price', {}, { timeout: 10_000 })).toHaveTextContent(
      '₦3,000',
    );
    expect(await newOrders()).toHaveLength(1);
  });

  it('product unavailable: a clear message, no dead end', async () => {
    await openApp(SHEA);
    await screen.findByTestId('product-view-buy', {}, { timeout: 10_000 });
    (await mockProducts!.record('prd_006'))!.state = 'unpublished';
    await fireEvent.press(screen.getByTestId('product-view-buy'));
    expect(
      await screen.findByTestId('buy-sheet-error-product_unavailable', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/No longer on sale/);
    await fireEvent.press(screen.getByTestId('buy-sheet-error-close'));
    expect(screen.queryByTestId('buy-sheet-error-product_unavailable')).toBeNull();
  });

  it('kill switch: “Payments are paused”, and nothing is charged', async () => {
    useMockControl.setState({ checkoutDisabled: true });
    await openApp(SHEA);
    await fireEvent.press(await screen.findByTestId('product-view-buy', {}, { timeout: 10_000 }));
    expect(
      await screen.findByTestId('buy-sheet-error-checkout_disabled', {}, { timeout: 10_000 }),
    ).toHaveTextContent(/Payments are paused/);
    expect(await newOrders()).toHaveLength(0);
    // Switched back on: Try again continues.
    useMockControl.setState({ checkoutDisabled: false });
    await fireEvent.press(screen.getByTestId('buy-sheet-error-retry'));
    expect(await screen.findByTestId('buy-sheet-pay', {}, { timeout: 10_000 })).toBeTruthy();
  });

  it('signed out: Buy → sign in → straight back to the buy sheet', async () => {
    await act(async () => useAuthStore.setState({ status: 'signedOut' }));
    await resetAppState();
    await openApp(SHEA);
    await fireEvent.press(await screen.findByTestId('product-view-buy', {}, { timeout: 10_000 }));
    const { useReturnTo } =
      require('@/features/stores/return-to') as typeof import('@/features/stores/return-to');
    expect(useReturnTo.getState().path).toBe(`${SHEA}?buy=1`);
    await act(async () => {
      await signInAs(CHIDI);
    });
    expect(await screen.findByTestId('buy-sheet-pay', {}, { timeout: 15_000 })).toBeTruthy();
  });

  it('order history and receipt', async () => {
    await openApp(SHEA);
    await buyAndPay();
    await choose('card_success');
    await fireEvent.press(
      await screen.findByTestId('order-success-receipt', {}, { timeout: 10_000 }),
    );
    expect(await screen.findByTestId('receipt-total', {}, { timeout: 10_000 })).toHaveTextContent(
      '₦2,500',
    );
    await fireEvent.press(screen.getByTestId('receipt-share'));
    const Print = jest.requireMock('expo-print') as { printToFileAsync: jest.Mock };
    expect(Print.printToFileAsync).toHaveBeenCalled();
    const html = Print.printToFileAsync.mock.calls[0][0].html as string;
    expect(html).toContain('₦2,500');
    expect(html).toContain('Shea Butter Skincare Guide');
    await fireEvent.press(screen.getByTestId('receipt-resend'));
    await waitFor(() =>
      expect(useToastStore.getState().current?.message).toMatch(/Receipt sent to c\*\*\*@/),
    );

    await act(async () => appRouter.push('/orders'));
    const order = await onlyOrder();
    expect(
      await screen.findByTestId(`order-row-${order.id}-status`, {}, { timeout: 10_000 }),
    ).toHaveTextContent('Paid');
    await fireEvent.press(screen.getByTestId('orders-filter-failed'));
    expect(await screen.findByTestId('orders-empty', {}, { timeout: 10_000 })).toBeTruthy();
  });
});
