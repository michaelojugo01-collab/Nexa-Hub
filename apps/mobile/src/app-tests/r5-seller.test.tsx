import { seedPhysicalOrders } from '@nexa/mocks';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockOrders, mockPhysicalOrders, mockServer } from '@/lib/api/client';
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

/** Opens a sheet and waits for its open animation before anything inside is pressed. */
async function openSheet(id: string) {
  await fireEvent.press(await screen.findByTestId(id, {}, T));
  await elapse(700);
}

describe('seller orders (R5)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('physicalProducts', true);
    useFlagOverrides.getState().setOverride('physicalOrders', true);
    await seedPhysicalOrders({
      auth: mockServer!,
      orders: mockOrders!,
      physicalOrders: mockPhysicalOrders!,
    });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('accept, pack, send it with a rider, add an update, mark delivered; money held until the buyer confirms', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/orders/ord_px_paid');
    expect(await screen.findByTestId('sale-stage', {}, T)).toHaveTextContent(/Waiting for seller/);
    // Before accepting: the area only, no address or phone.
    expect(screen.getByTestId('sale-after-accept')).toBeTruthy();
    expect(screen.queryByTestId('sale-address')).toBeNull();
    expect(screen.queryByTestId('sale-call-buyer')).toBeNull();
    expect(screen.getByTestId('sale-release')).toHaveTextContent(/buyer confirms/);

    await press('sale-accept');
    expect(await screen.findByTestId('sale-address', {}, T)).toBeTruthy();
    expect(screen.getByTestId('sale-call-buyer')).toBeTruthy();
    await press('sale-pack');
    await openSheet('sale-send');
    await fireEvent.press(screen.getByTestId('sale-send-method-self'));
    await fireEvent.changeText(screen.getByTestId('sale-rider-name-field'), 'Musa Bello');
    await fireEvent.changeText(screen.getByTestId('sale-rider-phone-field'), '123');
    await press('sale-send-yes');
    // The server's field error, shown under the field.
    expect(await screen.findByText(/Nigerian mobile number/, {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('sale-rider-phone-field'), '08061112222');
    await press('sale-send-yes');
    await waitFor(
      () => expect(screen.getByTestId('sale-stage')).toHaveTextContent(/On the way/),
      T,
    );
    expect(screen.getByTestId('sale-rider')).toHaveTextContent(/Musa Bello/);

    await elapse(700);
    await openSheet('sale-add-update');
    await fireEvent.press(screen.getByTestId('sale-update-out_for_delivery'));
    await press('sale-update-yes');
    await waitFor(
      () => expect(screen.getByTestId('sale-updates')).toHaveTextContent(/Out for delivery/),
      T,
    );

    await elapse(700);
    await openSheet('sale-delivered');
    await press('sale-delivered-yes');
    await waitFor(() => expect(screen.getByTestId('sale-stage')).toHaveTextContent(/Delivered/), T);
    expect(screen.getByTestId('sale-release')).toHaveTextContent(/automatically on/);
    expect(screen.queryByTestId('sale-delivered')).toBeNull();
    expect((await mockPhysicalOrders!.stateOf('ord_px_paid'))?.state).toBe('delivered');
  });

  it('the inbox shows the server’s tabs and counts; declining refunds the buyer', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/orders');
    expect(await screen.findByTestId('sales-row-ord_px_paid', {}, T)).toBeTruthy();
    expect(screen.getByTestId('sales-tab-to_accept')).toHaveTextContent('To accept (1)');
    await fireEvent.press(screen.getByTestId('sales-tab-in_transit'));
    expect(await screen.findByTestId('sales-row-ord_px_dispatched', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sales-tab-returns'));
    expect(await screen.findByTestId('sales-empty', {}, T)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('sales-tab-to_accept'));
    await press('sales-row-ord_px_paid');
    await openSheet('sale-decline');
    expect(screen.getByTestId('sale-decline-yes')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('sale-decline-reason-out_of_stock'));
    await press('sale-decline-yes');
    await waitFor(() => expect(screen.getByTestId('sale-stage')).toHaveTextContent(/Cancelled/), T);
    expect(screen.queryByTestId('sale-accept')).toBeNull();
    expect((await mockPhysicalOrders!.stateOf('ord_px_paid'))?.status).toBe('refunded');
  });
});
