import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const KEMI = '+2348098880000';

describe('tracking links with vendorAnalytics off (R6)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('says the screen isn’t available', async () => {
    await signInAs(KEMI);
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    await act(async () => appRouter.push('/seller/links'));
    expect(
      await screen.findByTestId('tracking-links-unavailable', {}, { timeout: 10_000 }),
    ).toBeOnTheScreen();
  });
});
