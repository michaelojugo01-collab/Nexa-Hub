import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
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

  it('switches to a brand-new person, who starts at the first onboarding question', async () => {
    await signInAs(CHIDI);
    await openDevSettings();
    await fireEvent.press(screen.getByTestId('dev-onboarding-switch-new'));
    expect(await screen.findByTestId('intent-screen', {}, { timeout: 10_000 })).toBeOnTheScreen();
    const me = useAuthStore.getState().user;
    expect(me?.phone).toMatch(/^\+234809\d{7}$/);
    expect(me?.username).toBeFalsy();
  });
});
