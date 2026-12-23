import type {
  Me,
  BadgeCode,
  BadgeCriteria,
  BadgeCriterion,
  MyBadge,
  MyBadges,
  NotificationEvent,
  NotificationTarget,
  OwnReview,
  OwnReviewStatus,
  Product,
  ProductSummary,
  PublicBadge,
  RatingCompact,
  RatingSummary,
  Review,
  ReviewAnalytics,
  ReviewEligibility,
  ReviewEligibilityCode,
  ReviewProductRef,
  ReviewReportReason,
  ReviewWaiting,
  SellerReview,
  Store,
  StoreSummary,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockDisputeServer } from '../disputes/server';
import { DIGITAL_HOLD_DAYS, type MockEarningsServer } from '../earnings/server';
import type { ProductRecord, StoreRecord } from '../fixtures';
import type { MockLibraryServer } from '../library/server';
import { mockLog as logger } from '../log';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';
import type { MockPhysicalOrderServer } from '../physical/orders';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { badgeFixtures, fixtureSellerFacts, seedReviews } from './fixtures';
import { fixtureDevices, linkSignals, type LinkSignal } from './signals';
import { featureOff } from '../feature-off';

/**
 * R11 reviews and badges (all proposed), acting like the real server:
 * - Only the buyer of a COMPLETED order reviews it, once. Digital: opened, or the hold period
 *   ended; physical: confirmed. Refunded orders can't review; a refund after the review hides
 *   it ("Hidden because the order was refunded") and takes it out of the average.
 * - Averages, counts and distributions are calculated here and CACHED: a change marks the cache
 *   dirty and it is rebuilt `aggregateDelayMs` later (20 s; "within a minute"). Product and
 *   store responses read the cache synchronously through hooks; nothing recalculates per read.
 * - Fake reviews: a buyer linked to the store owner (phone, device, bank account) can't review
 *   (CANNOT_REVIEW_OWN); 10 reviews per buyer per day; 5 reports per user per day; a burst of
 *   one-star reviews from new accounts raises a bombing alert for the admin panel.
 * - Badges: a nightly job (Lagos midnight on the mock clock, or "Run now") checks the criteria.
 *   Verified needs an admin's approval; 100+ sold is automatic. Strikes and tier drops remove
 *   Verified at once; a high dispute rate sends it to an admin.
 * - Behind `reviews` and `sellerBadges` (off): with them off, products and stores carry no
 *   rating or badges and every endpoint answers 404.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const REVIEW_RULES = {
  minimumForAverage: 3,
  windowDays: 60,
  editDays: 7,
  textMin: 10,
  textMax: 1000,
  replyMax: 1000,
  maxPhotos: 3,
  reviewsPerDay: 10,
  reportsPerDay: 5,
  bombing: { oneStars: 5, withinMs: HOUR, accountYoungerThanDays: 14 },
  reminderAfterDays: 7,
} as const;

const DEFAULT_CRITERIA: BadgeCriteria = {
  verifiedMinTier: 1,
  verifiedMinDays: 90,
  verifiedMinSales: 20,
  verifiedMaxDisputeRatePct: 2,
  verifiedReviewDisputeRatePct: 5,
  strikeFreeDays: 90,
  soldBadgeMinSales: 100,
  version: 1,
};

const PROMPT = 'How was it?';
const NAME_LINE = 'Your first name and initial will show with your review.';
const REPLY_GUIDANCE = [
  'Thank them, and keep it short.',
  'Answer the point they made; say what you changed if you changed something.',
  'Never share phone numbers, emails or links, and never ask them to change their rating.',
];

const BADGE_TEXT: Record<'verified' | 'sold_100', { label: string; explainer: string }> = {
  verified: {
    label: 'Verified seller',
    explainer:
      'Nexa checked this seller: their identity is verified, they have a record of sales on Nexa with few disputes, and a person at Nexa approved the badge.',
  },
  sold_100: {
    label: '100+ sold',
    explainer:
      'This seller has completed more than 100 sales on Nexa (refunded orders don’t count).',
  },
};

type ReviewState = 'published' | 'held' | 'hidden' | 'removed' | 'hidden_refunded' | 'deleted';
type ModStatus = 'open' | 'kept' | 'hidden' | 'removed';

type ReviewRecord = {
  id: string;
  orderId: string;
  userId: string;
  reviewerName: string;
  accountCreatedAt: number;
  productId: string;
  productSlug: string;
  productTitle: string;
  productImage: string | null;
  storeSlug: string;
  rating: number;
  text: string | null;
  photos: string[];
  variantLabel: string | null;
  createdAt: number;
  editedAt: number | null;
  edits: number;
  state: ReviewState;
  heldBy: string | null;
  reply: { text: string; createdAt: number; editedAt: number | null } | null;
  reports: { userId: string; reason: ReviewReportReason; detail: string | null; at: number }[];
  modStatus: ModStatus | null;
  decidedNote: string | null;
  version: number;
};

type Agg = { count: number; sum: number; dist: [number, number, number, number, number] };

type AlertRecord = {
  id: string;
  productId: string;
  storeSlug: string;
  reviewIds: string[];
  windowStart: number;
  windowEnd: number;
  status: 'open' | 'hidden_all' | 'dismissed';
  raisedAt: number;
  version: number;
};

export type CandidateRecord = {
  id: string;
  userId: string;
  storeSlug: string;
  storeName: string;
  badge: BadgeCode;
  status: 'pending' | 'awarded' | 'rejected' | 'revoked';
  criteria: BadgeCriterion[];
  foundAt: number;
  decidedAt: number | null;
  note: string | null;
  version: number;
};

type Db = {
  reviews: Record<string, ReviewRecord>;
  alerts: Record<string, AlertRecord>;
  candidates: Record<string, CandidateRecord>;
  /** storeSlug → badges the store holds now. */
  held: Record<string, BadgeCode[]>;
  criteria: BadgeCriteria;
  /** orderId → review requests sent (the first, then at most one reminder). */
  requests: Record<string, { sent: number; lastAt: number }>;
  dirtyAt: number | null;
  lastJobAt: number | null;
  lastRequestScanAt: number;
  seq: number;
};

type Cache = { products: Map<string, Agg>; stores: Map<string, Agg>; builtAt: number };

export type ReviewNotice = {
  event: NotificationEvent;
  userId: string;
  target: NotificationTarget;
  productTitle?: string;
  buyerFirstName?: string;
  detail?: string;
};

export type MockReviewServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  orders: MockOrderServer;
  library: MockLibraryServer;
  earnings: MockEarningsServer;
  disputes: MockDisputeServer;
  persistence: MockPersistence;
  flagOn?: (flag: string) => boolean;
  now?: () => number;
  /** How long after a change the cached averages are rebuilt (default 20 s). */
  aggregateDelayMs?: number;
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const notFound = () => err(404, 'NOT_FOUND', 'We couldn’t find that.');
const off = () => featureOff();

const emptyAgg = (): Agg => ({ count: 0, sum: 0, dist: [0, 0, 0, 0, 0] });
/** One decimal, the way the server rounds (the app never rounds). */
const round1 = (n: number) => Math.round(n * 10) / 10;

const ELIGIBILITY_TEXT: Record<ReviewEligibilityCode, string> = {
  NOT_A_VERIFIED_PURCHASE: 'Only people who bought this can review it.',
  ORDER_NOT_COMPLETED: 'You can review this once the order is complete.',
  ORDER_REFUNDED: 'This order was refunded, so it can’t be reviewed.',
  ALREADY_REVIEWED: 'You’ve already reviewed this order.',
  REVIEW_WINDOW_CLOSED: 'Reviews close 60 days after an order is complete.',
  CANNOT_REVIEW_OWN: 'You can’t review your own store.',
  NOT_REVIEWABLE: 'Tips and memberships can’t be reviewed.',
};
const ELIGIBILITY_STATUS: Record<ReviewEligibilityCode, number> = {
  NOT_A_VERIFIED_PURCHASE: 403,
  CANNOT_REVIEW_OWN: 403,
  ORDER_NOT_COMPLETED: 409,
  ORDER_REFUNDED: 409,
  ALREADY_REVIEWED: 409,
  REVIEW_WINDOW_CLOSED: 409,
  NOT_REVIEWABLE: 409,
};

type Facts = {
  orderId: string;
  userId: string;
  ownerId: string | null;
  product: ReviewProductRef;
  storeName: string;
  physical: boolean;
  variantLabel: string | null;
  code: ReviewEligibilityCode | null;
  completedAt: number | null;
  existing: ReviewRecord | null;
};

export class MockReviewServer {
  private db: Db;
  private cache: Cache = { products: new Map(), stores: new Map(), builtAt: 0 };
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private flagSource: (flag: string) => boolean;
  private keywordHits: (text: string) => string[] = () => [];
  private notifier: (notice: ReviewNotice) => Promise<void> = async () => {};
  private strikesOf: (userId: string) => number = () => 0;
  private tierOf: (userId: string) => Promise<number> = async () => 0;
  private physicalOrders: MockPhysicalOrderServer | null = null;
  /** Synchronous copy of each store's badges for the summary hooks. */
  private readonly delay: number;

  constructor(private readonly options: MockReviewServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.delay = options.aggregateDelayMs ?? 20_000;
    this.db = this.fresh();
    this.rebuild();
    this.flagSource = (flag) => options.flagOn?.(flag) ?? false;
    options.auth.onReset(() => this.reset());
    options.orders.onRefunded((orderId) => this.orderRefunded(orderId));
    options.products.setReviewHooks({
      summary: (p) => this.productSummaryHook(p),
      product: (p) => this.productHook(p),
    });
    options.stores.setReviewHooks({
      summary: (s) => this.storeSummaryHook(s),
      store: (s) => this.storeHook(s),
    });
  }

  // ── Wiring ────────────────────────────────────────────────────────────────

  setFlagSource(flagOn: (flag: string) => boolean) {
    this.flagSource = flagOn;
  }
  /** F12 Part B's screening words (the same list products and tips use). */
  setScreening(keywordHits: (text: string) => string[]) {
    this.keywordHits = keywordHits;
  }
  setNotifier(notifier: (notice: ReviewNotice) => Promise<void>) {
    this.notifier = notifier;
  }
  setSellerFacts(facts: {
    strikesOf: (userId: string) => number;
    tierOf: (userId: string) => Promise<number>;
  }) {
    this.strikesOf = facts.strikesOf;
    this.tierOf = facts.tierOf;
  }
  setPhysicalOrders(physical: MockPhysicalOrderServer) {
    this.physicalOrders = physical;
  }

  reviewsOn() {
    return this.flagSource('reviews');
  }
  badgesOn() {
    return this.flagSource('sellerBadges');
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private fresh(): Db {
    const now = this.now();
    const reviews: Record<string, ReviewRecord> = {};
    for (const s of seedReviews()) {
      const createdAt = now - s.agoMs;
      reviews[s.id] = {
        id: s.id,
        orderId: s.orderId,
        userId: s.userId,
        reviewerName: s.reviewerName,
        accountCreatedAt: createdAt - s.accountAgeDays * DAY,
        productId: s.productId,
        productSlug: '',
        productTitle: '',
        productImage: null,
        storeSlug: '',
        rating: s.rating,
        text: s.text,
        photos: [],
        variantLabel: null,
        createdAt,
        editedAt: null,
        edits: 0,
        state: s.state ?? 'published',
        heldBy: s.heldBy ?? null,
        reply: s.reply
          ? { text: s.reply.text, createdAt: now - s.reply.agoMs, editedAt: null }
          : null,
        reports: (s.reports ?? []).map((r) => ({ ...r, at: now - r.agoMs })),
        modStatus: s.state === 'held' || s.reports?.length ? 'open' : null,
        decidedNote: null,
        version: 1,
      };
    }
    const candidates: Record<string, CandidateRecord> = {};
    const held: Record<string, BadgeCode[]> = {};
    let seq = 1;
    for (const slug of badgeFixtures.verifiedAwarded) {
      held[slug] = ['verified'];
      const id = `bdg_fx_${seq++}`;
      candidates[id] = {
        id,
        userId: '',
        storeSlug: slug,
        storeName: slug,
        badge: 'verified',
        status: 'awarded',
        criteria: [],
        foundAt: now - 20 * DAY,
        decidedAt: now - 19 * DAY,
        note: null,
        version: 2,
      };
    }
    for (const slug of badgeFixtures.verifiedPending) {
      const id = `bdg_fx_${seq++}`;
      candidates[id] = {
        id,
        userId: '',
        storeSlug: slug,
        storeName: slug,
        badge: 'verified',
        status: 'pending',
        criteria: [],
        foundAt: now - 10 * HOUR,
        decidedAt: null,
        note: null,
        version: 1,
      };
    }
    return {
      reviews,
      alerts: {},
      candidates,
      held,
      criteria: { ...DEFAULT_CRITERIA },
      requests: {},
      dirtyAt: null,
      lastJobAt: null,
      lastRequestScanAt: 0,
      seq,
    };
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...this.fresh(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = this.fresh();
      })
      .then(() => this.fillFixtureFacts())
      .catch(() => logger.warn('Mock reviews could not be loaded'));
    return this.loaded;
  }

  /** Product titles and stores for seeded reviews; candidates' names and criteria; badges. */
  private async fillFixtureFacts() {
    for (const r of Object.values(this.db.reviews)) {
      if (r.storeSlug) continue;
      const p = await this.options.products.record(r.productId);
      if (!p) continue;
      r.productSlug = p.slug;
      r.productTitle = p.title;
      r.productImage = p.coverUrl;
      r.storeSlug = p.storeSlug;
    }
    this.rebuild();
  }

  /**
   * Badge state needs the other mocks' facts (tiers, disputes, sales), so it is set up on the
   * first request, never while loading (the disputes mock's own loading can refund a fixture
   * order, which calls back into this mock).
   */
  private primed: Promise<void> | null = null;
  private prime() {
    this.primed ??= (async () => {
      await this.ensureLoaded();
      for (const c of Object.values(this.db.candidates)) {
        if (c.userId) continue;
        const store = await this.options.stores.findStoreRecord(c.storeSlug);
        if (!store) continue;
        c.userId = store.ownerId;
        c.storeName = store.name;
        c.criteria = (await this.verifiedFacts(store)).criteria;
      }
      if (this.db.lastJobAt === null) await this.runJob({ silent: true });
    })();
    return this.primed;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock reviews could not be saved'));
  }

  async reset() {
    this.db = this.fresh();
    this.loaded = null;
    this.primed = null;
    await this.options.persistence.clear();
  }

  async ready() {
    await this.prime();
  }

  private id(prefix: string) {
    this.db.seq += 1;
    return `${prefix}_${this.now().toString(36)}${this.db.seq}`;
  }
  private iso(ms: number) {
    return new Date(ms).toISOString();
  }

  // ── Clock: cache rebuilds, the nightly job, review requests ──────────────

  /** Called before every request (like the memberships mock). */
  async tick() {
    await this.prime();
    const now = this.now();
    let changed = false;
    if (this.db.dirtyAt !== null && now - this.db.dirtyAt >= this.delay) {
      this.rebuild();
      this.db.dirtyAt = null;
      changed = true;
    }
    // Nightly job: once per Lagos day (the mock clock moves with Dev "Advance time").
    if (this.db.lastJobAt !== null && lagosDay(now) !== lagosDay(this.db.lastJobAt)) {
      await this.runJob({ silent: false });
      changed = true;
    }
    if (this.reviewsOn() && now - this.db.lastRequestScanAt >= HOUR) {
      this.db.lastRequestScanAt = now;
      await this.sendReviewRequests();
      changed = true;
    }
    if (changed) await this.persist();
  }

  private markDirty() {
    this.db.dirtyAt ??= this.now();
  }

  /** Rebuild the cached aggregates from public reviews. */
  private rebuild() {
    const products = new Map<string, Agg>();
    const stores = new Map<string, Agg>();
    for (const r of Object.values(this.db.reviews)) {
      if (r.state !== 'published') continue;
      for (const [map, key] of [
        [products, r.productId],
        [stores, r.storeSlug],
      ] as const) {
        if (!key) continue;
        const a = map.get(key) ?? emptyAgg();
        a.count += 1;
        a.sum += r.rating;
        a.dist[r.rating - 1] = (a.dist[r.rating - 1] ?? 0) + 1;
        map.set(key, a);
      }
    }
    this.cache = { products, stores, builtAt: this.now() };
  }

  /** Tests and Dev: rebuild the cache now (the real server's job would run within a minute). */
  async flushAggregates() {
    await this.ensureLoaded();
    this.rebuild();
    this.db.dirtyAt = null;
    await this.persist();
  }

  // ── Aggregate views (from the cache only) ─────────────────────────────────

  private compact(a: Agg | undefined): RatingCompact {
    const agg = a ?? emptyAgg();
    if (agg.count < REVIEW_RULES.minimumForAverage) {
      return { average: null, count: agg.count, label: 'New' };
    }
    const average = round1(agg.sum / agg.count);
    return { average, count: agg.count, label: `${average.toFixed(1)} (${agg.count})` };
  }

  private summaryOf(a: Agg | undefined): RatingSummary {
    const agg = a ?? emptyAgg();
    const reached = agg.count >= REVIEW_RULES.minimumForAverage;
    const average = reached ? round1(agg.sum / agg.count) : null;
    const plural = agg.count === 1 ? 'review' : 'reviews';
    return {
      average,
      count: agg.count,
      distribution: [5, 4, 3, 2, 1].map((stars) => {
        const count = agg.dist[stars - 1] ?? 0;
        return { stars, count, share: agg.count ? Math.round((count / agg.count) * 100) : 0 };
      }),
      minimumReached: reached,
      headline:
        agg.count === 0
          ? 'No reviews yet'
          : reached
            ? `${average!.toFixed(1)} out of 5 · ${agg.count.toLocaleString('en-NG')} ${plural}`
            : `Not enough reviews yet · ${agg.count} ${plural}`,
      updatedAt: this.iso(this.cache.builtAt),
    };
  }

  /** Search (F10): the cached average of a product (null below the minimum). */
  averageOf(productId: string) {
    if (!this.reviewsOn()) return null;
    return this.compact(this.cache.products.get(productId)).average;
  }

  private productSummaryHook(p: ProductRecord): Partial<ProductSummary> {
    return this.reviewsOn() ? { rating: this.compact(this.cache.products.get(p.id)) } : {};
  }
  private productHook(p: ProductRecord): Partial<Product> {
    return this.reviewsOn() ? { ratingSummary: this.summaryOf(this.cache.products.get(p.id)) } : {};
  }
  private storeSummaryHook(s: StoreRecord): Partial<StoreSummary> {
    const out: Partial<StoreSummary> = {};
    if (this.reviewsOn()) out.rating = this.compact(this.cache.stores.get(s.slug));
    if (this.badgesOn()) {
      const held = this.db.held[s.slug] ?? [];
      out.verified = held.includes('verified');
      out.badges = this.publicBadges(held).slice(0, 2);
    }
    return out;
  }
  private storeHook(s: StoreRecord): Partial<Store> {
    return this.reviewsOn() ? { ratingSummary: this.summaryOf(this.cache.stores.get(s.slug)) } : {};
  }

  private publicBadges(held: BadgeCode[]): PublicBadge[] {
    // Priority: verified → student (R7) → sold_100 → affiliate (R8) → earner_level (R12).
    const order: BadgeCode[] = ['verified', 'student', 'sold_100', 'affiliate', 'earner_level'];
    return order
      .filter((c) => held.includes(c))
      .flatMap((code) =>
        code === 'verified' || code === 'sold_100' ? [{ code, ...BADGE_TEXT[code] }] : [],
      );
  }

  // ── Eligibility ───────────────────────────────────────────────────────────

  private async signalSources() {
    const { auth, library, earnings } = this.options;
    return {
      phoneOf: async (id: string) => (await auth.findUserById(id))?.phone ?? null,
      devicesOf: async (id: string) => {
        const seen = new Set(fixtureDevices[id] ?? []);
        for (const e of await library.entitlementsOf(id)) for (const d of e.devices) seen.add(d.id);
        return [...seen];
      },
      bankFingerprintOf: async (id: string) => {
        const a = await earnings.adminPayoutAccount(id);
        return a ? `${a.bankName}:${a.accountNumber}` : null;
      },
    };
  }

  /** R8 can reuse this: which signals link two accounts. Never sent to the app. */
  async linked(a: string, b: string): Promise<LinkSignal[]> {
    return linkSignals(a, b, await this.signalSources());
  }

  private async facts(orderId: string): Promise<Facts | null> {
    const f = await this.options.orders.refundFacts(orderId);
    if (!f) return null;
    const store = await this.options.stores.findStoreRecord(f.storeSlug);
    const existing =
      Object.values(this.db.reviews).find((r) => r.orderId === orderId && r.state !== 'deleted') ??
      null;
    const deleted = Object.values(this.db.reviews).some(
      (r) => r.orderId === orderId && r.state === 'deleted',
    );
    const item = f.displayItem;
    const base: Facts = {
      orderId,
      userId: f.userId,
      ownerId: store?.ownerId ?? null,
      product: {
        id: item.productId || f.productId,
        slug: item.slug,
        title: item.title,
        imageUrl: item.imageUrl,
        storeSlug: f.storeSlug,
      },
      storeName: f.storeName,
      physical: f.type === 'physical',
      variantLabel: null,
      code: null,
      completedAt: null,
      existing,
    };
    if (f.type === 'tip' || f.type === 'subscription' || f.type === 'campaign')
      return { ...base, code: 'NOT_REVIEWABLE' };
    if (f.status === 'refunded' || f.status === 'returned')
      return { ...base, code: 'ORDER_REFUNDED' };
    if (existing || deleted) return { ...base, code: 'ALREADY_REVIEWED' };
    const now = this.now();
    let completedAt: number | null = null;
    if (f.type === 'physical') {
      const p = await this.physicalOrders?.reviewFacts(orderId);
      base.variantLabel = p?.variantLabel ?? null;
      if (p?.productId) base.product.id = p.productId;
      if (p?.state === 'confirmed') completedAt = p.confirmedAt ?? now;
    } else if (['paid', 'fulfilled', 'completed'].includes(f.status) && f.paidAt) {
      const paid = Date.parse(f.paidAt);
      let opened = false;
      for (const id of f.entitlementIds) {
        if ((await this.options.library.usageOf(id))?.opened) opened = true;
      }
      const holdEnds = paid + DIGITAL_HOLD_DAYS * DAY;
      if (opened) completedAt = Math.min(paid, holdEnds);
      else if (holdEnds <= now) completedAt = holdEnds;
    }
    if (completedAt === null) return { ...base, code: 'ORDER_NOT_COMPLETED' };
    base.completedAt = completedAt;
    if (completedAt + REVIEW_RULES.windowDays * DAY < now) {
      return { ...base, code: 'REVIEW_WINDOW_CLOSED' };
    }
    if (base.ownerId && (await this.linked(f.userId, base.ownerId)).length > 0) {
      return { ...base, code: 'CANNOT_REVIEW_OWN' };
    }
    return base;
  }

  private eligibilityView(f: Facts): ReviewEligibility {
    return {
      allowed: f.code === null,
      code: f.code,
      message: f.code ? ELIGIBILITY_TEXT[f.code] : null,
      orderId: f.orderId,
      product: f.product,
      storeName: f.storeName,
      variantLabel: f.variantLabel,
      prompt: PROMPT,
      nameLine: NAME_LINE,
      textMin: REVIEW_RULES.textMin,
      textMax: REVIEW_RULES.textMax,
      photosAllowed: f.physical,
      maxPhotos: f.physical ? REVIEW_RULES.maxPhotos : 0,
      windowEndsAt:
        f.completedAt !== null && f.code === null
          ? this.iso(f.completedAt + REVIEW_RULES.windowDays * DAY)
          : null,
      existingReviewId: f.existing?.id ?? null,
    };
  }

  private async user(
    authorization: string | undefined,
  ): Promise<{ error: MockResult<never> } | { user: Me }> {
    const r = await this.options.auth.resolveUser(authorization);
    if (r.error || !r.user)
      return {
        error: (r.error ?? err(401, 'UNAUTHENTICATED', 'Sign in again.')) as MockResult<never>,
      };
    return { user: r.user };
  }

  /** GET /v1/orders/{id}/review-eligibility */
  async eligibility(authorization: string | undefined, orderId: string) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.user(authorization);
    if ('error' in who) return who.error;
    const f = await this.facts(orderId);
    if (!f || f.userId !== who.user.id)
      return err(404, 'NOT_FOUND', 'We couldn’t find that order.');
    return ok(this.eligibilityView(f));
  }

  // ── Buyer: write, edit, delete, list ──────────────────────────────────────

  private validText(text: unknown): { text: string | null } | { error: MockResult<never> } {
    if (text === undefined || text === null) return { text: null };
    if (typeof text !== 'string')
      return { error: err(400, 'VALIDATION_ERROR', 'Text must be words.') };
    const t = text.trim();
    if (!t) return { text: null };
    if (t.length < REVIEW_RULES.textMin) {
      return {
        error: err(
          400,
          'VALIDATION_ERROR',
          'Write at least 10 characters, or leave the text empty.',
        ),
      };
    }
    if (t.length > REVIEW_RULES.textMax) {
      return { error: err(400, 'VALIDATION_ERROR', 'Keep it under 1,000 characters.') };
    }
    return { text: t };
  }

  private validRating(rating: unknown) {
    return typeof rating === 'number' && Number.isInteger(rating) && rating >= 1 && rating <= 5;
  }

  /** POST /v1/reviews */
  async create(
    authorization: string | undefined,
    body: { orderId?: unknown; rating?: unknown; text?: unknown; photoUploadIds?: unknown },
  ) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.user(authorization);
    if ('error' in who) return who.error;
    const user = who.user;
    if (typeof body?.orderId !== 'string')
      return err(400, 'VALIDATION_ERROR', 'orderId is required.');
    if (!this.validRating(body.rating)) {
      return err(400, 'VALIDATION_ERROR', 'Choose from 1 to 5 stars.');
    }
    const text = this.validText(body.text);
    if ('error' in text) return text.error;
    const f = await this.facts(body.orderId);
    if (!f || f.userId !== user.id) {
      return err(403, 'NOT_A_VERIFIED_PURCHASE', ELIGIBILITY_TEXT.NOT_A_VERIFIED_PURCHASE);
    }
    if (f.code) return err(ELIGIBILITY_STATUS[f.code], f.code, ELIGIBILITY_TEXT[f.code]);
    const photoIds = Array.isArray(body.photoUploadIds) ? (body.photoUploadIds as unknown[]) : [];
    if (photoIds.length > 0 && !f.physical) {
      return err(
        400,
        'VALIDATION_ERROR',
        'Photos can be added to reviews of physical orders only.',
      );
    }
    if (photoIds.length > REVIEW_RULES.maxPhotos) {
      return err(400, 'VALIDATION_ERROR', 'Add up to 3 photos.');
    }
    const now = this.now();
    const today = Object.values(this.db.reviews).filter(
      (r) => r.userId === user.id && now - r.createdAt < DAY,
    ).length;
    if (today >= REVIEW_RULES.reviewsPerDay) {
      return err(429, 'RATE_LIMITED', 'You’ve written a lot of reviews today. Try again tomorrow.');
    }
    const hits = text.text ? this.keywordHits(text.text) : [];
    const record: ReviewRecord = {
      id: this.id('rvw'),
      orderId: f.orderId,
      userId: user.id,
      reviewerName: reviewerName(user.displayName, user.username),
      accountCreatedAt: Date.parse(user.createdAt),
      productId: f.product.id,
      productSlug: f.product.slug,
      productTitle: f.product.title,
      productImage: f.product.imageUrl,
      storeSlug: f.product.storeSlug ?? '',
      rating: body.rating as number,
      text: text.text,
      photos: photoIds.map((id) => `https://picsum.photos/seed/${String(id)}/600/600`),
      variantLabel: f.variantLabel,
      createdAt: now,
      editedAt: null,
      edits: 0,
      state: hits.length ? 'held' : 'published',
      heldBy: hits[0] ?? null,
      reply: null,
      reports: [],
      modStatus: hits.length ? 'open' : null,
      decidedNote: null,
      version: 1,
    };
    this.db.reviews[record.id] = record;
    this.markDirty();
    if (record.rating === 1) this.checkBombing(record);
    await this.persist();
    if (record.state === 'published' && f.ownerId) {
      await this.notifier({
        event: 'review',
        userId: f.ownerId,
        target: { type: 'review', id: record.id },
        productTitle: record.productTitle,
        buyerFirstName: record.reviewerName,
      });
    }
    return ok(this.ownView(record), 201);
  }

  /** PATCH /v1/reviews/{id} */
  async update(
    authorization: string | undefined,
    id: string,
    body: { rating?: unknown; text?: unknown },
  ) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.user(authorization);
    if ('error' in who) return who.error;
    const r = this.db.reviews[id];
    if (!r || r.userId !== who.user.id || r.state === 'deleted') return notFound();
    if (
      r.state === 'removed' ||
      r.edits >= 1 ||
      this.now() - r.createdAt > REVIEW_RULES.editDays * DAY
    ) {
      return err(
        409,
        'EDIT_WINDOW_CLOSED',
        'Reviews can be edited once, within 7 days of posting.',
      );
    }
    if (body.rating !== undefined && !this.validRating(body.rating)) {
      return err(400, 'VALIDATION_ERROR', 'Choose from 1 to 5 stars.');
    }
    const text = body.text !== undefined ? this.validText(body.text) : { text: r.text };
    if ('error' in text) return text.error;
    const hits = text.text ? this.keywordHits(text.text) : [];
    if (body.rating !== undefined) r.rating = body.rating as number;
    r.text = text.text;
    r.edits += 1;
    r.editedAt = this.now();
    r.version += 1;
    if (r.state === 'published' && hits.length) {
      r.state = 'held';
      r.heldBy = hits[0]!;
      r.modStatus = 'open';
    }
    this.markDirty();
    await this.persist();
    return ok(this.ownView(r));
  }

  /** DELETE /v1/reviews/{id} */
  async remove(authorization: string | undefined, id: string) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.user(authorization);
    if ('error' in who) return who.error;
    const r = this.db.reviews[id];
    if (!r || r.userId !== who.user.id || r.state === 'deleted') return notFound();
    r.state = 'deleted';
    r.version += 1;
    this.markDirty();
    await this.persist();
    return { status: 204, body: null };
  }

  private statusOf(r: ReviewRecord): { status: OwnReviewStatus; message: string | null } {
    switch (r.state) {
      case 'held':
        return { status: 'held', message: 'We’re checking this review. It isn’t public yet.' };
      case 'hidden_refunded':
        return { status: 'hidden_refunded', message: 'Hidden because the order was refunded.' };
      case 'hidden':
      case 'removed':
        return { status: 'hidden', message: 'Hidden by Nexa because it broke the review rules.' };
      default:
        return { status: 'published', message: null };
    }
  }

  private publicView(r: ReviewRecord, viewerId: string | null): Review {
    return {
      id: r.id,
      rating: r.rating,
      text: r.text,
      photos: r.photos,
      reviewerName: r.reviewerName,
      verifiedPurchase: true,
      variantLabel: r.variantLabel,
      product: {
        id: r.productId,
        slug: r.productSlug,
        title: r.productTitle,
        imageUrl: r.productImage,
        storeSlug: r.storeSlug,
      },
      createdAt: this.iso(r.createdAt),
      editedAt: r.editedAt === null ? null : this.iso(r.editedAt),
      reply: r.reply
        ? {
            text: r.reply.text,
            storeName: this.options.products.storeNameOf(r.storeSlug) ?? r.storeSlug,
            createdAt: this.iso(r.reply.createdAt),
            editedAt: r.reply.editedAt === null ? null : this.iso(r.reply.editedAt),
          }
        : null,
      viewer: {
        isMine: viewerId === r.userId,
        canReport:
          !!viewerId && viewerId !== r.userId && !r.reports.some((x) => x.userId === viewerId),
        reported: !!viewerId && r.reports.some((x) => x.userId === viewerId),
      },
    };
  }

  private ownView(r: ReviewRecord): OwnReview {
    const s = this.statusOf(r);
    const editable =
      r.edits === 0 &&
      r.state !== 'removed' &&
      this.now() - r.createdAt <= REVIEW_RULES.editDays * DAY;
    return {
      ...this.publicView(r, r.userId),
      orderId: r.orderId,
      status: s.status,
      statusMessage: s.message,
      canEdit: editable,
      canDelete: true,
      editUntil: editable ? this.iso(r.createdAt + REVIEW_RULES.editDays * DAY) : null,
    };
  }

  /** GET /v1/me/reviews (the whole list; the handler paginates `data`). */
  async mine(authorization: string | undefined) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.user(authorization);
    if ('error' in who) return who.error;
    const data = Object.values(this.db.reviews)
      .filter((r) => r.userId === who.user.id && r.state !== 'deleted')
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => this.ownView(r));
    const waiting: ReviewWaiting[] = [];
    const orders = (await this.options.orders.allOrders())
      .filter((o) => o.userId === who.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const o of orders) {
      const f = await this.facts(o.id);
      if (!f || f.code || f.completedAt === null) continue;
      waiting.push({
        orderId: o.id,
        product: f.product,
        storeName: f.storeName,
        completedAt: this.iso(f.completedAt),
        windowEndsAt: this.iso(f.completedAt + REVIEW_RULES.windowDays * DAY),
      });
    }
    return ok({ data, waiting });
  }

  // ── Public lists ──────────────────────────────────────────────────────────

  private sorted(list: ReviewRecord[], query: Map<string, string>) {
    const sort = query.get('sort') ?? 'recent';
    if (!['recent', 'highest', 'lowest'].includes(sort)) return null;
    const stars = query.get('stars');
    const n = stars ? Number(stars) : null;
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 5)) return null;
    return list
      .filter((r) => n === null || r.rating === n)
      .sort((a, b) =>
        sort === 'highest'
          ? b.rating - a.rating || b.createdAt - a.createdAt
          : sort === 'lowest'
            ? a.rating - b.rating || b.createdAt - a.createdAt
            : b.createdAt - a.createdAt,
      );
  }

  /** GET /v1/products/{id}/reviews and /v1/stores/{slug}/reviews (whole list + summary). */
  async publicList(
    authorization: string | undefined,
    scope: { productId: string } | { storeSlug: string },
    query: Map<string, string>,
  ) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const viewer = authorization ? await this.user(authorization) : null;
    const viewerId = viewer && !('error' in viewer) ? viewer.user.id : null;
    if ('productId' in scope) {
      const p = await this.options.products.record(scope.productId);
      if (!p || p.state !== 'live') return notFound();
    } else {
      const s = await this.options.stores.findStoreRecord(scope.storeSlug);
      if (!s || s.visibility !== 'public') return notFound();
    }
    const all = Object.values(this.db.reviews).filter(
      (r) =>
        r.state === 'published' &&
        ('productId' in scope ? r.productId === scope.productId : r.storeSlug === scope.storeSlug),
    );
    const list = this.sorted(all, query);
    if (!list) return err(400, 'VALIDATION_ERROR', 'Unknown sort or stars filter.');
    const agg =
      'productId' in scope
        ? this.cache.products.get(scope.productId)
        : this.cache.stores.get(scope.storeSlug);
    return ok({
      data: list.map((r) => this.publicView(r, viewerId)),
      summary: this.summaryOf(agg),
    });
  }

  // ── Seller ────────────────────────────────────────────────────────────────

  private async ownerStore(
    authorization: string | undefined,
  ): Promise<{ error: MockResult<never> } | { user: Me; store: StoreRecord }> {
    const who = await this.user(authorization);
    if ('error' in who) return who;
    const store = await this.options.stores.findStoreRecordByOwner(who.user.id);
    if (!store) return { error: err(403, 'FORBIDDEN', 'Only sellers have store reviews.') };
    return { user: who.user, store };
  }

  private sellerView(r: ReviewRecord): SellerReview {
    const s = this.statusOf(r);
    const ref = r.orderId.replace(/\D/g, '').slice(-4).padStart(4, '0');
    return {
      ...this.publicView(r, null),
      orderRef: `NX-•••${ref}`,
      status: s.status,
      statusMessage:
        s.status === 'hidden_refunded'
          ? s.message
          : s.status === 'held'
            ? 'Waiting for Nexa to check it.'
            : s.status === 'hidden'
              ? 'Hidden by Nexa.'
              : null,
      canReply: r.state === 'published' && !r.reply,
      canEditReply: r.state === 'published' && !!r.reply,
      replyGuidance: REPLY_GUIDANCE,
    };
  }

  /** GET /v1/seller/reviews (whole list; the handler paginates). */
  async sellerList(authorization: string | undefined, query: Map<string, string>) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.ownerStore(authorization);
    if ('error' in who) return who.error;
    const filter = query.get('filter') ?? 'all';
    if (!['all', 'unreplied', 'low'].includes(filter)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown filter.');
    }
    const stars = query.get('stars') ? Number(query.get('stars')) : null;
    const mine = Object.values(this.db.reviews).filter(
      (r) => r.storeSlug === who.store.slug && r.state !== 'deleted' && r.state !== 'removed',
    );
    const unreplied = (r: ReviewRecord) => r.state === 'published' && !r.reply;
    const data = mine
      .filter((r) =>
        filter === 'unreplied' ? unreplied(r) : filter === 'low' ? r.rating <= 2 : true,
      )
      .filter((r) => stars === null || r.rating === stars)
      .sort((a, b) => Number(unreplied(b)) - Number(unreplied(a)) || b.createdAt - a.createdAt)
      .map((r) => this.sellerView(r));
    return ok({
      data,
      summary: this.summaryOf(this.cache.stores.get(who.store.slug)),
      unrepliedCount: mine.filter(unreplied).length,
    });
  }

  /** GET /v1/seller/reviews/{id} */
  async sellerGet(authorization: string | undefined, id: string) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.ownerStore(authorization);
    if ('error' in who) return who.error;
    const r = this.db.reviews[id];
    if (!r || r.storeSlug !== who.store.slug || r.state === 'deleted' || r.state === 'removed') {
      return notFound();
    }
    return ok(this.sellerView(r));
  }

  /** PUT /v1/reviews/{id}/reply */
  async reply(authorization: string | undefined, id: string, body: { text?: unknown }) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.user(authorization);
    if ('error' in who) return who.error;
    const r = this.db.reviews[id];
    if (!r || r.state === 'deleted' || r.state === 'removed') return notFound();
    const store = await this.options.stores.findStoreRecord(r.storeSlug);
    if (!store || store.ownerId !== who.user.id) {
      return err(403, 'FORBIDDEN', 'Only the store owner can reply.');
    }
    if (r.state !== 'published') {
      return err(409, 'NOT_ALLOWED', 'You can reply once the review is public.');
    }
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text || text.length > REVIEW_RULES.replyMax) {
      return err(400, 'VALIDATION_ERROR', 'Write a reply of up to 1,000 characters.');
    }
    if (this.keywordHits(text).length) {
      return err(
        400,
        'TEXT_NOT_ALLOWED',
        'Some words in your reply aren’t allowed. Please change them and try again.',
      );
    }
    const first = !r.reply;
    const now = this.now();
    r.reply = first
      ? { text, createdAt: now, editedAt: null }
      : { ...r.reply!, text, editedAt: now };
    r.version += 1;
    await this.persist();
    if (first && !r.userId.startsWith('usr_gen_') && !r.userId.startsWith('usr_seed_')) {
      await this.notifier({
        event: 'review_reply',
        userId: r.userId,
        target: { type: 'my_review', id: r.id },
        productTitle: store.name,
      });
    }
    return ok(this.sellerView(r));
  }

  /** POST /v1/reviews/{id}/reports */
  async report(
    authorization: string | undefined,
    id: string,
    body: { reason?: unknown; detail?: unknown },
  ) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.user(authorization);
    if ('error' in who) return who.error;
    const r = this.db.reviews[id];
    if (!r || r.state === 'deleted' || r.state === 'removed') return notFound();
    const reasons: ReviewReportReason[] = [
      'fake',
      'offensive',
      'off_topic',
      'personal_information',
      'conflict_of_interest',
    ];
    if (!reasons.includes(body?.reason as ReviewReportReason)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a reason.');
    }
    const detail =
      typeof body.detail === 'string' && body.detail.trim()
        ? body.detail.trim().slice(0, 500)
        : null;
    if (r.userId === who.user.id)
      return err(400, 'VALIDATION_ERROR', 'You can delete your own review instead.');
    if (r.reports.some((x) => x.userId === who.user.id)) {
      return err(409, 'ALREADY_REPORTED', 'You’ve already reported this review.');
    }
    const now = this.now();
    const today = Object.values(this.db.reviews)
      .flatMap((x) => x.reports)
      .filter((x) => x.userId === who.user.id && now - x.at < DAY).length;
    if (today >= REVIEW_RULES.reportsPerDay) {
      return err(429, 'RATE_LIMITED', 'You’ve sent a lot of reports today. Try again tomorrow.');
    }
    r.reports.push({
      userId: who.user.id,
      reason: body.reason as ReviewReportReason,
      detail,
      at: now,
    });
    if (r.modStatus !== 'open') r.modStatus = 'open';
    r.version += 1;
    await this.persist();
    return ok(
      {
        id: `rrp_${r.id}_${r.reports.length}`,
        message: 'Thanks. Our team will look at this review.',
      },
      201,
    );
  }

  // ── Refunds, bombing ──────────────────────────────────────────────────────

  private async orderRefunded(orderId: string) {
    await this.ensureLoaded();
    const r = Object.values(this.db.reviews).find((x) => x.orderId === orderId);
    if (!r || r.state === 'deleted' || r.state === 'removed') return;
    r.state = 'hidden_refunded';
    r.version += 1;
    this.markDirty();
    await this.persist();
  }

  private checkBombing(latest: ReviewRecord) {
    const rule = REVIEW_RULES.bombing;
    const now = this.now();
    const burst = Object.values(this.db.reviews).filter(
      (r) =>
        r.productId === latest.productId &&
        r.rating === 1 &&
        r.state !== 'deleted' &&
        now - r.createdAt <= rule.withinMs &&
        r.createdAt - r.accountCreatedAt < rule.accountYoungerThanDays * DAY,
    );
    if (burst.length < rule.oneStars) return;
    const open = Object.values(this.db.alerts).find(
      (a) => a.productId === latest.productId && a.status === 'open',
    );
    if (open) {
      open.reviewIds = burst.map((r) => r.id);
      open.windowEnd = now;
      open.version += 1;
      return;
    }
    const id = this.id('ral');
    this.db.alerts[id] = {
      id,
      productId: latest.productId,
      storeSlug: latest.storeSlug,
      reviewIds: burst.map((r) => r.id),
      windowStart: Math.min(...burst.map((r) => r.createdAt)),
      windowEnd: now,
      status: 'open',
      raisedAt: now,
      version: 1,
    };
  }

  // ── Review requests (neutral, at most one reminder) ───────────────────────

  private async sendReviewRequests() {
    const now = this.now();
    for (const o of await this.options.orders.allOrders()) {
      const sent = this.db.requests[o.id];
      if (sent && (sent.sent >= 2 || now - sent.lastAt < REVIEW_RULES.reminderAfterDays * DAY))
        continue;
      const f = await this.facts(o.id);
      if (!f || f.code) continue;
      this.db.requests[o.id] = { sent: (sent?.sent ?? 0) + 1, lastAt: now };
      await this.notifier({
        event: 'review_request',
        userId: f.userId,
        target: { type: 'review_order', id: o.id },
        productTitle: f.product.title,
      });
    }
  }

  // ── Badges ────────────────────────────────────────────────────────────────

  private async sellerFacts(store: StoreRecord) {
    const account = await this.options.auth.findUserById(store.ownerId);
    const fixture = fixtureSellerFacts[store.ownerId];
    const tier = account ? await this.tierOf(store.ownerId) : (fixture?.tier ?? 0);
    const joinedAt = Date.parse(account?.createdAt ?? fixture?.joinedAt ?? store.createdAt);
    const now = this.now();
    const products = (await this.options.products.allRecords()).filter(
      (p) => p.storeSlug === store.slug && p.state !== 'draft',
    );
    const refunded = (await this.options.orders.allOrders()).filter(
      (o) => o.status === 'refunded' && products.some((p) => p.id === o.productId),
    ).length;
    const sales = Math.max(0, products.reduce((n, p) => n + p.salesCount, 0) - refunded);
    const disputes = (await this.options.disputes.allDisputes()).filter(
      (d) => d.sellerId === store.ownerId && now - d.createdAt <= 90 * DAY,
    ).length;
    const disputeRate = sales ? round1((disputes / sales) * 100) : 0;
    return {
      tier,
      days: Math.floor((now - joinedAt) / DAY),
      sales,
      disputeRate,
      strikes: this.strikesOf(store.ownerId),
    };
  }

  private async verifiedFacts(store: StoreRecord) {
    const c = this.db.criteria;
    const f = await this.sellerFacts(store);
    const criteria: BadgeCriterion[] = [
      {
        code: 'identity',
        label: `Identity verified (Tier ${c.verifiedMinTier})`,
        met: f.tier >= c.verifiedMinTier,
        progress: f.tier >= c.verifiedMinTier ? 'Verified' : 'Not verified yet',
      },
      {
        code: 'tenure',
        label: `At least ${c.verifiedMinDays} days on Nexa`,
        met: f.days >= c.verifiedMinDays,
        progress: `${Math.min(f.days, c.verifiedMinDays)} of ${c.verifiedMinDays} days`,
      },
      {
        code: 'sales',
        label: `At least ${c.verifiedMinSales} completed sales`,
        met: f.sales >= c.verifiedMinSales,
        progress: `${Math.min(f.sales, c.verifiedMinSales)} of ${c.verifiedMinSales} sales`,
      },
      {
        code: 'dispute_rate',
        label: `Disputes under ${c.verifiedMaxDisputeRatePct}% of orders (90 days)`,
        met: f.disputeRate < c.verifiedMaxDisputeRatePct,
        progress: f.disputeRate < c.verifiedMaxDisputeRatePct ? 'On track' : 'Too many disputes',
      },
      {
        code: 'no_strikes',
        label: `No strikes in ${c.strikeFreeDays} days`,
        met: f.strikes === 0,
        progress: f.strikes === 0 ? 'No strikes' : `${f.strikes} strike${f.strikes > 1 ? 's' : ''}`,
      },
    ];
    return { facts: f, criteria, allMet: criteria.every((x) => x.met) };
  }

  private hold(slug: string, code: BadgeCode, on: boolean) {
    const held = new Set(this.db.held[slug] ?? []);
    if (on) held.add(code);
    else held.delete(code);
    this.db.held[slug] = [...held];
  }

  private async badgeNotice(userId: string, detail: string) {
    if (!userId) return;
    await this.notifier({
      event: 'badge_update',
      userId,
      target: { type: 'badges', id: null },
      detail,
    });
  }

  /** The nightly job (POST /admin/v1/badges/run, Dev settings, and the mock clock). */
  async runJob({ silent = false }: { silent?: boolean } = {}) {
    const result = { newCandidates: 0, removed: 0, sold100Awarded: 0, sold100Removed: 0 };
    const c = this.db.criteria;
    for (const store of await this.options.stores.allStoreRecords()) {
      if (store.visibility !== 'public') continue;
      const v = await this.verifiedFacts(store);
      const held = this.db.held[store.slug] ?? [];
      // 100+ sold: automatic, both ways.
      const sold = v.facts.sales >= c.soldBadgeMinSales;
      if (sold !== held.includes('sold_100')) {
        this.hold(store.slug, 'sold_100', sold);
        if (sold) result.sold100Awarded += 1;
        else result.sold100Removed += 1;
        if (!silent) {
          await this.badgeNotice(
            store.ownerId,
            sold ? 'You earned the 100+ sold badge.' : 'Your 100+ sold badge was removed.',
          );
        }
      }
      // Verified: removal on a strike or a tier drop; a high dispute rate goes to an admin.
      const awarded = Object.values(this.db.candidates).find(
        (x) => x.storeSlug === store.slug && x.badge === 'verified' && x.status === 'awarded',
      );
      if (awarded) {
        const autoRemove = v.facts.strikes > 0 || v.facts.tier < c.verifiedMinTier;
        if (autoRemove) {
          awarded.status = 'revoked';
          awarded.decidedAt = this.now();
          awarded.note =
            v.facts.strikes > 0
              ? 'Removed automatically: a strike.'
              : 'Removed automatically: identity tier dropped.';
          awarded.version += 1;
          this.hold(store.slug, 'verified', false);
          result.removed += 1;
          if (!silent)
            await this.badgeNotice(
              store.ownerId,
              'Your Verified seller badge was removed. See Badges for what to do next.',
            );
        } else if (v.facts.disputeRate >= c.verifiedReviewDisputeRatePct && !awarded.note) {
          awarded.note = `Dispute rate ${v.facts.disputeRate}%: needs a review.`;
          awarded.version += 1;
        }
        continue;
      }
      const open = Object.values(this.db.candidates).some(
        (x) =>
          x.storeSlug === store.slug &&
          x.badge === 'verified' &&
          (x.status === 'pending' ||
            (x.status === 'rejected' && this.now() - (x.decidedAt ?? 0) < 30 * DAY)),
      );
      if (!open && v.allMet) {
        const id = this.id('bdg');
        this.db.candidates[id] = {
          id,
          userId: store.ownerId,
          storeSlug: store.slug,
          storeName: store.name,
          badge: 'verified',
          status: 'pending',
          criteria: v.criteria,
          foundAt: this.now(),
          decidedAt: null,
          note: null,
          version: 1,
        };
        result.newCandidates += 1;
      }
    }
    this.db.lastJobAt = this.now();
    await this.persist();
    return { ranAt: this.iso(this.db.lastJobAt), ...result };
  }

  /** GET /v1/stores/{slug}/badges */
  async storeBadges(slug: string) {
    if (!this.badgesOn()) return off();
    await this.prime();
    const store = await this.options.stores.findStoreRecord(slug);
    if (!store || store.visibility !== 'public') return notFound();
    return ok({ badges: this.publicBadges(this.db.held[store.slug] ?? []) });
  }

  /** GET /v1/me/badges */
  async myBadges(authorization: string | undefined) {
    if (!this.badgesOn()) return off();
    await this.prime();
    const who = await this.ownerStore(authorization);
    if ('error' in who) return who.error;
    const store = who.store;
    const held = this.db.held[store.slug] ?? [];
    const v = await this.verifiedFacts(store);
    const cand = Object.values(this.db.candidates)
      .filter((x) => x.storeSlug === store.slug && x.badge === 'verified')
      .sort((a, b) => b.foundAt - a.foundAt)[0];
    const verifiedStatus: MyBadge['status'] = held.includes('verified')
      ? 'earned'
      : cand?.status === 'pending'
        ? 'pending_approval'
        : cand?.status === 'revoked'
          ? 'removed'
          : 'in_progress';
    const c = this.db.criteria;
    const badges: MyBadge[] = [
      {
        code: 'verified',
        ...BADGE_TEXT.verified,
        status: verifiedStatus,
        criteria: v.criteria,
        notice:
          verifiedStatus === 'pending_approval'
            ? 'You meet every requirement. Someone at Nexa will check your store soon.'
            : verifiedStatus === 'removed'
              ? 'Your badge was removed. When you meet every requirement again, our next check picks it up.'
              : verifiedStatus === 'earned'
                ? null
                : 'We check every night. Once you meet every requirement, someone at Nexa reviews your store.',
      },
      {
        code: 'sold_100',
        ...BADGE_TEXT.sold_100,
        status: held.includes('sold_100') ? 'earned' : 'in_progress',
        criteria: [
          {
            code: 'completed_sales',
            label: `${c.soldBadgeMinSales} completed sales`,
            met: v.facts.sales >= c.soldBadgeMinSales,
            progress: `${Math.min(v.facts.sales, c.soldBadgeMinSales)} of ${c.soldBadgeMinSales} sales`,
          },
        ],
        notice: held.includes('sold_100') ? null : 'Automatic once you reach 100 completed sales.',
      },
    ];
    const next = lagosNextMidnight(this.now());
    return ok<MyBadges>({ badges, nextCheckAt: this.iso(next) });
  }

  // ── Analytics (record metric, not money) ──────────────────────────────────

  async analytics(authorization: string | undefined, query: Map<string, string>) {
    if (!this.reviewsOn()) return off();
    await this.ensureLoaded();
    const who = await this.ownerStore(authorization);
    if ('error' in who) return who.error;
    const range = query.get('range') ?? '90d';
    const days = { '7d': 7, '30d': 30, '90d': 90, '12m': 365 }[range];
    if (!days) return err(400, 'VALIDATION_ERROR', 'Unknown range.');
    const now = this.now();
    const weeks = Math.max(1, Math.ceil(days / 7));
    const mine = Object.values(this.db.reviews).filter(
      (r) => r.storeSlug === who.store.slug && r.state === 'published',
    );
    const points: ReviewAnalytics['points'] = [];
    for (let w = weeks - 1; w >= 0; w -= 1) {
      const end = now - w * 7 * DAY;
      const start = end - 7 * DAY;
      const inWeek = mine.filter((r) => r.createdAt > start && r.createdAt <= end);
      const date = new Date(start + DAY);
      points.push({
        label: date.toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          timeZone: 'Africa/Lagos',
        }),
        date: date.toISOString().slice(0, 10),
        average: inWeek.length
          ? round1(inWeek.reduce((n, r) => n + r.rating, 0) / inWeek.length)
          : null,
        reviews: inWeek.length,
      });
    }
    const summary = this.summaryOf(this.cache.stores.get(who.store.slug));
    const inRange = mine.filter((r) => now - r.createdAt <= days * DAY).length;
    const sentence = summary.minimumReached
      ? `Your store is rated ${summary.average!.toFixed(1)} from ${summary.count} reviews; ${inRange} came in this period.`
      : `You have ${summary.count} reviews so far. Your rating shows from 3.`;
    return ok<ReviewAnalytics>({ summary, sentence, points });
  }

  // ── Admin (the admin mock calls these after its role checks) ──────────────

  async adminReviews(status: string) {
    await this.ensureLoaded();
    return Object.values(this.db.reviews)
      .filter((r) => r.modStatus !== null && (status === 'all' || r.modStatus === status))
      .sort((a, b) => a.createdAt - b.createdAt);
  }
  async adminReview(id: string) {
    await this.ensureLoaded();
    return this.db.reviews[id] ?? null;
  }
  async adminAct(id: string, action: 'keep' | 'hide' | 'remove' | 'restore', note: string) {
    const r = this.db.reviews[id]!;
    if (action === 'keep') {
      r.modStatus = 'kept';
      if (r.state === 'held' || r.state === 'hidden') r.state = 'published';
    } else if (action === 'hide') {
      r.modStatus = 'hidden';
      if (r.state !== 'hidden_refunded') r.state = 'hidden';
    } else if (action === 'remove') {
      r.modStatus = 'removed';
      r.state = 'removed';
    } else {
      r.modStatus = 'kept';
      r.state = 'published';
    }
    r.decidedNote = note;
    r.version += 1;
    this.markDirty();
    await this.persist();
    return r;
  }
  async accountAgeDays(r: ReviewRecord) {
    return Math.max(0, Math.floor((r.createdAt - r.accountCreatedAt) / DAY));
  }
  async signalsOf(r: ReviewRecord) {
    const out: string[] = [];
    if (r.createdAt - r.accountCreatedAt < REVIEW_RULES.bombing.accountYoungerThanDays * DAY) {
      out.push('New account (under 14 days)');
    }
    const store = await this.options.stores.findStoreRecord(r.storeSlug);
    if (store && !r.userId.startsWith('usr_gen_') && !r.userId.startsWith('usr_seed_')) {
      const s = await this.linked(r.userId, store.ownerId);
      if (s.length) out.push(`Linked to the seller (${s.join(', ').replace(/_/g, ' ')})`);
    }
    if (Object.values(this.db.alerts).some((a) => a.reviewIds.includes(r.id)))
      out.push('Part of a one-star burst');
    return out;
  }

  async adminAlerts() {
    await this.ensureLoaded();
    return Object.values(this.db.alerts).sort((a, b) => b.raisedAt - a.raisedAt);
  }
  async adminAlert(id: string) {
    await this.ensureLoaded();
    return this.db.alerts[id] ?? null;
  }
  async adminActOnAlert(id: string, action: 'hide-all' | 'dismiss', note: string) {
    const a = this.db.alerts[id]!;
    if (action === 'hide-all') {
      for (const rid of a.reviewIds) {
        const r = this.db.reviews[rid];
        if (r && r.state === 'published') {
          r.state = 'hidden';
          r.modStatus = 'hidden';
          r.decidedNote = note;
          r.version += 1;
        }
      }
      a.status = 'hidden_all';
      this.markDirty();
    } else a.status = 'dismissed';
    a.version += 1;
    await this.persist();
    return a;
  }
  productRef(productId: string): ReviewProductRef {
    const r = Object.values(this.db.reviews).find((x) => x.productId === productId);
    return {
      id: productId,
      slug: r?.productSlug ?? '',
      title: r?.productTitle ?? productId,
      imageUrl: r?.productImage ?? null,
      storeSlug: r?.storeSlug ?? '',
    };
  }

  async adminCandidates(status: string) {
    await this.prime();
    return Object.values(this.db.candidates)
      .filter((c) => status === 'all' || c.status === status)
      .sort((a, b) => b.foundAt - a.foundAt);
  }
  async adminCandidate(id: string) {
    await this.prime();
    return this.db.candidates[id] ?? null;
  }
  async adminDecide(id: string, action: 'approve' | 'reject' | 'revoke') {
    const c = this.db.candidates[id]!;
    c.status = action === 'approve' ? 'awarded' : action === 'reject' ? 'rejected' : 'revoked';
    c.decidedAt = this.now();
    c.version += 1;
    this.hold(c.storeSlug, c.badge, action === 'approve');
    await this.persist();
    await this.badgeNotice(
      c.userId,
      action === 'approve'
        ? 'You earned the Verified seller badge.'
        : action === 'reject'
          ? 'Your store wasn’t given the Verified seller badge this time. See Badges for what to do next.'
          : 'Your Verified seller badge was removed. See Badges for what to do next.',
    );
    return c;
  }
  async criteria() {
    await this.ensureLoaded();
    return this.db.criteria;
  }
  async setCriteria(next: Partial<BadgeCriteria>) {
    this.db.criteria = { ...this.db.criteria, ...next, version: this.db.criteria.version + 1 };
    await this.persist();
    return this.db.criteria;
  }

  // ── Dev settings and tests ────────────────────────────────────────────────

  /** Dev: five one-star reviews from brand-new accounts on one product (raises an alert). */
  async simulateBombing(productId = 'prd_007') {
    await this.ensureLoaded();
    const p = await this.options.products.record(productId);
    if (!p) return null;
    const now = this.now();
    for (let i = 0; i < REVIEW_RULES.bombing.oneStars; i += 1) {
      const id = this.id('rvw');
      this.db.reviews[id] = {
        id,
        orderId: `ord_bomb_${id}`,
        userId: `usr_seed_bomb_${id}`,
        reviewerName: `New B${i}.`.replace(/B\d\./, `${'ABCDE'[i]}.`),
        accountCreatedAt: now - (i + 1) * DAY,
        productId: p.id,
        productSlug: p.slug,
        productTitle: p.title,
        productImage: p.coverUrl,
        storeSlug: p.storeSlug,
        rating: 1,
        text: 'Scam. Don’t buy.',
        photos: [],
        variantLabel: null,
        createdAt: now - i * 60_000,
        editedAt: null,
        edits: 0,
        state: 'published',
        heldBy: null,
        reply: null,
        reports: [],
        modStatus: null,
        decidedNote: null,
        version: 1,
      };
      this.checkBombing(this.db.reviews[id]!);
    }
    this.markDirty();
    await this.persist();
    return (
      Object.values(this.db.alerts).find((a) => a.productId === p.id && a.status === 'open') ?? null
    );
  }

  /** Dev: send the review requests now (instead of waiting for the hourly scan). */
  async sendRequestsNow() {
    await this.ensureLoaded();
    await this.sendReviewRequests();
    await this.persist();
  }

  async allReviews() {
    await this.ensureLoaded();
    return Object.values(this.db.reviews);
  }
  async heldBadges(slug: string) {
    await this.prime();
    return this.db.held[slug] ?? [];
  }
}

/** "Chidi N." — first name and initial only (never a phone or an email). */
export function reviewerName(
  displayName: string | null | undefined,
  username: string | null | undefined,
) {
  const parts = (displayName ?? username ?? 'Nexa buyer').trim().split(/\s+/);
  const first = parts[0] ?? 'Nexa';
  const last = parts.length > 1 ? ` ${parts[parts.length - 1]![0]!.toUpperCase()}.` : '';
  return `${first}${last}`;
}

const LAGOS_MS = HOUR;
function lagosDay(ms: number) {
  return new Date(ms + LAGOS_MS).toISOString().slice(0, 10);
}
function lagosNextMidnight(ms: number) {
  const day = Date.parse(`${lagosDay(ms)}T00:00:00Z`) - LAGOS_MS;
  return day + DAY;
}
