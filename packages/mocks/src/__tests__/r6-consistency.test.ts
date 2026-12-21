import { beforeAll, describe, expect, it } from 'vitest';

import {
  createApiClient,
  type AnalyticsRange,
  type AnalyticsRangeQuery,
  type EarningsTransaction,
} from '@nexa/api-contract';

import { PHYSICAL_METRICS } from '../analytics/metrics';
import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { KEMI_STORE, KEMI_USER_ID } from '../fixtures/kemi';

/**
 * R6 "done when": every EXACT vendor metric equals what the raw records say, for every range.
 * Raw records = the R5 physical order records, the F7 earnings entries and the attribution
 * stored on the F6 orders (docs/decisions.md 2026-12-21 R6). Kemi Threads has a year of
 * generated history. The test recomputes each figure here, independently of the analytics
 * server, and also checks it against the F7 (Earnings) and R5 (seller orders) screens' data.
 */
const KEMI = '+2348098880000';
const TUNDE = '+2348066660000';
const ADAEZE = '+2348031234567';
const DAY = 86_400_000;
const LAGOS = 3_600_000;

const lagosStart = (date: string) => Date.parse(`${date}T00:00:00Z`) - LAGOS;

function setup(on = ['physicalProducts', 'physicalOrders', 'vendorAnalytics']) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f) });
  const fetch = backend.fetch({ delayMs: 0 });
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
  return { backend, as };
}

type Api = Awaited<ReturnType<ReturnType<typeof setup>['as']>>;

const RANGES: AnalyticsRangeQuery[] = [
  { range: 'today' },
  { range: 'yesterday' },
  { range: '7d' },
  { range: '30d' },
  { range: '90d' },
  { range: '12m' },
  { range: 'all' },
];

const EXACT = PHYSICAL_METRICS.filter((d) => d.kind !== 'estimated').map((d) => d.key);

describe('R6 vendor analytics: exact numbers match the records', () => {
  let api: Api;
  let raw: Awaited<ReturnType<typeof loadRaw>>;
  let backend: ReturnType<typeof setup>['backend'];

  async function loadRaw() {
    const records = await backend.physicalOrders.analyticsRecords(KEMI_STORE);
    const entries = await backend.earnings.analyticsEntries(KEMI_USER_ID);
    const attributed = await backend.orders.attributedOrders(KEMI_STORE);
    return { records, entries, attributed, now: backend.earnings.now() };
  }

  beforeAll(async () => {
    const s = setup();
    backend = s.backend;
    api = await s.as(KEMI);
    raw = await loadRaw();
    // Custom ranges: a past month and a single day.
    const anchor = raw.now - 40 * DAY;
    const iso = (ms: number) => new Date(ms + LAGOS).toISOString().slice(0, 10);
    RANGES.push({ range: 'custom', from: iso(anchor - 30 * DAY), to: iso(anchor) });
    RANGES.push({ range: 'custom', from: iso(anchor - 100 * DAY), to: iso(anchor - 100 * DAY) });
  });

  /** The window a range covers: Lagos days, never past now. */
  const windowOf = (r: AnalyticsRange) => ({
    start: lagosStart(r.from),
    end: Math.min(lagosStart(r.to) + DAY, raw.now + 1),
  });

  /** Every exact metric, recomputed from the raw records (no analytics code involved). */
  function expected(w: { start: number; end: number }) {
    const ids = new Set(raw.records.map((r) => r.orderId));
    const byId = new Map(raw.records.map((r) => [r.orderId, r]));
    const mine = raw.entries.filter((e) => e.order && ids.has(e.order.id));
    const inW = (t: number | null | undefined) =>
      t !== null && t !== undefined && t >= w.start && t < w.end;
    const sales = mine.filter((e) => e.type === 'sale' && inW(e.createdAt));
    const orders = sales.map((e) => byId.get(e.order!.id)!);
    const units = orders.reduce((a, o) => a + o.lines.reduce((b, l) => b + l.quantity, 0), 0);
    const items = orders.reduce((a, o) => a + o.subtotalKobo, 0);
    const gross = sales.reduce((a, e) => a + e.grossKobo, 0);
    const firstPaid = new Map<string, number>();
    for (const e of mine.filter((x) => x.type === 'sale').sort((a, b) => a.createdAt - b.createdAt))
      if (!firstPaid.has(byId.get(e.order!.id)!.userId))
        firstPaid.set(byId.get(e.order!.id)!.userId, e.createdAt);
    const buyers = new Set(orders.map((o) => o.userId));
    const repeat = [...buyers].filter((b) => firstPaid.get(b)! < w.start).length;
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
    const attribution = new Map(raw.attributed.map((o) => [o.id, o.attribution]));
    const tagged = orders.filter((o) => attribution.get(o.orderId)?.kind === 'tagged').length;
    const returns = raw.records.filter((r) => inW(r.returnRec?.createdAt)).length;
    const delivered = raw.records.filter((r) => inW(r.deliveredAt)).length;
    const bySource = new Map<string, number>();
    for (const e of sales) {
      const a = attribution.get(e.order!.id);
      const k = a?.source ?? 'untracked';
      bySource.set(k, (bySource.get(k) ?? 0) + e.grossKobo);
    }
    return {
      values: {
        px_gross_sales: gross,
        px_item_sales: items,
        px_delivery_fees: orders.reduce((a, o) => a + (o.deliveryFeeKobo ?? 0), 0),
        px_net_earnings: mine.filter((e) => inW(e.createdAt)).reduce((a, e) => a + e.netKobo, 0),
        px_orders: sales.length,
        px_units: units,
        px_aov: sales.length ? Math.round(items / sales.length) : 0,
        px_refunded:
          0 -
          mine
            .filter((e) => e.type !== 'sale' && inW(e.createdAt))
            .reduce((a, e) => a + e.grossKobo, 0),
        px_buyers: buyers.size,
        px_repeat_buyers: repeat,
        px_repeat_rate: pct(repeat, buyers.size),
        px_tagged_orders: tagged,
        px_tagged_share: pct(tagged, sales.length),
        px_returns: returns,
        px_return_rate: pct(returns, delivered),
      } as Record<string, number>,
      bySource,
      orders,
    };
  }

  it('every R5 paid order has exactly one F7 sale entry with the same total (items + delivery)', () => {
    const sales = raw.entries.filter((e) => e.type === 'sale');
    for (const r of raw.records) {
      const mine = sales.filter((e) => e.order?.id === r.orderId);
      if (r.paidAt === null) {
        expect(mine).toHaveLength(0);
        continue;
      }
      expect(mine).toHaveLength(1);
      expect(mine[0]!.grossKobo).toBe(r.totalKobo);
      expect(r.totalKobo).toBe(r.subtotalKobo + (r.deliveryFeeKobo ?? 0));
      expect(r.subtotalKobo).toBe(r.lines.reduce((a, l) => a + l.lineTotal.amountKobo, 0));
    }
    // Every refund entry undoes a sale of the same order, in full.
    for (const e of raw.entries.filter((x) => x.type === 'refund')) {
      const sale = sales.find((s) => s.order?.id === e.order?.id)!;
      expect(e.grossKobo).toBe(-sale.grossKobo);
      expect(e.netKobo).toBe(-sale.netKobo);
    }
    expect(raw.records.filter((r) => r.paidAt !== null).length).toBeGreaterThan(800);
  });

  it('every paid order carries the attribution stored at checkout', () => {
    const attributed = new Map(raw.attributed.map((o) => [o.id, o]));
    for (const r of raw.records.filter((x) => x.paidAt !== null)) {
      const a = attributed.get(r.orderId)?.attribution;
      expect(a).toBeTruthy();
      expect(['tagged', 'direct', 'untracked']).toContain(a!.kind);
      if (a!.source === 'link') expect(a!.trackingLinkId).toBeTruthy();
    }
  });

  it('every exact metric equals the records for every range', async () => {
    for (const q of RANGES) {
      const s = await api.getAnalyticsSummary(EXACT.slice(0, 24), { ...q, compare: false });
      const more = await api.getAnalyticsSummary(EXACT.slice(24), { ...q, compare: false });
      const got = new Map([...s.metrics, ...more.metrics].map((m) => [m.key, m.value]));
      const want = expected(windowOf(s.range));
      for (const [key, value] of Object.entries(want.values)) {
        expect([q.range, q.from, key, got.get(key)]).toEqual([q.range, q.from, key, value]);
      }
      // Gross = item sales + delivery fees, to the kobo.
      expect(got.get('px_gross_sales')).toBe(
        got.get('px_item_sales')! + got.get('px_delivery_fees')!,
      );
    }
  });

  it('revenue by source is exact: from tags stored on orders, adding up to gross sales', async () => {
    for (const q of RANGES) {
      const b = await api.getAnalyticsBreakdown({
        ...q,
        metric: 'px_gross_sales',
        by: 'attributed_source',
      });
      const want = expected(windowOf(b.range));
      const got = new Map(b.rows.map((r) => [r.key, r.value]));
      expect(new Map([...got].filter(([, v]) => v !== 0))).toEqual(
        new Map([...want.bySource].filter(([, v]) => v !== 0)),
      );
      expect(b.total).toBe(want.values.px_gross_sales);
      const sources = await api.getAnalyticsSources(q);
      const rows = sources.attributed ?? [];
      expect(rows.reduce((a, r) => a + r.revenue.amountKobo, 0)).toBe(want.values.px_gross_sales);
      expect(rows.reduce((a, r) => a + r.orders, 0)).toBe(want.values.px_orders);
    }
  });

  it('matches the Earnings figures (F7) and the analytics money metrics for a physical-only seller', async () => {
    for (const q of RANGES) {
      const s = await api.getAnalyticsSummary(
        [
          'gross_sales',
          'net_earnings',
          'refunded_amount',
          'orders',
          'px_gross_sales',
          'px_net_earnings',
          'px_refunded',
          'px_orders',
        ],
        { ...q, compare: false },
      );
      const v = new Map(s.metrics.map((m) => [m.key, m.value]));
      expect(v.get('px_gross_sales')).toBe(v.get('gross_sales'));
      expect(v.get('px_net_earnings')).toBe(v.get('net_earnings'));
      expect(v.get('px_refunded')).toBe(v.get('refunded_amount'));
      expect(v.get('px_orders')).toBe(v.get('orders'));
    }
    // The Earnings screen's own list (F7 transactions) has the same sales, to the kobo.
    const all: EarningsTransaction[] = [];
    let cursor: string | undefined;
    do {
      const page = await api.listEarningsTransactions({ type: 'sale', cursor, limit: 50 });
      all.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    const s = await api.getAnalyticsSummary(['px_gross_sales', 'px_orders'], { range: 'all' });
    const v = new Map(s.metrics.map((m) => [m.key, m.value]));
    expect(all.length).toBe(v.get('px_orders'));
    expect(all.reduce((a, t) => a + t.gross.amountKobo, 0)).toBe(v.get('px_gross_sales'));
  });

  it('matches the R5 seller orders (units per product) and tracking link stats', async () => {
    const want = expected(
      windowOf((await api.getAnalyticsSummary(['px_units'], { range: '30d' })).range),
    );
    const table = await api.listAnalyticsProducts({ range: '30d', scope: 'physical', limit: 50 });
    const units = new Map<string, number>();
    for (const o of want.orders)
      for (const l of o.lines) units.set(l.productId, (units.get(l.productId) ?? 0) + l.quantity);
    for (const row of table.data) {
      expect(row.physical?.units).toBe(units.get(row.productId) ?? 0);
      const variants = row.physical!.variants.reduce((a, v) => a + v.units, 0);
      if (row.physical!.variants.length) expect(variants).toBe(row.physical!.units);
    }
    // R5 seller orders: the "done" tab holds every confirmed or refunded order.
    const seen = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await api.listPhysicalSales({ tab: 'done', cursor });
      for (const o of page.data) seen.add(o.id);
      cursor = page.nextCursor ?? undefined;
    } while (cursor && seen.size < 2000);
    const done = raw.records.filter((r) => r.state === 'confirmed' || r.state === 'refunded');
    for (const r of done) expect(seen.has(r.orderId)).toBe(true);
    // Tracking links: orders equal the paid orders stored with that link.
    const links = await api.listTrackingLinks({ range: '90d' });
    const w = windowOf(links.range);
    for (const l of links.data) {
      const n = raw.attributed.filter(
        (o) =>
          o.attribution?.trackingLinkId === l.id &&
          o.paidAt !== null &&
          o.paidAt >= w.start &&
          o.paidAt < w.end,
      ).length;
      expect([l.name, l.stats.orders]).toEqual([l.name, n]);
    }
  });
});

describe('R6 live orders join the history', () => {
  it('a new order through cart, checkout and payment shows the same in analytics, R5 and F7', async () => {
    const s = setup();
    const chidi = await s.as('+2348055550000');
    const kemi = await s.as(KEMI);
    const before = await kemi.getAnalyticsSummary(['px_orders', 'px_gross_sales', 'px_units'], {
      range: 'today',
    });
    const v0 = new Map(before.metrics.map((m) => [m.key, m.value]));
    const tag = {
      source: 'instagram',
      medium: 'share',
      campaign: 'store',
      linkCode: null,
    } as const;
    const click = await createApiClient({
      baseUrl: 'https://t',
      fetch: s.backend.fetch({ delayMs: 0 }),
    }).recordLinkClick({
      path: '/kemithreads',
      tag,
      platform: 'ios',
    });
    await chidi.clearCart();
    await chidi.addCartItem({ productId: 'prd_k05', variantId: 'var_k05_gold', quantity: 2 });
    const quotes = await chidi.quoteDelivery({ addressId: null });
    const q = quotes.data.find((x) => x.method === 'pickup' && x.available)!;
    const order = await chidi.createPhysicalOrder(
      {
        cartVersion: quotes.cartVersion,
        quoteId: q.id,
        addressId: null,
        attribution: {
          clickId: click.clickId,
          tag,
          taggedAt: new Date(s.backend.earnings.now()).toISOString(),
          entry: 'store_page',
        },
      },
      'r6-consistency-key-0001',
    );
    const p = await chidi.payOrder(order.id, 'card', 'r6-consistency-key-0002');
    await s.backend.orders.simulateCheckout(p.paymentId, 'card_success');
    const sale = await kemi.getPhysicalSale(order.id);
    expect(sale.attribution?.source).toBe('instagram');

    const after = await kemi.getAnalyticsSummary(
      ['px_orders', 'px_gross_sales', 'px_units', 'px_tagged_orders'],
      { range: 'today' },
    );
    const v = new Map(after.metrics.map((m) => [m.key, m.value]));
    expect(v.get('px_orders')).toBe(v0.get('px_orders')! + 1);
    expect(v.get('px_units')).toBe(v0.get('px_units')! + 2);
    expect(v.get('px_gross_sales')).toBe(v0.get('px_gross_sales')! + sale.total.amountKobo);
    const tx = await kemi.listEarningsTransactions({ type: 'sale', limit: 5 });
    expect(tx.data.find((t) => t.order?.id === order.id)?.gross.amountKobo).toBe(
      sale.total.amountKobo,
    );
    const bySource = await kemi.getAnalyticsBreakdown({
      range: 'today',
      metric: 'px_gross_sales',
      by: 'attributed_source',
    });
    expect(bySource.rows.find((r) => r.key === 'instagram')?.value).toBeGreaterThanOrEqual(
      sale.total.amountKobo,
    );
  });
});

describe('R6 who sees the physical sections', () => {
  it('lists px metrics only for stores with physical products; zero for a seller without orders', async () => {
    const s = setup();
    const tunde = await s.as(TUNDE);
    const keys = (await tunde.listAnalyticsMetrics()).data.map((d) => d.key);
    expect(keys.some((k) => k.startsWith('px_'))).toBe(false);
    expect((await tunde.getAnalyticsSources({ range: '30d' })).attributed).toBeNull();

    const adaeze = await s.as(ADAEZE);
    const defs = (await adaeze.listAnalyticsMetrics()).data;
    expect(
      defs.filter((d) => d.key.startsWith('px_')).every((d) => d.flag === 'vendorAnalytics'),
    ).toBe(true);
    const sum = await adaeze.getAnalyticsSummary(['px_orders', 'px_gross_sales'], { range: '30d' });
    expect(sum.metrics.map((m) => m.value)).toEqual([0, 0]);
    expect((await adaeze.getAnalyticsAreas({ range: '30d' })).rows).toEqual([]);
  });

  it('the physical Overview layout and CSV columns only while vendorAnalytics is on', async () => {
    const on = setup();
    const kemi = await on.as(KEMI);
    expect((await kemi.getAnalyticsDashboard()).widgets[0]!.metric).toBe('px_gross_sales');
    const file = await kemi.createAnalyticsExport({ format: 'csv', range: '7d' });
    const csv = on.backend.analytics.exportContent(file.url)!;
    expect(csv.split('\n')[0]).toContain('physical_gross_sales_ngn');
    expect(csv.split('\n')[0]).toContain('link_clicks_estimated');

    const off = setup(['physicalProducts', 'physicalOrders']);
    const k2 = await off.as(KEMI);
    expect((await k2.getAnalyticsDashboard()).widgets[0]!.metric).toBe('net_earnings');
    const f2 = await k2.createAnalyticsExport({ format: 'csv', range: '7d' });
    expect(off.backend.analytics.exportContent(f2.url)!.split('\n')[0]).not.toContain('physical');
  });

  it('buyer areas never go finer than an LGA, and buyers are a first name and a masked ref', async () => {
    const s = setup();
    const kemi = await s.as(KEMI);
    const states = await kemi.getAnalyticsAreas({ range: '12m' });
    const lagos = await kemi.getAnalyticsAreas({ range: '12m', state: 'lagos' });
    const text = JSON.stringify([states, lagos]);
    expect(text).not.toMatch(/street|landmark|\+234|\d{7,}/i);
    expect(lagos.rows.length).toBeGreaterThan(1);
    const c = await kemi.getAnalyticsCustomers({ range: '12m', scope: 'physical' });
    for (const b of c.topBuyers) {
      expect(b.firstName).not.toContain(' ');
      expect(b.buyerRef).toMatch(/^••[0-9A-Z]{3}$/);
    }
  });
});
