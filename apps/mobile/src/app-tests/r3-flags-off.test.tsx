import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** R3: with `memberships` and `broadcast` both off there is no trace of Part B anywhere. */
const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('R3 Part B with both flags off', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('deep links to a post, a file and a channel land on the gate', async () => {
    await signInAs(CHIDI);
    await openApp('/posts/post_fx_ad_1');
    expect(await screen.findByTestId('post-gate-unavailable', {}, T)).toBeTruthy();
    await act(async () => appRouter.push('/posts/post_fx_ad_3/file/att_fx_ad_3_pdf'));
    expect(await screen.findByTestId('post-file-unavailable', {}, T)).toBeTruthy();
    await act(async () => appRouter.push('/channels/adaezeprints'));
    expect(await screen.findByTestId('channel-unavailable', {}, T)).toBeTruthy();
  });

  it('Messages has no Creators folder and no broadcast card', async () => {
    await signInAs(CHIDI);
    await openApp('/messages');
    expect(await screen.findByTestId('messages-tab-chats', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('messages-tab-creators')).toBeNull();
    expect(screen.queryByTestId('announcement-ann-broadcast')).toBeNull();
  });
});
