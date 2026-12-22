import { describe, expect, it } from 'vitest';

import {
  ApiError,
  createApiClient,
  type AnalyticsRangeQuery,
  type EarningsTransaction,
} from '@nexa/api-contract';

import { MockAnalyticsServer } from '../analytics/server';
import { MockAuthServer } from '../auth/server';
import { MockEarningsServer } from '../earnings/server';
import { MOCK_OTP_CODE } from '../fixtures';
import type { MockFlags } from '../handlers';
import { MockLibraryServer } from '../library/server';
import { createMockFetch } from '../mock-fetch';
import { MockOrderServer } from '../orders/server';
import { memoryPersistence } from '../persistence';
import { MockProductServer } from '../products/server';
import { MockStoreServer } from '../stores/server';

/**
 * F11 mock analytics. The key property: every MONEY figure equals what the F7 earnings
 * endpoints say for the same dates, to the kobo, for every range. Behaviour is estimated but
 * always makes sense (views ≥ buy taps ≥ checkouts ≥ paid).
 */
const ADAEZE = '+2348031234567';
const CHIDI = '+2348055550000';
const AMAKA = '+2348077770000';
const NOW = Date.parse('2026-12-02T15:30:00Z'); // 16:30 in Lagos
const lagosDate = (ms: number) => new Date(ms + 3_600_000).toISOString().slice(0, 10);

function setup(flags: Partial<MockFlags> = {}) {
  const clock = () => NOW;
  const p = () => memoryPersistence();
  const auth = new MockAuthServer({ persistence: p(), accessTokenTtlSec: 1e9, now: clock });
  const stores = new MockStoreServer({ auth, persistence: p(), now: clock });
  const products = new MockProductServer({ auth, stores, persistence: p(), now: clock });
  const library = new MockLibraryServer({ auth, stores, products, persistence: p(), now: clock });
  const orders = new MockOrderServer({
    auth,
    stores,
    products,
    library,
    persistence: p(),
    now: clock,
  });
  const earnings = new MockEarningsServer({ auth, stores, orders, persistence: p(), now: clock });
  const analytics = new MockAnalyticsServer({
    auth,
    stores,
    products,
    earnings,
    orders,
    persistence: p(),
  });
  const fetch = createMockFetch({
    server: auth,
    stores,
    products,
    library,
    orders,
    earnings,
    analytics,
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
  return { as, orders, analytics, anon };
}

type Client = Awaited<ReturnType<ReturnType<typeof setup>['as']>>;

async function allTransactions(api: Client) {
  const out: EarningsTransaction[] = [];
  let cursor: string | undefined;
  do {
    const page = await api.listEarningsTransactions({ cursor, limit: 50 });
    out.push(...page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return out.filter((t) => t.type !== 'payout');
}

const MONEY = [
  'gross_sales',
  'net_sales',
  'net_earnings',
  'nexa_fees',
  'refunded_amount',
  'orders',
];

async function codeOf(p: Promise<unknown>) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  return e instanceof ApiError ? e.code : null;
}

describe('F11 analytics mock', () => {
  it('money matches the F7 entries to the kobo, for every range', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const txns = await allTransactions(adaeze);
    expect(txns.length).toBeGreaterThan(500); // 12 months of history
    const ranges: AnalyticsRangeQuery[] = [
      { range: 'today' },
      { range: 'yesterday' },
      { range: '7d' },
      { range: '30d' },
      { range: '90d' },
      { range: '12m' },
      { range: 'all' },
      { range: 'custom', from: '2026-01-01', to: '2026-01-31' },
      { range: 'custom', from: '2025-12-10', to: '2025-12-24' },
    ];
    for (const r of ranges) {
      const s = await adaeze.getAnalyticsSummary(MONEY, r);
      const inRange = txns.filter((t) => {
        const d = lagosDate(Date.parse(t.createdAt));
        return d >= s.range.from && d <= s.range.to;
      });
      const sales = inRange.filter((t) => t.type === 'sale');
      const undone = inRange.filter((t) => t.type === 'refund' || t.type === 'reversal');
      const total = (list: EarningsTransaction[], k: 'gross' | 'fee' | 'net') =>
        list.reduce((a, t) => a + t[k].amountKobo, 0);
      const got = Object.fromEntries(s.metrics.map((m) => [m.key, m.value]));
      expect({ range: r.range, ...got }).toEqual({
        range: r.range,
        gross_sales: total(sales, 'gross'),
        net_sales: total(sales, 'net'),
        net_earnings: total(inRange, 'net'),
        nexa_fees: total(inRange, 'fee'),
        refunded_amount: 0 - total(undone, 'gross'),
        orders: sales.length,
      });
    }
  });

  it('today’s net sales, orders and payout figures equal the Earnings summary', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const f7 = await adaeze.getEarningsSummary();
    const s = await adaeze.getAnalyticsSummary(
      ['net_sales', 'orders', 'pending_earnings', 'available_earnings', 'next_payout'],
      { range: 'today' },
    );
    const v = Object.fromEntries(s.metrics.map((m) => [m.key, m.value]));
    expect(v.net_sales).toBe(f7.today.net.amountKobo);
    expect(v.orders).toBe(f7.today.salesCount);
    expect(v.pending_earnings).toBe(f7.pending.amountKobo);
    expect(v.available_earnings).toBe(f7.available.amountKobo);
    expect(v.next_payout).toBe(f7.nextPayout?.amount.amountKobo ?? 0);
  });

  it('a purchase through the F6 mock shows in today’s analytics at once', async () => {
    const { as, orders } = setup();
    const amaka = await as(AMAKA);
    const before = await amaka.getAnalyticsSummary(['orders', 'gross_sales'], { range: 'today' });
    expect(before.hasActivity).toBe(false);
    const chidi = await as(CHIDI);
    const order = await chidi.createOrder(
      { productId: 'prd_006', expectedPrice: { amountKobo: 250000, currency: 'NGN' } },
      'key-analytics-0123456789',
    );
    const { paymentId } = await chidi.payOrder(order.id, 'card');
    await orders.simulateCheckout(paymentId, 'card_success');
    const after = await amaka.getAnalyticsSummary(['orders', 'gross_sales'], { range: 'today' });
    expect(after.hasActivity).toBe(true);
    expect(after.metrics.find((m) => m.key === 'orders')!.value).toBe(1);
    expect(after.metrics.find((m) => m.key === 'gross_sales')!.value).toBe(250000);
  });

  it('behaviour always makes sense: views ≥ buy taps ≥ checkouts ≥ paid', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    for (const range of ['today', '7d', '30d', '12m'] as const) {
      const f = await adaeze.getAnalyticsFunnel({ range });
      const [views, taps, checkouts, paid] = f.steps.map((s) => s.value);
      expect(f.estimated).toBe(true);
      expect(views!).toBeGreaterThanOrEqual(taps!);
      expect(taps!).toBeGreaterThanOrEqual(checkouts!);
      expect(checkouts!).toBeGreaterThanOrEqual(paid!);
      expect(f.steps[0]!.percentOfTop).toBe(100);
    }
  });

  it('is the same every run, with seasonal patterns', async () => {
    const a = await (
      await setup().as(ADAEZE)
    ).getAnalyticsTimeseries({ metric: 'orders', range: '12m', bucket: 'month' });
    const b = await (
      await setup().as(ADAEZE)
    ).getAnalyticsTimeseries({ metric: 'orders', range: '12m', bucket: 'month' });
    expect(a).toEqual(b);
    const byLabel = Object.fromEntries(a.points.map((p) => [p.label, p.value]));
    // December (Christmas) beats a quiet January.
    expect(byLabel['Dec 2025']!).toBeGreaterThan(byLabel['Jan 2026']! * 2);
    const heat = await (await setup().as(ADAEZE)).getAnalyticsHeatmap({ range: '12m' });
    expect(heat.cells).toHaveLength(168);
    expect(heat.best).toMatch(/^Your best time: \w{3} \d+–\d+ (am|pm)$/);
  });

  it('chooses buckets, keeps charts under 100 points, and explains errors', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    expect((await adaeze.getAnalyticsTimeseries({ metric: 'orders', range: 'today' })).bucket).toBe(
      'hour',
    );
    expect(
      (await adaeze.getAnalyticsTimeseries({ metric: 'orders', range: '30d' })).points,
    ).toHaveLength(30);
    const prev = await adaeze.getAnalyticsTimeseries({
      metric: 'orders',
      range: '7d',
      compare: true,
    });
    expect(prev.previous).toHaveLength(7);
    expect(
      await codeOf(
        adaeze.getAnalyticsTimeseries({ metric: 'orders', range: '12m', bucket: 'day' }),
      ),
    ).toBe('RANGE_TOO_LARGE');
    expect(
      await codeOf(
        adaeze.getAnalyticsSummary(['orders'], {
          range: 'custom',
          from: '2023-01-01',
          to: '2026-01-01',
        }),
      ),
    ).toBe('RANGE_TOO_LARGE');
    expect(
      await codeOf(
        adaeze.getAnalyticsSummary(['orders'], {
          range: 'custom',
          from: '2026-02-01',
          to: '2026-01-01',
        }),
      ),
    ).toBe('VALIDATION_ERROR');
    expect(await codeOf(adaeze.getAnalyticsTimeseries({ metric: 'no_such', range: '7d' }))).toBe(
      'METRIC_NOT_AVAILABLE',
    );
    const partial = await adaeze.getAnalyticsSummary(['orders', 'no_such'], { range: '7d' });
    expect(partial.metrics.map((m) => m.key)).toEqual(['orders']);
    expect(partial.errors[0]).toMatchObject({ key: 'no_such', code: 'METRIC_NOT_AVAILABLE' });
    const processing = await setup({ analyticsProcessing: true }).as(ADAEZE);
    expect(await codeOf(processing.getAnalyticsSummary(['orders'], { range: '7d' }))).toBe(
      'DATA_NOT_READY',
    );
  });

  it('changes come from the server with a label, and estimated metrics are marked', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const s = await adaeze.getAnalyticsSummary(['net_earnings', 'store_views'], { range: '30d' });
    for (const m of s.metrics) {
      expect(m.change?.label).toMatch(/vs previous 30 days$/);
      expect(m.sparkline.length).toBeLessThanOrEqual(31);
    }
    const catalogue = (await adaeze.listAnalyticsMetrics()).data;
    expect(catalogue.find((m) => m.key === 'store_views')!.kind).toBe('estimated');
    expect(catalogue.find((m) => m.key === 'net_earnings')!.kind).toBe('money');
    expect(catalogue.filter((m) => m.flag).map((m) => m.flag)).toEqual(
      expect.arrayContaining([
        'memberships',
        'tips',
        'referrals',
        // R6: stock-outs moved into the vendor analytics metrics (px_stock_outs).
        'vendorAnalytics',
        'servicesTab',
      ]),
    );
  });

  it('shows buyers as a first name and a masked reference only', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const c = await adaeze.getAnalyticsCustomers({ range: '12m' });
    expect(c.topBuyers.length).toBeGreaterThan(3);
    for (const b of c.topBuyers) {
      expect(b.buyerRef).toMatch(/^••[0-9A-Z]{3}$/);
      expect(b.firstName).not.toContain(' ');
    }
    const json = JSON.stringify(c);
    expect(json).not.toMatch(/\+234|\b0\d{10}\b|@[a-z]+\.[a-z]/i);
  });

  it('saves and restores the dashboard layout, with validation', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    expect((await adaeze.getAnalyticsDashboard()).isDefault).toBe(true);
    await adaeze.saveAnalyticsDashboard({
      widgets: [{ metric: 'orders' }, { metric: 'gross_sales' }],
    });
    const saved = await adaeze.getAnalyticsDashboard();
    expect(saved.widgets.map((w) => w.metric)).toEqual(['orders', 'gross_sales']);
    expect(await codeOf(adaeze.saveAnalyticsDashboard({ widgets: [{ metric: 'nope' }] }))).toBe(
      'METRIC_NOT_AVAILABLE',
    );
    expect(
      await codeOf(
        adaeze.saveAnalyticsDashboard({ widgets: [{ metric: 'orders' }, { metric: 'orders' }] }),
      ),
    ).toBe('VALIDATION_ERROR');
    await adaeze.saveAnalyticsDashboard({ widgets: [] });
    expect((await adaeze.getAnalyticsDashboard()).isDefault).toBe(true);
  });

  it('takes events, drops the seller’s own views and personal data, and counts the rest', async () => {
    const { as, anon, analytics } = setup();
    const amaka = await as(AMAKA);
    const event = (extra: object = {}) => ({
      type: 'product_view' as const,
      at: new Date(NOW - 60_000).toISOString(),
      anonymousId: 'anon_test',
      productId: 'prd_006',
      source: 'web_link' as const,
      webPlatform: 'whatsapp' as const,
      ...extra,
    });
    const before = (await amaka.getAnalyticsSummary(['product_views'], { range: 'today' }))
      .metrics[0]!.value;
    expect(await anon.sendEvents({ events: [event(), event()] })).toEqual({
      accepted: 2,
      rejected: 0,
    });
    expect(await amaka.sendEvents({ events: [event()] })).toEqual({ accepted: 0, rejected: 1 }); // her own view
    expect(
      await anon.sendEvents({ events: [event({ props: { q: 'call 08031234567' } })] }),
    ).toEqual({ accepted: 0, rejected: 1 });
    const after = (await amaka.getAnalyticsSummary(['product_views'], { range: 'today' }))
      .metrics[0]!.value;
    expect(after - before).toBe(2);
    expect(analytics.recentEvents().map((e) => e.reason)).toContain('own visit');
  });

  it('exports a CSV for the range with estimated columns marked', async () => {
    const { as, analytics } = setup();
    const adaeze = await as(ADAEZE);
    const file = await adaeze.createAnalyticsExport({ range: '7d', format: 'csv' });
    const csv = analytics.exportContent(file.url)!;
    expect(csv.split('\n')[0]).toContain('store_views_estimated');
    expect(csv.trim().split('\n')).toHaveLength(8);
  });
});
