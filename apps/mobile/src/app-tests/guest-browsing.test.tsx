import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useGuestStore } from '@/features/guest/guest-store';
import { useReturnTo } from '@/features/stores/return-to';
import { mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

const CHIDI = '+2348055550000';
const PRODUCT = '/product/amakaskincare/shea-butter-skincare-guide';

async function start() {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  return rendered;
}

describe('guest browsing (onboarding D1)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useReturnTo.setState({ path: null });
    useGuestStore.setState({ browsing: false });
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('opens Home from Welcome with "Look around first", with a Sign in button instead of the bell', async () => {
    await start();
    await fireEvent.press(await screen.findByTestId('welcome-look-around'));
    expect(
      await screen.findByTestId('home-guest-sign-in', {}, { timeout: 10_000 }),
    ).toBeOnTheScreen();
    expect(useGuestStore.getState().browsing).toBe(true);
  });

  it('shows a sign-up gate on tabs that need an account', async () => {
    useGuestStore.setState({ browsing: true });
    await start();
    await act(async () => appRouter.push('/messages'));
    expect(await screen.findByTestId('guest-messages-empty')).toBeOnTheScreen();
    await act(async () => appRouter.push('/profile'));
    expect(await screen.findByTestId('guest-profile-empty')).toBeOnTheScreen();
  });

  it('Leaderboard privacy asks a guest for an account, not “Something went wrong”', async () => {
    useFlagOverrides.setState({ overrides: { earnerLeaderboards: true } });
    await renderRouter('./src/app', { initialUrl: '/leaderboards/privacy' });
    expect(await screen.findByTestId('lb-privacy-guest')).toBeOnTheScreen();
    useFlagOverrides.setState({ overrides: {} });
  });

  it('asks for an account on Buy, then brings the buyer back to the product with the buy sheet open', async () => {
    useGuestStore.setState({ browsing: true });
    const router = await start();
    await act(async () => appRouter.push(PRODUCT as never));
    await fireEvent.press(await screen.findByTestId('product-view-buy', {}, { timeout: 10_000 }));
    expect(await screen.findByTestId('sign-up-prompt-create')).toBeOnTheScreen();
    expect(router.getPathname()).toBe(PRODUCT);
    expect(useReturnTo.getState().path).toBe(`${PRODUCT}?buy=1`);

    await act(async () => {
      await signInAs(CHIDI);
    });
    await waitFor(() => expect(router.getPathname()).toBe(PRODUCT));
    expect(await screen.findByTestId('buy-sheet-pay', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(useReturnTo.getState().path).toBeNull();
    expect(useGuestStore.getState().browsing).toBe(false);
  });
});
