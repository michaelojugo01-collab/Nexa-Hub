import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { isFixtureOrderId } from '@nexa/mocks';

import { resetBuyAttempts } from '@/features/checkout/BuySheet';
import { resetOpenOrders } from '@/features/checkout/open-orders';
import { mockEarnings, mockOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const CHIDI = '+2348055550000';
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

async function newOrders() {
  return (await mockOrders!.allOrders()).filter((o) => !isFixtureOrderId(o.id));
}

describe('tips (R1)', () => {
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

  it('flag off: no Tip button and no Top supporters on the store page', async () => {
    await signInAs(CHIDI);
    await openApp('/store/adaezeprints');
    await screen.findByTestId('store-header', {}, T);
    await elapse(500);
    expect(screen.queryByTestId('store-tip')).toBeNull();
    expect(screen.queryByTestId('top-supporters')).toBeNull();
  });

  it('flag on: a buyer tips through the normal checkout and sees the creator’s note', async () => {
    useFlagOverrides.getState().setOverride('tips', true);
    await signInAs(CHIDI);
    await openApp('/store/adaezeprints');
    // Top supporters: ranks and names only (never amounts).
    const top = await screen.findByTestId('top-supporters', {}, T);
    expect(top).toHaveTextContent(/Top supporters/);
    expect(top).not.toHaveTextContent(/₦/);

    await fireEvent.press(await screen.findByTestId('store-tip', {}, T));
    await screen.findByTestId('tip-sheet-form', {}, T);
    await elapse(600);
    // The server's presets; pick ₦2,000, add a message, keep it private.
    await fireEvent.press(screen.getByTestId('tip-sheet-amount-pick-200000'));
    await fireEvent.changeText(screen.getByTestId('tip-sheet-message'), 'Love the new prints!');
    await fireEvent.press(screen.getByTestId('tip-sheet-visibility-private'));
    expect(screen.getByTestId('tip-sheet-visibility-help')).toHaveTextContent(/.+/);
    await fireEvent.press(screen.getByTestId('tip-sheet-continue'));

    // The server confirms the amount before Pay.
    expect(await screen.findByTestId('tip-sheet-price', {}, T)).toHaveTextContent('₦2,000');
    await fireEvent.press(screen.getByTestId('tip-sheet-pay'));
    const outcome = await screen.findByTestId('mock-checkout-card_success', {}, T);
    await elapse(600);
    await fireEvent.press(outcome);

    expect(await screen.findByTestId('tip-success', {}, T)).toBeTruthy();
    expect(await screen.findByTestId('tip-success-note', {}, T)).toHaveTextContent(
      /Every tip keeps new patterns coming/,
    );
    const [order] = await newOrders();
    expect(order).toMatchObject({ type: 'tip', status: 'fulfilled', priceKobo: 200_000 });
    expect(order!.tip).toMatchObject({ visibility: 'private', message: 'Love the new prints!' });
    // Adaeze's earnings got a tip entry (fee on the tip, worked out by the server).
    const entries = await mockEarnings!.entriesForOrder(order!.id);
    expect(entries.map((e) => e.type)).toEqual(['tip']);
  });

  it('the seller never sees a Tip button on their own store', async () => {
    useFlagOverrides.getState().setOverride('tips', true);
    await signInAs(ADAEZE);
    await openApp('/store/adaezeprints?as=buyer');
    await screen.findByTestId('store-header', {}, T);
    await screen.findByTestId('top-supporters', {}, T);
    expect(screen.queryByTestId('store-tip')).toBeNull();
  });

  it('the seller turns tips off and on, and a store with tips off has no Tip button', async () => {
    useFlagOverrides.getState().setOverride('tips', true);
    await signInAs(ADAEZE);
    await openApp('/seller/tips');
    const toggle = await screen.findByTestId('tip-settings-enabled', {}, T);
    expect(screen.getByTestId('tip-settings-fee')).toHaveTextContent(/5% \+ ₦10/);
    await fireEvent(toggle, 'valueChange', false);
    await waitFor(() =>
      expect(screen.getByTestId('tip-settings-enabled-help')).toHaveTextContent(/No Tip button/),
    );

    await signInAs(CHIDI);
    queryClient.clear();
    await act(async () => appRouter.push('/store/adaezeprints' as never));
    await screen.findByTestId('store-header', {}, T);
    await elapse(500);
    expect(screen.queryByTestId('store-tip')).toBeNull();
  });
});
