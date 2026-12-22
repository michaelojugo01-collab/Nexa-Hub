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

describe('seller pickup (R5)', () => {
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

  it('pickup: ready, a wrong code is refused, the right code completes and releases the money', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/orders/ord_px_packing');
    expect(await screen.findByTestId('sale-stage', {}, T)).toBeTruthy();
    await press('sale-pack');
    await openSheet('sale-send');
    await fireEvent.press(screen.getByTestId('sale-send-method-pickup'));
    await press('sale-send-yes');
    await waitFor(
      () => expect(screen.getByTestId('sale-stage')).toHaveTextContent(/Ready for pickup/),
      T,
    );
    const code = (await mockPhysicalOrders!.pickupCodeOf('ord_px_packing'))!;
    expect(code).toMatch(/^\d{6}$/);

    await elapse(700);
    await openSheet('sale-enter-code');
    await fireEvent.changeText(
      screen.getByTestId('sale-pickup-code-field'),
      code === '000000' ? '111111' : '000000',
    );
    await press('sale-pickup-yes');
    expect(await screen.findByText(/That code isn’t right/, {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('sale-pickup-code-field'), code);
    await press('sale-pickup-yes');
    await waitFor(() => expect(screen.getByTestId('sale-stage')).toHaveTextContent(/Completed/), T);
    expect((await mockPhysicalOrders!.stateOf('ord_px_packing'))?.state).toBe('confirmed');
  });
});
