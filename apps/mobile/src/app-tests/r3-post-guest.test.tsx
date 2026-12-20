import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { hrefFor } from '@/features/notifications/targets';
import { mockMemberships, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useSignUpPrompt } from '@/features/guest/sign-up-prompt';
import { useAuthStore } from '@/stores/auth-store';
import { useGuestStore } from '@/features/guest/guest-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** R3 Part B: guests, non-members, reports and notification taps on posts. */
const AMAKA = '+2348077770000'; // no membership
const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('posts for guests and non-members (R3)', () => {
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
    useGuestStore.setState({ browsing: false });
  });

  it('a guest: a followers post asks to sign in and comes back to it', async () => {
    useGuestStore.setState({ browsing: true });
    await openApp('/posts/post_fx_ad_2');
    expect(await screen.findByTestId('post-locked-title', {}, T)).toHaveTextContent(
      'Sign in to see this post',
    );
    await fireEvent.press(screen.getByTestId('post-locked-action'));
    expect(useSignUpPrompt.getState().reason).toBe('follow');
  });

  it('a signed-in non-member: Join for a members-only post', async () => {
    await signInAs(AMAKA);
    await openApp('/posts/post_fx_ad_3');
    expect(await screen.findByTestId('post-locked-message', {}, T)).toHaveTextContent(
      /Join Supporter to see this/,
    );
    expect(screen.getByTestId('post-locked-action')).toHaveTextContent('See tiers');
  });

  it('anyone signed in can report a post; it goes to the moderation queue', async () => {
    await signInAs(CHIDI);
    await openApp('/posts/post_fx_ad_1');
    await fireEvent.press(await screen.findByTestId('post-header-report', {}, T));
    await screen.findByTestId('post-report-sheet', {}, T);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('post-report-spam'));
    await waitFor(async () => {
      const reports = await mockMemberships!.content!.allReports();
      expect(reports.some((r) => r.target.id === 'post_fx_ad_1' && r.reason === 'spam')).toBe(true);
    }, T);
  });

  it('notification taps open the membership and the post', () => {
    expect(hrefFor({ type: 'subscription', id: 'sub_1' })).toBe('/memberships/sub_1');
    expect(hrefFor({ type: 'post', id: 'post_1' })).toBe('/posts/post_1');
    expect(hrefFor({ type: 'post' })).toBe('/notifications');
  });
});
