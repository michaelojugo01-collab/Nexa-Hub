import type {
  Order,
  OrderCreate,
  OrderFilter,
  OrderStatus,
  PaymentFailureCode,
  PaymentMethod,
  PaymentStart,
  PaymentStatus,
  ReceiptEmailSent,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { maskEmail, maskPhone } from '../auth/server';
import {
  findProductType,
  productRecords,
  refundOrderFixtures,
  stores as storeFixtures,
  type ProductRecord,
} from '../fixtures';
import type { MockLibraryServer } from '../library/server';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { platformFeeKobo } from './fees';

/**
 * Fake checkout backend (F6), acting like the real server:
 * - POST /v1/orders takes the price/fee/net snapshot (the fee rule lives ONLY here, in
 *   `fees.ts`), one product, one seller, idempotent by Idempotency-Key.
 * - POST /v1/orders/{id}/pay starts a payment attempt at the "provider" (the mock checkout).
 * - Provider events go through one idempotent handler (the stand-in for the webhooks): every
 *   event is recorded once, the payment status follows the provider's truth (a "verify call"),
 *   final states never change, and the order is fulfilled exactly once, granting one
 *   entitlement in the library.
 * - Bank transfer / USSD confirm after a delay worked out from the clock, so they confirm even
 *   while the app is closed.
 */

export const MOCK_CHECKOUT_ORIGIN = 'https://checkout.mock.nexahub.app';

/** What the buyer picks on the MOCK CHECKOUT screen. */
export type MockCheckoutOutcome =
  | 'card_success'
  | 'card_insufficient_funds'
  | 'cancelled'
  | 'transfer_confirms'
  | 'transfer_never_confirms'
  | 'success_then_close'
  | 'duplicate_events'
  | 'close_without_paying';

type PaymentRecord = {
  id: string;
  orderId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  /** What the provider would say on a verify call (the truth events are checked against). */
  providerStatus: PaymentStatus;
  reference: string;
  amountKobo: number;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  failureCode: PaymentFailureCode | null;
  failureMessage: string | null;
  /** Transfers/USSD: when the money "arrives" (ms), or null. */
  confirmAt: number | null;
  idempotencyKey: string | null;
};

type OrderRecord = {
  id: string;
  userId: string;
  productId: string;
  item: Order['item'];
  priceKobo: number;
  feeKobo: number;
  sellerNetKobo: number;
  status: OrderStatus;
  paymentIds: string[];
  entitlementId: string | null;
  receiptNumber: string | null;
  createdAt: string;
  paidAt: string | null;
  fulfilledAt: string | null;
  idempotencyKey: string;
  requestFingerprint: string;
  /** F8: what the status was before a dispute or refund changed it (to put it back). */
  statusBeforeDispute?: OrderStatus | null;
};

type Db = {
  orders: Record<string, OrderRecord>;
  payments: Record<string, PaymentRecord>;
  /** `${userId}:${key}` → order id */
  orderKeys: Record<string, string>;
  /** `${orderId}:${key}` → payment id */
  payKeys: Record<string, string>;
  /** provider event ids already handled */
  events: Record<string, true>;
  /** how many times each order was fulfilled (tests: must stay ≤ 1) */
  fulfilments: Record<string, number>;
  seq: number;
  receiptSeq: number;
};

export type MockOrderServerOptions = {
  auth: MockAuthServer;
  products: MockProductServer;
  stores: MockStoreServer;
  library: MockLibraryServer;
  persistence: MockPersistence;
  now?: () => number;
  /** Bank transfer / USSD confirmation delay (Dev settings: 15 s). Read when paying. */
  transferConfirmMs?: () => number;
  /** How long a payment attempt stays open before it expires. */
  paymentTtlMs?: number;
  random?: () => number;
};

/** What fulfilment tells other mock services (F7). Amounts are the order's snapshot. */
export type FulfilledOrder = {
  id: string;
  userId: string;
  productId: string;
  productTitle: string;
  /** The seller's store when the order was placed (F7 finds the seller from it). */
  storeSlug: string;
  priceKobo: number;
  feeKobo: number;
  sellerNetKobo: number;
};

/** F8: an order's refund/dispute events and latest case, from the disputes mock. */
export type CaseProvider = (
  orderId: string,
) => Promise<{ events: Order['timeline']; ref: Order['dispute'] } | null>;

export type CheckoutFlags = {
  checkoutDisabled?: boolean;
  rateLimited?: boolean;
};

const err = (
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): MockResult<never> => ({
  status,
  body: details ? { code, message, details } : { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
const naira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

const FINAL: PaymentStatus[] = ['successful', 'failed', 'cancelled', 'expired'];
const PAID: OrderStatus[] = ['paid', 'fulfilled', 'completed'];

/** F8 fixture orders (paid and fulfilled), dated relative to now. */
function refundFixtureOrders(now: number) {
  const orders: Record<string, OrderRecord> = {};
  const payments: Record<string, PaymentRecord> = {};
  refundOrderFixtures.forEach((f, i) => {
    const product = productRecords.find((p) => p.id === f.productId)!;
    const price = product.price!.amountKobo;
    const fee = platformFeeKobo(price);
    const at = new Date(now - f.paidAgoMs).toISOString();
    const paymentId = `pay_fx_${i + 1}`;
    payments[paymentId] = {
      id: paymentId,
      orderId: f.orderId,
      method: f.method,
      status: 'successful',
      providerStatus: 'successful',
      reference: `NXH-FX${i + 1}0-0000`,
      amountKobo: price,
      createdAt: at,
      expiresAt: at,
      paidAt: at,
      failureCode: null,
      failureMessage: null,
      confirmAt: null,
      idempotencyKey: null,
    };
    orders[f.orderId] = {
      id: f.orderId,
      userId: f.userId,
      productId: product.id,
      item: {
        productId: product.id,
        slug: product.slug,
        title: product.title,
        typeName: findProductType(product.typeCode)?.name ?? product.typeCode,
        imageUrl: product.coverUrl,
        contentMode: product.contentMode,
        store: {
          slug: product.storeSlug,
          name: storeFixtures.find((s) => s.slug === product.storeSlug)?.name ?? product.storeSlug,
        },
      },
      priceKobo: price,
      feeKobo: fee,
      sellerNetKobo: price - fee,
      status: 'fulfilled',
      paymentIds: [paymentId],
      entitlementId: f.entitlementId,
      receiptNumber: `NXH-R-2026-FX${String(i + 1).padStart(4, '0')}`,
      createdAt: at,
      paidAt: at,
      fulfilledAt: at,
      idempotencyKey: `fixture-${f.orderId}`,
      requestFingerprint: '',
      statusBeforeDispute: null,
    };
  });
  return { orders, payments };
}

/** True for the F8 fixture orders (tests about fresh purchases leave them out). */
export const isFixtureOrderId = (id: string) => id.startsWith('ord_fx_');

function freshDb(now = Date.now()): Db {
  const fixtures = refundFixtureOrders(now);
  return {
    orders: fixtures.orders,
    payments: fixtures.payments,
    orderKeys: {},
    payKeys: {},
    events: {},
    fulfilments: {},
    seq: 1,
    receiptSeq: 122,
  };
}

export class MockOrderServer {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(private readonly options: MockOrderServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.random = options.random ?? Math.random;
    this.db = freshDb(this.now());
    options.auth.onReset(() => this.reset());
  }

  // ── Storage ───────────────────────────────────────────────────────────────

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
      .catch(() => logger.warn('Mock orders could not be saved'));
  }

  async reset() {
    this.db = freshDb(this.now());
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${this.random().toString(36).slice(2, 7)}`;
  }

  private iso(ms = this.now()) {
    return new Date(ms).toISOString();
  }

  private reference() {
    const part = () => this.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
    return `NXH-${part()}-${part()}`;
  }

  // ── F11 hook (analytics) ──────────────────────────────────────────────────

  /** A store's orders with their latest payment method and status (no buyer details). */
  async analyticsOrders(storeSlug: string) {
    await this.ensureLoaded();
    return Object.values(this.db.orders)
      .filter((o) => o.item.store.slug === storeSlug)
      .map((o) => {
        const p = o.paymentIds.length ? this.db.payments[o.paymentIds.at(-1)!] : undefined;
        return {
          id: o.id,
          productId: o.productId,
          status: o.status,
          priceKobo: o.priceKobo,
          createdAt: Date.parse(o.createdAt),
          method: p?.method ?? null,
          paymentStatus: p?.status ?? null,
        };
      });
  }

  // ── F10 hook (trending) ───────────────────────────────────────────────────

  /** Paid orders that were not refunded: order, product and payment time (ms). */
  async saleEvents(): Promise<{ orderId: string; productId: string; at: number }[]> {
    await this.ensureLoaded();
    return Object.values(this.db.orders)
      .filter((o) => o.paidAt && ['paid', 'fulfilled', 'completed'].includes(o.status))
      .map((o) => ({ orderId: o.id, productId: o.productId, at: Date.parse(o.paidAt!) }));
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  private async view(o: OrderRecord): Promise<Order> {
    // First: the disputes mock may move the order to disputed/refunded as its clock runs.
    const kase = await this.caseOf(o);
    const p = o.paymentIds.length ? this.db.payments[o.paymentIds.at(-1)!] : undefined;
    let receipt: Order['receipt'] = null;
    if (o.receiptNumber && o.paidAt) {
      const buyer = await this.options.auth.findUserById(o.userId);
      receipt = {
        number: o.receiptNumber,
        issuedAt: o.fulfilledAt ?? o.paidAt,
        buyerName: buyer?.displayName ?? 'Nexa Hub buyer',
        buyerContact: buyer?.phone
          ? maskPhone(buyer.phone)
          : buyer?.email
            ? maskEmail(buyer.email)
            : '',
        sellerName: o.item.store.name,
      };
    }
    return {
      id: o.id,
      status: o.status,
      item: o.item,
      price: money(o.priceKobo),
      fee: money(o.feeKobo),
      sellerNet: money(o.sellerNetKobo),
      payment: p
        ? {
            id: p.id,
            method: p.method,
            status: p.status,
            reference: p.reference,
            amount: money(p.amountKobo),
            failureCode: p.failureCode,
            failureMessage: p.failureMessage,
            expiresAt: p.expiresAt,
            createdAt: p.createdAt,
            paidAt: p.paidAt,
          }
        : null,
      entitlementId: o.entitlementId,
      receipt,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
      fulfilledAt: o.fulfilledAt,
      ...kase,
    };
  }

  private caseProvider: CaseProvider | null = null;

  /** F8: the disputes mock adds the refund request's events and state to every order view. */
  setCaseProvider(provider: CaseProvider) {
    this.caseProvider = provider;
  }

  private async caseOf(o: OrderRecord): Promise<Pick<Order, 'timeline' | 'dispute'>> {
    const own = this.orderEvents(o);
    const extra = this.caseProvider ? await this.caseProvider(o.id) : null;
    if (!extra) return { timeline: own, dispute: null };
    return {
      timeline: [...own, ...extra.events].sort((a, b) => a.at.localeCompare(b.at)),
      dispute: extra.ref,
    };
  }

  /** The order's own timeline events (placed, paid, in the library). */
  private orderEvents(o: OrderRecord): Order['timeline'] {
    const event = (n: number, at: string, actor: 'buyer' | 'system', type: string) => ({
      id: `tl_${o.id}_${n}`,
      at,
      actor,
      type: type as Order['timeline'][number]['type'],
      note: null,
      evidence: [],
    });
    const events = [event(1, o.createdAt, 'buyer', 'order_placed')];
    if (o.paidAt) events.push(event(2, o.paidAt, 'system', 'payment_received'));
    if (o.fulfilledAt) events.push(event(3, o.fulfilledAt, 'system', 'added_to_library'));
    return events;
  }

  private async storeName(slug: string) {
    const all = await this.options.stores.allStoreRecords();
    return all.find((s) => s.slug === slug)?.name ?? slug;
  }

  /** Can this product be bought right now? (live, and in a public store or unlisted) */
  private async buyable(product: ProductRecord | undefined) {
    if (!product || product.state !== 'live' || !product.price) return false;
    const all = await this.options.stores.allStoreRecords();
    const store = all.find((s) => s.slug === product.storeSlug);
    return !!store && store.visibility === 'public';
  }

  private async isOwnProduct(userId: string, product: ProductRecord) {
    const all = await this.options.stores.allStoreRecords();
    return all.find((s) => s.slug === product.storeSlug)?.ownerId === userId;
  }

  // ── Time: transfers confirm, attempts expire ──────────────────────────────

  /** Applies what the clock says should have happened by now. */
  private async advance() {
    const now = this.now();
    let changed = false;
    for (const p of Object.values(this.db.payments)) {
      if (FINAL.includes(p.status)) continue;
      if (p.confirmAt !== null && p.confirmAt <= now && p.providerStatus === 'pending') {
        p.providerStatus = 'successful';
        await this.handleEvent({
          id: `evt_confirm_${p.id}`,
          paymentId: p.id,
          status: 'successful',
        });
        changed = true;
      } else if (Date.parse(p.expiresAt) <= now) {
        p.providerStatus = 'expired';
        await this.handleEvent({ id: `evt_expire_${p.id}`, paymentId: p.id, status: 'expired' });
        changed = true;
      }
    }
    if (changed) await this.persist();
  }

  // ── Endpoints ─────────────────────────────────────────────────────────────

  /**
   * Requests in flight per `${user}:${key}`: a second request with the same key waits for the
   * first and gets the same order (the real server uses a unique constraint for this).
   */
  private inflight = new Map<string, Promise<MockResult<Order>>>();

  /** POST /v1/orders */
  async createOrder(
    authorization: string | undefined,
    body: Partial<OrderCreate>,
    idempotencyKey: string | undefined,
    flags: CheckoutFlags = {},
  ): Promise<MockResult<Order>> {
    const slot = `${authorization ?? ''}:${idempotencyKey ?? ''}`;
    const running = this.inflight.get(slot);
    if (running) {
      const first = await running;
      if (first.status !== 201) return first;
      return this.createOrderOnce(authorization, body, idempotencyKey, flags);
    }
    const attempt = this.createOrderOnce(authorization, body, idempotencyKey, flags);
    this.inflight.set(slot, attempt);
    try {
      return await attempt;
    } finally {
      this.inflight.delete(slot);
    }
  }

  private async createOrderOnce(
    authorization: string | undefined,
    body: Partial<OrderCreate>,
    idempotencyKey: string | undefined,
    flags: CheckoutFlags,
  ): Promise<MockResult<Order>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (flags.checkoutDisabled) {
      return err(
        503,
        'CHECKOUT_DISABLED',
        'Payments are paused for a short while. Nothing was charged. Please try again soon.',
      );
    }
    if (flags.rateLimited) {
      return err(429, 'RATE_LIMITED', 'Too many attempts. Try again in a minute.');
    }
    if (!idempotencyKey || idempotencyKey.length < 16 || idempotencyKey.length > 64) {
      return err(400, 'VALIDATION_ERROR', 'Send an Idempotency-Key (16 to 64 characters).');
    }
    const fingerprint = JSON.stringify([body.productId, body.expectedPrice?.amountKobo]);
    const existingId = this.db.orderKeys[`${user.id}:${idempotencyKey}`];
    if (existingId) {
      const existing = this.db.orders[existingId]!;
      if (existing.requestFingerprint !== fingerprint) {
        return err(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This request was already used for a different purchase.',
        );
      }
      await this.advance();
      return ok(await this.view(existing), 200);
    }
    if (!body.productId || !Number.isSafeInteger(body.expectedPrice?.amountKobo)) {
      return err(400, 'VALIDATION_ERROR', 'Send the product and the price you saw.');
    }
    const product = await this.options.products.record(body.productId);
    if (!product || !(await this.buyable(product))) {
      return err(410, 'PRODUCT_UNAVAILABLE', 'This product isn’t on sale any more.');
    }
    if (await this.isOwnProduct(user.id, product)) {
      return err(409, 'OWN_PRODUCT', 'This is your own product.');
    }
    const owned = await this.options.library.activeEntitlement(user.id, product.id);
    if (owned) {
      return err(409, 'ALREADY_OWNED', 'You already own this. It’s in your library.', {
        entitlementId: owned.id,
      });
    }
    const priceKobo = product.price!.amountKobo;
    if (priceKobo !== body.expectedPrice!.amountKobo) {
      return err(409, 'PRICE_CHANGED', `The price changed to ${naira(priceKobo)}.`, {
        currentPrice: money(priceKobo),
      });
    }

    const feeKobo = platformFeeKobo(priceKobo);
    const order: OrderRecord = {
      id: this.id('ord'),
      userId: user.id,
      productId: product.id,
      item: {
        productId: product.id,
        slug: product.slug,
        title: product.title,
        typeName: findProductType(product.typeCode)?.name ?? product.typeCode,
        imageUrl: product.coverUrl,
        contentMode: product.contentMode,
        store: { slug: product.storeSlug, name: await this.storeName(product.storeSlug) },
      },
      priceKobo,
      feeKobo,
      sellerNetKobo: priceKobo - feeKobo,
      status: 'pending',
      paymentIds: [],
      entitlementId: null,
      receiptNumber: null,
      createdAt: this.iso(),
      paidAt: null,
      fulfilledAt: null,
      idempotencyKey,
      requestFingerprint: fingerprint,
    };
    this.db.orders[order.id] = order;
    this.db.orderKeys[`${user.id}:${idempotencyKey}`] = order.id;
    await this.persist();
    return ok(await this.view(order), 201);
  }

  private async mine(authorization: string | undefined, id: string) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    const order = this.db.orders[id];
    if (!order || order.userId !== user.id) {
      return { error: err(404, 'NOT_FOUND', 'We couldn’t find that order.') };
    }
    return { order, user };
  }

  private payInflight = new Map<string, Promise<MockResult<PaymentStart>>>();

  /** POST /v1/orders/{id}/pay */
  async pay(
    authorization: string | undefined,
    id: string,
    method: string | undefined,
    idempotencyKey: string | undefined,
    flags: CheckoutFlags = {},
  ): Promise<MockResult<PaymentStart>> {
    if (!idempotencyKey) return this.payOnce(authorization, id, method, idempotencyKey, flags);
    const slot = `${id}:${idempotencyKey}`;
    const running = this.payInflight.get(slot);
    if (running) {
      await running;
      return this.payOnce(authorization, id, method, idempotencyKey, flags);
    }
    const attempt = this.payOnce(authorization, id, method, idempotencyKey, flags);
    this.payInflight.set(slot, attempt);
    try {
      return await attempt;
    } finally {
      this.payInflight.delete(slot);
    }
  }

  private async payOnce(
    authorization: string | undefined,
    id: string,
    method: string | undefined,
    idempotencyKey: string | undefined,
    flags: CheckoutFlags,
  ): Promise<MockResult<PaymentStart>> {
    const { order, error } = await this.mine(authorization, id);
    if (error) return error;
    if (flags.checkoutDisabled) {
      return err(
        503,
        'CHECKOUT_DISABLED',
        'Payments are paused for a short while. Nothing was charged. Please try again soon.',
      );
    }
    if (flags.rateLimited) {
      return err(429, 'RATE_LIMITED', 'Too many attempts. Try again in a minute.');
    }
    if (!['card', 'bank_transfer', 'ussd'].includes(method ?? '')) {
      return err(400, 'VALIDATION_ERROR', 'Choose card, bank transfer or USSD.');
    }
    await this.advance();
    if (order.status !== 'pending') {
      return err(409, 'ORDER_ALREADY_PAID', 'This order is already paid.');
    }
    if (idempotencyKey) {
      const again = this.db.payKeys[`${order.id}:${idempotencyKey}`];
      if (again) return ok(this.startView(this.db.payments[again]!));
    }
    const product = await this.options.products.record(order.productId);
    if (!(await this.buyable(product))) {
      return err(410, 'PRODUCT_UNAVAILABLE', 'This product isn’t on sale any more.');
    }
    if (product!.price!.amountKobo !== order.priceKobo) {
      const current = product!.price!.amountKobo;
      return err(409, 'PRICE_CHANGED', `The price changed to ${naira(current)}.`, {
        currentPrice: money(current),
      });
    }
    const payment: PaymentRecord = {
      id: this.id('pay'),
      orderId: order.id,
      method: method as PaymentMethod,
      status: 'initiated',
      providerStatus: 'initiated',
      reference: this.reference(),
      amountKobo: order.priceKobo,
      createdAt: this.iso(),
      expiresAt: this.iso(this.now() + (this.options.paymentTtlMs ?? 30 * 60_000)),
      paidAt: null,
      failureCode: null,
      failureMessage: null,
      confirmAt: null,
      idempotencyKey: idempotencyKey ?? null,
    };
    this.db.payments[payment.id] = payment;
    order.paymentIds.push(payment.id);
    if (idempotencyKey) this.db.payKeys[`${order.id}:${idempotencyKey}`] = payment.id;
    await this.persist();
    return ok(this.startView(payment));
  }

  private startView(p: PaymentRecord): PaymentStart {
    return {
      paymentId: p.id,
      reference: p.reference,
      method: p.method,
      status: p.status,
      checkoutUrl: `${MOCK_CHECKOUT_ORIGIN}/pay/${p.id}`,
      returnUrl: `nexahub://checkout/return?order=${p.orderId}`,
      expiresAt: p.expiresAt,
    };
  }

  /** GET /v1/orders/{id} */
  async getOrder(authorization: string | undefined, id: string): Promise<MockResult<Order>> {
    const { order, error } = await this.mine(authorization, id);
    if (error) return error;
    await this.advance();
    return ok(await this.view(order));
  }

  /** GET /v1/orders (proposed): orders with at least one payment attempt, newest first. */
  async listOrders(
    authorization: string | undefined,
    filter: string | undefined,
  ): Promise<MockResult<Order[]>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (filter && !['paid', 'pending', 'failed', 'refunded', 'disputed'].includes(filter)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown status filter.');
    }
    await this.advance();
    const mine = Object.values(this.db.orders)
      .filter((o) => o.userId === user.id && o.paymentIds.length > 0)
      .filter((o) => !filter || this.filterOf(o) === (filter as OrderFilter))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return ok(await Promise.all(mine.map((o) => this.view(o))));
  }

  private filterOf(o: OrderRecord): OrderFilter {
    if (PAID.includes(o.status)) return 'paid';
    if (o.status === 'refunded' || o.status === 'disputed') return o.status;
    const last = this.db.payments[o.paymentIds.at(-1)!]!;
    return ['failed', 'cancelled', 'expired'].includes(last.status) ? 'failed' : 'pending';
  }

  /** POST /v1/orders/{id}/receipt-email (proposed) */
  async resendReceipt(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<ReceiptEmailSent>> {
    const { order, user, error } = await this.mine(authorization, id);
    if (error) return error;
    if (!PAID.includes(order.status)) {
      return err(409, 'ORDER_NOT_PAID', 'There’s no receipt until it’s paid.');
    }
    if (!user.email || !user.emailVerified) {
      return err(409, 'EMAIL_REQUIRED', 'Add and verify an email first.');
    }
    return ok({ sentTo: maskEmail(user.email) }, 202);
  }

  // ── The provider side (mock checkout) and the webhook stand-in ────────────

  /**
   * One provider event, handled idempotently, like the real webhook: an event id is handled
   * once; the payment is then set to what the provider's verify call says (`providerStatus`),
   * never back from a final state; a successful payment fulfils the order exactly once.
   */
  async handleEvent(event: { id: string; paymentId: string; status: PaymentStatus }) {
    await this.ensureLoaded();
    if (this.db.events[event.id]) return; // duplicate delivery
    this.db.events[event.id] = true;
    const p = this.db.payments[event.paymentId];
    if (!p) return;
    // Never trust the event's own status: "verify" with the provider.
    const truth = p.providerStatus;
    if (FINAL.includes(p.status) || truth === p.status) return;
    p.status = truth;
    if (truth === 'successful') {
      p.paidAt = this.iso();
      await this.fulfil(this.db.orders[p.orderId]!);
    }
    await this.persist();
  }

  private fulfilledListeners: ((order: FulfilledOrder) => Promise<void> | void)[] = [];

  /** Other mock services (F7 earnings): told once per fulfilled order. */
  onFulfilled(listener: (order: FulfilledOrder) => Promise<void> | void) {
    this.fulfilledListeners.push(listener);
  }

  private async fulfil(order: OrderRecord) {
    if (order.status !== 'pending') {
      // Already paid by another attempt: the extra payment would be refunded (backend).
      logger.warn(`[orders] extra successful payment on ${order.id} (refund due)`);
      return;
    }
    order.status = 'paid';
    order.paidAt = this.iso();
    const entitlement = await this.options.library.grantForOrder(
      order.userId,
      order.productId,
      order.id,
    );
    order.entitlementId = entitlement.id;
    order.status = 'fulfilled';
    order.fulfilledAt = this.iso();
    order.receiptNumber = `NXH-R-${new Date(this.now()).getUTCFullYear()}-${String(
      ++this.db.receiptSeq,
    ).padStart(6, '0')}`;
    this.db.fulfilments[order.id] = (this.db.fulfilments[order.id] ?? 0) + 1;
    for (const listener of this.fulfilledListeners) {
      await listener({
        id: order.id,
        userId: order.userId,
        productId: order.productId,
        productTitle: order.item.title,
        storeSlug: order.item.store.slug,
        priceKobo: order.priceKobo,
        feeKobo: order.feeKobo,
        sellerNetKobo: order.sellerNetKobo,
      });
    }
  }

  /** Mock checkout: the buyer's choice on the provider page. Returns the redirect status. */
  async simulateCheckout(
    paymentId: string,
    outcome: MockCheckoutOutcome,
  ): Promise<{ redirect: PaymentStatus | null }> {
    await this.ensureLoaded();
    const p = this.db.payments[paymentId];
    if (!p) return { redirect: null };
    const event = (status: PaymentStatus, n = 1) =>
      this.handleEvent({ id: `evt_${p.id}_${status}_${n}`, paymentId: p.id, status });
    switch (outcome) {
      case 'card_success':
      case 'success_then_close':
        p.providerStatus = 'successful';
        await event('successful');
        return { redirect: outcome === 'card_success' ? 'successful' : null };
      case 'card_insufficient_funds':
        p.providerStatus = 'failed';
        p.failureCode = 'insufficient_funds';
        p.failureMessage = 'Your bank declined the card: insufficient funds.';
        await event('failed');
        return { redirect: 'failed' };
      case 'cancelled':
        p.providerStatus = 'cancelled';
        p.failureCode = 'cancelled';
        p.failureMessage = 'You cancelled the payment.';
        await event('cancelled');
        return { redirect: 'cancelled' };
      case 'transfer_confirms':
      case 'transfer_never_confirms':
        p.providerStatus = 'pending';
        if (outcome === 'transfer_confirms') {
          p.confirmAt = this.now() + (this.options.transferConfirmMs?.() ?? 120_000);
        }
        await event('pending');
        return { redirect: 'pending' };
      case 'duplicate_events': {
        // The provider sends a burst of repeated and out-of-order events. Only "verify"
        // decides, and the order is fulfilled once.
        p.providerStatus = 'successful';
        const burst: PaymentStatus[] = ['pending', 'successful', 'failed', 'successful', 'pending'];
        for (let round = 0; round < 3; round++) {
          for (const [i, status] of burst.entries()) await event(status, i % 2);
        }
        return { redirect: 'successful' };
      }
      case 'close_without_paying':
        return { redirect: null };
    }
  }

  /** Mock checkout: the payment behind a checkout URL. */
  async paymentForCheckout(url: string) {
    await this.ensureLoaded();
    const id = url.startsWith(`${MOCK_CHECKOUT_ORIGIN}/pay/`)
      ? url.slice(`${MOCK_CHECKOUT_ORIGIN}/pay/`.length)
      : '';
    const p = this.db.payments[id];
    if (!p) return null;
    const o = this.db.orders[p.orderId]!;
    return {
      paymentId: p.id,
      orderId: o.id,
      method: p.method,
      reference: p.reference,
      amount: money(p.amountKobo),
      title: o.item.title,
      storeName: o.item.store.name,
    };
  }

  /** The proposed `viewer` field of the public product read (signed-in viewers only). */
  async viewerFor(authorization: string | undefined, productId: string) {
    if (!authorization) return null;
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return null;
    const product = await this.options.products.record(productId);
    if (!product) return null;
    const owned = await this.options.library.activeEntitlement(user.id, productId);
    return {
      owned: !!owned,
      entitlementId: owned?.id ?? null,
      isOwnProduct: await this.isOwnProduct(user.id, product),
    };
  }

  // ── F8 hooks (the disputes mock) ──────────────────────────────────────────

  /** The order and its latest payment, for refund checks (server side only). */
  async refundFacts(id: string) {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    if (!o) return null;
    const p = o.paymentIds.length ? this.db.payments[o.paymentIds.at(-1)!] : undefined;
    return {
      id: o.id,
      userId: o.userId,
      productId: o.productId,
      item: o.item,
      status: o.status,
      priceKobo: o.priceKobo,
      sellerNetKobo: o.sellerNetKobo,
      paidAt: o.paidAt,
      entitlementId: o.entitlementId,
      method: p?.method ?? null,
    };
  }

  /** The buyer's own order, or the error the API answers with. */
  async ownOrder(authorization: string | undefined, id: string) {
    const { order, user, error } = await this.mine(authorization, id);
    if (error) return { error };
    await this.advance();
    return { user, facts: (await this.refundFacts(order.id))! };
  }

  /**
   * A dispute changed the order (Part 5): `disputed` while Nexa or a bank is involved,
   * `refunded` once the refund went through, `restore` to put back what it was.
   */
  async setDisputeState(id: string, state: 'disputed' | 'refunded' | 'restore') {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    if (!o || o.status === 'refunded') return;
    if (state === 'restore') {
      if (o.status === 'disputed') o.status = o.statusBeforeDispute ?? 'fulfilled';
      o.statusBeforeDispute = null;
    } else {
      if (o.status !== 'disputed') o.statusBeforeDispute = o.status;
      o.status = state;
    }
    await this.persist();
  }

  /** Dev: the newest paid order (for "Simulate chargeback"). */
  async latestPaidOrderIds() {
    await this.ensureLoaded();
    return Object.values(this.db.orders)
      .filter((o) => PAID.includes(o.status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => o.id);
  }

  /** R8: whether this person has completed a purchase (a verified referral). */
  async hasPaidOrder(userId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.orders).some(
      (o) => o.userId === userId && PAID.includes(o.status),
    );
  }

  // ── Tests ─────────────────────────────────────────────────────────────────

  async fulfilmentCount(orderId: string) {
    await this.ensureLoaded();
    return this.db.fulfilments[orderId] ?? 0;
  }

  async allOrders() {
    await this.ensureLoaded();
    return Object.values(this.db.orders);
  }

  async paymentsOf(orderId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.payments).filter((p) => p.orderId === orderId);
  }

  /** Tests: change a payment's provider truth directly (e.g. an event racing a redirect). */
  async setProviderStatus(paymentId: string, status: PaymentStatus) {
    await this.ensureLoaded();
    const p = this.db.payments[paymentId];
    if (p) p.providerStatus = status;
  }
}
