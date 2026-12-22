import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** R3: `broadcast` can be off while `memberships` is on: then there is no trace of it. */
const ADAEZE = '+2348031234567';
const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('broadcast off, memberships on (R3)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('memberships', true);
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('the creator has no Broadcast link and the screen is not there', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships');
    expect(await screen.findByTestId('tiers-hub-posts', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('tiers-hub-broadcast')).toBeNull();
    await act(async () => appRouter.push('/seller/memberships/broadcast'));
    expect(await screen.findByTestId('broadcast-composer-unavailable', {}, T)).toBeTruthy();
  });

  it('a fan has no Creators folder in Messages', async () => {
    await signInAs(CHIDI);
    await openApp('/messages');
    expect(await screen.findByTestId('messages-tab-chats', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('messages-tab-creators')).toBeNull();
  });
});
