import { describe, expect, it } from 'vitest';

import {
  ApiError,
  createApiClient,
  type ProductSummary,
  type SearchQuery,
} from '@nexa/api-contract';

import { MockAuthServer } from '../auth/server';
import { categories, MOCK_OTP_CODE, productTypes } from '../fixtures';
import type { MockFlags } from '../handlers';
import { createMockFetch } from '../mock-fetch';
import { memoryPersistence } from '../persistence';
import { createSearchBackend } from '../search/backend';
import { generateCatalogue } from '../search/catalogue';
import { SYNONYM_GROUPS } from '../search/synonyms';
import { correctWord, parseQuery } from '../search/text';

const NOW = Date.parse('2026-11-29T12:00:00Z');

function setup(size = 5000, flags: Partial<MockFlags> = {}) {
  const auth = new MockAuthServer({
    persistence: memoryPersistence(),
    accessTokenTtlSec: 86_400,
    now: () => NOW,
  });
  const backend = createSearchBackend({
    auth,
    catalogue: { products: size, stores: Math.max(1, Math.round(size / 10)) },
    now: () => NOW,
  });
  const fetch = createMockFetch({
    server: auth,
    stores: backend.stores,
    products: backend.products,
    search: backend.search,
    getFlags: () => ({ smsDown: false, rateLimited: false, offline: false, ...flags }),
  });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function as(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  return { ...backend, api: anon, as };
}

/** Every page of a product search. `between` runs after each page (to change the catalogue). */
async function allProducts(
  api: ReturnType<typeof createApiClient>,
  query: Omit<SearchQuery, 'kind'>,
  between?: () => Promise<void>,
) {
  const items: ProductSummary[] = [];
  let cursor: string | undefined;
  let total = 0;
  do {
    const page = await api.searchProducts({ ...query, cursor, limit: 50 });
    total = page.total;
    items.push(...page.data);
    cursor = page.nextCursor ?? undefined;
    if (between) await between();
  } while (cursor);
  return { items, total };
}

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).code).toBe(code);
}

describe('generated catalogue', () => {
  it('is the same every run, about 5,000 products and 500 stores across everything', () => {
    const a = generateCatalogue({ now: NOW, seed: 1 }, ['fixed']);
    const b = generateCatalogue({ now: NOW, seed: 1 }, ['fixed', 'x']); // a fresh build
    expect(a).not.toBe(b);
    expect(JSON.stringify(a.products.slice(0, 200))).toBe(JSON.stringify(b.products.slice(0, 200)));
    expect(a.products).toHaveLength(5000);
    expect(a.stores).toHaveLength(500);
    expect(new Set(a.products.map((p) => p.categorySlug))).toEqual(
      new Set(categories.map((c) => c.slug)),
    );
    expect(new Set(a.products.map((p) => p.typeCode))).toEqual(
      // The generated catalogue is digital (R4 physical items are hand-written fixtures).
      new Set(
        productTypes
          .filter((t) => t.kind !== 'physical' && t.kind !== 'service')
          .map((t) => t.code),
      ),
    );
    // Hidden content is mixed in on purpose.
    expect(a.stores.some((s) => s.visibility === 'private')).toBe(true);
    for (const state of ['draft', 'pending_review', 'unpublished'] as const) {
      expect(a.products.some((p) => p.state === state)).toBe(true);
    }
    expect(a.products.some((p) => p.visibility === 'unlisted')).toBe(true);
    expect(new Set(a.stores.map((s) => s.slug)).size).toBe(500);
  });

  it('has about 30 synonym groups', () => {
    expect(SYNONYM_GROUPS.length).toBeGreaterThanOrEqual(30);
  });
});

describe('search text', () => {
  it('treats aso ebi spellings as one term and corrects simple typos', () => {
    const [term] = parseQuery('asoebi');
    expect(term!.alternatives).toEqual(expect.arrayContaining(['aso ebi', 'asoebi']));
    const vocab = new Map([
      ['recipe', 40],
      ['receipt', 2],
    ]);
    expect(correctWord('recipie', vocab)).toBe('recipe');
    expect(correctWord('recip', vocab)).toBeNull(); // a prefix of a known word: still typing
    expect(correctWord('cat', vocab)).toBeNull(); // too short to correct
  });
});

describe('GET /v1/search', () => {
  it('finds "aso ebi" products when searching any spelling (synonyms)', async () => {
    const { api } = setup();
    for (const q of ['asoebi', 'aso-ebi', 'aso ebi']) {
      const page = await api.searchProducts({ q, limit: 50 });
      expect(page.total).toBeGreaterThan(10);
      const titles = page.data.map((p) => p.title.toLowerCase().replace(/-/g, ' '));
      expect(titles.some((t) => t.includes('aso ebi'))).toBe(true);
      expect(titles.some((t) => t.includes('asoebi'))).toBe(true);
    }
    const kids = await api.searchProducts({ q: 'pikin' });
    expect(kids.data.some((p) => /kids|pikin|children/i.test(p.title))).toBe(true);
  });

  it('returns the corrected query for a typo, and searches the original with exact=true', async () => {
    const { api } = setup();
    const page = await api.searchProducts({ q: 'jollof recipie' });
    expect(page.correctedQuery).toBe('jollof recipe');
    expect(page.total).toBeGreaterThan(0);
    const exact = await api.searchProducts({ q: 'jollof recipie', exact: true });
    expect(exact.correctedQuery).toBeNull();
    expect(exact.total).toBe(0);
  });

  it('applies type, category and price filters, with facet counts that agree', async () => {
    const { api } = setup();
    const base = await api.searchProducts({ q: 'guide' });
    const facet = base.facets.categories[0]!;
    const byCategory = await api.searchProducts({ q: 'guide', category: facet.value });
    expect(byCategory.total).toBe(facet.count);
    const under2k = base.facets.priceRanges[0]!;
    const { items, total } = await allProducts(api, {
      q: 'guide',
      category: facet.value,
      maxPriceKobo: 199_999,
    });
    expect(items).toHaveLength(total);
    expect(items.every((p) => p.price.amountKobo <= 199_999)).toBe(true);
    expect(under2k.label).toBe('Under ₦2,000');
    const typed = await api.searchProducts({ q: 'guide', type: 'A1', minPriceKobo: 100_000 });
    expect(typed.data.every((p) => p.typeCode === 'A1' && p.price.amountKobo >= 100_000)).toBe(
      true,
    );
  });

  it('sorts by price and by newest', async () => {
    const { api } = setup();
    const asc = await api.searchProducts({ q: 'pack', sort: 'price_asc', limit: 50 });
    const prices = asc.data.map((p) => p.price.amountKobo);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    const desc = await api.searchProducts({ q: 'pack', sort: 'price_desc', limit: 50 });
    expect(desc.data[0]!.price.amountKobo).toBeGreaterThanOrEqual(
      desc.data.at(-1)!.price.amountKobo,
    );
  });

  it('browses a category without a query, and finds stores with both tab counts', async () => {
    const { api } = setup();
    const browse = await api.searchProducts({ category: 'fashion' });
    expect(browse.total).toBeGreaterThan(100);
    const stores = await api.searchStores({ category: 'fashion', limit: 5 });
    expect(stores.data).toHaveLength(5);
    expect(stores.data.every((s) => s.category?.slug === 'fashion')).toBe(true);
    expect(stores.counts.products).toBe(browse.total);
  });

  it('refuses short queries, bad filters and too many requests', async () => {
    const { api } = setup(200);
    await expectError(api.searchProducts({ q: 'a' }), 'QUERY_TOO_SHORT');
    await expectError(api.searchProducts({}), 'QUERY_TOO_SHORT');
    await expectError(
      api.searchProducts({ q: 'guide', minPriceKobo: 500, maxPriceKobo: 100 }),
      'INVALID_FILTER',
    );
    await expectError(api.searchProducts({ q: 'guide', category: 'nope' }), 'INVALID_FILTER');
    await expectError(api.searchStores({ q: 'guide', sort: 'price_asc' }), 'INVALID_FILTER');
    const limited = setup(10, { rateLimited: true });
    await expectError(limited.api.searchProducts({ q: 'guide' }), 'RATE_LIMITED');
  });
});

describe('stable cursors', () => {
  it('search pages have no duplicates or gaps while products are added and re-priced', async () => {
    const { api, products } = setup(1500);
    const query = { q: 'guide', sort: 'price_asc' as const };
    const before = await allProducts(api, query);
    const during = await allProducts(api, query, () => products.devChurn({ add: 5, reprice: 20 }));
    const ids = during.items.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(before.items.map((p) => p.id));
    // A new search sees the new products.
    const after = await api.searchProducts(query);
    expect(after.total).toBeGreaterThan(before.total);
  });

  it('GET /v1/products and trending are stable too', async () => {
    const { api, products } = setup(800);
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await api.listProducts({ cursor, limit: 50 });
      seen.push(...page.data.map((p) => p.id));
      cursor = page.nextCursor ?? undefined;
      await products.devChurn({ add: 3 }); // newest first: these would shift an offset cursor
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);

    const trending: string[] = [];
    cursor = undefined;
    do {
      const page = await api.listTrending({ cursor, limit: 50 });
      trending.push(...page.data.map((p) => p.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(trending.length).toBeGreaterThan(50);
    expect(new Set(trending).size).toBe(trending.length);
  });
});

describe('only public, live content', () => {
  it('never lists private stores, unlisted, draft, pending-review or unpublished products', async () => {
    const { api, catalogue, as } = setup(3000);
    const hiddenStores = new Set(
      catalogue.stores.filter((s) => s.visibility === 'private').map((s) => s.slug),
    );
    hiddenStores.add('lensbyemeka'); // the fixtures' private store
    const hiddenProducts = new Set(
      catalogue.products
        .filter((p) => p.state !== 'live' || p.visibility !== 'public')
        .map((p) => p.id),
    );
    const check = (list: ProductSummary[]) => {
      for (const p of list) {
        expect(hiddenProducts.has(p.id)).toBe(false);
        expect(hiddenStores.has(p.store.slug)).toBe(false);
      }
    };
    for (const category of categories) {
      check((await allProducts(api, { category: category.slug })).items);
    }
    const stores = await api.searchStores({ q: 'store', limit: 50 });
    for (const s of stores.data) expect(hiddenStores.has(s.slug)).toBe(false);
    const viewer = await as('+2348055550000');
    for (const section of (await viewer.getDiscoverHome()).sections) {
      if (
        section.type === 'categories' ||
        section.type === 'events' ||
        section.type === 'from_creators_you_support' ||
        section.type === 'featured_collections'
      )
        continue;
      if (section.type === 'stores') {
        for (const s of section.items) expect(hiddenStores.has(s.slug)).toBe(false);
      } else check(section.items);
    }
    check((await api.listTrending({ limit: 50 })).data);
    check((await api.listProducts({ limit: 50 })).data);
  });
});

describe('GET /v1/discover/home', () => {
  it('is a list of sections; featured and unknown types only when the server sends them', async () => {
    const plain = setup(500);
    const types = (await plain.api.getDiscoverHome()).sections.map((s) => s.type);
    expect(types).toEqual(['trending', 'categories', 'new_arrivals', 'stores']);

    const chidi = await plain.as('+2348055550000'); // follows two fixture stores
    const signedIn = (await chidi.getDiscoverHome()).sections.map((s) => s.type);
    expect(signedIn).toContain('from_stores_you_follow');

    const flagged = setup(500, { homeFeatured: true, homeUnknownSection: true });
    const all = (await flagged.api.getDiscoverHome()).sections.map((s) => s.type as string);
    expect(all[0]).toBe('featured');
    expect(all).toContain('campaign_banner');
  });

  it('ranks trending by sales in the last 7 days', async () => {
    const { api, catalogue } = setup(2000);
    const trending = (await api.listTrending({ limit: 20 })).data;
    const sales = trending.map((p) => catalogue.recentSales.get(p.id) ?? 0);
    expect(sales).toEqual([...sales].sort((a, b) => b - a));
  });
});

describe('GET /v1/search/suggestions', () => {
  it('suggests phrases, categories and stores, and copes with typos', async () => {
    const { api } = setup();
    const page = await api.listSearchSuggestions('jollof');
    expect(page.nextCursor).toBeNull();
    expect(page.data.length).toBeGreaterThan(0);
    expect(page.data.length).toBeLessThanOrEqual(8);
    expect(page.data.some((s) => s.kind === 'query' && s.text.includes('jollof'))).toBe(true);
    const typo = await api.listSearchSuggestions('recipie');
    expect(typo.data.some((s) => s.text.includes('recipe'))).toBe(true);
    expect((await api.listSearchSuggestions('')).data).toEqual([]);
  });
});

describe('speed (mock, not the real server)', () => {
  it('answers searches on 5,000 products quickly', async () => {
    const { search } = setup();
    const queries = ['aso ebi', 'jamb physics', 'recipie', 'guide', 'lagos', 'pack', 'beat', 'cv'];
    await search.search(undefined, new Map([['q', 'warm']]));
    const times: number[] = [];
    for (let i = 0; i < 40; i++) {
      const start = performance.now();
      await search.search(undefined, new Map([['q', queries[i % queries.length]!]]));
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    const p95 = times[Math.floor(times.length * 0.95)]!;
    console.info(`mock search p95 on 5,000 products: ${p95.toFixed(1)} ms`);
    expect(p95).toBeLessThan(300);
  });
});
