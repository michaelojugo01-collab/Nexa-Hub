import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/**
 * R3 Part B: the creator page's Posts tab (the server's teasers and actions) and Home's
 * "From creators you support". With the flag off there is no trace of either.
 */
const CHIDI = '+2348055550000'; // Standard (payment due) at Adaeze Prints
const T = { timeout: 10_000 };

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('posts on the creator page and Home (R3)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('the Posts tab: open posts show their text, higher tiers show the server’s teaser', async () => {
    useFlagOverrides.getState().setOverride('memberships', true);
    await signInAs(CHIDI);
    await openApp('/store/adaezeprints?tab=posts');
    expect(await screen.findByTestId('store-post-post_fx_ad_4', {}, T)).toBeTruthy();
    expect(screen.getByTestId('store-post-post_fx_ad_4-meta')).toHaveTextContent(
      /Standard and above/,
    );
    expect(screen.getByTestId('store-post-post_fx_ad_4-notice')).toHaveTextContent(
      /Payment needed by/,
    );
    expect(screen.getByTestId('store-post-post_fx_ad_5-locked')).toHaveTextContent(
      /Upgrade to VIP to see this/,
    );
    expect(screen.queryByTestId('store-post-post_fx_ad_5-body')).toBeNull();
    // Drafts never show to fans.
    expect(screen.queryByTestId('store-post-post_fx_ad_8')).toBeNull();

    await fireEvent.press(screen.getByTestId('store-post-post_fx_ad_4-open'));
    expect(await screen.findByTestId('post-body', {}, T)).toBeTruthy();
  });

  it('flag off: no Posts tab and no Home section', async () => {
    await signInAs(CHIDI);
    await openApp('/store/adaezeprints?tab=posts');
    expect(await screen.findByTestId('store-tab-products', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('store-tab-posts')).toBeNull();
    expect(screen.queryByTestId('store-post-post_fx_ad_1')).toBeNull();
  });
});
