import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockMemberships, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/**
 * R3 Part B, a post as each viewer sees it. Asked from the server on every open: the lock,
 * its words, its action and any unlock date are the server's. After access ends nothing from
 * an earlier open is shown.
 */
const CHIDI = '+2348055550000'; // Standard, payment due (grace), joined ~93 days ago
const TUNDE = '+2348066660000'; // VIP, cancelled but still active, joined ~18 days ago
const NGOZI = '+2348044440000'; // Supporter, lapsed
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function go(url: string) {
  await act(async () => appRouter.push(url as never));
}

describe('a post, for each viewer (R3)', () => {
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

  it('a member in grace reads it, with the server’s Pay now line; then grace ends and it locks', async () => {
    await signInAs(CHIDI);
    await openApp('/posts/post_fx_ad_4');
    expect(await screen.findByTestId('post-body', {}, T)).toHaveTextContent(/.+/);
    expect(screen.getByTestId('post-notice')).toHaveTextContent(/Payment needed by/);
    expect(screen.getByTestId('post-notice-action')).toHaveTextContent('Pay now');
    expect(screen.getByTestId('post-files')).toBeTruthy();

    // Grace ends on the server. Opening the post again shows the lock, not the old text.
    await act(async () => {
      await mockMemberships!.devEndGrace('sub_fx_chidi_ad');
    });
    await act(async () => appRouter.back());
    await go('/posts/post_fx_ad_4');
    expect(await screen.findByTestId('post-locked-title', {}, T)).toHaveTextContent(
      'Your membership has ended',
    );
    expect(screen.getByTestId('post-locked-action')).toHaveTextContent('Re-join');
    expect(screen.queryByTestId('post-body')).toBeNull();
  });

  it('a lower tier sees the server’s Upgrade line; the action opens the creator’s tiers', async () => {
    await signInAs(CHIDI);
    await openApp('/posts/post_fx_ad_5');
    expect(await screen.findByTestId('post-locked-message', {}, T)).toHaveTextContent(
      /Upgrade to VIP to see this/,
    );
    await fireEvent.press(screen.getByTestId('post-locked-action'));
    expect(await screen.findByTestId('store-memberships', {}, T)).toBeTruthy();
  });

  it('drip: locked until the server’s date, which is later for someone who joined later', async () => {
    await signInAs(CHIDI);
    await openApp('/posts/post_fx_ad_6');
    expect(await screen.findByTestId('post-body', {}, T)).toBeTruthy(); // 30 days: open for Chidi
    await go('/posts/post_fx_ad_7');
    const chidiLine = await screen.findByTestId('post-locked-message', {}, T);
    expect(screen.getByTestId('post-locked-title')).toHaveTextContent('Not unlocked yet');
    expect(chidiLine).toHaveTextContent(/Unlocks on .+ \(in \d+ days\)/);
    expect(screen.queryByTestId('post-locked-action')).toBeNull();
    expect(screen.getByTestId('post-locked-store')).toBeTruthy();
  });

  it('drip for a newer member: the same post unlocks later', async () => {
    await signInAs(TUNDE);
    await openApp('/posts/post_fx_ad_6');
    expect(await screen.findByTestId('post-locked-message', {}, T)).toHaveTextContent(
      /Unlocks on .+ \(in \d+ days\)/,
    );
  });

  it('a lapsed member sees Re-join', async () => {
    await signInAs(NGOZI);
    await openApp('/posts/post_fx_ad_3');
    expect(await screen.findByTestId('post-locked-title', {}, T)).toHaveTextContent(
      'Your membership has ended',
    );
    expect(screen.getByTestId('post-locked-action')).toHaveTextContent('Re-join');
  });
});
