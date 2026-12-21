import type {
  AnalyticsBreakdown,
  AnalyticsBucket,
  AnalyticsCustomers,
  AnalyticsDashboard,
  AnalyticsDimension,
  AnalyticsFunnel,
  AnalyticsHeatmap,
  AnalyticsInsight,
  AnalyticsProductDetail,
  AnalyticsProductRow,
  AnalyticsRange,
  AnalyticsSources,
  AnalyticsSummary,
  AnalyticsTimeseries,
  ContentEngagement,
  EventSource,
  MetricChange,
  MetricDefPage,
  MetricValue,
  SeriesPoint,
  StatementFile,
  TrackedEvent,
  WebPlatform,
} from '@nexa/api-contract';

import type { MockAttributionServer, TrackingLinkRecord } from '../attribution/server';
import type { MockAuthServer, MockResult } from '../auth/server';
import type { PhysicalOrderFact } from '../physical/orders';
import type { MockEarningsServer } from '../earnings/server';
import { findProductType } from '../fixtures/product-types';
import { mockLog as logger } from '../log';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import {
  hash,
  SellerFacts,
  SOURCE_WEIGHTS,
  type IngestedEvent,
  type MemberFact,
  type SaleFact,
} from './facts';
import { DEFAULT_LAYOUT, METRIC_KEYS, METRICS, metricDef, SNAPSHOT_METRICS } from './metrics';
import {
  autoBucket,
  bucketLabel,
  buckets,
  DAY,
  lagosDate,
  lagosDayStart,
  lagosHour,
  lagosWeekday,
  MAX_POINTS,
  resolveRange,
  type ResolvedRange,
  type Window,
} from './range';

/**
 * Fake seller analytics backend (F11): a pretend server, not a rollup job. It works out every
 * value, change, rate and chart point; the app only formats and draws. Money comes from the
 * F7 earnings entries (so it matches the Earnings screens to the kobo); behaviour is estimated.
 * Buyers appear as a first name and a masked reference only.
 */

const err = (
  status: number,
  code: string,
  message: string,
  details?: object,
): MockResult<never> => ({
  status,
  body: { code, message, ...(details ? { details } : {}) },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
/** R3: was this member's access open at `at`? */
const covers = (spans: [number, number | null][], at: number) =>
  spans.some(([from, to]) => from <= at && (to === null || to > at));
const pct = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
const div = (a: number, b: number) => (b > 0 ? Math.round(a / b) : 0);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

const SOURCE_LABELS: Record<EventSource, string> = {
  search: 'Search',
  home: 'Home',
  discover: 'Discover',
  store_page: 'Your store page',
  product_page: 'Product pages',
  library: 'Library',
  web_link: 'Web links',
  qr: 'QR code',
  notification: 'Notifications',
  ref_code: 'Referral codes',
  other: 'Other',
};
const PLATFORM_LABELS: Record<WebPlatform, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  x: 'X',
  facebook: 'Facebook',
  other: 'Other sites',
};
const METHOD_LABELS = { card: 'Card', bank_transfer: 'Bank transfer', ussd: 'USSD' } as const;
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hourName = (h: number) =>
  h === 0 || h === 24 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 pm' : `${h - 12} pm`;

/** Masked, stable per buyer: "••7Q2". Never a phone number or email. */
export const maskBuyer = (buyerId: string) =>
  `••${Math.floor(hash(`buyer${buyerId}`) * 46_655)
    .toString(36)
    .toUpperCase()
    .padStart(3, '0')}`;

export type AnalyticsFlags = { analyticsProcessing?: boolean };

type Db = {
  layouts: Record<string, { widgets: string[]; updatedAt: string }>;
  dismissed: Record<string, string[]>;
  events: (IngestedEvent & { sellerId: string })[];
};

export type MockAnalyticsServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  earnings: MockEarningsServer;
  orders?: MockOrderServer;
  persistence: MockPersistence;
  now?: () => number;
};

const MAX_EVENTS = 5000;

export class MockAnalyticsServer {
  private db: Db = { layouts: {}, dismissed: {}, events: [] };
  private loaded: Promise<void> | null = null;
  private readonly exports = new Map<string, { csv: string; expiresAt: number }>();
  /** Events received, newest first (Dev settings log). */
  readonly eventLog: { at: number; type: string; accepted: boolean; reason: string | null }[] = [];

  constructor(private readonly options: MockAnalyticsServerOptions) {
    options.auth.onReset(() => this.reset());
  }

  private now() {
    return this.options.earnings.now();
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...this.db, ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => undefined);
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock analytics could not be saved'));
  }

  async reset() {
    this.factsCache.clear();
    this.db = { layouts: {}, dismissed: {}, events: [] };
    this.loaded = Promise.resolve();
    this.exports.clear();
    this.eventLog.length = 0;
    await this.options.persistence.clear();
  }

  // ── Who ───────────────────────────────────────────────────────────────────

  private async seller(authorization: string | undefined) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!user.roles.includes('seller')) {
      return { error: err(403, 'NOT_SELLER', 'Start selling to see your analytics.') };
    }
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    if (!store) return { error: err(403, 'NOT_SELLER', 'Set up your store to see analytics.') };
    return { user, store };
  }

  /** One seller's facts, kept until their data changes or the minute turns (F11 mock speed). */
  private factsCache = new Map<string, { signature: string; facts: SellerFacts }>();

  private memberFacts: ((storeSlug: string) => Promise<MemberFact[]>) | null = null;

  /** R6: clicks, tracking links and the attribution rule. */
  attribution: MockAttributionServer | null = null;
  /** R6: a store's physical order records (the R5 mock). */
  private physicalRecords: ((storeSlug: string) => Promise<PhysicalOrderFact[]>) | null = null;

  setAttribution(attribution: MockAttributionServer) {
    this.attribution = attribution;
  }

  setPhysicalOrders(provider: (storeSlug: string) => Promise<PhysicalOrderFact[]>) {
    this.physicalRecords = provider;
    this.factsCache.clear();
  }

  // ── R6: tracking links (stats: orders exact from stored attribution, clicks estimated) ──

  private async linkStats(storeSlug: string, w: Window | null) {
    const orders = (await this.options.orders?.attributedOrders(storeSlug)) ?? [];
    const physical = new Map(
      ((await this.physicalRecords?.(storeSlug)) ?? []).map((o) => [o.orderId, o]),
    );
    const clicks = (await this.attribution?.clickCounts(storeSlug, w)) ?? new Map();
    const stats = new Map<
      string,
      { clicks: number; orders: number; units: number; revenueKobo: number }
    >();
    const get = (id: string) => {
      let x = stats.get(id);
      if (!x)
        stats.set(id, (x = { clicks: clicks.get(id) ?? 0, orders: 0, units: 0, revenueKobo: 0 }));
      return x;
    };
    for (const id of clicks.keys()) get(id);
    for (const o of orders) {
      const linkId = o.attribution?.trackingLinkId;
      if (!linkId || o.paidAt === null) continue;
      if (w && (o.paidAt < w.start || o.paidAt >= w.end)) continue;
      const x = get(linkId);
      x.orders += 1;
      x.units += physical.get(o.id)?.lines.reduce((a, l) => a + l.quantity, 0) ?? 1;
      x.revenueKobo += o.priceKobo;
    }
    return stats;
  }

  private async linkView(l: TrackingLinkRecord, w: Window | null) {
    const s = (await this.linkStats(l.storeSlug, w)).get(l.id);
    return this.attribution!.view(l, {
      clicks: s?.clicks ?? 0,
      orders: s?.orders ?? 0,
      units: s?.units ?? 0,
      revenue: money(s?.revenueKobo ?? 0),
    });
  }

  private linkRange(query: Map<string, string>, links: TrackingLinkRecord[]) {
    const first = Math.min(this.now(), ...links.map((l) => l.createdAt));
    return resolveRange(
      query.has('range') ? query : new Map([['range', '30d']]),
      this.now(),
      first,
    );
  }

  async listTrackingLinks(authorization: string | undefined, query: Map<string, string>) {
    if (!this.attribution) return err(404, 'NOT_FOUND', 'No tracking links here.');
    const who = await this.attribution.sellerLinks(authorization);
    if (who.error) return who.error;
    const r = this.linkRange(query, who.links);
    if ('code' in r) return err(400, r.code, r.message);
    const archived = query.get('archived') === 'true';
    const list = who.links
      .filter((l) => (archived ? l.archivedAt !== null : l.archivedAt === null))
      .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    const start = Number(query.get('cursor') ?? 0) || 0;
    const page = list.slice(start, start + 20);
    const stats = await this.linkStats(who.store.slug, r.window);
    const data = await Promise.all(
      page.map((l) => {
        const x = stats.get(l.id);
        return this.attribution!.view(l, {
          clicks: x?.clicks ?? 0,
          orders: x?.orders ?? 0,
          units: x?.units ?? 0,
          revenue: money(x?.revenueKobo ?? 0),
        });
      }),
    );
    return ok({
      range: r.range,
      data,
      nextCursor: start + 20 < list.length ? String(start + 20) : null,
    });
  }

  async getTrackingLink(authorization: string | undefined, id: string, query: Map<string, string>) {
    if (!this.attribution) return err(404, 'NOT_FOUND', 'We couldn’t find that link.');
    const who = await this.attribution.sellerLinks(authorization);
    if (who.error) return who.error;
    const link = who.links.find((l) => l.id === id);
    if (!link) return err(404, 'NOT_FOUND', 'We couldn’t find that link.');
    const r = this.linkRange(query, who.links);
    if ('code' in r) return err(400, r.code, r.message);
    const bucket = autoBucket(r.window);
    const orders = ((await this.options.orders?.attributedOrders(who.store.slug)) ?? []).filter(
      (o) => o.attribution?.trackingLinkId === id && o.paidAt !== null,
    );
    const series = buckets(r.window, bucket)
      .slice(-MAX_POINTS)
      .map((b) => ({
        start: new Date(b.start).toISOString(),
        label: bucketLabel(b.start, bucket),
        value: orders.filter((o) => o.paidAt! >= b.start && o.paidAt! < b.end).length,
      }));
    return ok({ range: r.range, link: await this.linkView(link, r.window), series });
  }

  async createTrackingLink(authorization: string | undefined, body: Record<string, unknown>) {
    if (!this.attribution) return err(404, 'NOT_FOUND', 'No tracking links here.');
    const made = await this.attribution.create(authorization, body);
    if (made.status !== 201) return made;
    return ok(await this.linkView(made.body as TrackingLinkRecord, null), 201);
  }

  async archiveTrackingLink(authorization: string | undefined, id: string) {
    if (!this.attribution) return err(404, 'NOT_FOUND', 'We couldn’t find that link.');
    const done = await this.attribution.archive(authorization, id);
    if (done.status !== 200) return done;
    return ok(await this.linkView(done.body as TrackingLinkRecord, null));
  }

  /** R3: the memberships mock gives access spans and prices (no names). */
  setMemberships(provider: (storeSlug: string) => Promise<MemberFact[]>) {
    this.memberFacts = provider;
    this.factsCache.clear();
  }

  private async facts(sellerId: string, storeSlug: string) {
    await this.options.earnings.analyticsEntries(sellerId); // loads saved data first
    const live = (await this.options.orders?.analyticsOrders(storeSlug)) ?? [];
    const events = this.db.events.filter((e) => e.sellerId === sellerId);
    const members = (await this.memberFacts?.(storeSlug)) ?? [];
    const signature = [
      JSON.stringify(members),
      this.options.earnings.dataVersion,
      this.options.products.dataVersion,
      live.map((o) => `${o.id}${o.status}`).join(','),
      events.length,
      Math.floor(this.now() / 60_000),
    ].join('|');
    const cached = this.factsCache.get(sellerId);
    if (cached?.signature === signature) return cached.facts;
    const entries = await this.options.earnings.analyticsEntries(sellerId);
    const own = (await this.options.products.listedRecords())
      .filter((p) => p.storeSlug === storeSlug)
      .map((p) => p.id);
    const facts = new SellerFacts(storeSlug, own, entries, live, events, this.now());
    facts.members = members;
    this.factsCache.set(sellerId, { signature, facts });
    return facts;
  }

  private async context(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ) {
    const who = await this.seller(authorization);
    if (who.error) return { error: who.error };
    if (flags.analyticsProcessing) {
      return {
        error: err(
          409,
          'DATA_NOT_READY',
          'Your numbers are being prepared. This usually takes a few minutes.',
          { retryAfterSec: 30 },
        ),
      };
    }
    const facts = await this.facts(who.user.id, who.store.slug);
    await this.loadTypes(facts);
    const resolved = resolveRange(query, this.now(), facts.firstActivity);
    if ('code' in resolved) return { error: err(400, resolved.code, resolved.message) };
    return { user: who.user, store: who.store, facts, r: resolved };
  }

  // ── Values ────────────────────────────────────────────────────────────────

  private async snapshot(sellerId: string) {
    return this.options.earnings.payoutFigures(sellerId);
  }

  /** One metric over a window, or for one product. Every number the app shows starts here. */
  private value(key: string, f: SellerFacts, w: Window, productId?: string): number {
    const all = f
      .inWindow(f.sales, w)
      .filter((s) => !productId || s.order?.productId === productId);
    const sales = all.filter((s) => s.type === 'sale');
    const undone = all.filter((s) => s.type === 'refund' || s.type === 'reversal');
    const attempts = f
      .inWindow(f.attempts, w)
      .filter((a) => !productId || a.productId === productId);
    const buyerIds = new Set(sales.map((s) => s.buyerId ?? s.id));
    switch (key) {
      case 'gross_sales':
        return sum(sales.map((s) => s.grossKobo));
      case 'net_sales':
        return sum(sales.map((s) => s.netKobo));
      case 'net_earnings':
        return sum(all.map((s) => s.netKobo));
      case 'nexa_fees':
        return sum(all.map((s) => s.feeKobo));
      case 'refunded_amount':
        return 0 - sum(undone.map((s) => s.grossKobo));
      case 'refund_rate':
        return pct(undone.length, sales.length);
      case 'chargebacks':
        return all.filter((s) => s.type === 'reversal' || (s.type === 'sale' && s.onHold)).length;
      case 'aov':
        return div(sum(sales.map((s) => s.grossKobo)), sales.length);
      case 'spend_per_buyer':
        return div(sum(sales.map((s) => s.grossKobo)), buyerIds.size);
      case 'orders':
        return sales.length;
      case 'payments_attempted':
        return sales.length + attempts.length;
      case 'failed_payments':
        return attempts.length;
      case 'abandoned_value':
        return sum(attempts.map((a) => a.amountKobo));
      case 'buyers':
        return buyerIds.size;
      case 'new_buyers':
      case 'returning_buyers':
      case 'repeat_rate': {
        const before = new Set(
          f.sales
            .filter((s) => s.type === 'sale' && s.createdAt < w.start)
            .map((s) => s.buyerId ?? s.id),
        );
        const returning = [...buyerIds].filter((b) => before.has(b)).length;
        if (key === 'returning_buyers') return returning;
        if (key === 'new_buyers') return buyerIds.size - returning;
        return pct(returning, buyerIds.size);
      }
      case 'avg_lifetime_value': {
        if (!buyerIds.size) return 0;
        let total = 0;
        for (const s of f.sales) {
          if (s.createdAt >= w.end) continue;
          const b = s.buyerId ?? s.id;
          if (!buyerIds.has(b)) continue;
          if (s.type === 'sale') total += s.grossKobo;
          else if (s.type === 'refund' || s.type === 'reversal') total += s.grossKobo;
        }
        return div(total, buyerIds.size);
      }
      case 'followers_gained':
      case 'followers_lost':
      case 'net_followers': {
        let gained = 0;
        let lost = 0;
        f.forDays(
          w,
          (b) => {
            gained += b.followersGained;
            lost += b.followersLost;
          },
          productId,
        );
        return key === 'followers_gained'
          ? gained
          : key === 'followers_lost'
            ? lost
            : gained - lost;
      }
      case 'followers_who_bought':
        return [...buyerIds].filter((b) => hash(`follows${b}`) < 0.42).length;
      case 'store_views':
        return f.behaviour('storeViews', w, productId);
      case 'product_views':
        return f.behaviour('productViews', w, productId);
      case 'unique_visitors':
        return f.behaviour('visitors', w, productId);
      case 'buy_taps':
        return f.behaviour('buyTaps', w, productId);
      case 'checkouts_started':
        return f.behaviour('checkouts', w, productId);
      case 'conversion_rate':
        return pct(sales.length, f.behaviour('productViews', w, productId));
      case 'web_link_visitors':
        return this.webLinks(f, w, productId).visitors;
      case 'web_opened_app_rate': {
        const l = this.webLinks(f, w, productId);
        return pct(l.openedApp, l.visitors);
      }
      case 'content_opens':
        return f.behaviour('contentOpens', w, productId);
      case 'average_completion':
        return sales.length
          ? Math.round(
              (45 + hash(`cmp${productId ?? f.storeSlug}${lagosDate(w.start)}`) * 30) * 10,
            ) / 10
          : 0;
      // R3 memberships: money from the F7 entries; members and churn from access spans.
      case 'membership_income': {
        const paid = all.filter((s) => s.type === 'subscription');
        const ids = new Set(
          f.sales.filter((s) => s.type === 'subscription').map((s) => s.order?.id),
        );
        const undoneMembers = all.filter(
          (s) => (s.type === 'refund' || s.type === 'reversal') && ids.has(s.order?.id),
        );
        return sum(paid.map((s) => s.grossKobo)) + sum(undoneMembers.map((s) => s.grossKobo));
      }
      case 'mrr':
      case 'active_members': {
        const at = Math.min(w.end, f.now);
        const members = f.members.filter((m) => covers(m.spans, at));
        return key === 'mrr' ? sum(members.map((m) => m.priceKobo)) : members.length;
      }
      case 'churn_rate': {
        const atStart = f.members.filter((m) => covers(m.spans, w.start)).length;
        const lost = f.members.filter((m) =>
          m.spans.some(([, to]) => to !== null && to >= w.start && to < w.end),
        ).length;
        return pct(lost, atStart);
      }
      // R1: real tips from the F7 entries (the fee is on the amount paid; refunds take them off).
      case 'tips_received': {
        const tips = all.filter((s) => s.type === 'tip');
        const undoneTips = all.filter(
          (s) => (s.type === 'refund' || s.type === 'reversal') && s.order?.productTitle === 'Tip',
        );
        return sum(tips.map((s) => s.grossKobo)) + sum(undoneTips.map((s) => s.grossKobo));
      }
      case 'tippers':
        return new Set(all.filter((s) => s.type === 'tip').map((s) => s.buyerId ?? s.id)).size;
      case 'referral_earnings':
        return f.hasActivity ? Math.floor(sales.length * 0.1) * 30_000 : 0;
      case 'stock_outs':
      case 'bookings':
        return 0;
      default:
        return 0;
    }
  }

  private webLinks(f: SellerFacts, w: Window, productId?: string) {
    let visitors = 0;
    f.forDays(
      w,
      (b) => {
        for (const [k, v] of b.bySource) if (k.startsWith('web_link')) visitors += v;
      },
      productId,
    );
    const openedApp = Math.floor(visitors * 0.38);
    return { visitors, openedApp, droppedOff: visitors - openedApp };
  }

  private change(
    key: string,
    value: number,
    previous: number | null,
    label: string,
  ): MetricChange | null {
    if (previous === null) return null;
    const def = metricDef(key)!;
    if (value === previous)
      return { percent: 0, direction: 'flat', good: null, label: `No change ${label}` };
    const direction = value > previous ? 'up' : 'down';
    const good = def.higherIsBetter ? direction === 'up' : direction === 'down';
    if (previous === 0) return { percent: null, direction, good, label: `New ${label}` };
    const p = Math.round(((value - previous) / Math.abs(previous)) * 1000) / 10;
    const text = `${p > 0 ? '+' : '−'}${Math.abs(p).toLocaleString('en-NG')}%`;
    return { percent: p, direction, good, label: `${text} ${label}` };
  }

  private sparkBucket(w: Window): AnalyticsBucket {
    const days = (w.end - w.start) / DAY;
    return days <= 2 ? 'hour' : days <= 31 ? 'day' : days <= 120 ? 'week' : 'month';
  }

  private metricValue(
    key: string,
    f: SellerFacts,
    r: ResolvedRange,
    snapshot: Awaited<ReturnType<MockAnalyticsServer['snapshot']>>,
    productId?: string,
  ): MetricValue {
    if (SNAPSHOT_METRICS.has(key)) {
      const value =
        key === 'pending_earnings'
          ? snapshot.pendingKobo
          : key === 'available_earnings'
            ? snapshot.availableKobo
            : snapshot.nextPayoutKobo;
      return { key, value, previousValue: null, change: null, sparkline: [] };
    }
    const value = this.value(key, f, r.window, productId);
    const previousValue = r.previous ? this.value(key, f, r.previous.window, productId) : null;
    const sparkline = buckets(r.window, this.sparkBucket(r.window))
      .slice(-31)
      .map((b) => this.value(key, f, b, productId));
    return {
      key,
      value,
      previousValue,
      change: this.change(key, value, previousValue, r.compareLabel),
      sparkline,
    };
  }

  // ── Endpoints ─────────────────────────────────────────────────────────────

  async metrics(authorization: string | undefined): Promise<MockResult<MetricDefPage>> {
    const who = await this.seller(authorization);
    if (who.error) return who.error;
    return ok({ data: METRICS, nextCursor: null });
  }

  async summary(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ): Promise<MockResult<AnalyticsSummary>> {
    const keys = (query.get('metrics') ?? '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (!keys.length || keys.length > 24) {
      return err(400, 'VALIDATION_ERROR', 'Ask for between 1 and 24 metrics.');
    }
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    const snap = await this.snapshot(c.user.id);
    const metrics: MetricValue[] = [];
    const errors: AnalyticsSummary['errors'] = [];
    for (const key of keys) {
      if (!METRIC_KEYS.has(key)) {
        errors.push({
          key,
          code: 'METRIC_NOT_AVAILABLE',
          message: 'This figure isn’t available for your store yet.',
        });
        continue;
      }
      metrics.push(this.metricValue(key, c.facts, c.r, snap));
    }
    return ok({
      range: c.r.range,
      previousRange: c.r.previous?.range ?? null,
      dataAsOf: new Date(this.now()).toISOString(),
      hasActivity: c.facts.hasActivity,
      metrics,
      errors,
    });
  }

  async timeseries(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ): Promise<MockResult<AnalyticsTimeseries>> {
    const key = query.get('metric') ?? '';
    if (!METRIC_KEYS.has(key) || SNAPSHOT_METRICS.has(key)) {
      return err(404, 'METRIC_NOT_AVAILABLE', 'This figure has no chart.');
    }
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    const asked = query.get('bucket') as AnalyticsBucket | undefined;
    if (asked && !['hour', 'day', 'week', 'month'].includes(asked)) {
      return err(400, 'VALIDATION_ERROR', 'Choose hour, day, week or month.');
    }
    const bucket = asked ?? autoBucket(c.r.window);
    const windows = buckets(c.r.window, bucket);
    if (windows.length > MAX_POINTS) {
      return err(
        400,
        'RANGE_TOO_LARGE',
        `That’s more than ${MAX_POINTS} points. Choose a weekly or monthly view.`,
      );
    }
    const point = (w: Window, productId?: string): SeriesPoint => ({
      start: new Date(w.start).toISOString(),
      label: bucketLabel(w.start, bucket),
      value: this.value(key, c.facts, w, productId),
    });
    const points = windows.map((w) => point(w));
    const shift = c.r.previous ? c.r.window.start - c.r.previous.window.start : 0;
    const previous = c.r.previous
      ? windows.map((w) => point({ start: w.start - shift, end: w.end - shift }))
      : null;
    const by = query.get('breakdown') as AnalyticsDimension | undefined;
    let breakdown: AnalyticsTimeseries['breakdown'] = null;
    if (by) {
      const def = metricDef(key)!;
      if (!def.breakdowns.includes(by)) {
        return err(
          400,
          'VALIDATION_ERROR',
          `${def.name} can’t be split by ${by.replace('_', ' ')}.`,
        );
      }
      if (by === 'product') {
        const rows = this.breakdownRows(key, 'product', c.facts, c.r.window).slice(0, 5);
        breakdown = {
          by,
          series: rows.map((row) => ({
            key: row.key,
            label: row.label,
            points: windows.map((w) => point(w, row.key)),
          })),
        };
      } else {
        const rows = this.breakdownRows(key, by, c.facts, c.r.window).slice(0, 5);
        breakdown = {
          by,
          series: rows.map((row) => ({
            key: row.key,
            label: row.label,
            points: windows.map((w) => ({
              start: new Date(w.start).toISOString(),
              label: bucketLabel(w.start, bucket),
              value:
                this.breakdownRows(key, by, c.facts, w).find((x) => x.key === row.key)?.value ?? 0,
            })),
          })),
        };
      }
    }
    const def = metricDef(key)!;
    const best = points.reduce(
      (a, p) => (p.value > a.value ? p : a),
      points[0] ?? { label: '', value: 0, start: '' },
    );
    const summary = points.length
      ? `${def.name}, ${c.r.range.label.toLowerCase()}, by ${bucket}: highest ${best.label}.${def.kind === 'estimated' ? ' Estimated.' : ''}`
      : `${def.name}: no data in this range.`;
    return ok({
      metric: key,
      range: c.r.range,
      previousRange: c.r.previous?.range ?? null,
      bucket,
      points,
      previous,
      breakdown,
      summary,
    });
  }

  /** Rows for a breakdown, biggest first, with the server's share of the total. */
  private breakdownRows(key: string, by: AnalyticsDimension, f: SellerFacts, w: Window) {
    const sales = f.inWindow(f.sales, w).filter((s) => s.type === 'sale');
    const attempts = f.inWindow(f.attempts, w);
    const rows = new Map<string, { label: string; value: number; count: number }>();
    const add = (k: string, label: string, value: number, count = 1) => {
      const row = rows.get(k) ?? { label, value: 0, count: 0 };
      row.value += value;
      row.count += count;
      rows.set(k, row);
    };
    const saleValue = (s: SaleFact) =>
      key === 'gross_sales'
        ? s.grossKobo
        : key === 'net_sales' || key === 'net_earnings'
          ? s.netKobo
          : 1;
    if (by === 'product') {
      for (const p of f.productIds) {
        const v = this.value(key, f, w, p);
        const title = f.sales.find((s) => s.order?.productId === p)?.order?.productTitle ?? p;
        if (v) add(p, title, v, this.value('orders', f, w, p));
      }
    } else if (by === 'payment_method') {
      if (key === 'failed_payments' || key === 'abandoned_value') {
        for (const a of attempts)
          add(a.method, METHOD_LABELS[a.method], key === 'abandoned_value' ? a.amountKobo : 1);
      } else {
        for (const s of sales) add(s.method, METHOD_LABELS[s.method], saleValue(s));
      }
    } else if (by === 'payment_status') {
      const undone = f
        .inWindow(f.sales, w)
        .filter((x) => x.type === 'refund' || x.type === 'reversal');
      if (sales.length) add('paid', 'Paid', sales.length, sales.length);
      if (undone.length) add('refunded', 'Refunded', undone.length, undone.length);
      for (const a of attempts) {
        add(
          a.status,
          a.status === 'pending'
            ? 'Pending or unfinished'
            : a.status === 'failed'
              ? 'Failed'
              : 'Cancelled',
          1,
        );
      }
    } else if (by === 'content_type') {
      for (const s of sales) {
        const type = s.order
          ? (findProductType(this.typeOf(s.order.productId))?.name ?? 'Other')
          : 'Other';
        add(type, type, saleValue(s));
      }
    } else if (by === 'source' || by === 'web_platform') {
      if (metricDef(key)?.kind === 'estimated') {
        f.forDays(w, (b) => {
          for (const [k, v] of b.bySource) {
            const [src, platform] = k.split(':') as [EventSource, WebPlatform | undefined];
            if (by === 'web_platform') {
              if (platform) add(platform, PLATFORM_LABELS[platform], v, 0);
            } else add(src, SOURCE_LABELS[src], v, 0);
          }
        });
      } else {
        for (const s of sales) {
          if (by === 'web_platform') {
            if (s.platform) add(s.platform, PLATFORM_LABELS[s.platform], saleValue(s));
          } else add(s.source, SOURCE_LABELS[s.source], saleValue(s));
        }
      }
    }
    const total = sum([...rows.values()].map((r) => r.value));
    return [...rows.entries()]
      .map(([k, r]) => ({
        key: k,
        label: r.label,
        value: r.value,
        share: pct(r.value, total),
        count: r.count,
      }))
      .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  }

  private typeOf(productId: string) {
    return this.typeCodes.get(productId) ?? '';
  }

  private typeCodes = new Map<string, string>();

  private async loadTypes(f: SellerFacts) {
    for (const id of f.productIds) {
      if (this.typeCodes.has(id)) continue;
      const r = await this.options.products.record(id);
      if (r) this.typeCodes.set(id, r.typeCode);
    }
  }

  async breakdown(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ): Promise<MockResult<AnalyticsBreakdown>> {
    const key = query.get('metric') ?? '';
    const by = query.get('by') as AnalyticsDimension;
    const def = metricDef(key);
    if (!def)
      return err(404, 'METRIC_NOT_AVAILABLE', 'This figure isn’t available for your store yet.');
    if (!def.breakdowns.includes(by)) {
      return err(400, 'VALIDATION_ERROR', `${def.name} can’t be split that way.`);
    }
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    await this.loadTypes(c.facts);
    const rows = this.breakdownRows(key, by, c.facts, c.r.window);
    return ok({ metric: key, by, range: c.r.range, rows, total: sum(rows.map((r) => r.value)) });
  }

  private productRow(
    f: SellerFacts,
    w: Window,
    previous: Window | null,
    productId: string,
    title: string,
    imageUrl: string | null,
    typeName: string,
  ): AnalyticsProductRow {
    const v = (k: string) => this.value(k, f, w, productId);
    const gross = v('gross_sales');
    const views = v('product_views');
    const sales = v('orders');
    const refundRate = v('refund_rate');
    const tags: AnalyticsProductRow['tags'] = [];
    let reason: string | null = null;
    if (previous) {
      const before = this.value('gross_sales', f, previous, productId);
      if (gross > before * 1.3 && gross - before > 500_000) tags.push('rising');
    }
    if (views >= 40 && pct(sales, views) < 1) {
      tags.push('needs_attention');
      reason = 'Lots of views but few sales. Try a clearer cover or a lower price.';
    } else if (refundRate >= 10 && sales >= 5) {
      tags.push('needs_attention');
      reason = 'More refunds than usual. Check the description matches what buyers get.';
    }
    return {
      productId,
      title,
      imageUrl,
      typeName,
      views,
      conversionRate: views ? pct(sales, views) : null,
      sales,
      gross: money(gross),
      net: money(v('net_earnings')),
      refunds: money(v('refunded_amount')),
      refundRate,
      tags,
      reason,
    };
  }

  private async productRows(f: SellerFacts, r: ResolvedRange) {
    const rows: AnalyticsProductRow[] = [];
    for (const id of f.productIds) {
      const rec = await this.options.products.record(id);
      if (!rec) continue;
      rows.push(
        this.productRow(
          f,
          r.window,
          r.previous?.window ?? null,
          id,
          rec.title,
          rec.coverUrl,
          findProductType(rec.typeCode)?.name ?? rec.typeCode,
        ),
      );
    }
    const best = rows
      .slice()
      .sort((a, b) => b.gross.amountKobo - a.gross.amountKobo)
      .slice(0, 2);
    for (const row of best) if (row.gross.amountKobo > 0) row.tags.unshift('best_seller');
    return rows;
  }

  async productsTable(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ) {
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    const sort = query.get('sort') ?? 'gross';
    const order = query.get('order') === 'asc' ? 1 : -1;
    const q = (query.get('q') ?? '').trim().toLowerCase();
    const limit = Number(query.get('limit') ?? 20);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return err(400, 'VALIDATION_ERROR', 'limit must be between 1 and 50.');
    }
    const col = (row: AnalyticsProductRow): number | string =>
      sort === 'title'
        ? row.title.toLowerCase()
        : sort === 'net'
          ? row.net.amountKobo
          : sort === 'sales'
            ? row.sales
            : sort === 'views'
              ? row.views
              : sort === 'conversion'
                ? (row.conversionRate ?? -1)
                : sort === 'refunds'
                  ? row.refunds.amountKobo
                  : sort === 'refund_rate'
                    ? row.refundRate
                    : row.gross.amountKobo;
    const rows = (await this.productRows(c.facts, c.r))
      .filter((row) => !q || row.title.toLowerCase().includes(q))
      .sort((a, b) => {
        const x = col(a);
        const y = col(b);
        return (x < y ? -1 : x > y ? 1 : a.productId.localeCompare(b.productId)) * order;
      });
    const offset = Number((query.get('cursor') ?? 'ap_0').slice(3)) || 0;
    const next = offset + limit;
    return ok({
      range: c.r.range,
      data: rows.slice(offset, next),
      nextCursor: next < rows.length ? `ap_${next}` : null,
    });
  }

  private funnelFor(f: SellerFacts, r: ResolvedRange, productId?: string): AnalyticsFunnel {
    const values = [
      ['views', 'Product views', this.value('product_views', f, r.window, productId)],
      ['buy_taps', 'Buy taps', this.value('buy_taps', f, r.window, productId)],
      ['checkouts', 'Checkouts started', this.value('checkouts_started', f, r.window, productId)],
      ['paid', 'Paid', this.value('orders', f, r.window, productId)],
    ] as const;
    const top = values[0][2];
    const steps = values.map(([key, label, value], i) => ({
      key,
      label,
      value,
      rateFromPrevious: i === 0 ? null : pct(value, values[i - 1]![2]),
      percentOfTop: pct(value, top),
    }));
    const worst = steps
      .slice(1)
      .reduce<(typeof steps)[number] | null>(
        (a, s) => (a === null || (s.rateFromPrevious ?? 100) < (a.rateFromPrevious ?? 100) ? s : a),
        null,
      );
    return {
      range: r.range,
      productId: productId ?? null,
      steps,
      biggestDropOff: top ? (worst?.key ?? null) : null,
      estimated: true,
    };
  }

  async funnel(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ) {
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    return ok(this.funnelFor(c.facts, c.r, query.get('productId') || undefined));
  }

  private engagement(
    f: SellerFacts,
    productId: string,
    kindOf: string,
    buyers: number,
  ): ContentEngagement | null {
    if (!buyers) return null;
    const r = (s: string) => hash(`${s}${productId}`);
    const pdf = kindOf === 'pdf';
    const steps = pdf ? 12 : 10;
    const dropAt = 3 + Math.floor(r('drop') * (steps - 5));
    let still = 100;
    const dropOff = Array.from({ length: steps }, (_, i) => {
      still = Math.max(5, Math.round((still - (i === dropAt ? 25 : 4 + r(`d${i}`) * 4)) * 10) / 10);
      return {
        label: pdf ? `Page ${i + 1}` : `Minute ${(i + 1) * 3}`,
        value: i === 0 ? 100 : still,
      };
    });
    return {
      contentKind: (kindOf as ContentEngagement['contentKind']) ?? 'file',
      buyers,
      openedBy: Math.round(buyers * (0.78 + r('open') * 0.15)),
      averageCompletion: Math.round((40 + r('cmp') * 40) * 10) / 10,
      medianTimeSpentSec: Math.round(300 + r('time') * 2400),
      downloadsUsed: pdf ? Math.round(buyers * 1.4) : null,
      downloadLimit: pdf ? buyers * 5 : null,
      dropOff,
      dropOffLabel: pdf
        ? `Most buyers stop at page ${dropAt + 1}`
        : `Most viewers stop around minute ${(dropAt + 1) * 3}`,
    };
  }

  async product(
    authorization: string | undefined,
    id: string,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ): Promise<MockResult<AnalyticsProductDetail>> {
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    const rec = await this.options.products.record(id);
    if (!rec || rec.storeSlug !== c.store.slug)
      return err(404, 'NOT_FOUND', 'We couldn’t find that product.');
    if (!c.facts.productIds.includes(id)) c.facts.productIds.push(id);
    const snap = await this.snapshot(c.user.id);
    const keys = [
      'gross_sales',
      'net_earnings',
      'orders',
      'refunded_amount',
      'refund_rate',
      'product_views',
      'conversion_rate',
      'buyers',
      'content_opens',
    ];
    const kind =
      findProductType(rec.typeCode)?.preview === 'video_clip'
        ? 'video'
        : rec.contentMode === 'LINK'
          ? 'link'
          : 'pdf';
    const allTime = this.value('orders', c.facts, { start: 0, end: this.now() + 1 }, id);
    return ok({
      range: c.r.range,
      product: this.productRow(
        c.facts,
        c.r.window,
        c.r.previous?.window ?? null,
        id,
        rec.title,
        rec.coverUrl,
        findProductType(rec.typeCode)?.name ?? rec.typeCode,
      ),
      metrics: keys.map((k) => this.metricValue(k, c.facts, c.r, snap, id)),
      funnel: this.funnelFor(c.facts, c.r, id),
      engagement: this.engagement(c.facts, id, kind, allTime),
    });
  }

  async customers(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ): Promise<MockResult<AnalyticsCustomers>> {
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    const f = c.facts;
    const windows = buckets(c.r.window, this.sparkBucket(c.r.window));
    const newVsReturning = windows.map((w) => ({
      start: new Date(w.start).toISOString(),
      label: bucketLabel(w.start, this.sparkBucket(c.r.window)),
      new: this.value('new_buyers', f, w),
      returning: this.value('returning_buyers', f, w),
    }));
    const inRange = f.inWindow(f.sales, c.r.window);
    const byOrder = new Map(
      f.sales.filter((s) => s.type === 'sale' && s.order).map((s) => [s.order!.id, s]),
    );
    const spend = new Map<string, { name: string; orders: number; kobo: number; last: number }>();
    for (const s of inRange) {
      const sale = s.type === 'sale' ? s : s.order ? byOrder.get(s.order.id) : undefined;
      if (!sale) continue;
      const b = sale.buyerId ?? sale.id;
      const row = spend.get(b) ?? {
        name: sale.buyerFirstName ?? 'Buyer',
        orders: 0,
        kobo: 0,
        last: 0,
      };
      if (s.type === 'sale') {
        row.orders += 1;
        row.last = Math.max(row.last, s.createdAt);
      }
      row.kobo += s.grossKobo;
      spend.set(b, row);
    }
    const topBuyers = [...spend.entries()]
      .filter(([, r]) => r.orders > 0)
      .sort((a, b) => b[1].kobo - a[1].kobo || b[1].orders - a[1].orders)
      .slice(0, 10)
      .map(([id, r]) => ({
        buyerRef: maskBuyer(id),
        firstName: r.name.split(' ')[0]!,
        orders: r.orders,
        spend: money(r.kobo),
        lastPurchaseAt: new Date(r.last).toISOString(),
      }));
    return ok({ range: c.r.range, newVsReturning, topBuyers });
  }

  async sources(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ): Promise<MockResult<AnalyticsSources>> {
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    const f = c.facts;
    const rows = new Map<
      string,
      {
        source: EventSource;
        platform: WebPlatform | null;
        views: number;
        sales: number;
        revenue: number;
      }
    >();
    const row = (source: EventSource, platform: WebPlatform | null) => {
      const k = `${source}:${platform ?? ''}`;
      const r = rows.get(k) ?? { source, platform, views: 0, sales: 0, revenue: 0 };
      rows.set(k, r);
      return r;
    };
    f.forDays(c.r.window, (b) => {
      for (const [k, v] of b.bySource) {
        const [src, platform] = k.split(':') as [EventSource, WebPlatform | undefined];
        row(src, platform ?? null).views += v;
      }
    });
    for (const s of f.inWindow(f.sales, c.r.window).filter((x) => x.type === 'sale')) {
      const r = row(s.source, s.platform);
      r.sales += 1;
      r.revenue += s.grossKobo;
    }
    const order = [...SOURCE_WEIGHTS.map(([s]) => s)];
    const list = [...rows.values()]
      .sort((a, b) => b.views - a.views || order.indexOf(a.source) - order.indexOf(b.source))
      .map((r) => ({
        source: r.source,
        webPlatform: r.platform,
        label: r.platform ? `${PLATFORM_LABELS[r.platform]} link` : SOURCE_LABELS[r.source],
        views: r.views,
        sales: r.sales,
        revenue: money(r.revenue),
      }));
    const links = this.webLinks(f, c.r.window);
    return ok({
      range: c.r.range,
      rows: list,
      webLinks: {
        ...links,
        openedAppRate: links.visitors ? pct(links.openedApp, links.visitors) : null,
      },
    });
  }

  async heatmap(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ): Promise<MockResult<AnalyticsHeatmap>> {
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    const metric = query.get('metric') === 'gross_sales' ? 'gross_sales' : 'orders';
    const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    for (const s of c.facts.inWindow(c.facts.sales, c.r.window).filter((x) => x.type === 'sale')) {
      grid[lagosWeekday(s.createdAt)]![lagosHour(s.createdAt)]! +=
        metric === 'orders' ? 1 : s.grossKobo;
    }
    const max = Math.max(0, ...grid.flat());
    const cells = grid.flatMap((hours, day) =>
      hours.map((value, hour) => ({
        day,
        hour,
        value,
        level: max ? Math.ceil((value / max) * 4) : 0,
      })),
    );
    // Best two-hour window.
    let best: { day: number; hour: number; v: number } | null = null;
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 23; h++) {
        const v = grid[d]![h]! + grid[d]![h + 1]!;
        if (v > 0 && (!best || v > best.v)) best = { day: d, hour: h, v };
      }
    }
    return ok({
      range: c.r.range,
      metric,
      cells,
      best: best
        ? `Your best time: ${DAY_NAMES[best.day]} ${hourName(best.hour).replace(/ (am|pm)$/, '')}–${hourName(best.hour + 2)}`
        : null,
      legend: [
        { level: 0, label: 'No sales' },
        { level: 1, label: 'A few' },
        { level: 2, label: 'Some' },
        { level: 3, label: 'Many' },
        { level: 4, label: 'Most' },
      ],
    });
  }

  async insights(
    authorization: string | undefined,
    query: Map<string, string>,
    flags: AnalyticsFlags,
  ) {
    const c = await this.context(authorization, query, flags);
    if (c.error) return c.error;
    const f = c.facts;
    const dismissed = new Set(this.db.dismissed[c.user.id] ?? []);
    const tips: AnalyticsInsight[] = [];
    const sales = f.inWindow(f.sales, c.r.window).filter((s) => s.type === 'sale');
    if (sales.length >= 5) {
      const platforms = new Map<string, number>();
      for (const s of sales)
        if (s.platform) platforms.set(s.platform, (platforms.get(s.platform) ?? 0) + 1);
      const [top] = [...platforms.entries()].sort((a, b) => b[1] - a[1]);
      const fridayEvening = sales.filter(
        (s) => lagosWeekday(s.createdAt) === 4 && lagosHour(s.createdAt) >= 18,
      ).length;
      if (top && top[1] >= sales.length * 0.2) {
        tips.push({
          id: `ins_source_${top[0]}`,
          tone: 'positive',
          metric: 'orders',
          text: `Most of your sales come from ${PLATFORM_LABELS[top[0] as WebPlatform]} links${fridayEvening >= sales.length * 0.12 ? ', especially on Friday evenings' : ''}. Share your store there before the weekend.`,
        });
      }
      const refundRate = this.value('refund_rate', f, c.r.window);
      if (refundRate >= 5) {
        tips.push({
          id: 'ins_refunds',
          tone: 'warning',
          metric: 'refund_rate',
          text: `${refundRate}% of orders were refunded. Check that your descriptions match what buyers get.`,
        });
      }
      const conv = this.value('conversion_rate', f, c.r.window);
      tips.push({
        id: 'ins_conversion',
        tone: 'neutral',
        metric: 'conversion_rate',
        text: `About ${conv}% of product views turn into sales. Clear covers and a short first line help.`,
      });
    } else if (f.hasActivity) {
      tips.push({
        id: 'ins_share',
        tone: 'neutral',
        metric: 'store_views',
        text: 'Share your store link on WhatsApp: most sellers get their first sales there.',
      });
    }
    return ok({ data: tips.filter((t) => !dismissed.has(t.id)).slice(0, 3), nextCursor: null });
  }

  async dismissInsight(authorization: string | undefined, id: string) {
    const who = await this.seller(authorization);
    if (who.error) return who.error;
    const list = this.db.dismissed[who.user.id] ?? [];
    if (!list.includes(id)) list.push(id);
    this.db.dismissed[who.user.id] = list;
    await this.persist();
    return ok(null, 204);
  }

  async dashboard(authorization: string | undefined): Promise<MockResult<AnalyticsDashboard>> {
    const who = await this.seller(authorization);
    if (who.error) return who.error;
    const saved = this.db.layouts[who.user.id];
    return ok({
      widgets: (saved?.widgets ?? DEFAULT_LAYOUT).map((metric) => ({ metric })),
      isDefault: !saved,
      updatedAt: saved?.updatedAt ?? null,
    });
  }

  async saveDashboard(authorization: string | undefined, body: Record<string, unknown>) {
    const who = await this.seller(authorization);
    if (who.error) return who.error;
    const widgets = Array.isArray(body.widgets) ? body.widgets : null;
    if (!widgets || widgets.length > 16) {
      return err(400, 'VALIDATION_ERROR', 'Choose up to 16 widgets.');
    }
    const keys = widgets.map((w) => String((w as { metric?: unknown }).metric ?? ''));
    if (new Set(keys).size !== keys.length)
      return err(400, 'VALIDATION_ERROR', 'Each figure can be on the dashboard once.');
    const unknown = keys.find((k) => !METRIC_KEYS.has(k));
    if (unknown)
      return err(404, 'METRIC_NOT_AVAILABLE', 'This figure isn’t available for your store yet.');
    if (keys.length === 0) delete this.db.layouts[who.user.id];
    else
      this.db.layouts[who.user.id] = {
        widgets: keys,
        updatedAt: new Date(this.now()).toISOString(),
      };
    await this.persist();
    return this.dashboard(authorization);
  }

  async createExport(
    authorization: string | undefined,
    body: Record<string, unknown>,
    flags: AnalyticsFlags,
  ): Promise<MockResult<StatementFile>> {
    if (body.format !== 'csv')
      return err(400, 'VALIDATION_ERROR', 'Only CSV exports are available.');
    const q = new Map<string, string>();
    for (const k of ['range', 'from', 'to'])
      if (typeof body[k] === 'string') q.set(k, body[k] as string);
    q.set('compare', 'false');
    const c = await this.context(authorization, q, flags);
    if (c.error) return c.error;
    const cols = [
      'gross_sales',
      'nexa_fees',
      'refunded_amount',
      'net_earnings',
      'orders',
      'new_buyers',
      'store_views',
      'product_views',
      'conversion_rate',
    ];
    const naira = (kobo: number) => (kobo / 100).toFixed(2);
    const lines = [
      'date,gross_sales_ngn,nexa_fees_ngn,refunded_ngn,net_earnings_ngn,orders,new_buyers,store_views_estimated,product_views_estimated,conversion_rate_pct_estimated',
      ...buckets(c.r.window, 'day').map((w) =>
        [
          lagosDate(w.start),
          ...cols.map((k) => {
            const v = this.value(k, c.facts, w);
            return metricDef(k)!.unit === 'kobo' ? naira(v) : String(v);
          }),
        ].join(','),
      ),
    ];
    const id = `axp_${Math.random().toString(36).slice(2, 10)}`;
    const expiresAt = this.now() + 5 * 60_000;
    this.exports.set(id, { csv: `${lines.join('\n')}\n`, expiresAt });
    return ok({
      url: `https://files.mock.nexahub.app/analytics/${id}.csv?exp=${expiresAt}`,
      fileName: `nexa-analytics-${c.r.range.from}-to-${c.r.range.to}.csv`,
      contentType: 'text/csv',
      expiresAt: new Date(expiresAt).toISOString(),
    });
  }

  /** The app's mock file layer: the CSV behind an export URL (or null if expired). */
  exportContent(url: string): string | null {
    const m = /\/analytics\/([^.]+)\.csv\?exp=(\d+)$/.exec(url);
    const e = m ? this.exports.get(m[1]!) : undefined;
    return e && e.expiresAt > this.now() ? e.csv : null;
  }

  // ── Events ────────────────────────────────────────────────────────────────

  async ingest(authorization: string | undefined, body: Record<string, unknown>) {
    await this.ensureLoaded();
    const events = Array.isArray(body.events) ? (body.events as TrackedEvent[]) : null;
    if (!events || events.length < 1 || events.length > 50) {
      return err(400, 'VALIDATION_ERROR', 'Send between 1 and 50 events.');
    }
    const viewer = authorization ? await this.options.auth.resolveUser(authorization) : null;
    const viewerId = viewer && !viewer.error ? viewer.user.id : null;
    const stores = await this.options.stores.allStoreRecords();
    let accepted = 0;
    let rejected = 0;
    for (const e of events) {
      const reason = await this.rejectReason(e, viewerId, stores);
      this.eventLog.unshift({ at: this.now(), type: String(e?.type), accepted: !reason, reason });
      if (reason) {
        rejected += 1;
        continue;
      }
      const sellerId = await this.sellerOf(e, stores);
      if (sellerId) {
        this.db.events.push({
          sellerId,
          type: e.type,
          at: Date.parse(e.at),
          productId: e.productId ?? null,
          source: e.source ?? null,
          webPlatform: e.webPlatform ?? null,
        });
      }
      accepted += 1;
    }
    this.eventLog.splice(200);
    if (this.db.events.length > MAX_EVENTS)
      this.db.events.splice(0, this.db.events.length - MAX_EVENTS);
    await this.persist();
    return ok({ accepted, rejected }, 202);
  }

  private async sellerOf(
    e: TrackedEvent,
    stores: Awaited<ReturnType<MockStoreServer['allStoreRecords']>>,
  ) {
    if (e.productId) {
      const p = await this.options.products.record(e.productId);
      return p ? (stores.find((s) => s.slug === p.storeSlug)?.ownerId ?? null) : null;
    }
    return e.storeId ? (stores.find((s) => s.id === e.storeId)?.ownerId ?? null) : null;
  }

  /** Server rules: valid shape, no personal data, not the seller's own visits, not a bot. */
  private async rejectReason(
    e: TrackedEvent,
    viewerId: string | null,
    stores: Awaited<ReturnType<MockStoreServer['allStoreRecords']>>,
  ) {
    const TYPES = [
      'store_view',
      'product_view',
      'buy_tapped',
      'checkout_started',
      'payment_succeeded',
      'content_opened',
      'share_tapped',
      'follow',
      'unfollow',
      'open_in_app',
      'search',
    ];
    if (!e || !TYPES.includes(e.type)) return 'unknown type';
    if (!e.anonymousId || Number.isNaN(Date.parse(e.at))) return 'missing id or time';
    if (/bot|crawl|spider/i.test(String(e.props?.userAgent ?? ''))) return 'bot';
    const text = JSON.stringify(e.props ?? {});
    if (/\d{7,}|[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(text)) return 'personal data';
    if (viewerId && (await this.sellerOf(e, stores)) === viewerId) return 'own visit';
    return null;
  }

  /** Dev settings: what the mock received lately. */
  recentEvents() {
    return this.eventLog.slice(0, 50);
  }

  /** For tests: the range a query resolves to. */
  resolve(query: Map<string, string>): AnalyticsRange | null {
    const r = resolveRange(query, this.now(), this.now());
    return 'code' in r ? null : r.range;
  }
}

export { lagosDayStart };
