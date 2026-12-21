import { seedPhysicalOrders } from '@nexa/mocks';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockDisputes, mockOrders, mockPhysicalOrders, mockServer } from '@/lib/api/client';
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

async function press(id: string) {
  await fireEvent.press(await screen.findByTestId(id, {}, T));
  await elapse(300);
}

async function openSheet(id: string) {
  await fireEvent.press(await screen.findByTestId(id, {}, T));
  await elapse(700);
}

describe('seller courier and returns (R5 Part B)', () => {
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

  it('books the courier: prices, a failed booking, the own-rider way out, then a tracking number', async () => {
    await seedPhysicalOrders({
      auth: mockServer!,
      orders: mockOrders!,
      physicalOrders: mockPhysicalOrders!,
    });
    await signInAs(ADAEZE);
    await openApp('/seller/orders/ord_px_courier');
    await openSheet('sale-send');
    // Only the courier the buyer paid for, at first.
    expect(screen.queryByTestId('sale-send-method-self')).toBeNull();
    await press('sale-courier-get-prices');
    const first = await screen.findByTestId('sale-courier-quote-0', {}, T);
    expect(first).toHaveTextContent(/Mock Express · Standard/);
    expect(first).toHaveTextContent(/₦3,000/);

    mockPhysicalOrders!.devFailNextBooking();
    await press('sale-send-yes');
    await waitFor(
      () =>
        expect(screen.getByTestId('sale-sheet-error')).toHaveTextContent(
          /couldn’t book the courier/,
        ),
      T,
    );
    // The server now allows the seller's own rider too.
    expect(await screen.findByTestId('sale-send-method-self', {}, T)).toBeTruthy();
    expect(screen.getByTestId('sale-courier-fallback')).toBeTruthy();

    // Try the courier again: booked.
    await press('sale-send-method-courier');
    await press('sale-send-yes');
    await waitFor(
      () => expect(screen.getByTestId('sale-tracking')).toHaveTextContent(/MX\d+NG/),
      T,
    );
    expect(screen.getByTestId('sale-courier')).toHaveTextContent(/Mock Express · Standard/);
    expect(screen.getByTestId('sale-timeline')).toHaveTextContent(/Courier booking failed/i);
  });

  it('a return: approve, then got it back refunds the buyer in full', async () => {
    await seedPhysicalOrders({
      auth: mockServer!,
      orders: mockOrders!,
      physicalOrders: mockPhysicalOrders!,
      disputes: mockDisputes!,
    });
    await signInAs(ADAEZE);
    await openApp('/seller/orders/ord_px_return');
    const card = await screen.findByTestId('sale-return', {}, T);
    expect(card).toHaveTextContent(/Waiting for the seller/);
    expect(screen.getByTestId('sale-return-reason')).toHaveTextContent('Not as described');
    expect(screen.getByTestId('sale-return-photos')).toBeTruthy();

    // Declining needs a reason the server accepts (5 to 280 characters).
    await openSheet('sale-return-decline');
    await fireEvent.changeText(screen.getByTestId('sale-return-decline-reason-field'), 'No');
    await press('sale-return-decline-yes');
    expect(
      await screen.findByText('Tell the buyer why (5 to 280 characters).', {}, T),
    ).toBeTruthy();
    await press('sale-return-decline-keep');
    await elapse(500);

    await press('sale-return-approve');
    await waitFor(
      () => expect(screen.getByTestId('sale-return-status')).toHaveTextContent(/Approved/),
      T,
    );
    expect(screen.getByTestId('sale-return-instructions')).toHaveTextContent(/pays for the return/);
    await openSheet('sale-return-received');
    await press('sale-return-received-yes');
    await waitFor(
      () => expect(screen.getByTestId('sale-return-status')).toHaveTextContent(/Refunded/),
      T,
    );
    expect(screen.getByTestId('sale-return-refund')).toHaveTextContent(/Refund₦20,500/); // the full total the buyer paid
    expect(screen.queryByTestId('sale-return-received')).toBeNull();
    expect((await mockPhysicalOrders!.stateOf('ord_px_return'))?.status).toBe('refunded');
  });
});
