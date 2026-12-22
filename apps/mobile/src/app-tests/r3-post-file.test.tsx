import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockMemberships, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/**
 * R3 Part B: a post's file, view only (R3-6). A fresh signed URL on every open; a PDF carries
 * the server's watermark; once grace ends the file is locked like the post.
 */
const CHIDI = '+2348055550000'; // Standard (payment due): Supporter posts are open
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('a post’s file (R3)', () => {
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

  it('opens a PDF with the server’s watermark; after grace ends it is locked', async () => {
    await signInAs(CHIDI);
    await openApp('/posts/post_fx_ad_3/file/att_fx_ad_3_pdf');
    expect(await screen.findByTestId('post-file-pdf', {}, T)).toBeTruthy();
    expect(screen.getByTestId('post-file-watermark')).toBeTruthy();

    await act(async () => {
      await mockMemberships!.devEndGrace('sub_fx_chidi_ad');
    });
    await act(async () => appRouter.back());
    await act(async () => appRouter.push('/posts/post_fx_ad_3/file/att_fx_ad_3_pdf' as never));
    expect(await screen.findByTestId('post-file-locked', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('post-file-pdf')).toBeNull();
  });
});
