import type { AnalyticsDimension, OrderAttribution, ReturnReason } from '@nexa/api-contract';

import type { ClickRecord, TrackingLinkRecord } from '../attribution/server';
import { ATTRIBUTED_LABELS } from '../attribution/server';
import type { ProductRecord } from '../fixtures/products';
import type { PhysicalOrderFact } from '../physical/orders';
import { variantLabel } from '../products/physical';
import { hash, type EntryLike } from './facts';
import { DAY, HOUR, lagosDayStart, type Window } from './range';

/**
 * R6 vendor analytics (proposed; docs/decisions.md 2026-12-21 R6): the physical-commerce facts
 * of one store. EXACT figures come from the server's own records:
 * - money: the F7 entries of physical orders (gross = items + delivery, as Earnings);
 * - orders, units, item sales, buyers, areas, returns and delivery times: the R5 order records
 *   (an order is dated by its F7 sale entry, i.e. when it was paid, in Lagos time);
 * - stock: the R4 stock movements; sources: the attribution stored on each order.
 * ESTIMATED figures (clicks, cart adds, lost sales) are labelled and never added to exact ones.
 */

const pct = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const inW = (t: number | null | undefined, w: Window) =>
  t !== null && t !== undefined && t >= w.start && t < w.end;

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  wrong_item: 'Wrong item',
  damaged: 'Damaged',
  not_as_described: 'Not as described',
};
export const DELIVERY_METHOD_LABELS: Record<string, string> = {
  pickup: 'Pickup',
  seller_delivery: 'Your delivery',
  courier: 'Courier',
};
const BUYER_TYPE_LABELS = { new: 'New buyers', returning: 'Repeat buyers' } as const;

/** "40 min", "5 h", "1.5 days": the server's words for a duration. */
export function durationLabel(sec: number | null): string {
  if (sec === null) return 'No orders yet';
  if (sec < HOUR / 1000) return `${Math.max(1, Math.round(sec / 60))} min`;
  if (sec < DAY / 1000) {
    const h = Math.round((sec / 3600) * 10) / 10;
    return `${h.toLocaleString('en-NG')} h`;
  }
  const d = Math.round((sec / 86_400) * 10) / 10;
  return `${d.toLocaleString('en-NG')} ${d === 1 ? 'day' : 'days'}`;
}

export function daysLeftLabel(stock: number, daysLeft: number | null): string {
  if (stock <= 0) return 'Sold out';
  if (daysLeft === null) return 'No recent sales';
  if (daysLeft < 1) return 'Less than a day';
  const d = Math.floor(daysLeft);
  return `About ${d} ${d === 1 ? 'day' : 'days'}`;
}

/** Median and 90th percentile (nearest rank) of durations in seconds. */
export function percentiles(values: number[]): { median: number | null; p90: number | null } {
  if (!values.length) return { median: null, p90: null };
  const s = values.slice().sort((a, b) => a - b);
  const rank = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]!;
  return { median: Math.round(rank(0.5)), p90: Math.round(rank(0.9)) };
}

/** A paid physical order, dated by its F7 sale entry. */
export type PxOrder = {
  id: string;
  rec: PhysicalOrderFact;
  paidAt: number;
  buyer: string;
  units: number;
  itemKobo: number;
  deliveryKobo: number;
  grossKobo: number;
  netKobo: number;
  attribution: OrderAttribution | null;
};

/** One stock row (a product without variants, or one variant). */
export type StockRow = {
  productId: string;
  variantId: string | null;
  itemId: string;
  title: string;
  variantLabel: string | null;
  imageUrl: string | null;
  stock: number;
  threshold: number;
  priceKobo: number;
  /** Movements oldest first. */
  movements: { at: number; delta: number; stockAfter: number; reason: string }[];
};

export type PhysicalFactsInput = {
  records: PhysicalOrderFact[];
  entries: EntryLike[];
  attribution: Map<string, OrderAttribution | null>;
  products: ProductRecord[];
  clicks: ClickRecord[];
  links: TrackingLinkRecord[];
  now: number;
};

export class PhysicalFacts {
  /** Paid physical orders, oldest first. */
  readonly orders: PxOrder[];
  /** F7 entries (sale, refund, reversal) of physical orders, oldest first. */
  readonly entries: EntryLike[];
  readonly records: PhysicalOrderFact[];
  readonly rows: StockRow[];
  readonly products: ProductRecord[];
  readonly clicks: ClickRecord[];
  readonly links: TrackingLinkRecord[];
  readonly now: number;
  /** Buyer → time of their first paid physical order. */
  private readonly firstPaid = new Map<string, number>();

  constructor(input: PhysicalFactsInput) {
    this.now = input.now;
    this.records = input.records;
    this.products = input.products;
    this.clicks = input.clicks.slice().sort((a, b) => a.at - b.at);
    this.links = input.links;
    const byId = new Map(input.records.map((r) => [r.orderId, r]));
    this.entries = input.entries
      .filter((e) => e.order && byId.has(e.order.id))
      .filter((e) => e.type === 'sale' || e.type === 'refund' || e.type === 'reversal')
      .sort((a, b) => a.createdAt - b.createdAt);
    const orders: PxOrder[] = [];
    for (const e of this.entries) {
      if (e.type !== 'sale') continue;
      const rec = byId.get(e.order!.id)!;
      orders.push({
        id: rec.orderId,
        rec,
        paidAt: e.createdAt,
        buyer: rec.userId,
        units: sum(rec.lines.map((l) => l.quantity)),
        itemKobo: rec.subtotalKobo,
        deliveryKobo: rec.deliveryFeeKobo ?? 0,
        grossKobo: e.grossKobo,
        netKobo: e.netKobo,
        attribution: input.attribution.get(rec.orderId) ?? null,
      });
    }
    this.orders = orders;
    for (const o of orders) if (!this.firstPaid.has(o.buyer)) this.firstPaid.set(o.buyer, o.paidAt);
    this.rows = stockRows(input.products);
  }

  get hasOrders() {
    return this.orders.length > 0;
  }

  paidIn(w: Window, productId?: string) {
    return this.orders.filter(
      (o) => inW(o.paidAt, w) && (!productId || o.rec.lines.some((l) => l.productId === productId)),
    );
  }

  /** Units and item sales of one product's lines (or all lines). */
  private lineTotals(orders: PxOrder[], productId?: string, variantId?: string) {
    let units = 0;
    let kobo = 0;
    for (const o of orders) {
      for (const l of o.rec.lines) {
        if (productId && l.productId !== productId) continue;
        if (variantId && (l.variantId ?? l.productId) !== variantId) continue;
        units += l.quantity;
        kobo += l.lineTotal.amountKobo;
      }
    }
    return { units, kobo };
  }

  private isReturning(o: PxOrder, w: Window) {
    return (this.firstPaid.get(o.buyer) ?? o.paidAt) < w.start;
  }

  private buyersIn(w: Window) {
    const all = new Set<string>();
    const returning = new Set<string>();
    for (const o of this.paidIn(w)) {
      all.add(o.buyer);
      if (this.isReturning(o, w)) returning.add(o.buyer);
    }
    return { all, returning };
  }

  // ── Stock ───────────────────────────────────────────────────────────────

  /** Units of one stock row sold (paid) in a window. */
  unitsOfRow(row: StockRow, w: Window) {
    return this.lineTotals(this.paidIn(w, row.productId), row.productId, row.itemId).units;
  }

  /** Days of stock left at the last 28 days' sales rate (null when nothing sold). */
  daysLeft(row: StockRow): number | null {
    if (row.stock <= 0) return 0;
    const sold = this.unitsOfRow(row, { start: this.now - 28 * DAY, end: this.now + 1 });
    if (!sold) return null;
    return Math.round((row.stock / (sold / 28)) * 10) / 10;
  }

  stockAt(row: StockRow, at: number) {
    let stock = 0;
    for (const m of row.movements) {
      if (m.at >= at) break;
      stock = m.stockAfter;
    }
    return stock;
  }

  /** Units added in a window (restocks, new listings, returns, corrections up). */
  addedIn(row: StockRow, w: Window) {
    return sum(
      row.movements
        .filter((m) => inW(m.at, w) && m.delta > 0 && m.reason !== 'reservation_released')
        .map((m) => m.delta),
    );
  }

  /** Spans when a row was sold out, clipped to a window. */
  private soldOutSpans(row: StockRow, w: Window) {
    const spans: { from: number; to: number; soldOutAt: number }[] = [];
    let since: number | null = null;
    for (const m of row.movements) {
      if (m.stockAfter <= 0 && since === null) since = m.at;
      else if (m.stockAfter > 0 && since !== null) {
        spans.push({ from: since, to: m.at, soldOutAt: since });
        since = null;
      }
    }
    if (since !== null) spans.push({ from: since, to: this.now, soldOutAt: since });
    return spans
      .map((s) => ({ ...s, from: Math.max(s.from, w.start), to: Math.min(s.to, w.end) }))
      .filter((s) => s.to > s.from);
  }

  sellThrough(w: Window, productId?: string): number | null {
    const rows = this.rows.filter((r) => !productId || r.productId === productId);
    const denominator = sum(rows.map((r) => this.stockAt(r, w.start) + this.addedIn(r, w)));
    if (!denominator) return null;
    const units = sum(rows.map((r) => this.unitsOfRow(r, w)));
    return pct(units, denominator);
  }

  private lostSales(w: Window, productId?: string) {
    let total = 0;
    for (const row of this.rows) {
      if (productId && row.productId !== productId) continue;
      for (const s of this.soldOutSpans(row, w)) {
        const before = this.unitsOfRow(row, { start: s.soldOutAt - 28 * DAY, end: s.soldOutAt });
        const days = (s.to - s.from) / DAY;
        total += Math.round((before / 28) * days) * row.priceKobo;
      }
    }
    return total;
  }

  /** R6 product row stats (exact): units, item sales, stock, days left, returns, variants. */
  productStats(w: Window, productId: string) {
    const rows = this.rows.filter((r) => r.productId === productId);
    const t = this.lineTotals(this.paidIn(w, productId), productId);
    const stock = sum(rows.map((r) => r.stock));
    const recent = { start: this.now - 28 * DAY, end: this.now + 1 };
    const sold28 = this.lineTotals(this.paidIn(recent, productId), productId).units;
    const daysLeft = stock <= 0 ? 0 : sold28 ? Math.round((stock / (sold28 / 28)) * 10) / 10 : null;
    return {
      units: t.units,
      itemSales: { amountKobo: t.kobo, currency: 'NGN' as const },
      stock,
      daysLeft,
      daysLeftLabel: daysLeftLabel(stock, daysLeft),
      returnRate: this.returnRate(w, productId),
      sellThrough: this.sellThrough(w, productId),
      variants: rows
        .filter((r) => r.variantId !== null)
        .map((r) => {
          const v = this.lineTotals(this.paidIn(w, productId), productId, r.itemId);
          const left = this.daysLeft(r);
          return {
            variantId: r.variantId!,
            label: r.variantLabel ?? '',
            units: v.units,
            itemSales: { amountKobo: v.kobo, currency: 'NGN' as const },
            stock: r.stock,
            daysLeft: left,
            daysLeftLabel: daysLeftLabel(r.stock, left),
            returnRate: this.returnRate(w, productId, r.itemId),
          };
        }),
    };
  }

  /** Sold-out and low rows, and rows with two weeks of stock or less (fewest days first). */
  restock() {
    return this.rows
      .map((row) => ({ row, daysLeft: this.daysLeft(row) }))
      .filter(
        ({ row, daysLeft }) => row.stock <= row.threshold || (daysLeft !== null && daysLeft <= 14),
      )
      .sort(
        (a, b) =>
          (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
          a.row.stock - b.row.stock ||
          a.row.itemId.localeCompare(b.row.itemId),
      )
      .slice(0, 20)
      .map(({ row, daysLeft }) => ({
        productId: row.productId,
        variantId: row.variantId,
        title: row.title,
        variantLabel: row.variantLabel,
        imageUrl: row.imageUrl,
        stock: row.stock,
        daysLeft,
        label:
          row.stock <= 0
            ? 'Sold out'
            : `${row.stock} left · ${daysLeftLabel(row.stock, daysLeft).toLowerCase()}`,
        tone: (row.stock <= 0 || (daysLeft !== null && daysLeft <= 3) ? 'critical' : 'warning') as
          'critical' | 'warning',
      }));
  }

  // ── Delivery ────────────────────────────────────────────────────────────

  stageDurations(w: Window, filter: (r: PhysicalOrderFact) => boolean = () => true) {
    const accept: number[] = [];
    const dispatch: number[] = [];
    const deliver: number[] = [];
    for (const r of this.records) {
      if (!filter(r)) continue;
      if (r.paidAt !== null && inW(r.acceptedAt, w)) accept.push((r.acceptedAt! - r.paidAt) / 1000);
      if (r.acceptedAt !== null && inW(r.dispatchedAt, w))
        dispatch.push((r.dispatchedAt! - r.acceptedAt) / 1000);
      if (r.dispatchedAt !== null && inW(r.deliveredAt, w))
        deliver.push((r.deliveredAt! - r.dispatchedAt) / 1000);
    }
    return { accept, dispatch, deliver };
  }

  /** On time = delivered by the end (Lagos) of the quoted ETA's last day after dispatch. */
  onTime(w: Window, filter: (r: PhysicalOrderFact) => boolean = () => true) {
    let due = 0;
    let onTime = 0;
    for (const r of this.records) {
      if (!filter(r) || !inW(r.deliveredAt, w) || r.dispatchedAt === null) continue;
      if (r.delivery.method === 'pickup' || r.etaDaysMax === null || r.etaDaysMax === undefined)
        continue;
      due += 1;
      const by = lagosDayStart(r.dispatchedAt) + (r.etaDaysMax + 1) * DAY;
      if (r.deliveredAt! < by) onTime += 1;
    }
    return { due, onTime, rate: due ? pct(onTime, due) : null };
  }

  failedAttempts(w: Window, filter: (r: PhysicalOrderFact) => boolean = () => true) {
    let n = 0;
    for (const r of this.records) {
      if (!filter(r)) continue;
      for (const s of r.shipment)
        if (s.type === 'failed_attempt' && inW(Date.parse(s.at), w)) n += 1;
    }
    return n;
  }

  confirmations(w: Window) {
    let buyer = 0;
    let auto = 0;
    for (const r of this.records) {
      if (!inW(r.confirmedAt, w) || r.delivery.method === 'pickup') continue;
      if (r.confirmedBy === 'auto') auto += 1;
      else if (r.confirmedBy === 'buyer') buyer += 1;
    }
    return { buyer, auto };
  }

  // ── Returns ─────────────────────────────────────────────────────────────

  returnsIn(w: Window, productId?: string) {
    return this.records.filter(
      (r) =>
        r.returnRec &&
        inW(r.returnRec.createdAt, w) &&
        (!productId || r.lines.some((l) => l.productId === productId)),
    );
  }

  deliveredIn(w: Window, productId?: string) {
    return this.records.filter(
      (r) =>
        inW(r.deliveredAt, w) && (!productId || r.lines.some((l) => l.productId === productId)),
    ).length;
  }

  returnRate(w: Window, productId?: string, variantId?: string) {
    const match = (r: PhysicalOrderFact) =>
      !variantId || r.lines.some((l) => (l.variantId ?? l.productId) === variantId);
    const returns = this.returnsIn(w, productId).filter(match).length;
    const delivered = this.records.filter(
      (r) =>
        inW(r.deliveredAt, w) &&
        (!productId || r.lines.some((l) => l.productId === productId)) &&
        match(r),
    ).length;
    return pct(returns, delivered);
  }

  // ── Cart (estimated) ────────────────────────────────────────────────────

  /** Checkouts started (R5 orders created, paid or not) in a window: a record. */
  checkoutsIn(w: Window) {
    return this.records.filter((r) => inW(r.createdAt, w));
  }

  /** Estimated carts and add-to-cart taps, generated per checkout so windows add up. */
  cartEstimate(w: Window) {
    let carts = 0;
    let adds = 0;
    for (const r of this.records) {
      // Each checkout had a cart; some carts never reached checkout (dated an hour earlier).
      const abandoned = Math.floor(hash(`cart${r.orderId}`) * 3);
      const lines = r.lines.length;
      if (inW(r.createdAt, w)) {
        carts += 1;
        adds += lines + Math.floor(hash(`adds${r.orderId}`) * 2);
      }
      if (inW(r.createdAt - HOUR, w)) {
        carts += abandoned;
        adds += abandoned * (1 + Math.floor(hash(`aadds${r.orderId}`) * 2));
      }
    }
    return { carts, adds };
  }

  // ── Values ──────────────────────────────────────────────────────────────

  value(key: string, w: Window, productId?: string): number {
    const paid = this.paidIn(w, productId);
    switch (key) {
      case 'px_gross_sales':
        return sum(paid.map((o) => o.grossKobo));
      case 'px_item_sales':
        return this.lineTotals(paid, productId).kobo;
      case 'px_net_earnings':
        return sum(
          this.entries
            .filter((e) => inW(e.createdAt, w))
            .filter((e) => !productId || this.orderHas(e.order!.id, productId))
            .map((e) => e.netKobo),
        );
      case 'px_orders':
        return paid.length;
      case 'px_units':
        return this.lineTotals(paid, productId).units;
      case 'px_aov': {
        const items = this.lineTotals(paid).kobo;
        return paid.length ? Math.round(items / paid.length) : 0;
      }
      case 'px_items_per_order':
        return paid.length ? Math.round((this.lineTotals(paid).units / paid.length) * 10) / 10 : 0;
      case 'px_delivery_fees':
        return sum(paid.map((o) => o.deliveryKobo));
      case 'px_top_product':
        return this.topProduct(w)?.units ?? 0;
      case 'px_refunded':
        return (
          0 -
          sum(
            this.entries
              .filter((e) => e.type !== 'sale' && inW(e.createdAt, w))
              .filter((e) => !productId || this.orderHas(e.order!.id, productId))
              .map((e) => e.grossKobo),
          )
        );
      case 'px_buyers':
        return this.buyersIn(w).all.size;
      case 'px_repeat_buyers':
        return this.buyersIn(w).returning.size;
      case 'px_repeat_rate': {
        const b = this.buyersIn(w);
        return pct(b.returning.size, b.all.size);
      }
      case 'px_top_state':
        return this.topState(w)?.orders ?? 0;
      case 'px_tagged_orders':
        return paid.filter((o) => o.attribution?.kind === 'tagged').length;
      case 'px_tagged_share':
        return pct(paid.filter((o) => o.attribution?.kind === 'tagged').length, paid.length);
      case 'px_link_clicks':
        return this.clicks.filter((c) => inW(c.at, w)).length;
      case 'px_link_conversion': {
        const clicks = this.clicks.filter((c) => inW(c.at, w)).length;
        return pct(paid.filter((o) => o.attribution?.kind === 'tagged').length, clicks);
      }
      case 'px_returns':
        return this.returnsIn(w, productId).length;
      case 'px_return_rate':
        return this.returnRate(w, productId);
      case 'px_time_to_dispatch': {
        const d = this.records
          .filter((r) => r.paidAt !== null && inW(r.dispatchedAt, w))
          .filter((r) => r.delivery.method !== 'pickup')
          .map((r) => (r.dispatchedAt! - r.paidAt!) / 1000);
        return percentiles(d).median ?? 0;
      }
      case 'px_on_time_rate':
        return this.onTime(w).rate ?? 0;
      case 'px_failed_attempts':
        return this.failedAttempts(w);
      case 'px_buyer_confirm_rate': {
        const c = this.confirmations(w);
        return pct(c.buyer, c.buyer + c.auto);
      }
      case 'px_stock_outs': {
        let n = 0;
        for (const row of this.rows) {
          if (productId && row.productId !== productId) continue;
          n += row.movements.filter((m) => inW(m.at, w) && m.delta < 0 && m.stockAfter <= 0).length;
        }
        return n;
      }
      case 'px_low_stock':
        return this.rows.filter(
          (r) => (!productId || r.productId === productId) && r.stock <= r.threshold,
        ).length;
      case 'px_sell_through':
        return this.sellThrough(w, productId) ?? 0;
      case 'px_lost_sales':
        return this.lostSales(w, productId);
      case 'px_add_to_cart':
        return this.cartEstimate(w).adds;
      case 'px_cart_abandonment': {
        const carts = this.cartEstimate(w).carts;
        return pct(carts - this.checkoutsIn(w).length, carts);
      }
      case 'px_checkout_abandonment': {
        const started = this.checkoutsIn(w);
        return pct(
          started.filter((r) => r.paidAt === null && r.holdReleased).length,
          started.length,
        );
      }
      default:
        return 0;
    }
  }

  private orderHas(orderId: string, productId: string) {
    return this.orders.some(
      (o) => o.id === orderId && o.rec.lines.some((l) => l.productId === productId),
    );
  }

  topProduct(w: Window) {
    const units = new Map<string, number>();
    for (const o of this.paidIn(w))
      for (const l of o.rec.lines)
        units.set(l.productId, (units.get(l.productId) ?? 0) + l.quantity);
    const [best] = [...units.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!best) return null;
    const title = this.products.find((p) => p.id === best[0])?.title ?? best[0];
    return { productId: best[0], title, units: best[1] };
  }

  topState(w: Window) {
    const rows = this.areaRows(w, null);
    return rows[0] ? { label: rows[0].label, orders: rows[0].orders } : null;
  }

  /** Words shown with a value (the top product or state). */
  label(key: string, w: Window): string | null {
    if (key === 'px_top_product') return this.topProduct(w)?.title ?? null;
    if (key === 'px_top_state') return this.topState(w)?.label ?? null;
    return null;
  }

  // ── Areas ───────────────────────────────────────────────────────────────

  areaRows(w: Window, state: string | null) {
    const rows = new Map<string, { label: string; buyers: Set<string>; orders: number }>();
    for (const o of this.paidIn(w)) {
      const a = o.rec.address;
      if (!a) continue;
      if (state && a.state !== state) continue;
      const key = state ? a.lga : a.state;
      const label = state ? a.lga : a.stateName;
      const row = rows.get(key) ?? { label, buyers: new Set<string>(), orders: 0 };
      row.buyers.add(o.buyer);
      row.orders += 1;
      rows.set(key, row);
    }
    const total = sum([...rows.values()].map((r) => r.orders));
    return [...rows.entries()]
      .map(([key, r]) => ({
        key,
        label: r.label,
        buyers: r.buyers.size,
        orders: r.orders,
        share: pct(r.orders, total),
      }))
      .sort((a, b) => b.orders - a.orders || a.label.localeCompare(b.label));
  }

  pickupOrders(w: Window) {
    return this.paidIn(w).filter((o) => !o.rec.address).length;
  }

  // ── Breakdowns ──────────────────────────────────────────────────────────

  /** Rows for a breakdown of a px_ metric, biggest first (share from the server). */
  breakdown(key: string, by: AnalyticsDimension, w: Window) {
    const rows = new Map<string, { label: string; value: number; count: number }>();
    const add = (k: string, label: string, value: number, count = 1) => {
      const row = rows.get(k) ?? { label, value: 0, count: 0 };
      row.value += value;
      row.count += count;
      rows.set(k, row);
    };
    const paid = this.paidIn(w);
    const orderValue = (o: PxOrder) =>
      key === 'px_gross_sales'
        ? o.grossKobo
        : key === 'px_item_sales'
          ? o.itemKobo
          : key === 'px_delivery_fees'
            ? o.deliveryKobo
            : key === 'px_units'
              ? o.units
              : 1;
    const ofOrder = (keyOf: (o: PxOrder) => [string, string] | null) => {
      if (key === 'px_buyers') {
        const seen = new Set<string>();
        for (const o of paid) {
          const k = keyOf(o);
          if (!k || seen.has(`${k[0]}|${o.buyer}`)) continue;
          seen.add(`${k[0]}|${o.buyer}`);
          add(k[0], k[1], 1);
        }
        return;
      }
      for (const o of paid) {
        const k = keyOf(o);
        if (k) add(k[0], k[1], orderValue(o));
      }
    };
    switch (by) {
      case 'product':
      case 'variant': {
        if (key === 'px_returns') {
          for (const r of this.returnsIn(w)) {
            const l = r.lines[0]!;
            add(l.productId, l.title, 1);
          }
          break;
        }
        if (key === 'px_refunded') {
          for (const e of this.entries.filter((x) => x.type !== 'sale' && inW(x.createdAt, w)))
            add(e.order!.productId, e.order!.productTitle, -e.grossKobo);
          break;
        }
        for (const o of paid) {
          for (const l of o.rec.lines) {
            const k = by === 'variant' ? (l.variantId ?? l.productId) : l.productId;
            const label =
              by === 'variant' && l.variantLabel ? `${l.title} · ${l.variantLabel}` : l.title;
            add(
              k,
              label,
              key === 'px_units' ? l.quantity : key === 'px_orders' ? 1 : l.lineTotal.amountKobo,
            );
          }
        }
        break;
      }
      case 'delivery_method':
        if (key === 'px_failed_attempts') {
          for (const m of ['seller_delivery', 'courier'])
            add(
              m,
              DELIVERY_METHOD_LABELS[m]!,
              this.failedAttempts(w, (r) => r.delivery.method === m),
              0,
            );
        } else
          ofOrder((o) => [
            o.rec.delivery.method,
            DELIVERY_METHOD_LABELS[o.rec.delivery.method] ?? 'Other',
          ]);
        break;
      case 'courier':
        if (key === 'px_failed_attempts') {
          const names = new Set(
            this.records.map((r) => r.courier?.name).filter(Boolean) as string[],
          );
          for (const n of names)
            add(
              n,
              n,
              this.failedAttempts(w, (r) => r.courier?.name === n),
              0,
            );
        } else ofOrder((o) => (o.rec.courier ? [o.rec.courier.name, o.rec.courier.name] : null));
        break;
      case 'attributed_source':
        if (key === 'px_link_clicks') {
          for (const c of this.clicks.filter((x) => inW(x.at, w)))
            add(
              c.tag.source,
              ATTRIBUTED_LABELS[c.tag.source as keyof typeof ATTRIBUTED_LABELS] ?? 'Other',
              1,
            );
          break;
        }
        ofOrder((o) => {
          const a = o.attribution;
          return a ? [a.source, a.label] : ['untracked', ATTRIBUTED_LABELS.untracked];
        });
        break;
      case 'tracking_link':
        if (key === 'px_link_clicks') {
          for (const c of this.clicks.filter((x) => inW(x.at, w) && x.linkId)) {
            const l = this.links.find((x) => x.id === c.linkId);
            add(c.linkId!, l?.name ?? 'Tracking link', 1);
          }
          break;
        }
        ofOrder((o) =>
          o.attribution?.trackingLinkId
            ? [o.attribution.trackingLinkId, o.attribution.trackingLinkName ?? 'Tracking link']
            : null,
        );
        break;
      case 'state':
        ofOrder((o) => (o.rec.address ? [o.rec.address.state, o.rec.address.stateName] : null));
        break;
      case 'buyer_type':
        ofOrder((o) =>
          this.isReturning(o, w)
            ? ['returning', BUYER_TYPE_LABELS.returning]
            : ['new', BUYER_TYPE_LABELS.new],
        );
        break;
      case 'return_reason':
        for (const r of this.returnsIn(w))
          add(r.returnRec!.reason, RETURN_REASON_LABELS[r.returnRec!.reason], 1);
        break;
      default:
        break;
    }
    const total = sum([...rows.values()].map((r) => r.value));
    return [...rows.entries()]
      .filter(([, r]) => r.value !== 0 || r.count !== 0)
      .map(([k, r]) => ({
        key: k,
        label: r.label,
        value: r.value,
        share: pct(r.value, total),
        count: r.count,
      }))
      .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  }
}

/** Stock rows of a store's physical products, with movements oldest first. */
function stockRows(products: ProductRecord[]): StockRow[] {
  const rows: StockRow[] = [];
  for (const p of products) {
    const ph = p.physical;
    if (!ph) continue;
    const moves = ph.movements
      .map((m) => ({
        itemId: m.itemId,
        at: Date.parse(m.createdAt),
        delta: m.delta,
        stockAfter: m.stockAfter,
        reason: m.reason,
      }))
      .sort((a, b) => a.at - b.at);
    const base = {
      productId: p.id,
      title: p.title,
      imageUrl: p.coverUrl,
      threshold: ph.lowStockThreshold,
    };
    if (ph.variants.length) {
      for (const v of ph.variants) {
        rows.push({
          ...base,
          variantId: v.id,
          itemId: v.id,
          variantLabel: variantLabel(ph.options, v.options),
          stock: v.stock,
          priceKobo: v.priceKobo ?? p.price?.amountKobo ?? 0,
          movements: moves.filter((m) => m.itemId === v.id),
        });
      }
    } else {
      rows.push({
        ...base,
        variantId: null,
        itemId: p.id,
        variantLabel: null,
        stock: ph.stock,
        priceKobo: p.price?.amountKobo ?? 0,
        movements: moves.filter((m) => m.itemId === p.id),
      });
    }
  }
  return rows;
}
