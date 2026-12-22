import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockEarnings, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { clearHomeCache } from '@/lib/home-cache';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => ({
  config: { ...require('@/test/mock-config').config, mockCatalogueSize: 200 },
}));
jest.setTimeout(60_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

async function open(url: string) {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
}

describe('Featured collections (R10) and flags', () => {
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

  it('Discover rail opens a collection page with the server’s note, dates and items', async () => {
    useFlagOverrides.getState().setOverride('featuredCollections', true);
    await signInAs(CHIDI);
    const list = await api.listCollections();
    const first = list.data[0]!;
    const detail = await api.getCollection(first.slug);
    await open('/discover');
    await fireEvent.press(
      await screen.findByTestId(`discover-collections-rail-item-${first.slug}`, {}, T),
    );
    expect(await screen.findByTestId('collection-header', {}, T)).toHaveTextContent(
      new RegExp(detail.scheduleLabel),
    );
    if (detail.curatorNote) {
      expect(screen.getByTestId('collection-note')).toHaveTextContent(detail.curatorNote, {
        exact: false,
      });
    }
    expect(screen.getByTestId('collection-share')).toBeOnTheScreen();
    // Leaderboards and For You stay hidden: each flag shows only its own part.
    expect(screen.queryByTestId('discover-entry-leaderboards')).toBeNull();
  });

  it('an ended collection shows the server’s message', async () => {
    useFlagOverrides.getState().setOverride('featuredCollections', true);
    await signInAs(CHIDI);
    await open('/collections/sallah-specials');
    expect(await screen.findByTestId('collection-ended', {}, T)).toHaveTextContent(
      /This collection has ended/,
    );
  });

  it('a collection ends on time (Advance time) and leaves Discover', async () => {
    useFlagOverrides.getState().setOverride('featuredCollections', true);
    await signInAs(CHIDI);
    const before = (await api.listCollections()).data.map((c) => c.slug);
    expect(before).toContain('december-gifting');
    await mockEarnings!.advanceDays(11);
    const after = (await api.listCollections()).data.map((c) => c.slug);
    expect(after).not.toContain('december-gifting');
  });

  it('all R10 flags off: Discover and Home look like F10', async () => {
    await signInAs(CHIDI);
    await open('/discover');
    expect(await screen.findByTestId('discover-trending-rail', {}, T)).toBeOnTheScreen();
    expect(screen.queryByTestId('discover-collections')).toBeNull();
    expect(screen.queryByTestId('discover-entry-leaderboards')).toBeNull();
    await act(async () => appRouter.replace('/'));
    expect(await screen.findByTestId('home-list', {}, T)).toBeOnTheScreen();
    expect(screen.queryByTestId('home-collections')).toBeNull();
    expect(screen.queryByTestId('feed-heading')).toBeNull();
  });
});
