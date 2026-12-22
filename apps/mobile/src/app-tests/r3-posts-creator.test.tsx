import * as DocumentPicker from 'expo-document-picker';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.setTimeout(90_000);

/**
 * R3 Part B, creator: posts list (the server's audience labels), the composer (audience,
 * drip, a file, preview as each audience with the server's locks, publish). The app never
 * works out who can see a post or when it unlocks.
 */
const ADAEZE = '+2348031234567';
const T = { timeout: 10_000 };
const pick = DocumentPicker.getDocumentAsync as jest.Mock;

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

describe('creator posts (R3)', () => {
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

  it('publishing with nothing in it asks for content (no server call)', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/post');
    await fireEvent.press(await screen.findByTestId('post-editor-publish', {}, T));
    expect(await screen.findByTestId('post-editor-form-error', {}, T)).toHaveTextContent(
      /Add a title/,
    );
  });

  it('lists drafts first, with the server’s audience and drip labels', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/posts');
    expect(await screen.findByTestId('posts-drafts', {}, T)).toHaveTextContent(/January plans/);
    expect(screen.getByTestId('post-row-post_fx_ad_7-audience')).toHaveTextContent(
      'All members · unlocks 120 days after joining',
    );
    expect(screen.getByTestId('post-row-post_fx_ad_4-audience')).toHaveTextContent(
      'Standard and above',
    );
  });

  it('deletes a post after a confirm', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/posts');
    await fireEvent.press(await screen.findByTestId('post-row-post_fx_ad_8-delete', {}, T));
    await screen.findByTestId('posts-delete-sheet', {}, T);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('posts-delete-confirm'));
    await elapse(500);
    await waitFor(() => expect(screen.queryByTestId('post-row-post_fx_ad_8')).toBeNull(), T);
  });

  it('writes a members-only drip post with a file, previews it as each audience, publishes', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/post');
    await fireEvent.changeText(
      await screen.findByTestId('post-editor-title-field', {}, T),
      'Masterclass 3: printing borders',
    );
    await fireEvent.changeText(
      screen.getByTestId('post-editor-body-field'),
      'Borders that line up.',
    );
    await fireEvent.press(screen.getByTestId('post-editor-audience-tier'));
    await fireEvent.press(await screen.findByTestId('post-editor-tier-tier_fx_ad_2', {}, T));
    await fireEvent(screen.getByTestId('post-editor-drip'), 'valueChange', true);
    await fireEvent.changeText(screen.getByTestId('post-editor-drip-days-field'), '30');

    pick.mockResolvedValueOnce({
      canceled: false,
      assets: [
        { uri: 'file:///guide.pdf', name: 'guide.pdf', mimeType: 'application/pdf', size: 1000 },
      ],
    });
    await fireEvent.press(screen.getByTestId('post-editor-add-file'));
    await elapse(2000);
    await waitFor(async () => {
      const mine = await api.listMyPosts({ state: 'draft' });
      const draft = mine.data.find((p) => p.attachments.some((a) => a.fileName === 'guide.pdf'));
      expect(draft?.attachments[0]?.status).toBe('ready');
    }, T);

    await fireEvent.press(screen.getByTestId('post-editor-preview'));
    await screen.findByTestId('post-preview', {}, T);
    await elapse(600);
    expect(await screen.findByTestId('post-preview-locked', {}, T)).toHaveTextContent(
      /Join Standard to see this\./,
    );
    await fireEvent.press(screen.getByTestId('post-preview-as-tier_fx_ad_3'));
    expect(await screen.findByTestId('post-preview-locked', {}, T)).toHaveTextContent(
      /Unlocks on .+ \(in 30 days\)\./,
    );
    await fireEvent.press(screen.getByTestId('post-preview-day-30'));
    expect(await screen.findByTestId('post-preview-body', {}, T)).toHaveTextContent(
      /Borders that line up\./,
    );
    await fireEvent.press(screen.getByTestId('post-preview-as-tier_fx_ad_1'));
    expect(await screen.findByTestId('post-preview-locked', {}, T)).toHaveTextContent(
      /Upgrade to Standard to see this\./,
    );
  });

  it('publishes: the post is live and the server labels its audience', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/memberships/post');
    await fireEvent.changeText(
      await screen.findByTestId('post-editor-title-field', {}, T),
      'Thank you, followers',
    );
    await fireEvent.press(screen.getByTestId('post-editor-audience-followers'));
    expect(screen.getByTestId('post-editor-audience-hint')).toHaveTextContent(/your members/);
    await fireEvent.press(screen.getByTestId('post-editor-publish'));
    await waitFor(async () => {
      const published = await api.listMyPosts({ state: 'published' });
      expect(published.data[0]).toMatchObject({
        title: 'Thank you, followers',
        audienceLabel: 'Followers and members',
      });
    }, T);
  });
});
