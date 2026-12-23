import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { resetBuyAttempts } from '@/features/checkout/BuySheet';
import { applyMe } from '@/features/profile/use-me';
import { api, mockServer } from '@/lib/api/client';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const SHEA = '/product/amakaskincare/shea-butter-skincare-guide';
const ADAEZE = '+2348031234567';

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(600);
  });
}

describe('"How buying works" (first buy) and concept explainers', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    resetBuyAttempts();
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('shows the trust sheet once before the first buy, then goes straight to the buy sheet', async () => {
    await signInAs('+2348093330001');
    applyMe(await api.updateMe({ displayName: 'Tolu Ade', username: 'tolu_ade' }));
    await openApp(SHEA);
    await fireEvent.press(await screen.findByTestId('product-view-buy', {}, { timeout: 10_000 }));

    // The server's text, with its refund window.
    expect(await screen.findByTestId('trust-sheet', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(screen.getByTestId('trust-sheet-refund')).toHaveTextContent(/7 days/);
    expect(screen.queryByTestId('buy-sheet-pay')).toBeNull();
    await settle();
    await fireEvent.press(screen.getByTestId('trust-sheet-continue'));

    // Got it, continue → the buy sheet, and the server remembers it was seen.
    expect(await screen.findByTestId('buy-sheet-pay', {}, { timeout: 10_000 })).toBeOnTheScreen();
    await waitFor(async () =>
      expect((await api.getOnboarding()).seen).toContain('sheet:how-buying-works'),
    );
  });

  it('coming back from sign-up to buy (?buy=1): the trust sheet first, then the buy sheet', async () => {
    await signInAs('+2348093330002');
    applyMe(await api.updateMe({ displayName: 'Ada Obi', username: 'ada_obi2' }));
    await openApp(`${SHEA}?buy=1`);
    expect(
      await screen.findByTestId('trust-sheet-continue', {}, { timeout: 10_000 }),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('buy-sheet-pay')).toBeNull();
    await settle();
    await fireEvent.press(screen.getByTestId('trust-sheet-continue'));
    expect(await screen.findByTestId('buy-sheet-pay', {}, { timeout: 10_000 })).toBeOnTheScreen();
  });

  it('never shows it to someone who has seen it (fixture people)', async () => {
    await signInAs('+2348055550000'); // Chidi
    await openApp(SHEA);
    await fireEvent.press(await screen.findByTestId('product-view-buy', {}, { timeout: 10_000 }));
    expect(await screen.findByTestId('buy-sheet-pay', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(screen.queryByTestId('trust-sheet-continue')).toBeNull();
  });

  it('the "i" on Earnings opens the server’s explainer', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/earnings');
    await fireEvent.press(
      await screen.findByTestId('earnings-pending-info', {}, { timeout: 10_000 }),
    );
    await settle();
    expect(await screen.findByTestId('earnings-pending-info-sheet-p0')).toHaveTextContent(
      /pending for 3 days/,
    );
    await fireEvent.press(screen.getByTestId('earnings-pending-info-sheet-close'));
    await settle();
    await fireEvent.press(screen.getByTestId('earnings-fee-info'));
    expect(await screen.findByTestId('earnings-fee-info-sheet-p0')).toHaveTextContent(/5% \+ ₦10/);
  });
});
