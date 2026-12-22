import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { api, mockDiscovery, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { setAnalyticsSender } from '@/lib/analytics';
import { readFeedCache, writeFeedCache, clearFeedCache } from '@/lib/feed-cache';
import { useFlagOverrides } from '@/lib/flags';
import { clearHomeCache } from '@/lib/home-cache';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useHiddenFeedItems } from '@/features/feed/use-feed-feedback';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };
const events: { event: string; props: Record<string, unknown> }[] = [];

async function tick(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function openHome() {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.replace('/'));
}

const feedItems = () => screen.queryAllByTestId(/^feed-item-[^-]+(_[^-]+)*$/);

describe('For You on Home (R10)', () => {
  beforeAll(() => setAnalyticsSender((event, props) => events.push({ event, props })));

  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    clearHomeCache();
    clearFeedCache();
    useHiddenFeedItems.setState({ hidden: {} });
    useToastStore.setState({ current: null, queue: [] });
    useFlagOverrides.setState({ overrides: {} });
    events.length = 0;
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('flag off: Home is the F10 Home, with no feed and no feed request', async () => {
    const spy = jest.spyOn(api, 'getFeed');
    await signInAs(CHIDI);
    await openHome();
    expect(await screen.findByTestId('home-list', {}, T)).toBeOnTheScreen();
    await tick(300);
    expect(screen.queryByTestId('feed-heading')).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('flag on: the server’s cards in its order, with its reason lines and Featured labels', async () => {
    useFlagOverrides.getState().setOverride('forYouFeed', true);
    await signInAs(CHIDI);
    const page = await api.getFeed();
    await openHome();
    // Personalisation is off by default (F13): "Popular and new".
    expect(await screen.findByTestId('feed-heading', {}, T)).toHaveTextContent(/Popular and new/);
    await waitFor(() => expect(feedItems().length).toBeGreaterThan(3));
    const shownIds = feedItems().map((el) => String(el.props.testID).replace('feed-item-', ''));
    const serverIds = page.data
      .filter((i) => ['product', 'store', 'collection'].includes(i.kind))
      .map((i) => i.id);
    expect(shownIds).toEqual(serverIds.slice(0, shownIds.length));
    for (const item of page.data.slice(0, shownIds.length)) {
      expect(screen.getByTestId(`feed-item-${item.id}-reason`)).toHaveTextContent(item.reason.text);
      if (item.featured) {
        expect(screen.getByTestId(`feed-item-${item.id}-featured`)).toHaveProp(
          'accessibilityLabel',
          item.featured.label,
        );
      }
    }
    // Impressions and clicks: ids, kinds, positions and the reason code only.
    const first = page.data[0]!;
    await fireEvent.press(screen.getByTestId(`feed-item-${first.id}-open`));
    const click = events.find((e) => e.event === 'feed_click')!;
    expect(Object.keys(click.props).sort()).toEqual(
      ['featured', 'itemId', 'kind', 'position', 'productId', 'reason', 'storeId'].sort(),
    );
    expect(click.props).toMatchObject({ itemId: first.id, position: 0, reason: first.reason.code });
  });

  it('Not interested hides the card at once; tapping the toast undoes it', async () => {
    useFlagOverrides.getState().setOverride('forYouFeed', true);
    await signInAs(CHIDI);
    await openHome();
    await waitFor(() => expect(feedItems().length).toBeGreaterThan(3), T);
    const page = await api.getFeed();
    const target = page.data.find((i) => !i.featured && i.actions.includes('not_interested'))!;
    await fireEvent.press(screen.getByTestId(`feed-item-${target.id}-more`));
    await tick(700);
    const sheet = screen.getByTestId('feed-sheet');
    expect(within(sheet).getByTestId('feed-sheet-fewer_from_seller')).toBeOnTheScreen();
    await fireEvent.press(within(sheet).getByTestId('feed-sheet-not_interested'));
    await waitFor(() => expect(screen.queryByTestId(`feed-item-${target.id}`)).toBeNull(), T);
    const toast = useToastStore.getState().current!;
    expect(toast.message).toMatch(/won’t see this again\. Tap to undo\./);
    await act(async () => toast.onPress!());
    await waitFor(() => expect(useHiddenFeedItems.getState().hidden[target.id]).toBeUndefined(), T);
    expect(screen.getByTestId(`feed-item-${target.id}`)).toBeOnTheScreen();
  });

  it('featured cards offer only "Why am I seeing this?" with the server’s reason', async () => {
    useFlagOverrides.getState().setOverride('forYouFeed', true);
    await signInAs(CHIDI);
    const page = await api.getFeed();
    const featured = page.data.find((i) => i.featured);
    expect(featured).toBeDefined();
    expect(featured!.actions).toEqual([]);
    await openHome();
    await fireEvent.press(await screen.findByTestId(`feed-item-${featured!.id}-more`, {}, T));
    await tick(700);
    expect(screen.queryByTestId('feed-sheet-not_interested')).toBeNull();
    await fireEvent.press(screen.getByTestId('feed-sheet-why'));
    expect(screen.getByTestId('feed-sheet-reason')).toHaveTextContent(featured!.reason.text);
  });

  it('shows the saved first page at once, then the server’s answer', async () => {
    useFlagOverrides.getState().setOverride('forYouFeed', true);
    await signInAs(CHIDI);
    const userId = useAuthStore.getState().user!.id;
    const page = await api.getFeed();
    const saved = { ...page, data: page.data.slice(0, 2), nextCursor: null };
    writeFeedCache(userId, saved, Date.now() - 60_000);
    const spy = jest.spyOn(api, 'getFeed');
    await openHome();
    expect(await screen.findByTestId(`feed-item-${saved.data[0]!.id}`, {}, T)).toBeOnTheScreen();
    await waitFor(() => expect(spy).toHaveBeenCalled(), T);
    await waitFor(() => expect(feedItems().length).toBeGreaterThan(2), T);
    expect(readFeedCache(userId)!.page.data.length).toBe(page.data.length);
    spy.mockRestore();
  });

  it('when the feed is unavailable, Home keeps its sections and says so quietly', async () => {
    useFlagOverrides.getState().setOverride('forYouFeed', true);
    mockDiscovery!.feedMode = 'unavailable';
    await signInAs(CHIDI);
    await openHome();
    expect(await screen.findByTestId('feed-note', {}, T)).toBeOnTheScreen();
    // The note promises what's trending, so the list has to be there.
    expect(await screen.findByTestId('feed-unavailable-trending', {}, T)).toBeOnTheScreen();
    expect(screen.getByTestId('home-list')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-error')).toBeNull();
    mockDiscovery!.feedMode = 'normal';
  });

  it('when the server falls back to trending, its note shows above the cards', async () => {
    useFlagOverrides.getState().setOverride('forYouFeed', true);
    mockDiscovery!.feedMode = 'fallback';
    await signInAs(CHIDI);
    const page = await api.getFeed();
    expect(page.fallback).toBe('trending');
    await openHome();
    expect(await screen.findByTestId('feed-note', {}, T)).toHaveTextContent(page.note!);
    await waitFor(() => expect(feedItems().length).toBeGreaterThan(0), T);
    mockDiscovery!.feedMode = 'normal';
  });
});
