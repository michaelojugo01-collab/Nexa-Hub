import { site } from '@nexa/config/site';
import {
  createApiClient,
  isApiError,
  realModules,
  switchedFetch,
  type FetchLike,
  type Bundle,
  type Collection,
  type BundleSummary,
  type HostedEvent,
  type Product,
  type ProductSummary,
  type PublicProfile,
  ReviewPage,
  type SitemapEntry,
  type Store,
} from '@nexa/api-contract';
import { createMockBackend } from '@nexa/mocks';
import { unstable_cache } from 'next/cache';

/**
 * Server-side data for the public pages. One switch: USE_MOCKS=true reads the shared mock
 * backend (@nexa/mocks, the same data as the app); otherwise the real API through the typed
 * client. Every read is cached for `site.revalidateSeconds`, which makes the pages refresh
 * (ISR) at most that often.
 *
 * Results are plain objects ("found", "redirect", "not-found") rather than thrown errors, so
 * they can be cached. Network and server errors are thrown and show the error page.
 */

export const useMocks = (process.env.USE_MOCKS ?? 'true') === 'true';

/**
 * Mock mode only: release-module flags (R1) the pretend server treats as on, e.g.
 * MOCK_FLAGS=payWhatYouWant,bundles. Read on every request. The real server decides flags
 * itself; the pages only show what it returns (no flag logic here).
 */
const mockFlagOn = (flag: string) =>
  (process.env.MOCK_FLAGS ?? '')
    .split(',')
    .map((f) => f.trim())
    .includes(flag);

const realUrl = (process.env.API_URL || site.api.staging).replace(/\/+$/, '');
const real: FetchLike = (url, init) =>
  fetch(url, { ...init, next: { revalidate: site.revalidateSeconds } });
/** Mock mode: the parts named in REAL_MODULES come from the real API (`API_MODULES`). */
const realParts = realModules(process.env.REAL_MODULES);

const fetchForMode = useMocks
  ? switchedFetch({
      modes: () => realParts,
      mock: createMockBackend({ flagOn: mockFlagOn }).fetch(), // fresh in-memory, read-only here
      real,
      realUrl: () => realUrl,
    })
  : real;

const api = createApiClient({
  baseUrl: useMocks ? 'https://mock.nexahub.local' : realUrl,
  fetch: fetchForMode,
});

export type Result<T> =
  { kind: 'found'; data: T } | { kind: 'redirect'; to: string } | { kind: 'not-found' };

/** 404, 410 (unpublished) and "private" all mean "no public page here". */
function missing(error: unknown): { kind: 'not-found' } {
  if (
    isApiError(error) &&
    (error.status === 404 || error.status === 410 || error.code === 'STORE_PRIVATE')
  ) {
    return { kind: 'not-found' };
  }
  throw error;
}

function cached<A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R>) {
  return unstable_cache(fn, ['web', name], {
    revalidate: site.revalidateSeconds,
    tags: [name],
  });
}

export type StorePageData = {
  store: Store;
  products: ProductSummary[];
  /** R1: live bundles; empty while the server has bundles off (it answers 404). */
  bundles: BundleSummary[];
};

async function storeBundles(slug: string): Promise<BundleSummary[]> {
  try {
    return (await api.listStoreBundles(slug)).data;
  } catch (error) {
    if (isApiError(error) && error.status === 404) return [];
    throw error;
  }
}

/** Store page: the store and its first products. Old slugs → redirect to the current one. */
export const getStorePage = cached(
  'store-page',
  async (slug: string): Promise<Result<StorePageData>> => {
    try {
      const store = await api.getStore(slug);
      if (store.visibility !== 'public') return { kind: 'not-found' };
      if (store.redirectTo && store.redirectTo !== slug) {
        return { kind: 'redirect', to: `/${store.redirectTo}` };
      }
      const [page, bundles] = await Promise.all([
        api.listProducts({ storeSlug: store.slug, limit: 24 }),
        storeBundles(store.slug),
      ]);
      return { kind: 'found', data: { store, products: page.data, bundles } };
    } catch (error) {
      return missing(error);
    }
  },
);

/** Product page. A product under an old store slug → redirect to the current one. */
export const getProductPage = cached(
  'product-page',
  async (storeSlug: string, productSlug: string): Promise<Result<Product>> => {
    try {
      const product = await api.getPublicProduct(storeSlug, productSlug);
      if (product.redirectTo && product.redirectTo !== storeSlug) {
        return { kind: 'redirect', to: `/${product.redirectTo}/${product.slug}` };
      }
      return { kind: 'found', data: product };
    } catch (error) {
      return missing(error);
    }
  },
);

/**
 * R11: the server's rating summary and the latest reviews of a product or store; null while
 * reviews are off (the server answers 404). Cached for the same time as the pages.
 */
export const getReviews = cached(
  'reviews',
  async (kind: 'product' | 'store', id: string): Promise<ReviewPage | null> => {
    try {
      return kind === 'product'
        ? await api.listProductReviews(id, { limit: 5 })
        : await api.listStoreReviews(id, { limit: 5 });
    } catch (error) {
      if (isApiError(error) && error.status === 404) return null;
      throw error;
    }
  },
);

/** R1 bundle page: one live bundle (404 while bundles are off or it isn't live). */
export const getBundlePage = cached(
  'bundle-page',
  async (storeSlug: string, bundleSlug: string): Promise<Result<Bundle>> => {
    try {
      return { kind: 'found', data: await api.getPublicBundle(storeSlug, bundleSlug) };
    } catch (error) {
      return missing(error);
    }
  },
);

/** R10 collection page: one live featured collection (404 when off, ended or missing). */
export const getCollectionPage = cached(
  'collection-page',
  async (slug: string): Promise<Result<Collection>> => {
    try {
      return { kind: 'found', data: await api.getCollection(slug) };
    } catch (error) {
      if (isApiError(error) && error.code === 'FEATURE_OFF') return { kind: 'not-found' };
      return missing(error);
    }
  },
);

export const getProfilePage = cached(
  'profile-page',
  async (username: string): Promise<Result<PublicProfile>> => {
    try {
      return { kind: 'found', data: await api.getPublicProfile(username) };
    } catch (error) {
      return missing(error);
    }
  },
);

/** Every public page for sitemap.xml (public stores and live products only). */
export const getSitemapEntries = cached('sitemap', async (): Promise<SitemapEntry[]> => {
  const entries: SitemapEntry[] = [];
  let cursor: string | undefined;
  do {
    const page = await api.listSitemap({ cursor, limit: 1000 });
    entries.push(...page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor && entries.length < 50_000); // one sitemap file holds 50,000 URLs
  return entries;
});

/** R15: an event by its slug (or ID). The server never sends the join link of an online one. */
export const getEventPage = cached(
  'event-page',
  async (slug: string): Promise<Result<HostedEvent>> => {
    try {
      const event = await api.getEvent(slug);
      return event.slug === slug
        ? { kind: 'found', data: event }
        : { kind: 'redirect', to: `/events/${event.slug}` };
    } catch (error) {
      return missing(error);
    }
  },
);

/** A few stores to prerender at build time; everything else renders on first visit. */
export const getFeaturedStoreSlugs = cached('featured-stores', async (): Promise<string[]> => {
  const home = await api.getDiscoverHome();
  // F10: Home is a list of sections; the `stores` section names the stores to prerender.
  return home.sections.flatMap((section) =>
    section.type === 'stores' ? section.items.map((s) => s.slug) : [],
  );
});
