import type {
  AdminActor,
  AdminCollection,
  AdminCollectionItem,
  Collection,
  CollectionPage,
  CollectionSummary,
  CreatorLeaderboardPage,
  FeedFeedback,
  FeedFeedbackAction,
  FeedItem,
  FeedPage,
  FeedPreviewItem,
  FeedReason,
  FeedScoreBreakdown,
  HomeCollectionSection,
  LeaderboardBadge,
  LeaderboardChange,
  LeaderboardMe,
  LeaderboardPeriod,
  ProductLeaderboardPage,
  ProductSummary,
  StoreSummary,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { categories } from '../fixtures/categories';
import type { ProductRecord } from '../fixtures/products';
import type { StoreRecord } from '../fixtures/stores';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import { PHYSICAL_CATEGORIES } from '../products/physical';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import {
  DEFAULT_FEED_WEIGHTS,
  FEEDBACK_DAYS,
  FEED_FEATURED_POSITIONS,
  FEED_MAX_ITEMS,
  FEED_MAX_PER_SELLER,
  FEED_PAGE_SIZE,
  FEWER_FROM_SELLER,
  FEWER_LIKE_THIS,
  LEADERBOARD_MIN_SALES,
  LOW_REFUND_RATE,
  MATCH,
  MATCH_LOOKBACK_DAYS,
  NEUTRAL_RATING,
  RECENCY_HALF_LIFE_DAYS,
  TRUST,
  type FeedWeightValues,
} from './config';

/**
 * Pretend discovery backend for R10 (proposed): the For You feed, feed feedback, leaderboards
 * and featured collections. It is a set of simple rules, not a recommendation engine: every
 * request scores the live catalogue with the weights in `config.ts` (no machine learning, no
 * scoring job), keeps at most 2 items per seller on each page and merges the featured slots
 * (admin, F12 Part C + R10) in at fixed positions, always labelled. The app only draws what
 * this returns.
 *
 * Never in any list: private stores, unlisted/unpublished/blocked/flagged items (only
 * `listedRecords()` are used), sold-out physical items, and sellers with a moderation strike,
 * a restriction or a suspension (`sellerBlocked`). Leaderboards also leave out stores that
 * opted out or were excluded by an admin.
 */

const DAY = 86_400_000;
const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

/** Small, stable hash for the mock's made-up signals (refund rates, last period's ranks). */
export function hashOf(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

const ALL_CATEGORIES = [
  ...categories,
  ...PHYSICAL_CATEGORIES.filter((c) => !categories.some((k) => k.slug === c.slug)),
];
const categoryName = (slug: string | null | undefined) =>
  ALL_CATEGORIES.find((c) => c.slug === slug)?.name ?? null;

/** "Yaba, Lagos" → "Lagos". */
const cityOf = (location: string | null) => {
  const parts = (location ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length ? parts[parts.length - 1]! : null;
};

const MONTH_DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Africa/Lagos',
});

// ── State ───────────────────────────────────────────────────────────────────

type FeedbackRecord = {
  id: string;
  userId: string;
  action: FeedFeedbackAction;
  itemId: string;
  /** What it applies to: the item id, a store slug or a category slug. */
  target: string;
  at: number;
  undone: boolean;
};

export type CollectionRecord = {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverUrl: string | null;
  curatorNote: string | null;
  productIds: string[];
  /** Fixtures: picked from the live catalogue on first use. */
  seed?: { categories: string[]; maxPriceKobo?: number; count: number } | null;
  startsAt: number | null;
  endsAt: number | null;
  published: boolean;
  unpublishedAt: number | null;
  createdBy: AdminActor;
  createdAt: number;
  updatedAt: number;
  version: number;
};

export type ExclusionRecord = {
  id: string;
  storeSlug: string;
  reason: string;
  createdBy: AdminActor;
  createdAt: number;
  removedAt: number | null;
  removedBy: AdminActor | null;
  version: number;
};

type Db = {
  feedback: FeedbackRecord[];
  /** Categories this user looked at (only kept while their personalisation consent is on). */
  views: Record<string, { category: string; at: number }[]>;
  collections: CollectionRecord[];
  exclusions: ExclusionRecord[];
  weights: {
    values: FeedWeightValues;
    version: number;
    updatedBy: AdminActor | null;
    updatedAt: number | null;
  };
  seq: number;
};

const NEXA_TEAM: AdminActor = { id: 'adm_ola', name: 'Ola Danjuma', role: 'super_admin' };

function fixtureCollections(now: number): CollectionRecord[] {
  const base = {
    curatorNote: null,
    productIds: [],
    published: true,
    unpublishedAt: null,
    createdBy: NEXA_TEAM,
    version: 1,
  };
  return [
    {
      ...base,
      id: 'col_fx_school',
      slug: 'back-to-school',
      title: 'Back to school',
      description: 'Notes, past questions and planners for the new term.',
      coverUrl: 'https://picsum.photos/seed/nexa-col-school/1200/800',
      curatorNote:
        'We asked students what actually helped them last term. These are the guides and planners they kept coming back to.',
      seed: { categories: ['education'], count: 12 },
      startsAt: now - 3 * DAY,
      endsAt: now + 25 * DAY,
      createdAt: now - 6 * DAY,
      updatedAt: now - 3 * DAY,
    },
    {
      ...base,
      id: 'col_fx_designers',
      slug: 'made-in-naija',
      title: 'Made by Naija designers',
      description: 'Patterns, templates and prints from designers across the country.',
      coverUrl: 'https://picsum.photos/seed/nexa-col-design/1200/800',
      curatorNote: 'Fresh work from designers we love, from Yaba to Enugu.',
      seed: { categories: ['design', 'fashion', 'art'], count: 12 },
      startsAt: now - 5 * DAY,
      endsAt: now + 20 * DAY,
      createdAt: now - 7 * DAY,
      updatedAt: now - 5 * DAY,
    },
    {
      ...base,
      id: 'col_fx_gifts',
      slug: 'december-gifting',
      title: 'Gifts under ₦5,000',
      description: 'Thoughtful things to send someone this December.',
      coverUrl: 'https://picsum.photos/seed/nexa-col-gifts/1200/800',
      seed: { categories: [], maxPriceKobo: 500_000, count: 12 },
      startsAt: now - DAY,
      endsAt: now + 10 * DAY,
      createdAt: now - 2 * DAY,
      updatedAt: now - DAY,
    },
    {
      ...base,
      id: 'col_fx_glow',
      slug: 'harmattan-glow',
      title: 'Harmattan glow-up',
      description: 'Skincare and fitness guides for the dry season.',
      coverUrl: 'https://picsum.photos/seed/nexa-col-glow/1200/800',
      seed: { categories: ['beauty', 'fitness', 'health'], count: 10 },
      startsAt: now + 3 * DAY,
      endsAt: now + 17 * DAY,
      createdAt: now - DAY,
      updatedAt: now - DAY,
    },
    {
      ...base,
      id: 'col_fx_sallah',
      slug: 'sallah-specials',
      title: 'Sallah specials',
      description: 'Recipes and outfits for the celebrations.',
      coverUrl: 'https://picsum.photos/seed/nexa-col-sallah/1200/800',
      seed: { categories: ['food', 'fashion'], count: 8 },
      startsAt: now - 30 * DAY,
      endsAt: now - 2 * DAY,
      createdAt: now - 32 * DAY,
      updatedAt: now - 30 * DAY,
    },
  ];
}

function freshDb(now: number): Db {
  return {
    feedback: [],
    views: {},
    collections: fixtureCollections(now),
    exclusions: [],
    weights: { values: { ...DEFAULT_FEED_WEIGHTS }, version: 1, updatedBy: null, updatedAt: null },
    seq: 0,
  };
}

// ── Feed entries ────────────────────────────────────────────────────────────

type Entry =
  | {
      kind: 'product';
      id: string;
      seller: string;
      reason: FeedReason;
      breakdown: FeedScoreBreakdown | null;
      featured: boolean;
    }
  | {
      kind: 'store';
      id: string;
      seller: string;
      reason: FeedReason;
      breakdown: FeedScoreBreakdown | null;
      featured: boolean;
    }
  | {
      kind: 'collection';
      id: string;
      seller: null;
      reason: FeedReason;
      breakdown: null;
      featured: boolean;
    };

type FeedContext = {
  userId: string | null;
  personalised: boolean;
  interests: Set<string>;
  followedSlugs: Set<string>;
  viewed: Set<string>;
  hidden: Set<string>;
  fewerSellers: Set<string>;
  fewerCategories: Set<string>;
};

type Catalogue = {
  products: ProductRecord[];
  byId: Map<string, ProductRecord>;
  stores: Map<string, StoreRecord>;
  sales: Map<string, number>;
};

export type FeedSlot = { position: number; kind: 'product' | 'collection'; id: string };

export type FeedMode = 'normal' | 'fallback' | 'unavailable';

export type MockDiscoveryServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  persistence: MockPersistence;
  /** Sales in the last 7 days per product (the search mock's trending source). */
  salesLast7Days: () => Promise<Map<string, number>>;
  /** Moderation: a seller with a strike, restriction or suspension is left out everywhere. */
  sellerBlocked?: (ownerId: string) => boolean;
  /** The seller's "don't show me on leaderboards" choice, shared with R12's privacy screen. */
  leaderboardPrivacy: {
    hiddenSellers: () => Promise<Set<string>>;
    setHidden: (ownerId: string, hidden: boolean) => Promise<void>;
  };
  /** F13 consent: may this user's feed be personalised? */
  personalisationOn?: (userId: string) => Promise<boolean>;
  /** Live featured slots in the feed (F12 Part C + R10). */
  feedSlots?: () => Promise<FeedSlot[]>;
  flagOn?: (flag: string) => boolean;
  now?: () => number;
};

export class MockDiscoveryServer {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private readonly snapshots = new Map<
    string,
    { key: string; entries: Entry[]; personalised: boolean; createdAt: number }
  >();
  private snapshotSeq = 0;
  /** Dev settings: answer normally, with the trending fallback, or FEED_UNAVAILABLE. */
  feedMode: FeedMode = 'normal';
  /** Dev settings: extra latency for feed requests (ms). */
  feedLatencyMs = 0;
  /** How long the last feed builds took (ms), newest last; the p95 check reads it. */
  readonly feedTimings: number[] = [];

  constructor(private readonly options: MockDiscoveryServerOptions) {
    this.db = freshDb(this.now());
    options.auth.onReset(() => this.reset());
  }

  now() {
    return this.options.now?.() ?? Date.now();
  }

  private flag(key: string) {
    return this.options.flagOn?.(key) ?? false;
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...freshDb(this.now()), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = freshDb(this.now());
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock discovery could not be saved'));
  }

  async reset() {
    this.db = freshDb(this.now());
    this.loaded = Promise.resolve();
    this.snapshots.clear();
    this.feedMode = 'normal';
    this.feedLatencyMs = 0;
    this.feedTimings.length = 0;
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    this.db.seq += 1;
    return `${prefix}_${this.db.seq.toString(36).padStart(3, '0')}`;
  }

  // ── Catalogue and rules ───────────────────────────────────────────────────

  private blocked(store: StoreRecord | undefined) {
    if (!store || store.visibility === 'private') return true;
    return this.options.sellerBlocked?.(store.ownerId) ?? false;
  }

  /** Public, live, allowed products only (never sold-out physical items). */
  private async catalogue(): Promise<Catalogue> {
    const listed = await this.options.products.listedRecords();
    const stores = new Map(
      (await this.options.stores.allStoreRecords()).map((s) => [s.slug, s] as const),
    );
    const products = listed.filter((p) => {
      if (this.blocked(stores.get(p.storeSlug))) return false;
      if (p.contentMode === 'PHYSICAL') {
        return this.options.products.summaryOf(p).availability?.state !== 'sold_out';
      }
      return true;
    });
    const sales = await this.options.salesLast7Days();
    await this.seedCollections(products);
    return { products, byId: new Map(products.map((p) => [p.id, p])), stores, sales };
  }

  /** Fixture collections get their items from the live catalogue the first time. */
  private async seedCollections(products: ProductRecord[]) {
    let changed = false;
    for (const c of this.db.collections) {
      if (!c.seed || c.productIds.length) continue;
      const seed = c.seed;
      const picked = products
        .filter(
          (p) =>
            (seed.categories.length === 0 || seed.categories.includes(p.categorySlug ?? '')) &&
            (seed.maxPriceKobo === undefined || (p.price?.amountKobo ?? 0) <= seed.maxPriceKobo),
        )
        .sort((a, b) => b.salesCount - a.salesCount || a.id.localeCompare(b.id))
        .slice(0, seed.count)
        .map((p) => p.id);
      if (picked.length) {
        c.productIds = picked;
        changed = true;
      }
    }
    if (changed) await this.persist();
  }

  /** Made-up trust signals for the mock (verified comes from the store). */
  trustOf(store: StoreRecord) {
    const h = hashOf(store.slug);
    const refundRate = (h % 10) / 100;
    const recentWarning = h % 9 === 0;
    const verified = store.verified;
    const score =
      (verified ? TRUST.verified : 0) +
      (refundRate < LOW_REFUND_RATE ? TRUST.lowRefunds : 0) +
      (recentWarning ? 0 : TRUST.noWarnings);
    return { verified, refundRate, recentWarning, score };
  }

  private async context(
    authorization: string | undefined,
  ): Promise<FeedContext | MockResult<never>> {
    const viewer = await this.options.stores.viewerOf(authorization);
    if (viewer.error) return viewer.error;
    return this.contextFor(viewer.viewerId ?? null, null);
  }

  /** `personalised` null = the user's consent decides; false = force the non-personalised feed. */
  private async contextFor(userId: string | null, force: boolean | null): Promise<FeedContext> {
    const empty = new Set<string>();
    if (!userId) {
      return {
        userId: null,
        personalised: false,
        interests: empty,
        followedSlugs: empty,
        viewed: empty,
        hidden: empty,
        fewerSellers: empty,
        fewerCategories: empty,
      };
    }
    const consent = (await this.options.personalisationOn?.(userId)) ?? false;
    const personalised = force === false ? false : consent;
    const user = await this.options.auth.findUserById(userId);
    const interests = new Set(personalised ? (user?.interests ?? []) : []);
    const stores = await this.options.stores.allStoreRecords();
    const followedIds = new Set(await this.options.stores.followedStoreIds(userId));
    const followedSlugs = new Set(
      personalised ? stores.filter((s) => followedIds.has(s.id)).map((s) => s.slug) : [],
    );
    const since = this.now() - MATCH_LOOKBACK_DAYS * DAY;
    const viewed = new Set(
      personalised
        ? (this.db.views[userId] ?? []).filter((v) => v.at >= since).map((v) => v.category)
        : [],
    );
    const live = this.activeFeedback(userId);
    return {
      userId,
      personalised,
      interests,
      followedSlugs,
      viewed,
      hidden: new Set(live.filter((f) => f.action === 'not_interested').map((f) => f.target)),
      fewerSellers: new Set(
        live.filter((f) => f.action === 'fewer_from_seller').map((f) => f.target),
      ),
      fewerCategories: new Set(
        live.filter((f) => f.action === 'fewer_like_this').map((f) => f.target),
      ),
    };
  }

  /** Feedback still in force: not interested for good, "show fewer" for 30 days. */
  private activeFeedback(userId: string) {
    const since = this.now() - FEEDBACK_DAYS * DAY;
    return this.db.feedback.filter(
      (f) => f.userId === userId && !f.undone && (f.action === 'not_interested' || f.at >= since),
    );
  }

  /** Weights in use: with personalisation off, the match weight moves to velocity and recency. */
  private weightsFor(personalised: boolean): FeedWeightValues {
    const w = this.db.weights.values;
    if (personalised) return w;
    const share = w.velocity + w.recency || 1;
    return {
      recency: w.recency + (w.match * w.recency) / share,
      velocity: w.velocity + (w.match * w.velocity) / share,
      rating: w.rating,
      trust: w.trust,
      match: 0,
    };
  }

  private scoreProduct(
    p: ProductRecord,
    cat: Catalogue,
    ctx: FeedContext,
    maxLog: number,
    weights: FeedWeightValues,
  ): FeedScoreBreakdown {
    const store = cat.stores.get(p.storeSlug)!;
    const ageDays = Math.max(0, (this.now() - Date.parse(p.publishedAt ?? p.createdAt)) / DAY);
    const recency = Math.pow(0.5, ageDays / RECENCY_HALF_LIFE_DAYS);
    const velocity = maxLog > 0 ? Math.log1p(cat.sales.get(p.id) ?? 0) / maxLog : 0;
    const rating = NEUTRAL_RATING;
    const trust = this.trustOf(store).score;
    const category = p.categorySlug ?? '';
    const match =
      ctx.interests.has(category) || ctx.followedSlugs.has(p.storeSlug)
        ? MATCH.interestOrFollowed
        : ctx.viewed.has(category)
          ? MATCH.viewedCategory
          : 0;
    let multiplier = 1;
    if (ctx.fewerSellers.has(p.storeSlug)) multiplier *= FEWER_FROM_SELLER;
    if (ctx.fewerCategories.has(category)) multiplier *= FEWER_LIKE_THIS;
    const score =
      (weights.recency * recency +
        weights.velocity * velocity +
        weights.rating * rating +
        weights.trust * trust +
        weights.match * match) *
      multiplier;
    return {
      recency: round(recency),
      velocity: round(velocity),
      rating,
      trust: round(trust),
      match,
      multiplier: round(multiplier),
      score: round(score),
    };
  }

  private productReason(
    p: ProductRecord,
    cat: Catalogue,
    ctx: FeedContext,
    b: FeedScoreBreakdown,
  ): FeedReason {
    const category = p.categorySlug ?? '';
    const ageDays = (this.now() - Date.parse(p.publishedAt ?? p.createdAt)) / DAY;
    if (ctx.personalised && ctx.followedSlugs.has(p.storeSlug) && ageDays <= 14) {
      return { code: 'new_from_followed', text: 'New from a store you follow' };
    }
    if (ctx.personalised && (ctx.interests.has(category) || ctx.viewed.has(category))) {
      const name = categoryName(category);
      if (name) return { code: 'because_you_like', text: `Because you like ${name}` };
    }
    if (b.velocity >= 0.6) return { code: 'trending', text: 'Trending this week' };
    if (ageDays <= 7) return { code: 'new_arrival', text: 'New on Nexa' };
    const city = cityOf(cat.stores.get(p.storeSlug)?.location ?? null);
    if (city) return { code: 'popular_near_you', text: `Popular in ${city}` };
    return { code: 'trending', text: 'Popular on Nexa' };
  }

  private liveCollections() {
    return this.db.collections.filter((c) => this.collectionStatus(c) === 'live');
  }

  /** The full ordered feed for this person (before paging), with featured items merged in. */
  private async buildFeed(ctx: FeedContext, withBreakdown = false): Promise<Entry[]> {
    const cat = await this.catalogue();
    const weights = this.weightsFor(ctx.personalised);
    let maxSales = 0;
    for (const p of cat.products) maxSales = Math.max(maxSales, cat.sales.get(p.id) ?? 0);
    const maxLog = Math.log1p(maxSales);

    // Products, scored.
    const scored = cat.products
      .filter((p) => !ctx.hidden.has(`fi_${p.id}`))
      .map((p) => {
        const b = this.scoreProduct(p, cat, ctx, maxLog, weights);
        return { p, b };
      })
      .sort(
        (a, b) =>
          b.b.score - a.b.score ||
          Date.parse(b.p.publishedAt ?? b.p.createdAt) -
            Date.parse(a.p.publishedAt ?? a.p.createdAt) ||
          a.p.id.localeCompare(b.p.id),
      );

    // Cold start: personalised, interests chosen, nothing seen or followed yet → a third each of
    // trending, new arrivals and the interests (each list in its own server order).
    let ordered = scored;
    if (ctx.personalised && ctx.interests.size && !ctx.viewed.size && !ctx.followedSlugs.size) {
      const byTrending = [...scored].sort((a, b) => b.b.velocity - a.b.velocity);
      const byNew = [...scored].sort((a, b) => b.b.recency - a.b.recency);
      const byInterest = scored.filter((s) => s.b.match > 0);
      const lists = [byTrending, byNew, byInterest];
      const seen = new Set<string>();
      const mixed: typeof scored = [];
      for (let i = 0; mixed.length < scored.length && i < scored.length; i++) {
        for (const list of lists) {
          const next = list[i];
          if (next && !seen.has(next.p.id)) {
            seen.add(next.p.id);
            mixed.push(next);
          }
        }
      }
      for (const s of scored) if (!seen.has(s.p.id)) mixed.push(s);
      ordered = mixed;
    }

    const productEntries: Entry[] = ordered.map(({ p, b }) => ({
      kind: 'product',
      id: p.id,
      seller: p.storeSlug,
      reason: this.productReason(p, cat, ctx, b),
      breakdown: withBreakdown ? b : null,
      featured: false,
    }));

    // Stores worth a look (not ones already followed), scored on their products.
    const liveCount = new Map<string, number>();
    const storeSales = new Map<string, number>();
    for (const p of cat.products) {
      liveCount.set(p.storeSlug, (liveCount.get(p.storeSlug) ?? 0) + 1);
      storeSales.set(p.storeSlug, (storeSales.get(p.storeSlug) ?? 0) + (cat.sales.get(p.id) ?? 0));
    }
    let maxStoreSales = 0;
    for (const v of storeSales.values()) maxStoreSales = Math.max(maxStoreSales, v);
    const followedIds = ctx.userId
      ? new Set(await this.options.stores.followedStoreIds(ctx.userId))
      : new Set<string>();
    const storeEntries: Entry[] = [...cat.stores.values()]
      .filter(
        (s) =>
          !this.blocked(s) &&
          (liveCount.get(s.slug) ?? 0) >= 2 &&
          !followedIds.has(s.id) &&
          !ctx.hidden.has(`fi_st_${s.id}`),
      )
      .map((s) => {
        const velocity =
          maxStoreSales > 0
            ? Math.log1p(storeSales.get(s.slug) ?? 0) / Math.log1p(maxStoreSales)
            : 0;
        const trust = this.trustOf(s).score;
        const match = ctx.interests.has(s.category?.slug ?? '') ? 1 : 0;
        const multiplier = ctx.fewerSellers.has(s.slug) ? FEWER_FROM_SELLER : 1;
        const score =
          (weights.velocity * velocity + weights.trust * trust + weights.match * match) *
          multiplier;
        return { s, score, velocity, trust, match, multiplier };
      })
      .sort((a, b) => b.score - a.score || a.s.id.localeCompare(b.s.id))
      .map(({ s, score, velocity, trust, match, multiplier }) => {
        const city = cityOf(s.location);
        return {
          kind: 'store',
          id: s.id,
          seller: s.slug,
          reason: city
            ? { code: 'popular_near_you', text: `Popular in ${city}` }
            : { code: 'trending', text: 'Popular on Nexa' },
          breakdown: withBreakdown
            ? {
                recency: 0,
                velocity: round(velocity),
                rating: NEUTRAL_RATING,
                trust: round(trust),
                match,
                multiplier,
                score: round(score),
              }
            : null,
          featured: false,
        } satisfies Entry;
      });

    // Featured slots (fixed positions) and collections.
    const slots = (await this.options.feedSlots?.()) ?? [];
    const featuredAt = new Map<number, Entry>();
    const featuredIds = new Set<string>();
    for (const slot of slots) {
      if (slot.kind === 'product') {
        const p = cat.byId.get(slot.id);
        if (!p) continue; // hidden: not live any more, sold out or seller blocked
        featuredAt.set(slot.position, {
          kind: 'product',
          id: p.id,
          seller: p.storeSlug,
          reason: { code: 'featured', text: 'Picked by the Nexa team' },
          breakdown: null,
          featured: true,
        });
        featuredIds.add(`p:${p.id}`);
      } else {
        const c = this.liveCollections().find((x) => x.id === slot.id);
        if (!c) continue;
        featuredAt.set(slot.position, {
          kind: 'collection',
          id: c.id,
          seller: null,
          reason: { code: 'featured', text: 'Picked by the Nexa team' },
          breakdown: null,
          featured: true,
        });
        featuredIds.add(`c:${c.id}`);
      }
    }
    const collectionEntries: Entry[] = this.flag('featuredCollections')
      ? this.liveCollections()
          .filter((c) => !featuredIds.has(`c:${c.id}`) && !ctx.hidden.has(`fi_col_${c.id}`))
          .map((c) => ({
            kind: 'collection',
            id: c.id,
            seller: null,
            reason: { code: 'collection', text: 'A collection from the Nexa team' },
            breakdown: null,
            featured: false,
          }))
      : [];

    // Organic order: products, a store card every 8th place, a collection every 20th.
    const organic: Entry[] = [];
    const products = productEntries.filter((e) => !featuredIds.has(`p:${e.id}`));
    let pi = 0;
    let si = 0;
    let ci = 0;
    while (
      organic.length < FEED_MAX_ITEMS * 2 &&
      (pi < products.length || si < storeEntries.length)
    ) {
      const place = organic.length + 1;
      if (place % 20 === 10 && ci < collectionEntries.length)
        organic.push(collectionEntries[ci++]!);
      else if (place % 8 === 0 && si < storeEntries.length) organic.push(storeEntries[si++]!);
      else if (pi < products.length) organic.push(products[pi++]!);
      else if (si < storeEntries.length) organic.push(storeEntries[si++]!);
      else break;
    }
    return this.assemble(organic, featuredAt);
  }

  /**
   * Pages of FEED_PAGE_SIZE with at most FEED_MAX_PER_SELLER items per seller on each page
   * (featured items don't count), featured entries at their fixed positions. An item that
   * would break the seller rule waits for a later page.
   */
  private assemble(organic: Entry[], featuredAt: Map<number, Entry>): Entry[] {
    const out: Entry[] = [];
    const deferred: Entry[] = [];
    let next = 0;
    let perSeller = new Map<string, number>();
    const fits = (e: Entry) => !e.seller || (perSeller.get(e.seller) ?? 0) < FEED_MAX_PER_SELLER;
    const take = (e: Entry) => {
      out.push(e);
      if (e.seller) perSeller.set(e.seller, (perSeller.get(e.seller) ?? 0) + 1);
    };
    while (out.length < FEED_MAX_ITEMS) {
      const position = out.length + 1;
      if ((position - 1) % FEED_PAGE_SIZE === 0) perSeller = new Map();
      const featured = featuredAt.get(position);
      if (featured) {
        out.push(featured);
        continue;
      }
      const d = deferred.findIndex(fits);
      if (d >= 0) {
        take(deferred.splice(d, 1)[0]!);
        continue;
      }
      let placed = false;
      while (next < organic.length) {
        const e = organic[next++]!;
        if (fits(e)) {
          take(e);
          placed = true;
          break;
        }
        deferred.push(e);
      }
      if (!placed) break;
    }
    return out;
  }

  private async serialise(entries: Entry[], ctx: FeedContext): Promise<FeedItem[]> {
    const cat = await this.catalogue();
    const items: FeedItem[] = [];
    for (const e of entries) {
      const base = {
        reason: e.reason,
        featured: e.featured ? { kind: 'editorial' as const, label: 'Featured' } : null,
      };
      if (e.kind === 'product') {
        const p = cat.byId.get(e.id);
        if (!p || ctx.hidden.has(`fi_${p.id}`)) continue;
        items.push({
          id: `fi_${p.id}`,
          kind: 'product',
          product: this.options.products.summaryOf(p),
          store: null,
          collection: null,
          ...base,
          actions:
            ctx.userId && !e.featured
              ? ['not_interested', 'fewer_from_seller', 'fewer_like_this']
              : [],
        });
      } else if (e.kind === 'store') {
        const s = [...cat.stores.values()].find((x) => x.id === e.id);
        if (!s || this.blocked(s) || ctx.hidden.has(`fi_st_${s.id}`)) continue;
        items.push({
          id: `fi_st_${s.id}`,
          kind: 'store',
          product: null,
          store: this.options.stores.storeSummary(s),
          collection: null,
          ...base,
          actions: ctx.userId ? ['not_interested', 'fewer_from_seller'] : [],
        });
      } else {
        const c = this.liveCollections().find((x) => x.id === e.id);
        if (!c || ctx.hidden.has(`fi_col_${c.id}`)) continue;
        items.push({
          id: `fi_col_${c.id}`,
          kind: 'collection',
          product: null,
          store: null,
          collection: this.collectionSummary(c, cat),
          ...base,
          actions: ctx.userId && !e.featured ? ['not_interested'] : [],
        });
      }
    }
    return items;
  }

  private async trendingFallback(ctx: FeedContext): Promise<FeedItem[]> {
    const cat = await this.catalogue();
    return cat.products
      .filter((p) => (cat.sales.get(p.id) ?? 0) > 0)
      .sort(
        (a, b) =>
          (cat.sales.get(b.id) ?? 0) - (cat.sales.get(a.id) ?? 0) || a.id.localeCompare(b.id),
      )
      .slice(0, FEED_PAGE_SIZE)
      .map((p) => ({
        id: `fi_${p.id}`,
        kind: 'product' as const,
        product: this.options.products.summaryOf(p),
        store: null,
        collection: null,
        reason: { code: 'trending' as const, text: 'Trending this week' },
        featured: null,
        actions: ctx.userId ? (['not_interested'] as FeedFeedbackAction[]) : [],
      }));
  }

  // ── GET /v1/feed ──────────────────────────────────────────────────────────

  async feed(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<MockResult<FeedPage>> {
    await this.ensureLoaded();
    if (!this.flag('forYouFeed')) return err(404, 'FEATURE_OFF', 'This isn’t available yet.');
    if (this.feedLatencyMs > 0) await new Promise((r) => setTimeout(r, this.feedLatencyMs));
    const ctx = await this.context(authorization);
    if ('status' in ctx) return ctx;
    if (this.feedMode === 'unavailable') {
      return err(
        503,
        'FEED_UNAVAILABLE',
        'Your feed isn’t available right now. Here’s what’s trending.',
      );
    }
    if (this.feedMode === 'fallback') {
      return ok({
        data: await this.trendingFallback(ctx),
        nextCursor: null,
        personalised: false,
        fallback: 'trending',
        note: 'We couldn’t load your feed just now, so here’s what’s trending.',
      });
    }
    const key = `${ctx.userId ?? 'guest'}:${ctx.personalised}`;
    const cursor = query.get('cursor');
    let snapshotId: string;
    let offset = 0;
    if (cursor) {
      const m = /^fd_([a-z0-9]+)_([a-z0-9]+)$/.exec(cursor);
      const snap = m ? this.snapshots.get(m[1]!) : undefined;
      if (!m || !snap || snap.key !== key || this.now() - snap.createdAt > 30 * 60_000) {
        return err(400, 'VALIDATION_ERROR', 'That page has expired. Pull to refresh.');
      }
      snapshotId = m[1]!;
      offset = parseInt(m[2]!, 36);
    } else {
      const started = performance.now();
      const entries = await this.buildFeed(ctx);
      this.feedTimings.push(performance.now() - started);
      if (this.feedTimings.length > 200) this.feedTimings.shift();
      snapshotId = (++this.snapshotSeq).toString(36);
      this.snapshots.set(snapshotId, {
        key,
        entries,
        personalised: ctx.personalised,
        createdAt: this.now(),
      });
      while (this.snapshots.size > 100) this.snapshots.delete(this.snapshots.keys().next().value!);
    }
    const snap = this.snapshots.get(snapshotId)!;
    const slice = snap.entries.slice(offset, offset + FEED_PAGE_SIZE);
    const end = offset + FEED_PAGE_SIZE;
    return ok({
      data: await this.serialise(slice, ctx),
      nextCursor: end < snap.entries.length ? `fd_${snapshotId}_${end.toString(36)}` : null,
      personalised: ctx.personalised,
      fallback: null,
      note: null,
    });
  }

  /** p95 of recent feed builds (ms), for the 400 ms target check. */
  feedP95() {
    if (!this.feedTimings.length) return 0;
    const sorted = [...this.feedTimings].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]!;
  }

  // ── Feedback ──────────────────────────────────────────────────────────────

  async sendFeedback(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<FeedFeedback>> {
    await this.ensureLoaded();
    const user = await this.options.auth.resolveUser(authorization);
    if (user.error) return user.error;
    const itemId = typeof body.itemId === 'string' ? body.itemId : '';
    const action = body.action as FeedFeedbackAction;
    if (!['not_interested', 'fewer_from_seller', 'fewer_like_this'].includes(action)) {
      return err(400, 'VALIDATION_ERROR', 'Choose what to change.');
    }
    const cat = await this.catalogue();
    let target: string;
    let message: string;
    if (itemId.startsWith('fi_st_')) {
      const s = [...cat.stores.values()].find((x) => x.id === itemId.slice(6));
      if (!s) return err(404, 'NOT_FOUND', 'We couldn’t find that item.');
      if (action === 'fewer_like_this') {
        return err(400, 'VALIDATION_ERROR', 'That isn’t available for this item.');
      }
      target = action === 'not_interested' ? itemId : s.slug;
      message =
        action === 'not_interested'
          ? 'Got it. You won’t see this store here again.'
          : `We’ll show fewer from ${s.name}.`;
    } else if (itemId.startsWith('fi_col_')) {
      const c = this.db.collections.find((x) => x.id === itemId.slice(7));
      if (!c) return err(404, 'NOT_FOUND', 'We couldn’t find that item.');
      if (action !== 'not_interested') {
        return err(400, 'VALIDATION_ERROR', 'That isn’t available for this item.');
      }
      target = itemId;
      message = 'Got it. You won’t see this collection here again.';
    } else if (itemId.startsWith('fi_')) {
      const p = cat.byId.get(itemId.slice(3));
      if (!p) return err(404, 'NOT_FOUND', 'We couldn’t find that item.');
      if (action === 'not_interested') {
        target = itemId;
        message = 'Got it. You won’t see this again.';
      } else if (action === 'fewer_from_seller') {
        target = p.storeSlug;
        message = `We’ll show fewer from ${cat.stores.get(p.storeSlug)?.name ?? 'this store'}.`;
      } else {
        target = p.categorySlug ?? '';
        const name = categoryName(p.categorySlug);
        message = name ? `We’ll show fewer ${name} items.` : 'We’ll show fewer like this.';
      }
    } else {
      return err(404, 'NOT_FOUND', 'We couldn’t find that item.');
    }
    const record: FeedbackRecord = {
      id: this.id('ffb'),
      userId: user.user.id,
      action,
      itemId,
      target,
      at: this.now(),
      undone: false,
    };
    this.db.feedback.push(record);
    await this.persist();
    return ok({ id: record.id, action, message }, 201);
  }

  async undoFeedback(authorization: string | undefined, id: string) {
    await this.ensureLoaded();
    const user = await this.options.auth.resolveUser(authorization);
    if (user.error) return user.error;
    const record = this.db.feedback.find((f) => f.id === id && f.userId === user.user.id);
    if (!record) return err(404, 'NOT_FOUND', 'We couldn’t find that.');
    record.undone = true;
    await this.persist();
    return ok({ id, undone: true });
  }

  /**
   * F11 events (POST /v1/events): remember which categories a signed-in person looks at, only
   * while their personalisation consent is on. Only the category and time are kept.
   */
  async noteEvents(authorization: string | undefined, events: unknown) {
    if (!authorization || !Array.isArray(events)) return;
    await this.ensureLoaded();
    const user = await this.options.auth.resolveUser(authorization);
    if (user.error) return;
    if (!((await this.options.personalisationOn?.(user.user.id)) ?? false)) return;
    const list = (this.db.views[user.user.id] ??= []);
    let changed = false;
    for (const e of events as { type?: string; productId?: string | null }[]) {
      if (!e?.productId || !['product_view', 'buy_tapped', 'feed_click'].includes(e.type ?? '')) {
        continue;
      }
      const record = await this.options.products.record(e.productId);
      if (record?.categorySlug) {
        list.push({ category: record.categorySlug, at: this.now() });
        changed = true;
      }
    }
    if (list.length > 100) list.splice(0, list.length - 100);
    if (changed) await this.persist();
  }

  // ── Leaderboards ──────────────────────────────────────────────────────────

  private excludedSlugs() {
    return new Set(this.db.exclusions.filter((e) => !e.removedAt).map((e) => e.storeSlug));
  }

  private async periodSales(period: LeaderboardPeriod, cat: Catalogue) {
    if (period === 'week') return cat.sales;
    // The mock keeps only 7 days of sales: a month adds a steady share of all-time sales.
    const month = new Map<string, number>();
    for (const p of cat.products) {
      const n = (cat.sales.get(p.id) ?? 0) * 3 + Math.round(p.salesCount * 0.15);
      if (n > 0) month.set(p.id, n);
    }
    return month;
  }

  private change(id: string, period: LeaderboardPeriod, rank: number): LeaderboardChange {
    const h = hashOf(`${id}:${period}`);
    if (h % 13 === 0) return { direction: 'new', label: 'New' };
    const delta = (h % 7) - 3;
    const prev = Math.max(1, rank + delta);
    const moved = prev - rank;
    if (moved > 0) return { direction: 'up', label: `Up ${moved}` };
    if (moved < 0) return { direction: 'down', label: `Down ${-moved}` };
    return { direction: 'same', label: 'No change' };
  }

  private badge(rank: number, total: number): LeaderboardBadge | null {
    if (rank <= Math.floor(total * 0.01)) return { code: 'top_1', label: 'Top 1%' };
    if (rank <= Math.floor(total * 0.05)) return { code: 'top_5', label: 'Top 5%' };
    if (rank <= Math.floor(total * 0.1)) return { code: 'top_10', label: 'Top 10%' };
    return null;
  }

  private parseLeaderboard(query: Map<string, string>) {
    const period = (query.get('period') ?? 'week') as LeaderboardPeriod;
    if (period !== 'week' && period !== 'month') {
      return err(400, 'VALIDATION_ERROR', 'Choose this week or this month.');
    }
    const category = query.get('category') || null;
    if (category && !ALL_CATEGORIES.some((c) => c.slug === category)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a category from the list.');
    }
    const cursor = query.get('cursor');
    const offset = cursor ? parseInt(cursor.replace(/^lb_/, ''), 36) : 0;
    if (Number.isNaN(offset) || offset < 0) return err(400, 'VALIDATION_ERROR', 'Invalid cursor.');
    return { period, category, offset };
  }

  private async rankedStores(period: LeaderboardPeriod, category: string | null, cat: Catalogue) {
    const sales = await this.periodSales(period, cat);
    const totals = new Map<string, number>();
    for (const p of cat.products) {
      const n = sales.get(p.id) ?? 0;
      if (n) totals.set(p.storeSlug, (totals.get(p.storeSlug) ?? 0) + n);
    }
    const excluded = this.excludedSlugs();
    const hidden = await this.options.leaderboardPrivacy.hiddenSellers();
    return [...cat.stores.values()]
      .filter(
        (s) =>
          !this.blocked(s) &&
          !hidden.has(s.ownerId) &&
          !excluded.has(s.slug) &&
          (!category || s.category?.slug === category) &&
          (totals.get(s.slug) ?? 0) >= LEADERBOARD_MIN_SALES,
      )
      .sort(
        (a, b) => (totals.get(b.slug) ?? 0) - (totals.get(a.slug) ?? 0) || a.id.localeCompare(b.id),
      );
  }

  private async me(
    authorization: string | undefined,
    period: LeaderboardPeriod,
    category: string | null,
    cat: Catalogue,
  ): Promise<LeaderboardMe | null> {
    const viewer = await this.options.stores.viewerOf(authorization);
    if (viewer.error || !viewer.viewerId) return null;
    const store = [...cat.stores.values()].find((s) => s.ownerId === viewer.viewerId);
    if (!store) return null;
    const when = period === 'week' ? 'this week' : 'this month';
    if ((await this.options.leaderboardPrivacy.hiddenSellers()).has(store.ownerId)) {
      return {
        rank: null,
        change: null,
        badge: null,
        optedOut: true,
        message: 'Your store is hidden from leaderboards. You can show it again any time.',
      };
    }
    if (this.excludedSlugs().has(store.slug) || this.blocked(store)) {
      return {
        rank: null,
        change: null,
        badge: null,
        optedOut: false,
        message: 'Your store isn’t on leaderboards right now.',
      };
    }
    const ranked = await this.rankedStores(period, category, cat);
    const index = ranked.findIndex((s) => s.slug === store.slug);
    if (index < 0) {
      return {
        rank: null,
        change: null,
        badge: null,
        optedOut: false,
        message: `Make ${LEADERBOARD_MIN_SALES} sales ${when} to be ranked.`,
      };
    }
    const rank = index + 1;
    return {
      rank,
      change: this.change(store.id, period, rank),
      badge: this.badge(rank, ranked.length),
      optedOut: false,
      message: `Your store is number ${rank} ${when}.`,
    };
  }

  private meta(period: LeaderboardPeriod) {
    return {
      period,
      periodLabel: period === 'week' ? 'This week' : 'This month',
      updatedAt: new Date(this.now() - (this.now() % 3_600_000)).toISOString(),
    };
  }

  async topCreators(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<MockResult<CreatorLeaderboardPage>> {
    await this.ensureLoaded();
    if (!this.flag('leaderboards')) return err(404, 'FEATURE_OFF', 'This isn’t available yet.');
    const parsed = this.parseLeaderboard(query);
    if ('status' in parsed) return parsed;
    const cat = await this.catalogue();
    const ranked = (await this.rankedStores(parsed.period, parsed.category, cat)).slice(0, 100);
    const page = ranked.slice(parsed.offset, parsed.offset + 20);
    const end = parsed.offset + 20;
    return ok({
      ...this.meta(parsed.period),
      me: await this.me(authorization, parsed.period, parsed.category, cat),
      data: page.map((s, i) => {
        const rank = parsed.offset + i + 1;
        return {
          rank,
          change: this.change(s.id, parsed.period, rank),
          badge: this.badge(rank, ranked.length),
          store: this.options.stores.storeSummary(s),
        };
      }),
      nextCursor: end < ranked.length ? `lb_${end.toString(36)}` : null,
    });
  }

  async trendingProducts(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<MockResult<ProductLeaderboardPage>> {
    await this.ensureLoaded();
    if (!this.flag('leaderboards')) return err(404, 'FEATURE_OFF', 'This isn’t available yet.');
    const parsed = this.parseLeaderboard(query);
    if ('status' in parsed) return parsed;
    const cat = await this.catalogue();
    const sales = await this.periodSales(parsed.period, cat);
    const excluded = this.excludedSlugs();
    const hidden = await this.options.leaderboardPrivacy.hiddenSellers();
    const ranked = cat.products
      .filter(
        (p) =>
          !hidden.has(cat.stores.get(p.storeSlug)?.ownerId ?? '') &&
          !excluded.has(p.storeSlug) &&
          (!parsed.category || p.categorySlug === parsed.category) &&
          (sales.get(p.id) ?? 0) >= LEADERBOARD_MIN_SALES,
      )
      .sort((a, b) => (sales.get(b.id) ?? 0) - (sales.get(a.id) ?? 0) || a.id.localeCompare(b.id))
      .slice(0, 100);
    const page = ranked.slice(parsed.offset, parsed.offset + 20);
    const end = parsed.offset + 20;
    return ok({
      ...this.meta(parsed.period),
      me: await this.me(authorization, parsed.period, parsed.category, cat),
      data: page.map((p, i) => {
        const rank = parsed.offset + i + 1;
        return {
          rank,
          change: this.change(p.id, parsed.period, rank),
          badge: this.badge(rank, ranked.length),
          product: this.options.products.summaryOf(p),
        };
      }),
      nextCursor: end < ranked.length ? `lb_${end.toString(36)}` : null,
    });
  }

  async updateLeaderboardSettings(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ) {
    await this.ensureLoaded();
    const viewer = await this.options.stores.viewerOf(authorization);
    if (viewer.error) return viewer.error;
    if (!viewer.viewerId) return err(401, 'UNAUTHENTICATED', 'Please sign in again.');
    if (typeof body.optOut !== 'boolean') {
      return err(400, 'VALIDATION_ERROR', 'Send optOut as true or false.');
    }
    const store = (await this.options.stores.allStoreRecords()).find(
      (s) => s.ownerId === viewer.viewerId,
    );
    if (!store) return err(404, 'NOT_FOUND', 'You don’t have a store yet.');
    await this.options.leaderboardPrivacy.setHidden(store.ownerId, body.optOut);
    return ok({
      optOut: body.optOut,
      message: body.optOut
        ? 'Your store won’t show on leaderboards.'
        : 'Your store can show on leaderboards again.',
    });
  }

  // ── Collections ───────────────────────────────────────────────────────────

  collectionStatus(c: CollectionRecord): AdminCollection['status'] {
    if (!c.published) return c.unpublishedAt ? 'unpublished' : 'draft';
    const now = this.now();
    if (c.startsAt !== null && now < c.startsAt) return 'scheduled';
    if (c.endsAt !== null && now >= c.endsAt) return 'ended';
    return 'live';
  }

  private visibleItems(c: CollectionRecord, cat: Catalogue) {
    return c.productIds.flatMap((id) => (cat.byId.has(id) ? [cat.byId.get(id)!] : []));
  }

  private collectionSummary(c: CollectionRecord, cat: Catalogue): CollectionSummary {
    return {
      id: c.id,
      slug: c.slug,
      title: c.title,
      description: c.description,
      coverUrl: c.coverUrl,
      itemCount: this.visibleItems(c, cat).length,
    };
  }

  async listCollections(query: Map<string, string>): Promise<MockResult<CollectionPage>> {
    await this.ensureLoaded();
    if (!this.flag('featuredCollections')) {
      return err(404, 'FEATURE_OFF', 'This isn’t available yet.');
    }
    const cat = await this.catalogue();
    const live = this.liveCollections().filter((c) => this.visibleItems(c, cat).length > 0);
    const cursor = query.get('cursor');
    const offset = cursor ? parseInt(cursor.replace(/^cl_/, ''), 36) : 0;
    if (Number.isNaN(offset)) return err(400, 'VALIDATION_ERROR', 'Invalid cursor.');
    const end = offset + 20;
    return ok({
      data: live.slice(offset, end).map((c) => this.collectionSummary(c, cat)),
      nextCursor: end < live.length ? `cl_${end.toString(36)}` : null,
    });
  }

  async getCollection(slug: string): Promise<MockResult<Collection>> {
    await this.ensureLoaded();
    if (!this.flag('featuredCollections')) {
      return err(404, 'FEATURE_OFF', 'This isn’t available yet.');
    }
    const c = this.db.collections.find((x) => x.slug === slug);
    const status = c ? this.collectionStatus(c) : null;
    if (!c || status === 'draft' || status === 'unpublished' || status === 'scheduled') {
      return err(404, 'COLLECTION_NOT_FOUND', 'We couldn’t find that collection.');
    }
    if (status === 'ended') {
      return err(
        410,
        'COLLECTION_EXPIRED',
        'This collection has ended. Take a look at what’s new instead.',
      );
    }
    const cat = await this.catalogue();
    const items: ProductSummary[] = this.visibleItems(c, cat).map((p) =>
      this.options.products.summaryOf(p),
    );
    return ok({
      ...this.collectionSummary(c, cat),
      curatorNote: c.curatorNote,
      curator: 'The Nexa team',
      startsAt: new Date(c.startsAt ?? c.createdAt).toISOString(),
      endsAt: new Date(c.endsAt ?? this.now()).toISOString(),
      scheduleLabel: c.endsAt ? `Until ${MONTH_DAY.format(c.endsAt)}` : 'On now',
      shareUrl: `https://nexahub.app/c/${c.slug}?src=collection`,
      items: items.slice(0, 48),
    });
  }

  /** Home's "Featured collections" section (only while the flag is on). */
  async homeSection(): Promise<HomeCollectionSection | null> {
    await this.ensureLoaded();
    if (!this.flag('featuredCollections')) return null;
    const cat = await this.catalogue();
    const items = this.liveCollections()
      .filter((c) => this.visibleItems(c, cat).length > 0)
      .slice(0, 10)
      .map((c) => this.collectionSummary(c, cat));
    return items.length
      ? {
          id: 'sec_collections',
          type: 'featured_collections',
          title: 'Featured collections',
          items,
        }
      : null;
  }

  // ── For the admin panel (the admin server checks roles, reasons and audits) ─

  async collections() {
    await this.ensureLoaded();
    await this.catalogue();
    return this.db.collections;
  }

  async adminCollectionItems(c: CollectionRecord): Promise<AdminCollectionItem[]> {
    const cat = await this.catalogue();
    const all = new Map((await this.options.products.allRecords()).map((p) => [p.id, p] as const));
    return c.productIds.map((id) => {
      const p = all.get(id);
      const store = p ? cat.stores.get(p.storeSlug) : undefined;
      return {
        id,
        title: p?.title ?? id,
        storeName: store?.name ?? p?.storeSlug ?? '',
        imageUrl: p?.coverUrl ?? null,
        hiddenReason: cat.byId.has(id)
          ? null
          : !p
            ? 'This product was deleted.'
            : this.blocked(store)
              ? 'The seller isn’t active right now.'
              : 'Not public and live, or sold out.',
      };
    });
  }

  async isLiveProduct(id: string) {
    return (await this.catalogue()).byId.has(id);
  }

  async liveCollection(id: string) {
    await this.ensureLoaded();
    return this.liveCollections().find((c) => c.id === id) ?? null;
  }

  async addCollection(record: Omit<CollectionRecord, 'id'>) {
    await this.ensureLoaded();
    const c = { ...record, id: this.id('col') };
    this.db.collections.push(c);
    await this.persist();
    return c;
  }

  async saveCollections() {
    await this.persist();
  }

  async weights() {
    await this.ensureLoaded();
    return this.db.weights;
  }

  async setWeights(values: FeedWeightValues, actor: AdminActor) {
    await this.ensureLoaded();
    this.db.weights = {
      values,
      version: this.db.weights.version + 1,
      updatedBy: actor,
      updatedAt: this.now(),
    };
    this.snapshots.clear();
    await this.persist();
    return this.db.weights;
  }

  async exclusions() {
    await this.ensureLoaded();
    return this.db.exclusions;
  }

  async addExclusion(storeSlug: string, reason: string, actor: AdminActor) {
    await this.ensureLoaded();
    const e: ExclusionRecord = {
      id: this.id('lbx'),
      storeSlug,
      reason,
      createdBy: actor,
      createdAt: this.now(),
      removedAt: null,
      removedBy: null,
      version: 1,
    };
    this.db.exclusions.push(e);
    await this.persist();
    return e;
  }

  async saveExclusions() {
    await this.persist();
  }

  async storeBySlug(slug: string) {
    return (await this.options.stores.allStoreRecords()).find((s) => s.slug === slug) ?? null;
  }

  /** "Preview feed as user": page 1 with the score parts (admin debug only). */
  async preview(userId: string | null, personalised: boolean | null) {
    await this.ensureLoaded();
    if (userId && !(await this.options.auth.findUserById(userId))) return null;
    const ctx = await this.contextFor(userId, personalised);
    const entries = (await this.buildFeed(ctx, true)).slice(0, FEED_PAGE_SIZE);
    const cat = await this.catalogue();
    const items: FeedPreviewItem[] = entries.map((e, i) => {
      let title = e.id;
      let storeName: string | null = null;
      if (e.kind === 'product') {
        const p = cat.byId.get(e.id);
        title = p?.title ?? e.id;
        storeName = cat.stores.get(p?.storeSlug ?? '')?.name ?? null;
      } else if (e.kind === 'store') {
        const s = [...cat.stores.values()].find((x) => x.id === e.id);
        title = s?.name ?? e.id;
        storeName = s?.name ?? null;
      } else {
        title = this.db.collections.find((c) => c.id === e.id)?.title ?? e.id;
      }
      return {
        position: i + 1,
        kind: e.kind,
        title,
        storeName,
        reason: e.reason,
        featured: e.featured ? { kind: 'editorial', label: 'Featured' } : null,
        breakdown: e.breakdown,
      };
    });
    return { personalised: ctx.personalised, items };
  }

  /** The store summary for a slug (admin views). */
  async storeSummaryOf(slug: string): Promise<StoreSummary | null> {
    const s = await this.storeBySlug(slug);
    return s ? this.options.stores.storeSummary(s) : null;
  }
}

export { FEED_FEATURED_POSITIONS, FEED_PAGE_SIZE, FEED_MAX_PER_SELLER };
