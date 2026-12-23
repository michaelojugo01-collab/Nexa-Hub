import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { applyMe } from '@/features/profile/use-me';
import { api, mockServer } from '@/lib/api/client';
import { useAuthStore } from '@/stores/auth-store';
import { becomeSeller, resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

/** A brand-new seller (account only), signed in, on Home. */
async function newSellerOnHome() {
  await signInAs('+2348092228888');
  applyMe(await api.updateMe({ displayName: 'Kemi Bello', username: 'kemi_bello' }));
  await api.updateOnboarding({ intent: 'sell' });
  applyMe(await becomeSeller());
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
  return rendered;
}

describe('seller setup checklist (server-driven)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('starts at 1 of 8 (the account), ticks itself from the server, next steps go straight there', async () => {
    const router = await newSellerOnHome();
    expect(await screen.findByTestId('home-checklist', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(screen.getByTestId('home-checklist-progress')).toHaveTextContent('1 of 8 done');
    // The welcome card gives way to the checklist (one card at a time).
    expect(screen.queryByTestId('home-welcome')).toBeNull();

    // Setting up the store happens elsewhere; the server ticks it, the app never does.
    await api.createStore({ name: 'Kemi Bello', slug: 'kemi-bello', categorySlug: 'food' });
    await act(async () => appRouter.push('/notifications'));
    await act(async () => appRouter.back());
    await waitFor(() =>
      expect(screen.getByTestId('home-checklist-progress')).toHaveTextContent('2 of 8 done'),
    );

    // Each item's one button goes straight there.
    await fireEvent.press(screen.getByTestId('home-checklist-bank-action'));
    await waitFor(() => expect(router.getPathname()).toBe('/seller/bank-account'));
  });

  it('can be dismissed, and Profile brings it back ("Show setup guide")', async () => {
    const router = await newSellerOnHome();
    await fireEvent.press(
      await screen.findByTestId('home-checklist-dismiss', {}, { timeout: 10_000 }),
    );
    await waitFor(() => expect(screen.queryByTestId('home-checklist')).toBeNull());
    expect((await api.getOnboarding()).dismissed).toContain('card:checklist');

    await act(async () => appRouter.push('/profile'));
    await fireEvent.press(
      await screen.findByTestId('profile-setup-guide', {}, { timeout: 10_000 }),
    );
    await waitFor(() => expect(router.getPathname()).toBe('/'));
    expect(await screen.findByTestId('home-checklist', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect((await api.getOnboarding()).dismissed).not.toContain('card:checklist');
  });
});
