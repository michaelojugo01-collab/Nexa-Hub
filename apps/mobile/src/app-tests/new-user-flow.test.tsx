import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));

/**
 * The real app: root layout, route guards, screens and the mock backend.
 * New user: Welcome → phone → code → terms → what brings you (buy) → name + username →
 * interests → Home. Email and photo are not in the flow (onboarding D4).
 */
jest.setTimeout(60_000);

describe('new user flow', () => {
  beforeEach(async () => {
    await resetAppState();
    useAuthStore.setState({ status: 'restoring' });
    await mockServer!.reset();
  });

  it('goes from Welcome to a verified account on Home', async () => {
    const router = await renderRouter('./src/app', { initialUrl: '/' });

    await fireEvent.press(await screen.findByTestId('welcome-get-started'));
    await fireEvent.changeText(await screen.findByTestId('phone-input-field'), '0809 111 2222');
    await fireEvent.press(screen.getByTestId('phone-submit'));

    await fireEvent.changeText(await screen.findByTestId('otp-input'), '123456');

    // F13: accept the Terms and Privacy policy (unticked; DRAFT banner while placeholders).
    expect(await screen.findByTestId('accept-terms-screen')).toBeOnTheScreen();
    expect(screen.getByTestId('accept-terms-draft')).toBeOnTheScreen();
    expect(screen.getByTestId('accept-terms-continue')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('accept-terms-tick'));
    await fireEvent.press(screen.getByTestId('accept-terms-continue'));

    expect(await screen.findByTestId('intent-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('intent-student')).not.toBeOnTheScreen(); // flag off
    expect(screen.queryByTestId('intent-referral-link')).not.toBeOnTheScreen(); // flag off
    await fireEvent.press(screen.getByTestId('intent-option-buy'));

    await fireEvent.changeText(
      await screen.findByTestId('display-name-input-field'),
      'Chidi Nwosu',
    );
    await fireEvent.changeText(screen.getByTestId('username-input-field'), 'chidi_n');
    expect(await screen.findByText('✓ Available', {}, { timeout: 3000 })).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('username-submit'));

    await fireEvent.press(await screen.findByTestId('interest-tech'));
    await fireEvent.press(screen.getByTestId('interest-education'));
    await fireEvent.press(screen.getByTestId('interests-submit'));

    expect(await screen.findByTestId('home-screen', {}, { timeout: 3000 })).toBeOnTheScreen();
    expect(router.getPathname()).toBe('/');

    const { user, status } = useAuthStore.getState();
    expect(status).toBe('signedIn');
    expect(user).toMatchObject({
      phone: '+2348091112222',
      username: 'chidi_n',
      displayName: 'Chidi Nwosu',
      interests: ['tech', 'education'],
      roles: ['buyer'],
    });

    // The inline welcome card (not a pop-up): three things to try, none done yet.
    expect(await screen.findByTestId('home-welcome')).toBeOnTheScreen();
    for (const id of ['search', 'follow_store', 'open_product']) {
      expect(screen.getByTestId(`home-welcome-${id}`)).toBeOnTheScreen();
    }

    // Profile shows the new name straight away (it used to show the sign-in copy: "Your name").
    await act(async () => appRouter.push('/profile'));
    expect(await screen.findByTestId('profile-name')).toHaveTextContent('Chidi Nwosu');
    expect(screen.getByTestId('profile-intent')).toHaveTextContent(/Buying/);

    // Hiding the card is remembered by the server.
    await act(async () => appRouter.push('/'));
    await fireEvent.press(await screen.findByTestId('home-welcome-dismiss'));
    expect(screen.queryByTestId('home-welcome')).not.toBeOnTheScreen();
    await waitFor(async () => expect((await api.getOnboarding()).welcome.show).toBe(false));
    await act(async () => {});
  });
});
