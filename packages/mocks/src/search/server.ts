import type {
  Category,
  DiscoverHome,
  HomeCollectionSection,
  HomeEventSection,
  HomePostSection,
  HomeSection,
  ProductPage,
  ProductSearchPage,
  ProductSummary,
  SearchFacets,
  SearchPriceRange,
  SearchSort,
  SearchSuggestion,
  SearchSuggestionPage,
  StoreResult,
  StoreSearchPage,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockEarningsServer } from '../earnings/server';
import {
  CAMPUS_SERVICE_CATEGORIES,
  CAMPUS_SERVICES_CATEGORY,
  CAMPUS_SERVICES_GROUP,
} from '../campus/data';
import type { MockCampusServer } from '../campus/server';
import { CAMPUS_FIXTURE_STORES } from '../fixtures/campus';
import { categories } from '../fixtures/categories';
import { findProductType, productTypes } from '../fixtures/product-types';
import type { ProductRecord } from '../fixtures/products';
import type { StoreRecord } from '../fixtures/stores';
import type { MockOrderServer } from '../orders/server';
import { DELIVERY_AREAS, deliversTo, PHYSICAL_CATEGORIES } from '../products/physical';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { decodeSnapshotCursor, encodeSnapshotCursor, SnapshotStore } from './snapshots';
import { correctWord, matches, normalize, parseQuery, searchable, stem, type Term } from './text';

/**
 * Fake search and discovery backend (F10): a pretend search server, not a search engine.
 * It ranks, filters, corrects typos, expands Nigerian spellings and slang (synonyms.ts), counts
 * facets, works out trending (sales in the last 7 days) and builds the server-driven Home.
 * Only live, public products of public stores are ever indexed; private stores, unlisted,
 * draft, pending-review and unpublished products never appear. Cursors are stable
 * (snapshots.ts).
 */

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T): MockResult<T> => ({ status: 200, body });

const DAY = 86_400_000;
const TRENDING_WINDOW_MS = 7 * DAY;
const HOME_ITEMS = 10;
const MAX_LIMIT = 50;
const QUERY_MAX = 100;
const SORTS: SearchSort[] = ['relevance', 'newest', 'price_asc', 'price_desc', 'rating_desc'];

/** Quick picks for the price filter (server-chosen, so the app never invents ranges). */
const PRICE_RANGES: Omit<SearchPriceRange, 'count'>[] = [
  { label: 'Under ₦2,000', minPriceKobo: null, maxPriceKobo: 199_999 },
  { label: '₦2,000 – ₦5,000', minPriceKobo: 200_000, maxPriceKobo: 500_000 },
  { label: '₦5,000 – ₦10,000', minPriceKobo: 500_001, maxPriceKobo: 1_000_000 },
  { label: 'Over ₦10,000', minPriceKobo: 1_000_001, maxPriceKobo: null },
];

/** Field weights: a title match counts most. */
const WEIGHTS = { title: 3, tags: 2, store: 2, category: 1.5, type: 1, description: 0.5 };

type ProductDoc = {
  record: ProductRecord;
  fields: Record<keyof typeof WEIGHTS, string>;
  priceKobo: number;
  publishedAt: number;
};

type StoreDoc = {
  record: StoreRecord;
  fields: { name: string; category: string; bio: string; location: string };
  createdAt: number;
};

type Index = {
  productsVersion: number;
  storesVersion: number;
  products: ProductDoc[];
  productsById: Map<string, ProductDoc>;
  stores: StoreDoc[];
  storesById: Map<string, StoreDoc>;
  liveCountByStore: Map<string, number>;
  /** Stemmed word → how often it occurs (typo correction). */
  vocabulary: Map<string, number>;
};

type Params = {
  q: string;
  kind: 'products' | 'stores';
  type: string | null;
  category: string | null;
  min: number | null;
  max: number | null;
  /** R4 (proposed, `physicalProducts`). */
  productKind: 'digital' | 'physical' | 'service' | null;
  inStock: boolean;
  deliveryArea: string | null;
  /** R7 (proposed, `studentMarketplace`): ignored while the flag is off. */
  campus: string | null;
  campusScope: 'campus' | 'nearby' | 'everywhere';
  verifiedStudents: boolean;
  campusDelivery: 'campus_pickup' | 'hostel_delivery' | null;
  /** R11 (proposed, `reviews`): the cached average at least this. */
  minRating: number | null;
  sort: SearchSort;
  exact: boolean;
  limit: number;
  cursor: string | null;
};

type SearchSnapshotMeta = {
  query: string;
  correctedQuery: string | null;
  total: number;
  counts: { products: number; stores: number };
  facets: SearchFacets;
  sort: SearchSort;
};

export type MockSearchServerOptions = {
  auth: MockAuthServer;
  products: MockProductServer;
  stores: MockStoreServer;
  orders?: MockOrderServer;
  earnings?: MockEarningsServer;
  /** Generated sales in the last 7 days (search/catalogue.ts), added to the real mock sales. */
  catalogueSales?: ReadonlyMap<string, number> | (() => ReadonlyMap<string, number>);
  now?: () => number;
};

/** Dev settings switches for Home (read per request). */
export type HomeFlags = { homeFeatured?: boolean; homeUnknownSection?: boolean };

export class MockSearchServer {
  private index: Index | null = null;
  private readonly now: () => number;
  private readonly searchSnapshots: SnapshotStore<SearchSnapshotMeta>;
  private readonly listSnapshots: SnapshotStore<null>;

  private featuredSource: (() => Promise<string[]>) | null = null;
  private campus: MockCampusServer | null = null;

  /** R7: campus-first ranking, student filters and Home's Student marketplace section. */
  setCampus(campus: MockCampusServer) {
    this.campus = campus;
  }

  private studentOn() {
    return !!this.campus && this.options.products.studentOn();
  }

  /** R11: the reviews mock's cached average (null below the minimum or with the flag off). */
  private ratingSource: (productId: string) => number | null = () => null;
  private reviewsOn: () => boolean = () => false;

  setRatingSource(source: (productId: string) => number | null, on: () => boolean) {
    this.ratingSource = source;
    this.reviewsOn = on;
  }

  /** F12 Part C: Home's Featured section comes from the admin's live featured slots. */
  setFeaturedSource(source: () => Promise<string[]>) {
    this.featuredSource = source;
  }

  private supportedSource: ((userId: string) => Promise<HomePostSection['items']>) | null = null;
  /** R10: Home's "Featured collections" section (null while the flag is off). */
  private collectionsSource: (() => Promise<HomeCollectionSection | null>) | null = null;

  setCollectionsSource(source: () => Promise<HomeCollectionSection | null>) {
    this.collectionsSource = source;
  }

  /** R15: Home's "Events near you" (null while the flag is off or there are none). */
  private eventsSource: (() => Promise<HomeEventSection | null>) | null = null;
  setEventsSource(source: () => Promise<HomeEventSection | null>) {
    this.eventsSource = source;
  }

  /** R3: Home's "From creators you support" (posts from the memberships mock). */
  setSupportedPostsSource(source: (userId: string) => Promise<HomePostSection['items']>) {
    this.supportedSource = source;
  }

  /** Sales sources can be attached after construction (the orders mock needs products first). */
  attachSales(sources: { orders?: MockOrderServer; earnings?: MockEarningsServer }) {
    this.options.orders = sources.orders ?? this.options.orders;
    this.options.earnings = sources.earnings ?? this.options.earnings;
  }

  constructor(private readonly options: MockSearchServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.searchSnapshots = new SnapshotStore(this.now);
    this.listSnapshots = new SnapshotStore(this.now);
    options.auth.onReset(async () => {
      this.index = null;
      this.searchSnapshots.clear();
      this.listSnapshots.clear();
    });
  }

  // ── Index ─────────────────────────────────────────────────────────────────

  private async ensureIndex(): Promise<Index> {
    const { products, stores } = this.options;
    // listedRecords() also loads saved data, so read the versions after it.
    const records = await products.listedRecords();
    // R7: the student fixture stores only exist for buyers while `studentMarketplace` is on.
    const studentOn = products.studentOn();
    const storeRecords = (await stores.allStoreRecords()).filter(
      (s) => s.visibility === 'public' && (studentOn || !(s.slug in CAMPUS_FIXTURE_STORES)),
    );
    if (
      this.index &&
      this.index.productsVersion === products.dataVersion &&
      this.index.storesVersion === stores.dataVersion
    ) {
      return this.index;
    }
    const storeNames = new Map(storeRecords.map((s) => [s.slug, s.name]));
    const vocabulary = new Map<string, number>();
    const learn = (text: string) => {
      for (const word of text.trim().split(' ')) {
        if (word.length > 1) vocabulary.set(word, (vocabulary.get(word) ?? 0) + 1);
      }
    };
    const liveCountByStore = new Map<string, number>();
    const productDocs = records.map<ProductDoc>((record) => {
      const fields = {
        title: searchable(record.title),
        tags: searchable(record.tags.join(' ').replace(/-/g, ' ')),
        store: searchable(storeNames.get(record.storeSlug) ?? record.storeSlug),
        category: searchable(
          [...allCategories(), ...CAMPUS_SERVICE_CATEGORIES].find(
            (c) => c.slug === record.categorySlug,
          )?.name ?? '',
        ),
        type: searchable(findProductType(record.typeCode)?.name ?? ''),
        description: searchable(record.description),
      };
      learn(fields.title);
      learn(fields.tags);
      learn(fields.store);
      liveCountByStore.set(record.storeSlug, (liveCountByStore.get(record.storeSlug) ?? 0) + 1);
      return {
        record,
        fields,
        priceKobo: record.price?.amountKobo ?? 0,
        publishedAt: Date.parse(record.publishedAt ?? record.createdAt),
      };
    });
    for (const c of categories) learn(searchable(c.name));
    for (const t of productTypes) learn(searchable(t.name));
    const storeDocs = storeRecords.map<StoreDoc>((record) => ({
      record,
      fields: {
        name: searchable(record.name),
        category: searchable(record.category?.name ?? ''),
        bio: searchable(record.bio ?? ''),
        location: searchable(record.location ?? ''),
      },
      createdAt: Date.parse(record.createdAt),
    }));
    this.index = {
      productsVersion: products.dataVersion,
      storesVersion: stores.dataVersion,
      products: productDocs,
      productsById: new Map(productDocs.map((d) => [d.record.id, d])),
      stores: storeDocs,
      storesById: new Map(storeDocs.map((d) => [d.record.id, d])),
      liveCountByStore,
      vocabulary,
    };
    return this.index;
  }

  /** R10: the same sales the trending list uses (feed velocity and leaderboards). */
  salesLast7Days() {
    return this.recentSales();
  }

  /** Sales in the last 7 days per product: F6 orders and F7 earnings (deduplicated) + catalogue. */
  private async recentSales(): Promise<Map<string, number>> {
    const since = this.now() - TRENDING_WINDOW_MS;
    const source = this.options.catalogueSales;
    const counts = new Map(typeof source === 'function' ? source() : (source ?? []));
    const seen = new Set<string>();
    const events = [
      ...((await this.options.earnings?.saleEvents()) ?? []),
      ...((await this.options.orders?.saleEvents()) ?? []),
    ];
    for (const e of events) {
      if (seen.has(e.orderId) || e.at < since || e.at > this.now()) continue;
      seen.add(e.orderId);
      counts.set(e.productId, (counts.get(e.productId) ?? 0) + 1);
    }
    return counts;
  }

  // ── Matching and ranking ──────────────────────────────────────────────────

  private scoreProduct(doc: ProductDoc, terms: Term[]): number {
    let score = 0;
    for (const term of terms) {
      let best = 0;
      for (const field of Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]) {
        if (WEIGHTS[field] > best && matches(doc.fields[field], term)) best = WEIGHTS[field];
      }
      if (best === 0) return 0; // every term must match somewhere
      score += best;
    }
    return score;
  }

  private scoreStore(doc: StoreDoc, terms: Term[]): number {
    let score = 0;
    for (const term of terms) {
      const best = matches(doc.fields.name, term)
        ? 3
        : matches(doc.fields.category, term)
          ? 1.5
          : matches(doc.fields.bio, term) || matches(doc.fields.location, term)
            ? 1
            : 0;
      if (best === 0) return 0;
      score += best;
    }
    return score;
  }

  private matchAll(index: Index, terms: Term[]) {
    const products: { doc: ProductDoc; score: number }[] = [];
    const stores: { doc: StoreDoc; score: number }[] = [];
    for (const doc of index.products) {
      const score = terms.length ? this.scoreProduct(doc, terms) : 1;
      if (score > 0) products.push({ doc, score });
    }
    for (const doc of index.stores) {
      const score = terms.length ? this.scoreStore(doc, terms) : 1;
      if (score > 0) stores.push({ doc, score });
    }
    return { products, stores };
  }

  /** "jollof recipie" → "jollof recipe", or null when nothing needed (or could be) fixed. */
  private correct(q: string, index: Index): string | null {
    const words = normalize(q).split(' ').filter(Boolean);
    let changed = false;
    const fixed = words.map((word) => {
      const fix = correctWord(stem(word), index.vocabulary);
      if (!fix) return word;
      changed = true;
      return fix;
    });
    return changed ? fixed.join(' ') : null;
  }

  // ── GET /v1/search ────────────────────────────────────────────────────────

  private parseParams(query: Map<string, string>): Params | MockResult<never> {
    const q = (query.get('q') ?? '').trim().replace(/\s+/g, ' ').slice(0, QUERY_MAX);
    const kind = query.get('kind') ?? 'products';
    if (kind !== 'products' && kind !== 'stores') {
      return err(400, 'INVALID_FILTER', 'Search for products or stores.');
    }
    const type = query.get('type') || null;
    if (type && !findProductType(type)) {
      return err(400, 'INVALID_FILTER', 'That product type doesn’t exist.');
    }
    const category = query.get('category') || null;
    if (category && !this.knownCategories().some((c) => c.slug === category)) {
      return err(400, 'INVALID_FILTER', 'That category doesn’t exist.');
    }
    const productKind = query.get('productKind') || null;
    if (productKind && !['digital', 'physical', 'service'].includes(productKind)) {
      return err(400, 'INVALID_FILTER', 'Choose digital, physical or services.');
    }
    const deliveryArea = query.get('deliveryArea') || null;
    if (deliveryArea && !DELIVERY_AREAS.some((a) => a.slug === deliveryArea)) {
      return err(400, 'INVALID_FILTER', 'That delivery area doesn’t exist.');
    }
    const price = (name: string) => {
      const raw = query.get(name);
      if (raw === undefined || raw === '') return null;
      const n = Number(raw);
      return Number.isSafeInteger(n) && n >= 0 ? n : NaN;
    };
    const min = price('minPriceKobo');
    const max = price('maxPriceKobo');
    if (Number.isNaN(min) || Number.isNaN(max)) {
      return err(400, 'INVALID_FILTER', 'Prices must be whole amounts in kobo.');
    }
    if (min !== null && max !== null && min > max) {
      return err(400, 'INVALID_FILTER', 'The lowest price can’t be more than the highest price.');
    }
    const sort = (query.get('sort') ?? 'relevance') as SearchSort;
    if (!SORTS.includes(sort)) return err(400, 'INVALID_FILTER', 'That sort order doesn’t exist.');
    if ((sort === 'rating_desc' || query.get('minRating')) && !this.reviewsOn()) {
      return err(400, 'INVALID_FILTER', 'That sort order doesn’t exist.');
    }
    const minRaw = query.get('minRating');
    const minRating = minRaw ? Number(minRaw) : null;
    if (minRating !== null && !(Number.isInteger(minRating) && minRating >= 1 && minRating <= 5)) {
      return err(400, 'INVALID_FILTER', 'Choose a rating from 1 to 5.');
    }
    if (
      kind === 'stores' &&
      (sort === 'price_asc' || sort === 'price_desc' || sort === 'rating_desc')
    ) {
      return err(400, 'INVALID_FILTER', 'Stores can be sorted by relevance or newest.');
    }
    const limit = Number(query.get('limit') ?? 20);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      return err(400, 'VALIDATION_ERROR', `limit must be between 1 and ${MAX_LIMIT}.`);
    }
    const studentOn = this.studentOn();
    const campus = (studentOn && query.get('campus')) || null;
    if (campus && !this.campus!.campus(campus)) {
      return err(400, 'INVALID_FILTER', 'That campus doesn’t exist.');
    }
    const campusScope = (query.get('campusScope') || 'everywhere') as Params['campusScope'];
    if (studentOn && !['campus', 'nearby', 'everywhere'].includes(campusScope)) {
      return err(400, 'INVALID_FILTER', 'Choose this campus, nearby or everywhere.');
    }
    const campusDelivery = (studentOn && query.get('campusDelivery')) || null;
    if (
      campusDelivery &&
      campusDelivery !== 'campus_pickup' &&
      campusDelivery !== 'hostel_delivery'
    ) {
      return err(400, 'INVALID_FILTER', 'Choose campus pickup or hostel delivery.');
    }
    const verifiedStudents = studentOn && query.get('verifiedStudents') === 'true';
    const browsing =
      !!category ||
      !!type ||
      productKind === 'physical' ||
      productKind === 'service' ||
      !!campus ||
      verifiedStudents ||
      !!campusDelivery;
    if (normalize(q).replace(/ /g, '').length < 2 && !(browsing && q === '')) {
      return err(400, 'QUERY_TOO_SHORT', 'Type at least 2 letters to search.');
    }
    return {
      q,
      kind,
      type,
      category,
      min,
      max,
      productKind: productKind as Params['productKind'],
      inStock: query.get('inStock') === 'true',
      deliveryArea,
      campus,
      campusScope: campus ? campusScope : 'everywhere',
      verifiedStudents,
      campusDelivery: campusDelivery as Params['campusDelivery'],
      minRating,
      sort,
      exact: query.get('exact') === 'true',
      limit,
      cursor: query.get('cursor') || null,
    };
  }

  /** R4: digital/physical, in stock (the server's availability) and delivery area. */
  private physicalOk(doc: ProductDoc, p: Pick<Params, 'productKind' | 'inStock' | 'deliveryArea'>) {
    const r = doc.record;
    const physical = r.contentMode === 'PHYSICAL';
    const service = r.contentMode === 'SERVICE';
    if (p.productKind === 'physical' && !physical) return false;
    if (p.productKind === 'service' && !service) return false;
    if (p.productKind === 'digital' && (physical || service)) return false;
    if (!physical || !r.physical) return true;
    if (p.inStock && this.options.products.summaryOf(r).availability?.state === 'sold_out') {
      return false;
    }
    if (p.deliveryArea && !deliversTo(r.physical, p.deliveryArea)) return false;
    return true;
  }

  /** R7: campus scope, verified student sellers and campus delivery options. */
  private campusOk(
    doc: ProductDoc,
    p: Pick<Params, 'campus' | 'campusScope' | 'verifiedStudents' | 'campusDelivery'>,
  ) {
    const campus = this.campus;
    if (!campus) return true;
    const r = doc.record;
    if (p.verifiedStudents && !campus.verifiedStore(r.storeSlug)) return false;
    if (
      p.campusDelivery &&
      !r.physical?.delivery.options.some((o) => o.kind === p.campusDelivery)
    ) {
      return false;
    }
    if (p.campus && p.campusScope !== 'everywhere') {
      const rank = campus.rankFor(p.campus, r.storeSlug);
      if (p.campusScope === 'campus' ? rank !== 0 : rank !== 1) return false;
    }
    return true;
  }

  /** The category filter: the campus services group matches its sub-categories (R7). */
  private inCategory(slug: string | null, wanted: string | null) {
    if (!wanted) return true;
    if (wanted === CAMPUS_SERVICES_GROUP) {
      return CAMPUS_SERVICE_CATEGORIES.some((c) => c.slug === slug);
    }
    return slug === wanted;
  }

  /** Categories a search may name (the campus services ones only while the flag is on). */
  private knownCategories(): Category[] {
    return this.studentOn()
      ? [...allCategories(), CAMPUS_SERVICES_CATEGORY, ...CAMPUS_SERVICE_CATEGORIES]
      : allCategories();
  }

  private inPrice(doc: ProductDoc, min: number | null, max: number | null) {
    return (min === null || doc.priceKobo >= min) && (max === null || doc.priceKobo <= max);
  }

  private facets(
    matched: { doc: ProductDoc }[],
    p: Pick<Params, 'type' | 'category' | 'min' | 'max'>,
  ): SearchFacets {
    // (campus categories are counted like any other)
    const types = new Map<string, number>();
    const cats = new Map<string, number>();
    const prices = PRICE_RANGES.map(() => 0);
    for (const { doc } of matched) {
      const r = doc.record;
      const typeOk = !p.type || r.typeCode === p.type;
      const catOk = this.inCategory(r.categorySlug, p.category);
      const priceOk = this.inPrice(doc, p.min, p.max);
      // Each facet counts with the other filters applied (not its own).
      if (catOk && priceOk) types.set(r.typeCode, (types.get(r.typeCode) ?? 0) + 1);
      if (typeOk && priceOk && r.categorySlug) {
        cats.set(r.categorySlug, (cats.get(r.categorySlug) ?? 0) + 1);
      }
      if (typeOk && catOk) {
        PRICE_RANGES.forEach((range, i) => {
          if (this.inPrice(doc, range.minPriceKobo, range.maxPriceKobo)) prices[i]! += 1;
        });
      }
    }
    return {
      types: productTypes
        .filter((t) => types.has(t.code))
        .map((t) => ({ value: t.code, label: t.name, count: types.get(t.code)! }))
        .sort((a, b) => b.count - a.count),
      categories: this.knownCategories()
        .filter((c) => cats.has(c.slug))
        .map((c) => ({ value: c.slug, label: c.name, count: cats.get(c.slug)! }))
        .sort((a, b) => b.count - a.count),
      priceRanges: PRICE_RANGES.map((range, i) => ({ ...range, count: prices[i]! })),
    };
  }

  private sortProducts(
    list: { doc: ProductDoc; score: number }[],
    sort: SearchSort,
    sales: Map<string, number>,
  ) {
    const popularity = (d: ProductDoc) =>
      (sales.get(d.record.id) ?? 0) * 10 + Math.log10(1 + d.record.salesCount);
    const tie = (a: ProductDoc, b: ProductDoc) =>
      b.publishedAt - a.publishedAt || a.record.id.localeCompare(b.record.id);
    return list.sort((a, b) => {
      switch (sort) {
        case 'newest':
          return tie(a.doc, b.doc);
        case 'price_asc':
          return a.doc.priceKobo - b.doc.priceKobo || tie(a.doc, b.doc);
        case 'price_desc':
          return b.doc.priceKobo - a.doc.priceKobo || tie(a.doc, b.doc);
        case 'rating_desc': {
          // R11: highest cached average first; below the minimum comes last.
          const ra = this.ratingSource(a.doc.record.id) ?? 0;
          const rb = this.ratingSource(b.doc.record.id) ?? 0;
          return rb - ra || b.score - a.score || tie(a.doc, b.doc);
        }
        default:
          return b.score - a.score || popularity(b.doc) - popularity(a.doc) || tie(a.doc, b.doc);
      }
    });
  }

  private sortStores(list: { doc: StoreDoc; score: number }[], sort: SearchSort) {
    const followers = (d: StoreDoc) => this.options.stores.followersOf(d.record);
    return list.sort((a, b) =>
      sort === 'newest'
        ? b.doc.createdAt - a.doc.createdAt || a.doc.record.id.localeCompare(b.doc.record.id)
        : b.score - a.score ||
          followers(b.doc) - followers(a.doc) ||
          a.doc.record.id.localeCompare(b.doc.record.id),
    );
  }

  /** Every matching id in order, plus the facts for the response. */
  private async compute(p: Params, index: Index) {
    const sales = await this.recentSales();
    let correctedQuery: string | null = null;
    let found = this.matchAll(index, parseQuery(p.q));
    if (p.q && !p.exact && found.products.length === 0 && found.stores.length === 0) {
      const fixed = this.correct(p.q, index);
      if (fixed) {
        const retry = this.matchAll(index, parseQuery(fixed));
        if (retry.products.length || retry.stores.length) {
          found = retry;
          correctedQuery = fixed;
        }
      }
    }
    // R4: kind, stock and delivery filters narrow everything (facets included).
    found = {
      ...found,
      products: found.products.filter(
        ({ doc }) => this.physicalOk(doc, p) && (!this.studentOn() || this.campusOk(doc, p)),
      ),
    };
    const facets = this.facets(found.products, p);
    const products = found.products.filter(
      ({ doc }) =>
        (!p.type || doc.record.typeCode === p.type) &&
        this.inCategory(doc.record.categorySlug, p.category) &&
        this.inPrice(doc, p.min, p.max) &&
        (p.minRating === null || (this.ratingSource(doc.record.id) ?? 0) >= p.minRating),
    );
    const stores = found.stores.filter(
      ({ doc }) => !p.category || doc.record.category?.slug === p.category,
    );
    const sorted = this.sortProducts(products, p.sort, sales);
    if (p.campus && this.campus) {
      // R7: campus-first (same campus, same city, other students, everyone); stable within.
      const rank = new Map(
        sorted.map(({ doc }) => [
          doc.record.id,
          this.campus!.rankFor(p.campus!, doc.record.storeSlug),
        ]),
      );
      const pos = new Map(sorted.map(({ doc }, i) => [doc.record.id, i]));
      sorted.sort(
        (a, b) =>
          rank.get(a.doc.record.id)! - rank.get(b.doc.record.id)! ||
          pos.get(a.doc.record.id)! - pos.get(b.doc.record.id)!,
      );
    }
    const ids =
      p.kind === 'products'
        ? sorted.map(({ doc }) => doc.record.id)
        : this.sortStores(stores, p.sort).map(({ doc }) => doc.record.id);
    const meta: SearchSnapshotMeta = {
      query: p.q,
      correctedQuery,
      total: ids.length,
      counts: { products: products.length, stores: stores.length },
      facets: p.kind === 'products' ? facets : { types: [], categories: [], priceRanges: [] },
      sort: p.sort,
    };
    return { ids, meta };
  }

  private paramsKey(p: Params) {
    const { cursor: _c, limit: _l, ...rest } = p;
    return JSON.stringify(rest);
  }

  private async storeResults(ids: string[], index: Index, viewerId: string | null) {
    const following = new Set(viewerId ? await this.options.stores.followedStoreIds(viewerId) : []);
    return ids.flatMap<StoreResult>((id) => {
      const doc = index.storesById.get(id);
      if (!doc) return [];
      const r = doc.record;
      return [
        {
          ...this.options.stores.storeSummary(r),
          category: r.category,
          avatar: r.avatar,
          productCount: index.liveCountByStore.get(r.slug) ?? 0,
          isFollowing: following.has(r.id),
        },
      ];
    });
  }

  private productResults(ids: string[], index: Index): ProductSummary[] {
    return ids.flatMap((id) => {
      const doc = index.productsById.get(id);
      return doc ? [this.options.products.summaryOf(doc.record)] : [];
    });
  }

  async search(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<MockResult<ProductSearchPage | StoreSearchPage>> {
    const viewer = await this.options.stores.viewerOf(authorization);
    if (viewer.error) return viewer.error;
    const parsed = this.parseParams(query);
    if ('status' in parsed) return parsed;
    const p = parsed;
    const index = await this.ensureIndex();
    const key = this.paramsKey(p);

    let offset = 0;
    let snapshot = null;
    if (p.cursor) {
      const cursor = decodeSnapshotCursor(p.cursor);
      if (!cursor) return err(400, 'VALIDATION_ERROR', 'Invalid cursor.');
      offset = cursor.offset;
      snapshot = this.searchSnapshots.get(cursor.snapshotId, key);
    }
    if (!snapshot) {
      // First page, or the snapshot expired: start a new one (an expired one may repeat items).
      const { ids, meta } = await this.compute(p, index);
      snapshot = this.searchSnapshots.create(key, ids, meta);
    }
    const pageIds = snapshot.ids.slice(offset, offset + p.limit);
    const next = offset + p.limit;
    const nextCursor = next < snapshot.ids.length ? encodeSnapshotCursor(snapshot.id, next) : null;
    if (p.kind === 'stores') {
      return ok<StoreSearchPage>({
        ...snapshot.meta,
        kind: 'stores',
        data: await this.storeResults(pageIds, index, viewer.viewerId),
        nextCursor,
      });
    }
    return ok<ProductSearchPage>({
      ...snapshot.meta,
      kind: 'products',
      data: this.productResults(pageIds, index),
      nextCursor,
    });
  }

  // ── Stable lists: trending and GET /v1/products ───────────────────────────

  private page(key: string, ids: () => string[], query: Map<string, string>, defaultLimit = 20) {
    const limit = Number(query.get('limit') ?? defaultLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      return { error: err(400, 'VALIDATION_ERROR', `limit must be between 1 and ${MAX_LIMIT}.`) };
    }
    const raw = query.get('cursor');
    let offset = 0;
    let snapshot = null;
    if (raw) {
      const cursor = decodeSnapshotCursor(raw);
      if (!cursor) return { error: err(400, 'VALIDATION_ERROR', 'Invalid cursor.') };
      offset = cursor.offset;
      snapshot = this.listSnapshots.get(cursor.snapshotId, key);
    }
    snapshot ??= this.listSnapshots.create(key, ids(), null);
    const next = offset + limit;
    return {
      ids: snapshot.ids.slice(offset, offset + limit),
      nextCursor: next < snapshot.ids.length ? encodeSnapshotCursor(snapshot.id, next) : null,
    };
  }

  private trendingIds(index: Index, sales: Map<string, number>) {
    return index.products
      .filter((d) => (sales.get(d.record.id) ?? 0) > 0)
      .sort(
        (a, b) =>
          (sales.get(b.record.id) ?? 0) - (sales.get(a.record.id) ?? 0) ||
          b.record.salesCount - a.record.salesCount ||
          b.publishedAt - a.publishedAt ||
          a.record.id.localeCompare(b.record.id),
      )
      .map((d) => d.record.id);
  }

  private newestIds(index: Index, storeSlugs?: Set<string>) {
    return index.products
      .filter((d) => !storeSlugs || storeSlugs.has(d.record.storeSlug))
      .sort((a, b) => b.publishedAt - a.publishedAt || a.record.id.localeCompare(b.record.id))
      .map((d) => d.record.id);
  }

  /** GET /v1/discover/trending */
  async trending(query: Map<string, string>): Promise<MockResult<ProductPage>> {
    const index = await this.ensureIndex();
    const sales = await this.recentSales();
    const page = this.page('trending', () => this.trendingIds(index, sales), query);
    if ('error' in page) return page.error!;
    return ok({ data: this.productResults(page.ids, index), nextCursor: page.nextCursor });
  }

  /**
   * GET /v1/products (public, newest first) with stable cursors. `all` is the products mock's
   * list for the request (it also covers a store owner's own private store).
   */
  async newest(
    all: ProductSummary[],
    query: Map<string, string>,
    storeSlug: string | null,
  ): Promise<MockResult<ProductPage>> {
    const byId = new Map(all.map((p) => [p.id, p]));
    const page = this.page(`newest:${storeSlug ?? ''}`, () => all.map((p) => p.id), query);
    if ('error' in page) return page.error!;
    return ok({
      data: page.ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])),
      nextCursor: page.nextCursor,
    });
  }

  // ── GET /v1/discover/home ─────────────────────────────────────────────────

  async home(
    authorization: string | undefined,
    flags: HomeFlags = {},
  ): Promise<MockResult<DiscoverHome>> {
    const viewer = await this.options.stores.viewerOf(authorization);
    if (viewer.error) return viewer.error;
    const index = await this.ensureIndex();
    const sales = await this.recentSales();
    const sections: HomeSection[] = [];

    if (flags.homeFeatured) {
      const featured = this.featuredSource
        ? await this.featuredSource()
        : index.products.filter((d) => d.record.featured).map((d) => d.record.id);
      sections.push({
        id: 'sec_featured',
        type: 'featured',
        title: 'Featured',
        items: this.productResults(featured.slice(0, HOME_ITEMS), index),
      });
    }
    const collections = await this.collectionsSource?.();
    if (collections) sections.push(collections);
    sections.push({
      id: 'sec_trending',
      type: 'trending',
      title: 'Trending this week',
      items: this.productResults(this.trendingIds(index, sales).slice(0, HOME_ITEMS), index),
    });
    if (viewer.viewerId) {
      const followed = new Set(await this.options.stores.followedStoreIds(viewer.viewerId));
      const slugs = new Set(
        index.stores.filter((d) => followed.has(d.record.id)).map((d) => d.record.slug),
      );
      if (slugs.size) {
        sections.push({
          id: 'sec_following',
          type: 'from_stores_you_follow',
          title: 'From stores you follow',
          items: this.productResults(this.newestIds(index, slugs).slice(0, HOME_ITEMS), index),
        });
      }
    }
    const events = await this.eventsSource?.();
    if (events) sections.push(events);
    if (viewer.viewerId && this.supportedSource) {
      const posts = await this.supportedSource(viewer.viewerId);
      if (posts.length) {
        sections.push({
          id: 'sec_supported',
          type: 'from_creators_you_support',
          title: 'From creators you support',
          items: posts,
        });
      }
    }
    if (this.studentOn()) {
      const student = await this.campus!.homeSection(viewer.viewerId);
      if (student) sections.push(student);
    }
    if (this.options.products.physicalOn()) {
      // R4: physical items, sold-out ones left out (the server decides what is in stock).
      const inStock = (id: string) =>
        this.options.products.summaryOf(index.productsById.get(id)!.record).availability?.state !==
        'sold_out';
      const physical = (id: string) =>
        index.productsById.get(id)?.record.contentMode === 'PHYSICAL' && inStock(id);
      const trendingPhysical = this.trendingIds(index, sales).filter(physical);
      if (trendingPhysical.length) {
        sections.push({
          id: 'sec_physical_trending',
          type: 'physical_trending',
          title: 'Popular things to buy',
          items: this.productResults(trendingPhysical.slice(0, HOME_ITEMS), index),
        });
      }
      sections.push({
        id: 'sec_physical_new',
        type: 'physical_new',
        title: 'New in physical items',
        items: this.productResults(
          this.newestIds(index).filter(physical).slice(0, HOME_ITEMS),
          index,
        ),
      });
    }
    sections.push({
      id: 'sec_categories',
      type: 'categories',
      title: 'Browse categories',
      items: categories,
    });
    if (flags.homeUnknownSection) {
      // A type this app version doesn't know: the app must skip it quietly.
      sections.push({
        id: 'sec_campaign',
        type: 'campaign_banner',
        title: 'Black Friday',
        items: [],
      } as unknown as HomeSection);
    }
    sections.push({
      id: 'sec_new',
      type: 'new_arrivals',
      title: 'New arrivals',
      items: this.productResults(this.newestIds(index).slice(0, HOME_ITEMS), index),
    });
    const topStores = index.stores
      .filter((d) => d.record.verified)
      .sort(
        (a, b) =>
          this.options.stores.followersOf(b.record) - this.options.stores.followersOf(a.record) ||
          a.record.id.localeCompare(b.record.id),
      )
      .slice(0, HOME_ITEMS)
      .map((d) => this.options.stores.storeSummary(d.record));
    sections.push({
      id: 'sec_stores',
      type: 'stores',
      title: 'Stores to explore',
      items: topStores,
    });

    return ok({ sections: sections.filter((s) => s.items.length > 0 || isUnknown(s)) });
  }

  // ── GET /v1/search/suggestions ────────────────────────────────────────────

  async suggestions(q: string): Promise<MockResult<SearchSuggestionPage>> {
    const text = q.trim().slice(0, QUERY_MAX);
    if (normalize(text).length < 1) return ok({ data: [], nextCursor: null });
    const index = await this.ensureIndex();
    const sales = await this.recentSales();
    let terms = parseQuery(text);
    let found = this.matchAll(index, terms);
    if (!found.products.length && !found.stores.length) {
      const fixed = this.correct(text, index);
      if (fixed) {
        terms = parseQuery(fixed);
        found = this.matchAll(index, terms);
      }
    }
    const data: SearchSuggestion[] = [];
    const seen = new Set<string>();
    for (const { doc } of this.sortProducts(found.products, 'relevance', sales)) {
      const phrase = suggestionPhrase(doc.record.title);
      if (seen.has(phrase)) continue;
      seen.add(phrase);
      data.push({ kind: 'query', text: phrase });
      if (data.length === 4) break;
    }
    const cats = categories.filter((c: Category) =>
      terms.every((t) => matches(searchable(c.name), t)),
    );
    for (const c of cats.slice(0, 2)) {
      data.push({ kind: 'category', text: c.name, categorySlug: c.slug });
    }
    const stores = this.sortStores(
      found.stores.filter(({ doc }) => terms.every((t) => matches(doc.fields.name, t))),
      'relevance',
    );
    for (const { doc } of stores) {
      if (data.length >= 8) break;
      data.push({ kind: 'store', text: doc.record.name, storeSlug: doc.record.slug });
    }
    return ok({ data: data.slice(0, 8), nextCursor: null });
  }
}

/** Digital categories, then the physical ones that aren't already there (R4). */
function allCategories(): Category[] {
  const known = new Set(categories.map((c) => c.slug));
  return [
    ...categories,
    ...PHYSICAL_CATEGORIES.filter((c) => !known.has(c.slug)).map(({ id, slug, name }) => ({
      id,
      slug,
      name,
    })),
  ];
}

function isUnknown(section: HomeSection) {
  return ![
    'trending',
    'new_arrivals',
    'categories',
    'from_stores_you_follow',
    'featured',
    'stores',
    'from_creators_you_support',
    'physical_new',
    'physical_trending',
    'student_marketplace',
  ].includes(section.type);
}

/** "Aso Ebi Styles Ebook (2026 Edition)" → "aso ebi styles ebook". */
function suggestionPhrase(title: string) {
  return title
    .replace(/\(.*?\)/g, '')
    .replace(/\s+(Vol\. \d+|Pro|Lite)$/i, '')
    .trim()
    .toLowerCase();
}
