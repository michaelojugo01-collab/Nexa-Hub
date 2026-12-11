import type { CallOptions, SearchQuery } from '@nexa/api-contract';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { useRecentSearches } from '@/features/search/recent-searches';
import { api, mockServer } from '@/lib/api/client';
import { setAnalyticsSender } from '@/lib/analytics';
import { useMockControl } from '@/mocks/mock-control';
import { useReturnTo } from '@/features/stores/return-to';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
let mockOnline = true;
jest.mock('@/lib/use-online', () => ({ useOnline: () => mockOnline }));
jest.setTimeout(30_000);

type Query = Omit<SearchQuery, 'kind'>;

/** Every product search the app sends (the query and its AbortSignal). */
let calls: { query: Query; signal?: AbortSignal }[] = [];
const realSearch = api.searchProducts;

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

async function type(text: string) {
  await fireEvent.changeText(screen.getByTestId('search-input'), text);
}

const events: { event: string; props: Record<string, unknown> }[] = [];

describe('search', () => {
  beforeAll(() => setAnalyticsSender((event, props) => events.push({ event, props })));

  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useRecentSearches.getState().clear();
    useMockControl.setState({ offline: false, rateLimited: false });
    mockOnline = true;
    events.length = 0;
    calls = [];
    jest.spyOn(api, 'searchProducts').mockImplementation((query: Query, call: CallOptions = {}) => {
      calls.push({ query, signal: call.signal });
      return realSearch(query, call);
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {});
  });

  it('opens with recent searches and popular categories, saves searches and clears them', async () => {
    useRecentSearches.getState().add('ankara');
    await open('/search');
    expect(await screen.findByTestId('search-recent')).toBeOnTheScreen();
    expect(screen.getByTestId('search-recent-ankara')).toBeOnTheScreen();
    expect(await screen.findByTestId('search-popular-categories')).toBeOnTheScreen();

    await type('jollof');
    await fireEvent(screen.getByTestId('search-input'), 'submitEditing');
    expect(useRecentSearches.getState().items[0]).toBe('jollof');

    await type('');
    await tick(400);
    await fireEvent.press(await screen.findByTestId('search-recent-clear'));
    expect(useRecentSearches.getState().items).toEqual([]);
    expect(screen.queryByTestId('search-recent')).not.toBeOnTheScreen();
  });

  it('waits about 300 ms after typing, then searches once', async () => {
    await open('/search');
    await type('j');
    await type('jo');
    await type('jollof');
    await tick(200);
    expect(calls).toHaveLength(0);
    await tick(200);
    expect(calls.map((c) => c.query.q)).toEqual(['jollof']);
    expect(await screen.findByText('Party Jollof Masterclass')).toBeOnTheScreen();
    expect(events.some((e) => e.event === 'search_performed' && e.props.query === 'jollof')).toBe(
      true,
    );
  });

  it('cancels a slower old search; results never arrive out of order', async () => {
    jest.restoreAllMocks();
    calls = [];
    jest.spyOn(api, 'searchProducts').mockImplementation((query: Query, call: CallOptions = {}) => {
      calls.push({ query, signal: call.signal });
      // The first query is slow on purpose: its answer would arrive after the second one.
      const wait = query.q === 'party' ? 3000 : 0;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => realSearch(query, call).then(resolve, reject), wait);
        call.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('aborted'));
        });
      });
    });
    await open('/search');
    await type('party');
    await tick(350);
    await type('jollof');
    await tick(350);
    expect(await screen.findByText('Party Jollof Masterclass')).toBeOnTheScreen();
    await tick(3500);
    expect(calls[0]!.query.q).toBe('party');
    expect(calls[0]!.signal?.aborted).toBe(true);
    // Still the newest query's results and count.
    expect(screen.getByTestId('search-input').props.value).toBe('jollof');
    expect(screen.getByText('Party Jollof Masterclass')).toBeOnTheScreen();
  });

  it('sends filters and sort (naira → kobo), shows chips, and removing one updates the results', async () => {
    await open('/search?q=guide');
    expect(await screen.findByTestId('search-products-grid')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('search-products-toolbar-filters'));
    await tick(700);
    await fireEvent.press(screen.getByTestId('filter-sort-price_asc'));
    await fireEvent.changeText(screen.getByTestId('filter-price-max-field'), '2,000');
    await fireEvent.press(screen.getByTestId('filter-apply'));
    await tick(50);

    await waitFor(() =>
      expect(calls.at(-1)!.query).toMatchObject({
        q: 'guide',
        maxPriceKobo: 200_000,
        sort: 'price_asc',
      }),
    );
    expect(await screen.findByTestId('search-products-toolbar-chip-price')).toHaveTextContent(
      /₦2,000/,
    );
    expect(screen.getByTestId('search-products-toolbar-chip-sort')).toHaveTextContent(
      /Price: low to high/,
    );

    const before = calls.length;
    await fireEvent.press(screen.getByTestId('search-products-toolbar-chip-price'));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    expect(calls.at(-1)!.query.maxPriceKobo).toBeUndefined();
    expect(screen.queryByTestId('search-products-toolbar-chip-price')).not.toBeOnTheScreen();
    expect(events.some((e) => e.event === 'filter_applied')).toBe(true);
  });

  it('opens a search from a link, and Back returns to the same results', async () => {
    const router = await open('/search?q=jollof&sort=newest');
    expect(await screen.findByText('Party Jollof Masterclass')).toBeOnTheScreen();
    expect(calls.at(-1)!.query).toMatchObject({ q: 'jollof', sort: 'newest' });
    expect(screen.getByTestId('search-products-toolbar-chip-sort')).toHaveTextContent(/Newest/);

    await fireEvent.press(screen.getByText('Party Jollof Masterclass'));
    await waitFor(() => expect(router.getPathname()).toMatch(/^\/product\//));
    expect(useRecentSearches.getState().items[0]).toBe('jollof');
    await act(async () => appRouter.back());
    await waitFor(() => expect(router.getPathname()).toBe('/search'));
    expect(screen.getByTestId('search-input').props.value).toBe('jollof');
    expect(screen.getByText('Party Jollof Masterclass')).toBeOnTheScreen();
    expect(router.getSearchParams()).toMatchObject({ q: 'jollof', sort: 'newest' });
  });

  it('shows "keep typing" for one letter, and no results with trending for nonsense', async () => {
    await open('/search');
    await type('a');
    await tick(400);
    expect(await screen.findByTestId('search-products-too-short')).toBeOnTheScreen();
    await type('zzqxqzz');
    await tick(400);
    expect(await screen.findByTestId('search-products-empty-state')).toHaveTextContent(
      /No results for “zzqxqzz”/,
    );
    expect(events.some((e) => e.event === 'search_no_results' && e.props.query === 'zzqxqzz')).toBe(
      true,
    );
  });

  it('suggests removing filters when filters hide every result', async () => {
    await open('/search?q=jollof&max=100');
    expect(await screen.findByTestId('search-products-empty-state')).toHaveTextContent(
      /Try removing a filter/,
    );
    await fireEvent.press(screen.getByText('Remove filters'));
    expect(await screen.findByText('Party Jollof Masterclass')).toBeOnTheScreen();
  });

  it('shows the offline state, and recovers when back online', async () => {
    useMockControl.setState({ offline: true });
    mockOnline = false;
    await open('/search?q=jollof');
    await tick(5000); // network errors are retried twice first
    expect(screen.getByTestId('search-products-offline')).toBeOnTheScreen();
    useMockControl.setState({ offline: false });
    mockOnline = true;
    await fireEvent.press(screen.getByTestId('search-products-offline-retry'));
    expect(await screen.findByText('Party Jollof Masterclass')).toBeOnTheScreen();
  });

  it('offline, then Retry while rate limited: retries, then shows the server’s message', async () => {
    useMockControl.setState({ offline: true });
    mockOnline = false;
    await open('/search?q=jollof');
    await tick(5000); // network errors are retried twice first
    expect(screen.getByTestId('search-products-offline')).toBeOnTheScreen();

    useMockControl.setState({ offline: false, rateLimited: true });
    mockOnline = true;
    const before = calls.length;
    await fireEvent.press(screen.getByTestId('search-products-offline-retry'));
    await tick(5000); // 429 is retried twice (1 s, then 2 s)
    expect(calls.length - before).toBe(3);
    expect(screen.getByTestId('search-products-error')).toHaveTextContent(/Too many searches/);

    useMockControl.setState({ rateLimited: false });
    await fireEvent.press(screen.getByTestId('search-products-error-retry'));
    expect(await screen.findByText('Party Jollof Masterclass')).toBeOnTheScreen();
  });

  it('shows the server’s message for a bad filter from a link', async () => {
    await open('/search?q=guide&min=500000&max=100');
    expect(await screen.findByTestId('search-products-error')).toHaveTextContent(
      /The lowest price can’t be more than the highest price/,
    );
    expect(screen.getByTestId('search-products-error-retry')).toBeOnTheScreen();
  });

  it('shows stores with Follow, and asks signed-out visitors to sign up first', async () => {
    await open('/search?q=jollof&kind=stores');
    const row = await screen.findByTestId('search-stores-store-jollofacademy');
    expect(row).toHaveTextContent(/Jollof Academy/);
    await fireEvent.press(screen.getByTestId('search-stores-store-jollofacademy-follow'));
    expect(await screen.findByTestId('sign-up-prompt-create')).toBeOnTheScreen();
    expect(useReturnTo.getState().path).toBe('/store/jollofacademy?follow=1');
  });

  it('never lists private stores', async () => {
    await open('/search?q=lens&kind=stores');
    await tick(50);
    expect(screen.queryByTestId('search-stores-store-lensbyemeka')).not.toBeOnTheScreen();
  });
});
