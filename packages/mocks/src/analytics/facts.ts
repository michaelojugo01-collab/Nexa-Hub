import type { EventSource, PaymentMethod, WebPlatform } from '@nexa/api-contract';

import type { PhysicalFacts } from './physical';
import { DAY, HOUR, lagosDayStart, lagosHour, type Window } from './range';

/**
 * The facts analytics is built from (F11 mock). MONEY comes only from the F7 earnings entries
 * (so it matches the Earnings screens to the kobo). Orders, payment attempts, buyers and
 * sources are records; views, taps and visits are estimated behaviour, generated per day and
 * product from the paid orders so they always make sense (views ≥ taps ≥ checkouts ≥ paid),
 * plus the events the app actually sent.
 */

/** Deterministic 0–1 from a string (same seed every run). */
export function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1_000_003) / 1_000_003;
}

function pickWeighted<T extends string>(r: number, weights: [T, number][]): T {
  const total = weights.reduce((a, [, w]) => a + w, 0);
  let x = r * total;
  for (const [k, w] of weights) {
    x -= w;
    if (x < 0) return k;
  }
  return weights.at(-1)![0];
}

export const SOURCE_WEIGHTS: [EventSource, number][] = [
  ['web_link', 34],
  ['store_page', 18],
  ['search', 15],
  ['home', 10],
  ['discover', 8],
  ['notification', 6],
  ['qr', 5],
  ['ref_code', 4],
];
export const PLATFORM_WEIGHTS: [WebPlatform, number][] = [
  ['whatsapp', 58],
  ['instagram', 20],
  ['tiktok', 11],
  ['x', 5],
  ['facebook', 3],
  ['other', 3],
];
const METHOD_WEIGHTS: [PaymentMethod, number][] = [
  ['card', 52],
  ['bank_transfer', 33],
  ['ussd', 15],
];

export type EntryLike = {
  id: string;
  type: 'sale' | 'tip' | 'subscription' | 'refund' | 'reversal' | 'adjustment' | 'airdrop';
  grossKobo: number;
  feeKobo: number;
  netKobo: number;
  createdAt: number;
  onHold?: boolean;
  order: { id: string; productId: string; productTitle: string } | null;
  buyerFirstName: string | null;
  buyerId?: string | null;
};

export type SaleFact = EntryLike & {
  method: PaymentMethod;
  source: EventSource;
  platform: WebPlatform | null;
};

export type AttemptStatus = 'pending' | 'failed' | 'cancelled';
export type AttemptFact = {
  at: number;
  productId: string;
  amountKobo: number;
  status: AttemptStatus;
  method: PaymentMethod;
};

/** Behaviour for one product on one Lagos day, by hour. */
export type DayBehaviour = {
  productViews: number[];
  storeViews: number[];
  buyTaps: number[];
  checkouts: number[];
  visitors: number[];
  contentOpens: number[];
  /** product views by source (and web platform for web links), whole day */
  bySource: Map<string, number>;
  followersGained: number;
  followersLost: number;
};

export type IngestedEvent = {
  type: string;
  at: number;
  productId: string | null;
  source: EventSource | null;
  webPlatform: WebPlatform | null;
};

const VIEW_HOURS = [1, 1, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 6, 7, 8, 10, 12, 13, 11, 7, 3];

/** Splits `total` over hours by weight (largest remainder), only hours before `untilHour`. */
function overHours(total: number, untilHour: number, salt: string): number[] {
  const out = new Array<number>(24).fill(0);
  const weights = VIEW_HOURS.map((w, h) => (h < untilHour ? w + hash(`${salt}${h}`) : 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum || total <= 0) return out;
  const exact = weights.map((w) => (w / sum) * total);
  let given = 0;
  exact.forEach((x, h) => {
    out[h] = Math.floor(x);
    given += out[h]!;
  });
  const order = exact.map((x, h) => [x - Math.floor(x), h] as const).sort((a, b) => b[0] - a[0]);
  for (let i = 0; i < total - given; i++) out[order[i % order.length]![1]]! += 1;
  return out;
}

const sumArr = (a: number[], from = 0, to = 24) => {
  let t = 0;
  for (let h = from; h < to; h++) t += a[h]!;
  return t;
};

/** R3: one member's access spans and monthly price (no names). */
/** R9: one paid service order (no names, no amounts: money comes from the F7 entries). */
export type ServiceFact = {
  orderId: string;
  paidAt: number;
  releasedAt: number | null;
  firstDeliveryAt: number | null;
  onTime: boolean;
};

export type MemberFact = { priceKobo: number; spans: [number, number | null][] };

export class SellerFacts {
  /** R3 memberships (set by the analytics server when the memberships mock is wired). */
  members: MemberFact[] = [];
  services: ServiceFact[] = [];
  /** R6: physical-commerce facts (only for stores with physical products). */
  physical: PhysicalFacts | null = null;
  readonly sales: SaleFact[];
  readonly attempts: AttemptFact[];
  readonly firstActivity: number;
  readonly hasActivity: boolean;
  /** Generated behaviour starts at the first sale; before it, only real events count. */
  private readonly firstSale: number | null;
  private readonly days = new Map<string, DayBehaviour>();
  private readonly paidByDayProduct = new Map<string, SaleFact[]>();
  private readonly attemptsByDayProduct = new Map<string, number>();

  constructor(
    readonly storeSlug: string,
    readonly productIds: string[],
    entries: EntryLike[],
    liveOrders: {
      id: string;
      method: PaymentMethod | null;
      status: string;
      productId: string;
      priceKobo: number;
      createdAt: number;
    }[],
    readonly ingested: IngestedEvent[],
    readonly now: number,
  ) {
    const methodOf = new Map(liveOrders.map((o) => [o.id, o.method]));
    this.sales = entries
      .slice()
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((e) => {
        const key = e.order?.id ?? e.id;
        const source = pickWeighted(hash(`src${key}`), SOURCE_WEIGHTS);
        return {
          ...e,
          method: methodOf.get(e.order?.id ?? '') ?? pickWeighted(hash(`pm${key}`), METHOD_WEIGHTS),
          source,
          platform: source === 'web_link' ? pickWeighted(hash(`wp${key}`), PLATFORM_WEIGHTS) : null,
        };
      });
    for (const s of this.sales) {
      if (s.type !== 'sale' || !s.order) continue;
      const k = `${lagosDayStart(s.createdAt)}|${s.order.productId}`;
      const list = this.paidByDayProduct.get(k) ?? [];
      list.push(s);
      this.paidByDayProduct.set(k, list);
      if (!this.productIds.includes(s.order.productId)) this.productIds.push(s.order.productId);
    }
    // Payment attempts that didn't end in a sale: generated for history, real ones from F6.
    this.attempts = [];
    for (const [k, list] of this.paidByDayProduct) {
      const [day, productId] = k.split('|') as [string, string];
      const price = list[0]!.grossKobo;
      const n = list.length;
      const make = (status: AttemptStatus, rate: number) => {
        const count = Math.floor(n * rate + hash(`${status}${k}`));
        for (let i = 0; i < count; i++) {
          const at = Number(day) + (8 + Math.floor(hash(`${status}${k}${i}h`) * 15)) * HOUR;
          if (at > now) continue;
          this.attempts.push({
            at,
            productId,
            amountKobo: price,
            status,
            method: pickWeighted(hash(`${status}${k}${i}m`), METHOD_WEIGHTS),
          });
        }
      };
      make('failed', 0.14);
      make('cancelled', 0.08);
      make('pending', 0.1);
    }
    for (const o of liveOrders) {
      if (o.status !== 'pending') continue;
      this.attempts.push({
        at: o.createdAt,
        productId: o.productId,
        amountKobo: o.priceKobo,
        status: 'pending',
        method: o.method ?? 'card',
      });
    }
    for (const a of this.attempts) {
      const k = `${lagosDayStart(a.at)}|${a.productId}`;
      this.attemptsByDayProduct.set(k, (this.attemptsByDayProduct.get(k) ?? 0) + 1);
    }
    const firstSale = this.sales.find((s) => s.type === 'sale')?.createdAt;
    const firstEvent = ingested.length ? Math.min(...ingested.map((e) => e.at)) : undefined;
    this.firstSale = firstSale ?? null;
    this.firstActivity = Math.min(firstSale ?? now, firstEvent ?? now);
    this.hasActivity = firstSale !== undefined || firstEvent !== undefined;
  }

  /** Behaviour for a product on a Lagos day (generated once, then kept). */
  day(dayStart: number, productId: string): DayBehaviour {
    const key = `${dayStart}|${productId}`;
    const cached = this.days.get(key);
    if (cached) return cached;
    const zero = () => new Array<number>(24).fill(0);
    const b: DayBehaviour = {
      productViews: zero(),
      storeViews: zero(),
      buyTaps: zero(),
      checkouts: zero(),
      visitors: zero(),
      contentOpens: zero(),
      bySource: new Map(),
      followersGained: 0,
      followersLost: 0,
    };
    const active = this.firstSale !== null && dayStart >= lagosDayStart(this.firstSale);
    const until =
      dayStart + DAY <= this.now ? 24 : dayStart > this.now ? 0 : lagosHour(this.now) + 1;
    if (active && until > 0) {
      const paid = this.paidByDayProduct.get(key) ?? [];
      const failed = this.attemptsByDayProduct.get(key) ?? 0;
      const r = (s: string) => hash(`${s}${key}`);
      const checkouts = paid.length + failed;
      const taps = checkouts + Math.floor(checkouts * (0.3 + r('t') * 0.5) + r('t2') * 3);
      const views = taps + Math.floor(taps * (3 + r('v') * 4) + 4 + r('v2') * 8);
      const salt = `${key}`;
      b.checkouts = overHours(checkouts, until, `c${salt}`);
      b.buyTaps = overHours(taps, until, `t${salt}`);
      b.productViews = overHours(views, until, `v${salt}`);
      b.storeViews = overHours(Math.floor(views * (0.45 + r('s') * 0.3)), until, `s${salt}`);
      b.visitors = overHours(Math.floor(views * (0.62 + r('u') * 0.15)), until, `u${salt}`);
      b.contentOpens = overHours(Math.floor(paid.length * 1.6 + r('o') * 2), until, `o${salt}`);
      // Views by source: every sale's source gets at least 3 views, the rest by weight.
      const fromSales = new Map<string, number>();
      for (const s of paid) {
        const k = s.platform ? `web_link:${s.platform}` : s.source;
        fromSales.set(k, (fromSales.get(k) ?? 0) + 3);
      }
      let rest = sumArr(b.productViews) - [...fromSales.values()].reduce((a, v) => a + v, 0);
      for (const [k, v] of fromSales) b.bySource.set(k, v);
      while (rest > 0) {
        const src = pickWeighted(hash(`${salt}src${rest}`), SOURCE_WEIGHTS);
        const k =
          src === 'web_link'
            ? `web_link:${pickWeighted(hash(`${salt}wp${rest}`), PLATFORM_WEIGHTS)}`
            : src;
        b.bySource.set(k, (b.bySource.get(k) ?? 0) + 1);
        rest -= 1;
      }
      b.followersGained = Math.floor(sumArr(b.storeViews) * 0.04 + r('fg'));
      b.followersLost = Math.floor(b.followersGained * 0.3 + r('fl') * 0.8);
    }
    // Events the app really sent (seller's own views already removed on the way in).
    for (const e of this.ingested) {
      if (lagosDayStart(e.at) !== dayStart) continue;
      if (
        e.productId !== productId &&
        !(e.productId === null && productId === this.productIds[0])
      ) {
        continue;
      }
      const h = lagosHour(e.at);
      if (e.type === 'product_view') {
        b.productViews[h]! += 1;
        b.visitors[h]! += 1;
        const k =
          e.source === 'web_link' ? `web_link:${e.webPlatform ?? 'other'}` : (e.source ?? 'other');
        b.bySource.set(k, (b.bySource.get(k) ?? 0) + 1);
      }
      if (e.type === 'store_view') b.storeViews[h]! += 1;
      if (e.type === 'buy_tapped') b.buyTaps[h]! += 1;
      if (e.type === 'checkout_started') b.checkouts[h]! += 1;
      if (e.type === 'content_opened') b.contentOpens[h]! += 1;
      if (e.type === 'follow') b.followersGained += 1;
      if (e.type === 'unfollow') b.followersLost += 1;
    }
    this.days.set(key, b);
    return b;
  }

  /** Sums a behaviour field over a window (whole hours), for one product or all. */
  behaviour(
    field: 'productViews' | 'storeViews' | 'buyTaps' | 'checkouts' | 'visitors' | 'contentOpens',
    w: Window,
    productId?: string,
  ) {
    let total = 0;
    const products = productId ? [productId] : this.productIds;
    for (let d = lagosDayStart(w.start); d < w.end; d += DAY) {
      const from = Math.max(0, Math.floor((w.start - d) / HOUR));
      const to = Math.min(24, Math.ceil((w.end - d) / HOUR));
      for (const p of products) total += sumArr(this.day(d, p)[field], from, to);
    }
    return total;
  }

  /** Whole-day behaviour that isn't split by hour (follows, sources). */
  forDays(w: Window, fn: (b: DayBehaviour, product: string) => void, productId?: string) {
    const products = productId ? [productId] : this.productIds;
    for (let d = lagosDayStart(w.start); d < w.end; d += DAY) {
      for (const p of products) fn(this.day(d, p), p);
    }
  }

  inWindow<T extends { createdAt?: number; at?: number }>(list: T[], w: Window) {
    return list.filter((x) => {
      const t = (x.createdAt ?? x.at)!;
      return t >= w.start && t < w.end;
    });
  }
}
