import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { clearHomeCache, readHomeCache } from '@/lib/home-cache';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/**
 * R3 Part B: Home's "From creators you support" (the server's posts, never
 * saved on the phone). With the flag off there is no trace.
 */
const CHIDI = '+2348055550000'; // Standard (payment due) at Adaeze Prints
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('posts on Home (R3)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    clearHomeCache();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('Home shows posts from creators the fan supports', async () => {
    useFlagOverrides.getState().setOverride('memberships', true);
    await signInAs(CHIDI);
    await openApp('/');
    expect(await screen.findByTestId('home-section-from_creators_you_support', {}, T)).toBeTruthy();
  });

  it('flag off: no Home section', async () => {
    await signInAs(CHIDI);
    await openApp('/');
    await screen.findByTestId('home-screen', {}, T);
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), T);
    expect(screen.queryByTestId('home-section-from_creators_you_support')).toBeNull();
  });

  it('posts are never kept in the saved Home copy (members-only text stays on the server)', async () => {
    useFlagOverrides.getState().setOverride('memberships', true);
    await signInAs(CHIDI);
    await openApp('/');
    await screen.findByTestId('home-section-from_creators_you_support', {}, T);
    const saved = readHomeCache(useAuthStore.getState().user!.id);
    expect(saved?.home.sections.some((s) => s.type === 'from_creators_you_support')).toBe(false);
  });
});
