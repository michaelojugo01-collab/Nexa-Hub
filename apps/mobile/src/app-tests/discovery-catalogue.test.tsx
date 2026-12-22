import type { CallOptions, SearchQuery } from '@nexa/api-contract';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockProducts, mockServer, mockStores } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { setAnalyticsSender } from '@/lib/analytics';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

// A generated catalogue (same seed every run) on top of the fixtures.
jest.mock('@/lib/config', () => ({
  config: { ...require('@/test/mock-config').config, mockCatalogueSize: 1500 },
}));
jest.setTimeout(30_000);

const CHIDI = '+2348055550000';
type Query = Omit<SearchQuery, 'kind'>;
let calls: Query[] = [];
const realSearch = api.searchProducts;
const events: { event: string; props: Record<string, unknown> }[] = [];

async function tick(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function open(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

const titles = () =>
  screen
    .queryAllByTestId(/-grid-item-/)
    .map((el) => String(el.props.accessibilityLabel ?? '').toLowerCase());

describe('discovery over a large catalogue', () => {
  beforeAll(() => setAnalyticsSender((event, props) => events.push({ event, props })));

  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: {} });
    events.length = 0;
    calls = [];
    jest.spyOn(api, 'searchProducts').mockImplementation((query: Query, call: CallOptions = {}) => {
      calls.push(query);
      return realSearch(query, call);
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {});
  });

  it('finds "aso ebi" products when searching "asoebi" (synonyms)', async () => {
    await open('/search?q=asoebi');
    await waitFor(() => expect(titles().length).toBeGreaterThan(0));
    expect(titles().some((t) => /aso[ -]?ebi/.test(t))).toBe(true);
  });

  it('shows "Showing results for" when the server corrected a typo, and can search the original', async () => {
    await open('/search?q=jollof%20recipie');
    expect(await screen.findByTestId('search-corrected')).toHaveTextContent(
      /Showing results for jollof recipe/,
    );
    await fireEvent.press(screen.getByTestId('search-instead'));
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ q: 'jollof recipie', exact: true }));
    expect(await screen.findByTestId('search-products-empty-state')).toBeOnTheScreen();
  });

  it('opens a category with top stores and products; filters keep the category', async () => {
    await open('/category/food');
    await waitFor(() =>
      expect(screen.getByTestId('category-top-bar')).toHaveTextContent(/Food & cooking/),
    );
    expect(await screen.findByTestId('category-stores-rail')).toBeOnTheScreen();
    await waitFor(() => expect(titles().length).toBeGreaterThan(0));
    expect(calls.at(-1)).toMatchObject({ category: 'food' });
    expect(calls.at(-1)!.q).toBeUndefined();

    await fireEvent.press(screen.getByTestId('category-products-toolbar-filters'));
    await tick(700);
    expect(screen.queryByTestId('filter-category-any')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('filter-sort-newest'));
    await fireEvent.press(screen.getByTestId('filter-apply'));
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ category: 'food', sort: 'newest' }));
    expect(await screen.findByTestId('category-products-toolbar-chip-sort')).toBeOnTheScreen();
    expect(screen.queryByTestId('category-products-toolbar-chip-category')).not.toBeOnTheScreen();
  });

  it('says so for an unknown category', async () => {
    await open('/category/no-such-thing');
    expect(await screen.findByTestId('category-not-found')).toBeOnTheScreen();
  });

  it('Discover shows category pills, trending and new; a pill opens the category', async () => {
    await signInAs(CHIDI); // tabs are for signed-in users
    await open('/discover');
    expect(await screen.findByTestId('discover-trending-rail')).toBeOnTheScreen();
    expect(await screen.findByTestId('discover-new-rail')).toBeOnTheScreen();
    expect(screen.queryByTestId('discover-entry-leaderboards')).not.toBeOnTheScreen();
    await fireEvent.press(await screen.findByTestId('discover-categories-fashion'));
    await waitFor(() =>
      expect(screen.getByTestId('category-top-bar')).toHaveTextContent(/Fashion/),
    );
    expect(events).toContainEqual({
      event: 'category_opened',
      props: { category: 'fashion', source: 'discover' },
    });
  });

  it('release modules show on Discover only when their flags are on', async () => {
    useFlagOverrides.getState().setOverride('leaderboards', true);
    await signInAs(CHIDI);
    await open('/discover');
    expect(await screen.findByTestId('discover-entry-leaderboards')).toHaveTextContent(
      /Top creators and trending products/,
    );
    expect(screen.queryByTestId('discover-entry-studentMarketplace')).not.toBeOnTheScreen();
  });

  it('See all trending lists every page without duplicates', async () => {
    await open('/discover/trending');
    const ids = new Set<string>();
    let cursor: string | undefined;
    // The same pages the screen loads (stable cursors), read straight from the client.
    do {
      const page = await api.listTrending({ cursor, limit: 50 });
      for (const p of page.data) {
        expect(ids.has(p.id)).toBe(false);
        ids.add(p.id);
      }
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(ids.size).toBeGreaterThan(50);
    expect(await screen.findByTestId('discover-list-grid')).toBeOnTheScreen();
  });

  it('pages through results with no duplicates while the catalogue changes', async () => {
    await open('/search?q=guide');
    const grid = await screen.findByTestId('search-products-grid');
    for (let i = 0; i < 6; i++) {
      await act(async () => mockProducts!.devChurn({ add: 5, reprice: 10 }));
      await fireEvent(grid, 'onEndReached');
      await tick(50);
    }
    const ids = queryClient
      .getQueriesData<{ pages: { data: { id: string }[] }[] }>({ queryKey: ['search', 'products'] })
      .flatMap(([, d]) => d?.pages.flatMap((p) => p.data.map((x) => x.id)) ?? []);
    expect(ids.length).toBeGreaterThan(60);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('never shows private stores, unlisted, draft or unpublished products in any list', async () => {
    await signInAs(CHIDI);
    await open('/discover');
    await screen.findByTestId('discover-new-rail');
    await act(async () => appRouter.push('/category/fashion' as never));
    await waitFor(() => expect(titles().length).toBeGreaterThan(0));
    await act(async () => appRouter.push('/search?q=pack' as never));
    await tick(50);

    const shown = new Set<string>();
    const collect = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === 'object') {
        const o = value as Record<string, unknown>;
        if (typeof o.id === 'string' && o.id.startsWith('prd_') && 'store' in o) shown.add(o.id);
        Object.values(o).forEach(collect);
      }
    };
    // Every public list F10 loaded (Home, trending, new, category, search). The library is
    // left out: buyers keep what they bought even when it is later unlisted.
    for (const prefix of ['discover', 'search']) {
      for (const [, data] of queryClient.getQueriesData({ queryKey: [prefix] })) collect(data);
    }
    expect(shown.size).toBeGreaterThan(20);
    for (const id of shown) {
      const record = await mockProducts!.record(id);
      const store = await mockStores!.findStoreRecord(record!.storeSlug);
      expect([record!.state, record!.visibility, store!.visibility]).toEqual([
        'live',
        'public',
        'public',
      ]);
    }
  });
});
