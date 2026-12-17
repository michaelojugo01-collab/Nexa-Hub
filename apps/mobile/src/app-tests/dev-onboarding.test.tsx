import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { newMockPhone } from '@/features/dev/dev-sign-in';
import { api, mockServer } from '@/lib/api/client';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const CHIDI = '+2348055550000';

async function openDevSettings() {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
  await screen.findByTestId('home-screen', {}, { timeout: 10_000 });
  await act(async () => appRouter.push('/dev/settings'));
  expect(await screen.findByTestId('dev-onboarding-tools')).toBeOnTheScreen();
  return rendered;
}

describe('Dev settings → Onboarding (Phase 5)', () => {
  beforeEach(async () => {
    await resetAppState();
    useAuthStore.setState({ status: 'restoring' });
    await mockServer!.reset();
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('resets this person’s onboarding, then jumps back into a step', async () => {
    await signInAs(CHIDI);
    await openDevSettings();
    expect((await api.getOnboarding()).intent).toBe('buy');

    await fireEvent.press(screen.getByTestId('dev-onboarding-reset'));
    await waitFor(async () => expect((await api.getOnboarding()).intent).toBeNull());
    expect((await api.getOnboarding()).dismissed).toEqual([]);

    await fireEvent.press(screen.getByTestId('dev-onboarding-jump-intent'));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(50);
    });
    expect(await screen.findByTestId('intent-screen', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(useAuthStore.getState().onboarding).toBe(true);
  });
});

describe('newMockPhone', () => {
  it('makes a +234 809 number with seven digits', () => {
    expect(newMockPhone(() => 0.55)).toBe('+2348095555555');
  });
});
