import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

/** A buyer who opens a seller link gets the way in, not a "Try again" that can never work. */
describe('seller screens opened by a buyer', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  it('shows "This is for sellers" and Start selling opens the Store tab', async () => {
    await signInAs('+2348055550000'); // Chidi, a buyer
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
    await act(async () => appRouter.push('/seller/earnings'));
    expect(await screen.findByTestId('seller-only', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(screen.queryByTestId('earnings-error')).toBeNull();
    fireEvent.press(screen.getByTestId('seller-only-state-action'));
    expect(
      await screen.findByTestId('store-buyer-state', {}, { timeout: 10_000 }),
    ).toBeOnTheScreen();
  });

  it('still opens store setup, the first seller screen', async () => {
    await signInAs('+2348055550000');
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
    await act(async () => appRouter.push('/seller/setup'));
    await waitFor(() => expect(screen.queryByTestId('seller-only')).toBeNull());
  });
});
