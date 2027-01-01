import {
  R1_MAX_AMOUNT_KOBO,
  R1_MIN_AMOUNT_KOBO,
  TIP_MESSAGE_MAX,
  type Order,
  type OrderAttribution,
  type OrderCreate,
  type OrderFilter,
  type OrderStatus,
  type OrderCampaign,
  type OrderTicket,
  type OrderSubscription,
  type OrderType,
  type PhysicalOrderInfo,
  type ServiceOrderInfo,
  type PaymentFailureCode,
  type PaymentMethod,
  type PaymentStart,
  type PaymentStatus,
  type ReceiptEmailSent,
  type TipVisibility,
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
import type { MockBundleServer } from '../bundles/server';
import { fixtureSupporters, tipFixtures } from '../fixtures';
import { platformFeeKobo, tipFeeKobo } from './fees';
import { kemiOrderRecords } from '../fixtures/kemi-records';
import { featureOff } from '../feature-off';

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

export type OrderRecord = {
  id: string;
  /** R1: absent on orders saved before R1 (= product). */
  type?: OrderType;
  userId: string;
  /** The product; for a bundle the bundle id; '' for a tip (no product). */
  productId: string;
  /** Null for tips. */
  item: Order['item'];
  /** The seller's store (every type). Absent on orders saved before R1 (then item.store). */
  storeSlug?: string;
  /** R1 tips: the tip part (the amount is priceKobo). */
  tip?: {
    storeSlug: string;
    storeName: string;
    storeAvatarUrl: string | null;
    message: string | null;
    visibility: TipVisibility;
    /** First name (or username) at the time of the tip: never a phone or an email. */
    supporterName: string;
    /** The creator's note, snapshotted when the tip is paid. */
    thankYouNote: string | null;
  };
  /** R1 bundles: a snapshot of the items; entitlement ids once fulfilled. */
  bundle?: {
    bundleId: string;
    slug: string;
    title: string;
    items: {
      productId: string;
      slug: string;
      title: string;
      typeName: string;
      imageUrl: string | null;
      entitlementId: string | null;
      alreadyOwned: boolean;
    }[];
  };
  /** R3 memberships: the invoice this order pays (first month, renewal or upgrade). */
  subscription?: OrderSubscription;
  /** R14 campaigns: what is funded (priceKobo = budget + fee, sellerNetKobo = the budget). */
  campaign?: OrderCampaign;
  /** R15: the tickets this order pays for (a snapshot; the tickets live in the events mock). */
  ticket?: Omit<OrderTicket, 'ticketIds'>;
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
  /** R6: where the order came from, decided once at creation (absent before R6). */
  attribution?: OrderAttribution | null;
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
  /** R1: product, bundle (productId = the bundle id) or tip (productId ''). */
  type: OrderType;
  userId: string;
  productId: string;
  productTitle: string;
  /** R1 tips only. */
  tip?: { visibility: TipVisibility };
  /** R3 memberships only. */
  subscription?: OrderSubscription;
  /** R14 campaign funding only: never a sale (Earnings, levels, analytics skip it). */
  campaign?: { campaignId: string };
  /** R15 ticket orders only: the events mock makes the tickets and records the money. */
  ticket?: { reservationId: string };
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

/** R1: the tips mock checks a tip and gives the creator's thank-you note (set by the backend). */
export type TipPolicy = {
  checkTip(input: {
    userId: string;
    storeSlug: string;
    amountKobo: number | undefined;
    message: string | null;
  }): Promise<
    | { error: MockResult<never> }
    | {
        error?: undefined;
        store: { slug: string; name: string; avatarUrl: string | null; ownerId: string };
      }
  >;
  stillOpen(storeSlug: string): Promise<boolean>;
  thankYouNote(storeSlug: string): Promise<string | null>;
};

/**
 * R3: the memberships mock answers whether a membership invoice can still be paid (set by the
 * backend). Null = yes; otherwise the refusal to send.
 */
export type SubscriptionPolicy = {
  stillPayable(invoiceId: string): Promise<MockResult<never> | null>;
};

/** R14: the campaigns mock answers whether a funding order can still be paid. */
export type CampaignPolicy = {
  stillPayable(campaignId: string, orderId: string): Promise<MockResult<never> | null>;
};

/** R15: the events mock answers whether the places are still held, and which tickets were made. */
export type TicketPolicy = {
  stillPayable(reservationId: string, orderId: string): Promise<MockResult<never> | null>;
  ticketIds(orderId: string): Promise<string[]>;
};

/** R3: how a saved card charge (renewal) ends in the mock. */
export type SavedCardOutcome =
  'success' | 'insufficient_funds' | 'declined' | 'three_ds_failed' | 'pending';

/**
 * R5: the physical orders mock answers for the physical part of an order (set by the backend).
 * The order record here keeps the money and the status; everything else lives there.
 */
export type PhysicalOrderPolicy = {
  /** Null = the hold is still on; otherwise the refusal (RESERVATION_EXPIRED). */
  stillPayable(orderId: string): Promise<MockResult<never> | null>;
  /** After the payment is verified (and the sale recorded): commit stock, start the clock. */
  onPaid(orderId: string): Promise<void>;
  info(orderId: string): Promise<PhysicalOrderInfo | null>;
  events(orderId: string): Promise<Order['timeline']>;
  /** Physical orders show in lists only while `physicalOrders` is on. */
  visible(): boolean;
};

/**
 * R9: the services mock answers for the service part of an order (set by the backend). The
 * order record here keeps the money and the status; the service state machine lives there.
 */
export type ServiceOrderPolicy = {
  /** Null = the package can still be bought at this price; otherwise the refusal. */
  stillPayable(orderId: string): Promise<MockResult<never> | null>;
  /** After the payment is verified (and the sale recorded in escrow): start the order. */
  onPaid(orderId: string): Promise<void>;
  /** The buyer's view of the service part (runs the timers first). */
  info(orderId: string): Promise<ServiceOrderInfo | null>;
  /** Service orders show in lists only while `services` is on. */
  visible(): boolean;
};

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
/** R5: a physical order after payment, before any refund (the "Paid" filter). */
const PHYSICAL_PAID: OrderStatus[] = [
  'accepted',
  'dispatched',
  'delivered',
  'confirmed',
  'returned',
];
/** R9: a service order after payment, before any refund (the "Paid" filter). */
const SERVICE_PAID: OrderStatus[] = ['paid_in_escrow', 'delivered', 'confirmed', 'released'];
/** F6 and R5 start at `pending`; R9 service orders at `pending_payment` (Part 5). */
const AWAITING_PAYMENT: OrderStatus[] = ['pending', 'pending_payment'];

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

/** R1: a month of paid tips (fixtures/r1.ts), dated relative to now. */
function tipFixtureOrders(now: number) {
  const orders: Record<string, OrderRecord> = {};
  const payments: Record<string, PaymentRecord> = {};
  const firstNames: Record<string, string> = {
    usr_chidi: 'Chidi',
    usr_ngozi: 'Ngozi',
    usr_adaeze: 'Adaeze',
    usr_amaka: 'Amaka',
    usr_tunde: 'Tunde',
    usr_kemi: 'Kemi',
    ...fixtureSupporters,
  };
  tipFixtures.forEach((f, i) => {
    const at = new Date(now - f.agoMs).toISOString();
    const store = storeFixtures.find((s) => s.slug === f.storeSlug)!;
    const fee = tipFeeKobo(f.amountKobo);
    const paymentId = `pay_fx_tip_${i + 1}`;
    payments[paymentId] = {
      id: paymentId,
      orderId: f.orderId,
      method: 'card',
      status: 'successful',
      providerStatus: 'successful',
      reference: `NXH-TP${i + 1}0-0000`,
      amountKobo: f.amountKobo,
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
      type: 'tip',
      userId: f.userId,
      productId: '',
      item: null,
      storeSlug: f.storeSlug,
      tip: {
        storeSlug: f.storeSlug,
        storeName: store.name,
        storeAvatarUrl: store.avatar?.small ?? null,
        message: f.message,
        visibility: f.visibility,
        supporterName: firstNames[f.userId] ?? 'A supporter',
        thankYouNote: null,
      },
      priceKobo: f.amountKobo,
      feeKobo: fee,
      sellerNetKobo: f.amountKobo - fee,
      status: 'fulfilled',
      paymentIds: [paymentId],
      entitlementId: null,
      receiptNumber: `NXH-R-2026-TP${String(i + 1).padStart(4, '0')}`,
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

/** R6: Kemi's generated orders (fixtures/kemi.ts), as fresh copies, by id. */
function historyOrders(now: number): Record<string, OrderRecord> {
  return Object.fromEntries(kemiOrderRecords(now).map((o) => [o.id, o]));
}

function freshDb(now = Date.now()): Db {
  const fixtures = refundFixtureOrders(now);
  const tips = tipFixtureOrders(now);
  return {
    orders: { ...historyOrders(now), ...fixtures.orders, ...tips.orders },
    payments: { ...fixtures.payments, ...tips.payments },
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

  // ── R1 wiring (createMockBackend) ─────────────────────────────────────────

  private tips: TipPolicy | null = null;
  private bundles: MockBundleServer | null = null;

  setTipPolicy(tips: TipPolicy) {
    this.tips = tips;
  }

  setBundles(bundles: MockBundleServer) {
    this.bundles = bundles;
  }

  private memberships: SubscriptionPolicy | null = null;
  private physical: PhysicalOrderPolicy | null = null;
  private campaigns: CampaignPolicy | null = null;
  /** R6: the attribution rule (the attribution mock, on its own clock), set by the backend. */
  private decideSource: ((input: unknown, storeSlug: string) => Promise<OrderAttribution>) | null =
    null;

  setAttribution(decide: (input: unknown, storeSlug: string) => Promise<OrderAttribution>) {
    this.decideSource = decide;
  }

  private async attributionFor(input: unknown, storeSlug: string | undefined) {
    if (!this.decideSource || !storeSlug) return null;
    return this.decideSource(input, storeSlug);
  }

  /** R6: where an order came from (null before R6 or when nothing was decided). */
  async attributionOf(orderId: string) {
    await this.ensureLoaded();
    return this.db.orders[orderId]?.attribution ?? null;
  }

  private tickets: TicketPolicy | null = null;
  setTicketPolicy(policy: TicketPolicy) {
    this.tickets = policy;
  }

  setCampaignPolicy(policy: CampaignPolicy) {
    this.campaigns = policy;
  }

  setPhysicalPolicy(policy: PhysicalOrderPolicy) {
    this.physical = policy;
  }

  private service: ServiceOrderPolicy | null = null;

  setServicePolicy(policy: ServiceOrderPolicy) {
    this.service = policy;
  }

  setSubscriptionPolicy(policy: SubscriptionPolicy) {
    this.memberships = policy;
  }

  /** The order's type (orders saved before R1 are products). */
  private typeOf(o: OrderRecord): OrderType {
    return o.type ?? 'product';
  }

  /** The seller's store slug, whatever the type. */
  private storeOfOrder(o: OrderRecord) {
    return o.storeSlug ?? o.tip?.storeSlug ?? o.item?.store.slug ?? '';
  }

  private storeNameOfOrder(o: OrderRecord) {
    if (o.campaign) return 'Nexa Hub';
    if (o.ticket) return o.ticket.organiserName;
    return (
      o.tip?.storeName ?? o.subscription?.storeName ?? o.item?.store.name ?? this.storeOfOrder(o)
    );
  }

  /** What the order is for, in words (checkout page, earnings). */
  private titleOf(o: OrderRecord) {
    if (o.item) return o.item.title;
    if (o.campaign) return `Campaign: ${o.campaign.title}`;
    if (o.ticket) return `Tickets: ${o.ticket.eventTitle}`;
    if (o.subscription) return `${o.subscription.tierName} membership`;
    return `Tip for ${this.storeNameOfOrder(o)}`;
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (!json) return;
        const saved = JSON.parse(json) as Partial<Db>;
        // R6: history orders are saved only once changed; the rest come from the seed.
        this.db = {
          ...freshDb(this.now()),
          ...saved,
          orders: { ...historyOrders(this.now()), ...saved.orders },
        };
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

  /** R14: how a paid order was paid, in words ("your card"), for the refund line. */
  async paidMethodLabel(orderId: string): Promise<string | null> {
    await this.ensureLoaded();
    const o = this.db.orders[orderId];
    if (!o?.paidAt || !o.paymentIds.length) return null;
    const method = this.db.payments[o.paymentIds.at(-1)!]?.method;
    return method === 'card' ? 'your card' : method ? 'your bank account' : null;
  }

  // ── F11 hook (analytics) ──────────────────────────────────────────────────

  /** A store's orders with their latest payment method and status (no buyer details). */
  async analyticsOrders(storeSlug: string) {
    await this.ensureLoaded();
    return Object.values(this.db.orders)
      .filter((o) => this.storeOfOrder(o) === storeSlug && this.typeOf(o) === 'product')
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

  /** R6: every order of a store with its stored attribution (copies; any type). */
  async attributedOrders(storeSlug: string) {
    await this.ensureLoaded();
    return (
      Object.values(this.db.orders)
        // R14: funding a campaign is the owner paying, not a sale of the store. R15: ticket money
        // is the event's, shown with the event.
        .filter((o) => this.storeOfOrder(o) === storeSlug && !o.campaign && !o.ticket)
        .map((o) => ({
          id: o.id,
          type: this.typeOf(o),
          status: o.status,
          priceKobo: o.priceKobo,
          createdAt: Date.parse(o.createdAt),
          paidAt: o.paidAt ? Date.parse(o.paidAt) : null,
          attribution: o.attribution ? { ...o.attribution } : null,
        }))
    );
  }

  // ── F10 hook (trending) ───────────────────────────────────────────────────

  /** Paid orders that were not refunded: order, product and payment time (ms). */
  async saleEvents(): Promise<{ orderId: string; productId: string; at: number }[]> {
    await this.ensureLoaded();
    return Object.values(this.db.orders)
      .filter((o) => o.paidAt && ['paid', 'fulfilled', 'completed'].includes(o.status))
      .filter((o) => this.typeOf(o) === 'product')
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
        sellerName: this.storeNameOfOrder(o),
      };
    }
    return {
      id: o.id,
      type: this.typeOf(o),
      status: o.status,
      item: o.item,
      tip: o.tip
        ? {
            storeSlug: o.tip.storeSlug,
            storeName: o.tip.storeName,
            storeAvatarUrl: o.tip.storeAvatarUrl,
            message: o.tip.message,
            visibility: o.tip.visibility,
            thankYouNote: PAID.includes(o.status) ? o.tip.thankYouNote : null,
          }
        : null,
      bundle: o.bundle
        ? {
            bundleId: o.bundle.bundleId,
            slug: o.bundle.slug,
            title: o.bundle.title,
            items: o.bundle.items.map((i) => ({ ...i })),
          }
        : null,
      subscription: o.subscription ? { ...o.subscription } : null,
      ...(this.typeOf(o) === 'physical'
        ? { physical: (await this.physical?.info(o.id)) ?? null }
        : {}),
      ...(o.campaign ? { campaign: { ...o.campaign } } : {}),
      ...(o.ticket
        ? { ticket: { ...o.ticket, ticketIds: (await this.tickets?.ticketIds(o.id)) ?? [] } }
        : {}),
      ...(this.typeOf(o) === 'service'
        ? { service: (await this.service?.info(o.id)) ?? null }
        : {}),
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
    if (this.typeOf(o) === 'physical' && this.physical) {
      own.push(...(await this.physical.events(o.id)));
      own.sort((a, b) => a.at.localeCompare(b.at));
    }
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
    if (o.fulfilledAt && !o.campaign && !o.ticket)
      events.push(event(3, o.fulfilledAt, 'system', 'added_to_library'));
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
    const type: OrderType = body.type ?? 'product';
    const fingerprint =
      type === 'product' && body.amount === undefined
        ? JSON.stringify([body.productId, body.expectedPrice?.amountKobo])
        : JSON.stringify([
            type,
            body.productId ?? body.bundleId ?? body.tip?.storeSlug,
            body.expectedPrice?.amountKobo ?? null,
            body.amount?.amountKobo ?? null,
            body.tip?.message ?? null,
            body.tip?.visibility ?? null,
          ]);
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
    if (!['product', 'bundle', 'tip'].includes(type)) {
      return err(400, 'VALIDATION_ERROR', 'Order type is product, bundle or tip.');
    }
    const draft =
      type === 'tip'
        ? await this.tipDraft(user, body)
        : type === 'bundle'
          ? await this.bundleDraft(user, body)
          : await this.productDraft(user, body);
    if ('status' in draft) return draft;

    const storeOfDraft = draft.storeSlug ?? draft.item?.store.slug;
    const order: OrderRecord = {
      id: this.id('ord'),
      ...draft,
      attribution: await this.attributionFor(body.attribution, storeOfDraft),
      userId: user.id,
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

  // ── R1: one draft per order type (the snapshot every type takes) ──────────

  /** AMOUNT_BELOW_MINIMUM / AMOUNT_TOO_HIGH for tips and pay what you want, or null. */
  private amountProblem(amountKobo: number | undefined, minimumKobo: number) {
    if (amountKobo === undefined || !Number.isSafeInteger(amountKobo)) {
      return err(400, 'VALIDATION_ERROR', 'Choose an amount.');
    }
    if (amountKobo < minimumKobo) {
      return err(400, 'AMOUNT_BELOW_MINIMUM', `The smallest amount is ${naira(minimumKobo)}.`, {
        minimum: money(minimumKobo),
      });
    }
    if (amountKobo > R1_MAX_AMOUNT_KOBO) {
      return err(
        400,
        'AMOUNT_TOO_HIGH',
        `The most you can pay at once is ${naira(R1_MAX_AMOUNT_KOBO)}.`,
        { maximum: money(R1_MAX_AMOUNT_KOBO) },
      );
    }
    return null;
  }

  private priced(priceKobo: number, fee = platformFeeKobo(priceKobo)) {
    return { priceKobo, feeKobo: fee, sellerNetKobo: priceKobo - fee };
  }

  /** F6 product, with R1 pay what you want: the buyer's amount is charged, the fee is on it. */
  private async productDraft(user: { id: string }, body: Partial<OrderCreate>) {
    if (!body.productId || !Number.isSafeInteger(body.expectedPrice?.amountKobo)) {
      return err(400, 'VALIDATION_ERROR', 'Send the product and the price you saw.');
    }
    const product = await this.options.products.record(body.productId);
    if (!product || !(await this.buyable(product))) {
      return err(410, 'PRODUCT_UNAVAILABLE', 'This product isn’t on sale any more.');
    }
    if (product.contentMode === 'PHYSICAL') {
      // R4: listings only. Ordering, delivery and WhatsApp come with R5 (`physicalOrders`).
      return featureOff(
        'You can’t order physical items in the app yet. Message the seller to buy it.',
      );
    }
    if (product.contentMode === 'SERVICE') {
      // R9: services are bought by package (POST /v1/checkout/service), once they're open.
      const booking = this.options.products.bookingOf(product);
      if (!booking.open) return err(409, 'SERVICE_BOOKING_UNAVAILABLE', booking.message!);
      return err(409, 'USE_SERVICE_CHECKOUT', 'Choose a package to buy this service.');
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
    const pricing = this.options.products.pricingOf(product);
    if (pricing.priceKobo !== body.expectedPrice!.amountKobo) {
      return err(409, 'PRICE_CHANGED', `The price changed to ${naira(pricing.priceKobo)}.`, {
        currentPrice: money(pricing.priceKobo),
      });
    }
    let priceKobo = pricing.priceKobo;
    if (pricing.pwyw) {
      const problem = this.amountProblem(body.amount?.amountKobo, pricing.pwyw.minimumKobo);
      if (problem) return problem;
      priceKobo = body.amount!.amountKobo;
    }
    return {
      type: 'product' as const,
      productId: product.id,
      storeSlug: product.storeSlug,
      item: {
        productId: product.id,
        slug: product.slug,
        title: product.title,
        typeName: findProductType(product.typeCode)?.name ?? product.typeCode,
        imageUrl: product.coverUrl,
        contentMode: product.contentMode,
        store: { slug: product.storeSlug, name: await this.storeName(product.storeSlug) },
      },
      ...this.priced(priceKobo),
    };
  }

  /** R1 bundle: one price, every live item inside; owning some keeps the price (pending rule). */
  private async bundleDraft(user: { id: string }, body: Partial<OrderCreate>) {
    if (!body.bundleId || !Number.isSafeInteger(body.expectedPrice?.amountKobo)) {
      return err(400, 'VALIDATION_ERROR', 'Send the bundle and the price you saw.');
    }
    const bundle = await this.bundles?.forOrder(body.bundleId);
    if (!bundle) return err(410, 'PRODUCT_UNAVAILABLE', 'This bundle isn’t on sale any more.');
    if (bundle.ownerId === user.id) return err(409, 'OWN_PRODUCT', 'This is your own bundle.');
    const items = [];
    for (const { record, view } of bundle.items) {
      const owned = await this.options.library.activeEntitlement(user.id, record.id);
      items.push({
        productId: record.id,
        slug: record.slug,
        title: record.title,
        typeName: view.typeName,
        imageUrl: record.coverUrl,
        entitlementId: null,
        alreadyOwned: !!owned,
      });
    }
    if (items.length > 0 && items.every((i) => i.alreadyOwned)) {
      return err(409, 'ALREADY_OWN_ALL', 'You already own everything in this bundle.');
    }
    if (bundle.priceKobo !== body.expectedPrice!.amountKobo) {
      return err(409, 'PRICE_CHANGED', `The price changed to ${naira(bundle.priceKobo)}.`, {
        currentPrice: money(bundle.priceKobo),
      });
    }
    return {
      type: 'bundle' as const,
      productId: bundle.id,
      storeSlug: bundle.storeSlug,
      item: {
        productId: bundle.id,
        slug: bundle.slug,
        title: bundle.title,
        typeName: 'Bundle',
        imageUrl: bundle.imageUrl,
        contentMode: bundle.items[0]?.record.contentMode ?? 'DOWNLOAD_LIMITED',
        store: { slug: bundle.storeSlug, name: bundle.storeName },
      },
      bundle: { bundleId: bundle.id, slug: bundle.slug, title: bundle.title, items },
      ...this.priced(bundle.priceKobo),
    };
  }

  /** R1 tip: an order with no product; the fee (Part 9 #9 default) is on the amount paid. */
  private async tipDraft(
    user: { id: string; displayName?: string | null; username?: string | null },
    body: Partial<OrderCreate>,
  ) {
    const storeSlug = body.tip?.storeSlug;
    if (!storeSlug) return err(400, 'VALIDATION_ERROR', 'Send the creator to tip.');
    const message = body.tip?.message?.trim() || null;
    if (message && message.length > TIP_MESSAGE_MAX) {
      return err(400, 'VALIDATION_ERROR', `Messages can be up to ${TIP_MESSAGE_MAX} characters.`);
    }
    const visibility = body.tip?.visibility ?? 'public';
    if (visibility !== 'public' && visibility !== 'private') {
      return err(400, 'VALIDATION_ERROR', 'A tip is public or private.');
    }
    if (!this.tips) return featureOff('Tips aren’t available yet.');
    const checked = await this.tips.checkTip({
      userId: user.id,
      storeSlug,
      amountKobo: body.amount?.amountKobo,
      message,
    });
    if (checked.error) return checked.error;
    const problem = this.amountProblem(body.amount?.amountKobo, R1_MIN_AMOUNT_KOBO);
    if (problem) return problem;
    const amount = body.amount!.amountKobo;
    return {
      type: 'tip' as const,
      productId: '',
      storeSlug: checked.store.slug,
      item: null,
      tip: {
        storeSlug: checked.store.slug,
        storeName: checked.store.name,
        storeAvatarUrl: checked.store.avatarUrl,
        message,
        visibility,
        supporterName: user.displayName?.trim().split(/\s+/)[0] || user.username || 'A supporter',
        thankYouNote: null,
      },
      ...this.priced(amount, tipFeeKobo(amount)),
    };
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
    if (order.campaign && !order.campaign.paymentMethods.includes(method as PaymentMethod)) {
      return err(
        400,
        'PAYMENT_METHOD_NOT_ALLOWED',
        order.campaign.paymentNote ?? 'Choose another way to pay for this campaign.',
      );
    }
    await this.advance();
    if (!AWAITING_PAYMENT.includes(order.status)) {
      return err(409, 'ORDER_ALREADY_PAID', 'This order is already paid.');
    }
    if (idempotencyKey) {
      const again = this.db.payKeys[`${order.id}:${idempotencyKey}`];
      if (again) return ok(this.startView(this.db.payments[again]!));
    }
    const stillOn = await this.stillOnSale(order);
    if (stillOn) return stillOn;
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

  /** Pay (again): is what the order is for still on sale at the order's price? */
  private async stillOnSale(order: OrderRecord) {
    const type = this.typeOf(order);
    if (type === 'physical') {
      if (!this.physical) return err(410, 'PRODUCT_UNAVAILABLE', 'This order can’t be paid.');
      return this.physical.stillPayable(order.id);
    }
    if (type === 'campaign') {
      if (!order.campaign || !this.campaigns) {
        return err(410, 'PRODUCT_UNAVAILABLE', 'This campaign can’t be paid for.');
      }
      return this.campaigns.stillPayable(order.campaign.campaignId, order.id);
    }
    if (type === 'ticket') {
      if (!order.ticket || !this.tickets) {
        return err(410, 'PRODUCT_UNAVAILABLE', 'These tickets can’t be paid for.');
      }
      return this.tickets.stillPayable(order.ticket.reservationId, order.id);
    }
    if (type === 'service') {
      if (!this.service) return err(410, 'PRODUCT_UNAVAILABLE', 'This order can’t be paid.');
      return this.service.stillPayable(order.id);
    }
    if (type === 'subscription') {
      if (!order.subscription || !this.memberships) {
        return err(410, 'PRODUCT_UNAVAILABLE', 'This payment is no longer needed.');
      }
      return this.memberships.stillPayable(order.subscription.invoiceId);
    }
    if (type === 'tip') {
      const open = await this.tips?.stillOpen(this.storeOfOrder(order));
      return open
        ? null
        : err(409, 'TIPS_DISABLED', `${this.storeNameOfOrder(order)} isn’t taking tips right now.`);
    }
    if (type === 'bundle') {
      const bundle = await this.bundles?.forOrder(order.productId);
      if (!bundle) return err(410, 'PRODUCT_UNAVAILABLE', 'This bundle isn’t on sale any more.');
      if (bundle.priceKobo !== order.priceKobo) {
        return err(409, 'PRICE_CHANGED', `The price changed to ${naira(bundle.priceKobo)}.`, {
          currentPrice: money(bundle.priceKobo),
        });
      }
      return null;
    }
    const product = await this.options.products.record(order.productId);
    if (!(await this.buyable(product))) {
      return err(410, 'PRODUCT_UNAVAILABLE', 'This product isn’t on sale any more.');
    }
    const pricing = this.options.products.pricingOf(product!);
    if (pricing.pwyw) {
      // The buyer's amount stays valid while it is at least the current minimum.
      return order.priceKobo >= pricing.pwyw.minimumKobo
        ? null
        : this.amountProblem(order.priceKobo, pricing.pwyw.minimumKobo);
    }
    if (pricing.priceKobo !== order.priceKobo) {
      return err(409, 'PRICE_CHANGED', `The price changed to ${naira(pricing.priceKobo)}.`, {
        currentPrice: money(pricing.priceKobo),
      });
    }
    return null;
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
    only: { type?: string; state?: string } = {},
  ): Promise<MockResult<Order[]>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (filter && !['paid', 'pending', 'failed', 'refunded', 'disputed'].includes(filter)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown status filter.');
    }
    if (
      (only.type && only.type !== 'service') ||
      (only.state && (!only.type || !['active', 'past'].includes(only.state)))
    ) {
      return err(400, 'VALIDATION_ERROR', 'Unknown filter.');
    }
    await this.advance();
    const mine = Object.values(this.db.orders)
      .filter((o) => o.userId === user.id && o.paymentIds.length > 0)
      .filter((o) => this.typeOf(o) !== 'physical' || !!this.physical?.visible())
      .filter((o) => this.typeOf(o) !== 'service' || !!this.service?.visible())
      .filter((o) => !only.type || this.typeOf(o) === only.type)
      .filter((o) => !filter || this.filterOf(o) === (filter as OrderFilter))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const views = await Promise.all(mine.map((o) => this.view(o)));
    if (!only.state) return ok(views);
    const past = (o: Order) =>
      !o.service || ['completed', 'refunded', 'payment_closed'].includes(o.service.stage);
    return ok(views.filter((o) => past(o) === (only.state === 'past')));
  }

  private filterOf(o: OrderRecord): OrderFilter {
    if (
      PAID.includes(o.status) ||
      PHYSICAL_PAID.includes(o.status) ||
      SERVICE_PAID.includes(o.status)
    ) {
      return 'paid';
    }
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
    if (!AWAITING_PAYMENT.includes(order.status)) {
      // Already paid by another attempt: the extra payment would be refunded (backend).
      logger.warn(`[orders] extra successful payment on ${order.id} (refund due)`);
      return;
    }
    order.status = 'paid';
    order.paidAt = this.iso();
    const type = this.typeOf(order);
    if (type === 'product') {
      const entitlement = await this.options.library.grantForOrder(
        order.userId,
        order.productId,
        order.id,
      );
      order.entitlementId = entitlement.id;
    } else if (type === 'bundle' && order.bundle) {
      // A bundle grants an entitlement for EVERY item inside (spec R1). Items the buyer
      // already owns keep their existing entitlement.
      const group = {
        orderId: order.id,
        bundleId: order.bundle.bundleId,
        title: order.bundle.title,
      };
      for (const item of order.bundle.items) {
        const owned = await this.options.library.activeEntitlement(order.userId, item.productId);
        if (owned) {
          item.alreadyOwned = true;
          item.entitlementId = owned.id;
          continue;
        }
        const e = await this.options.library.grantForOrder(
          order.userId,
          item.productId,
          order.id,
          group,
        );
        item.entitlementId = e.id;
      }
    } else if (type === 'tip' && order.tip) {
      order.tip.thankYouNote = (await this.tips?.thankYouNote(order.tip.storeSlug)) ?? null;
    }
    // R5: a physical order stays `paid` (the seller accepts next); nothing goes to the library.
    // R9: a service order is `paid_in_escrow` (the seller's share is held until approval).
    if (type === 'service') order.status = 'paid_in_escrow';
    else if (type !== 'physical') {
      order.status = 'fulfilled';
      order.fulfilledAt = this.iso();
    }
    order.receiptNumber = `NXH-R-${new Date(this.now()).getUTCFullYear()}-${String(
      ++this.db.receiptSeq,
    ).padStart(6, '0')}`;
    this.db.fulfilments[order.id] = (this.db.fulfilments[order.id] ?? 0) + 1;
    for (const listener of this.fulfilledListeners) {
      await listener({
        id: order.id,
        type,
        userId: order.userId,
        productId: order.productId,
        productTitle: this.titleOf(order),
        ...(order.tip ? { tip: { visibility: order.tip.visibility } } : {}),
        ...(order.subscription ? { subscription: { ...order.subscription } } : {}),
        ...(order.campaign ? { campaign: { campaignId: order.campaign.campaignId } } : {}),
        ...(order.ticket ? { ticket: { reservationId: order.ticket.reservationId } } : {}),
        storeSlug: this.storeOfOrder(order),
        priceKobo: order.priceKobo,
        feeKobo: order.feeKobo,
        sellerNetKobo: order.sellerNetKobo,
      });
    }
    if (type === 'physical') await this.physical?.onPaid(order.id);
    if (type === 'service') await this.service?.onPaid(order.id);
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
      title: this.titleOf(o),
      storeName: this.storeNameOfOrder(o),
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
      type: this.typeOf(o),
      userId: o.userId,
      productId: o.productId,
      item: o.item,
      /** R1: tips have no item; the store (and a display title) for every type. */
      storeSlug: this.storeOfOrder(o),
      storeName: this.storeNameOfOrder(o),
      title: o.item?.title ?? o.ticket?.eventTitle ?? `Tip for ${this.storeNameOfOrder(o)}`,
      /** The item to show for any type (a tip shows as one line with the store). */
      displayItem: o.item ??
        (o.ticket && {
          productId: '',
          slug: o.ticket.eventSlug,
          title: o.ticket.eventTitle,
          typeName: 'Event tickets',
          imageUrl: o.ticket.coverUrl,
          contentMode: 'DOWNLOAD_LIMITED' as const,
          store: { slug: this.storeOfOrder(o), name: o.ticket.organiserName },
        }) ?? {
          productId: '',
          slug: 'tip',
          title: `Tip for ${this.storeNameOfOrder(o)}`,
          typeName: 'Tip',
          imageUrl: o.tip?.storeAvatarUrl ?? null,
          contentMode: 'DOWNLOAD_LIMITED' as const,
          store: { slug: this.storeOfOrder(o), name: this.storeNameOfOrder(o) },
        },
      /** R1: every entitlement the order granted (a bundle: one per item it added). */
      entitlementIds: o.entitlementId
        ? [o.entitlementId]
        : (o.bundle?.items
            .filter((i) => !i.alreadyOwned && i.entitlementId)
            .map((i) => i.entitlementId!) ?? []),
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
    if (state === 'refunded') {
      for (const listener of this.refundedListeners) await listener(o.id);
    }
  }

  private refundedListeners: ((orderId: string) => Promise<void> | void)[] = [];

  /** R3: memberships end access when the latest invoice's order is refunded (R3-8). */
  onRefunded(listener: (orderId: string) => Promise<void> | void) {
    this.refundedListeners.push(listener);
  }

  // ── R3: membership invoices ───────────────────────────────────────────────

  /**
   * A membership invoice becomes an order of type `subscription` (the server does this; there
   * is no POST /v1/orders for it). Idempotent per key: the same key gives the same order.
   */
  async createSubscriptionOrder(input: {
    userId: string;
    storeSlug: string;
    priceKobo: number;
    subscription: OrderSubscription;
    key: string;
  }): Promise<Order> {
    await this.ensureLoaded();
    const existingId = this.db.orderKeys[`${input.userId}:${input.key}`];
    if (existingId) return this.view(this.db.orders[existingId]!);
    const order: OrderRecord = {
      id: this.id('ord'),
      type: 'subscription',
      userId: input.userId,
      productId: '',
      item: null,
      storeSlug: input.storeSlug,
      subscription: { ...input.subscription },
      ...this.priced(input.priceKobo),
      status: 'pending',
      paymentIds: [],
      entitlementId: null,
      receiptNumber: null,
      createdAt: this.iso(),
      paidAt: null,
      fulfilledAt: null,
      idempotencyKey: input.key,
      requestFingerprint: JSON.stringify(['subscription', input.subscription.invoiceId]),
    };
    this.db.orders[order.id] = order;
    this.db.orderKeys[`${input.userId}:${input.key}`] = order.id;
    await this.persist();
    return this.view(order);
  }

  // ── R14: campaign funding ─────────────────────────────────────────────────

  /**
   * Funding a campaign becomes an order of type `campaign` (POST /v1/me/campaigns/{id}/fund; the
   * campaigns mock checks everything first). Idempotent per key.
   */
  async createCampaignOrder(input: {
    userId: string;
    storeSlug: string;
    campaign: OrderCampaign;
    key: string;
  }): Promise<Order> {
    await this.ensureLoaded();
    const existingId = this.db.orderKeys[`${input.userId}:${input.key}`];
    if (existingId) return this.view(this.db.orders[existingId]!);
    const budgetKobo = input.campaign.budget.amountKobo;
    const feeKobo = input.campaign.fee.amountKobo;
    const order: OrderRecord = {
      id: this.id('ord'),
      type: 'campaign',
      userId: input.userId,
      productId: '',
      item: null,
      storeSlug: input.storeSlug,
      campaign: { ...input.campaign },
      priceKobo: budgetKobo + feeKobo,
      feeKobo,
      sellerNetKobo: budgetKobo,
      status: 'pending',
      paymentIds: [],
      entitlementId: null,
      receiptNumber: null,
      createdAt: this.iso(),
      paidAt: null,
      fulfilledAt: null,
      idempotencyKey: input.key,
      requestFingerprint: JSON.stringify(['campaign', input.campaign.campaignId]),
    };
    this.db.orders[order.id] = order;
    this.db.orderKeys[`${input.userId}:${input.key}`] = order.id;
    await this.persist();
    return this.view(order);
  }

  // ── R15: tickets ──────────────────────────────────────────────────────────

  /**
   * A ticket checkout with something to pay (the events mock holds the places and worked out the
   * total and the fee). Idempotent per key.
   */
  async createTicketOrder(input: {
    userId: string;
    storeSlug: string;
    ticket: Omit<OrderTicket, 'ticketIds'>;
    priceKobo: number;
    feeKobo: number;
    key: string;
    attribution?: unknown;
  }): Promise<Order> {
    await this.ensureLoaded();
    const existingId = this.db.orderKeys[`${input.userId}:${input.key}`];
    if (existingId) return this.view(this.db.orders[existingId]!);
    const order: OrderRecord = {
      id: this.id('ord'),
      type: 'ticket',
      userId: input.userId,
      productId: '',
      item: null,
      storeSlug: input.storeSlug,
      ticket: { ...input.ticket },
      priceKobo: input.priceKobo,
      feeKobo: input.feeKobo,
      sellerNetKobo: input.priceKobo - input.feeKobo,
      status: 'pending',
      paymentIds: [],
      entitlementId: null,
      receiptNumber: null,
      createdAt: this.iso(),
      paidAt: null,
      fulfilledAt: null,
      idempotencyKey: input.key,
      requestFingerprint: JSON.stringify(['ticket', input.ticket.reservationId]),
      attribution: await this.attributionFor(input.attribution, input.storeSlug),
    };
    this.db.orders[order.id] = order;
    this.db.orderKeys[`${input.userId}:${input.key}`] = order.id;
    await this.persist();
    return this.view(order);
  }

  /** R15: where paying this order is now, so places are kept or let go. */
  async paymentState(orderId: string): Promise<'none' | 'in_flight' | 'ended' | 'paid'> {
    await this.ensureLoaded();
    await this.advance();
    const o = this.db.orders[orderId];
    if (!o) return 'ended';
    if (!AWAITING_PAYMENT.includes(o.status)) return 'paid';
    if (!o.paymentIds.length) return 'none';
    return o.paymentIds.some((id) => !FINAL.includes(this.db.payments[id]!.status))
      ? 'in_flight'
      : 'ended';
  }

  /** R14: a payment for this order has started and hasn't ended (a transfer on its way). */
  async paymentInFlight(orderId: string) {
    await this.ensureLoaded();
    await this.advance();
    const o = this.db.orders[orderId];
    return !!o?.paymentIds.some((id) => !FINAL.includes(this.db.payments[id]!.status));
  }

  // ── R5: physical orders ───────────────────────────────────────────────────

  /**
   * A physical checkout becomes an order of type `physical` (POST /v1/checkout/physical, in the
   * physical orders mock). Idempotent per key. `priceKobo` is the server's total (items +
   * delivery); the fee is worked out by that mock with the one fee rule.
   */
  async createPhysicalOrder(input: {
    id?: string;
    userId: string;
    storeSlug: string;
    item: NonNullable<Order['item']>;
    priceKobo: number;
    feeKobo: number;
    key: string;
    fingerprint: string;
    /** R6: what the app sent (the rule runs here). */
    attribution?: unknown;
  }): Promise<{ order: Order; created: boolean } | { conflict: true }> {
    await this.ensureLoaded();
    const existingId = this.db.orderKeys[`${input.userId}:${input.key}`];
    if (existingId) {
      const existing = this.db.orders[existingId]!;
      if (existing.requestFingerprint !== input.fingerprint) return { conflict: true };
      return { order: await this.view(existing), created: false };
    }
    const order: OrderRecord = {
      id: input.id && !this.db.orders[input.id] ? input.id : this.id('ord'),
      type: 'physical',
      userId: input.userId,
      productId: input.item.productId,
      item: input.item,
      storeSlug: input.storeSlug,
      attribution: await this.attributionFor(input.attribution ?? null, input.storeSlug),
      ...this.priced(input.priceKobo, input.feeKobo),
      status: 'pending',
      paymentIds: [],
      entitlementId: null,
      receiptNumber: null,
      createdAt: this.iso(),
      paidAt: null,
      fulfilledAt: null,
      idempotencyKey: input.key,
      requestFingerprint: input.fingerprint,
    };
    this.db.orders[order.id] = order;
    this.db.orderKeys[`${input.userId}:${input.key}`] = order.id;
    await this.persist();
    return { order: await this.view(order), created: true };
  }

  /** R5: the physical orders mock moves the status (its state machine decides). */
  async setPhysicalStatus(id: string, status: OrderStatus) {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    if (!o || this.typeOf(o) !== 'physical') return;
    o.status = status;
    await this.persist();
    if (status === 'refunded') {
      for (const listener of this.refundedListeners) await listener(o.id);
    }
  }

  /** R9: a service order (pending_payment) for one package, at the server's price. */
  async createServiceOrder(input: {
    /** Fixtures: a fixed id (sample orders). */
    id?: string;
    userId: string;
    storeSlug: string;
    item: NonNullable<Order['item']>;
    priceKobo: number;
    feeKobo: number;
    key: string;
    fingerprint: string;
  }): Promise<{ order: Order; created: boolean } | { conflict: true }> {
    await this.ensureLoaded();
    const existingId = this.db.orderKeys[`${input.userId}:${input.key}`];
    if (existingId) {
      const existing = this.db.orders[existingId]!;
      if (existing.requestFingerprint !== input.fingerprint) return { conflict: true };
      return { order: await this.view(existing), created: false };
    }
    const order: OrderRecord = {
      id: input.id ?? this.id('ord'),
      type: 'service',
      userId: input.userId,
      productId: input.item.productId,
      item: input.item,
      storeSlug: input.storeSlug,
      ...this.priced(input.priceKobo, input.feeKobo),
      status: 'pending_payment',
      paymentIds: [],
      entitlementId: null,
      receiptNumber: null,
      createdAt: this.iso(),
      paidAt: null,
      fulfilledAt: null,
      idempotencyKey: input.key,
      requestFingerprint: input.fingerprint,
    };
    this.db.orders[order.id] = order;
    this.db.orderKeys[`${input.userId}:${input.key}`] = order.id;
    await this.persist();
    return { order: await this.view(order), created: true };
  }

  /** R9: the services mock moves the status (its state machine decides). */
  async setServiceStatus(id: string, status: OrderStatus) {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    if (!o || this.typeOf(o) !== 'service') return;
    o.status = status;
    if (status === 'released' && !o.fulfilledAt) o.fulfilledAt = this.iso();
    await this.persist();
    if (status === 'refunded') {
      for (const listener of this.refundedListeners) await listener(o.id);
    }
  }

  /** R9: the order as the buyer sees it (after a service action). */
  async viewOf(id: string): Promise<Order | null> {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    return o ? this.view(o) : null;
  }

  /** R5: the money snapshot of a physical order (seller view, admin). */
  async physicalMoney(id: string) {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    if (!o) return null;
    return {
      userId: o.userId,
      status: o.status,
      priceKobo: o.priceKobo,
      feeKobo: o.feeKobo,
      sellerNetKobo: o.sellerNetKobo,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
      receiptNumber: o.receiptNumber,
    };
  }

  /** The order as the buyer sees it (for SubscribeResult and friends). */
  async orderView(id: string) {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    return o ? this.view(o) : null;
  }

  /**
   * A renewal charge on the card the provider keeps (the token is the provider's; neither the
   * app nor this mock ever holds card details). Returns the payment's status.
   */
  async chargeSavedCard(orderId: string, outcome: SavedCardOutcome): Promise<PaymentStatus> {
    await this.ensureLoaded();
    const order = this.db.orders[orderId];
    // R9: a retainer's monthly order starts as `pending_payment`.
    if (!order || !['pending', 'pending_payment'].includes(order.status)) return 'failed';
    const payment: PaymentRecord = {
      id: this.id('pay'),
      orderId: order.id,
      method: 'card',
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
      idempotencyKey: null,
    };
    this.db.payments[payment.id] = payment;
    order.paymentIds.push(payment.id);
    const failures: Record<string, [PaymentFailureCode, string]> = {
      insufficient_funds: [
        'insufficient_funds',
        'Your bank declined the card: insufficient funds.',
      ],
      declined: ['declined', 'Your bank declined the card.'],
      three_ds_failed: [
        'not_completed',
        'Your bank asked for a one-time code and it wasn’t completed.',
      ],
    };
    if (outcome === 'success') {
      payment.providerStatus = 'successful';
    } else if (outcome === 'pending') {
      payment.providerStatus = 'pending';
    } else {
      const [code, message] = failures[outcome]!;
      payment.providerStatus = 'failed';
      payment.failureCode = code;
      payment.failureMessage = message;
    }
    await this.handleEvent({
      id: `evt_${payment.id}_${payment.providerStatus}`,
      paymentId: payment.id,
      status: payment.providerStatus,
    });
    await this.persist();
    return this.db.payments[payment.id]!.status;
  }

  /** R3: settle a saved-card charge left pending (the mock's "bank was slow"). */
  async settlePendingCharge(orderId: string, success: boolean) {
    await this.ensureLoaded();
    const order = this.db.orders[orderId];
    const p = order?.paymentIds.length ? this.db.payments[order.paymentIds.at(-1)!] : undefined;
    if (!p || p.status !== 'pending') return;
    p.providerStatus = success ? 'successful' : 'failed';
    if (!success) {
      p.failureCode = 'declined';
      p.failureMessage = 'Your bank declined the card.';
    }
    await this.handleEvent({ id: `evt_settle_${p.id}`, paymentId: p.id, status: p.providerStatus });
    await this.persist();
  }

  /** R3: the latest payment's failure, for the invoice. */
  async lastFailure(orderId: string) {
    await this.ensureLoaded();
    const order = this.db.orders[orderId];
    const p = order?.paymentIds.length ? this.db.payments[order.paymentIds.at(-1)!] : undefined;
    return p && p.failureCode ? { code: p.failureCode, message: p.failureMessage ?? '' } : null;
  }

  /** R3: the order's status (memberships check whether an invoice's order is paid). */
  async statusOf(orderId: string) {
    await this.ensureLoaded();
    await this.advance();
    return this.db.orders[orderId]?.status ?? null;
  }

  /** Dev: the newest paid order (for "Simulate chargeback"). */
  async latestPaidOrderIds() {
    await this.ensureLoaded();
    return Object.values(this.db.orders)
      .filter(
        (o) =>
          PAID.includes(o.status) ||
          (this.typeOf(o) === 'service' && SERVICE_PAID.includes(o.status)),
      )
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

  // ── R1 hooks (the tips mock) ──────────────────────────────────────────────

  /** Paid or refunded tips to a store (server side: amounts and buyer ids never leave here raw). */
  async tipOrders(storeSlug: string) {
    await this.ensureLoaded();
    await this.advance();
    return Object.values(this.db.orders)
      .filter((o) => this.typeOf(o) === 'tip' && o.tip?.storeSlug === storeSlug && o.paidAt)
      .map((o) => this.tipFacts(o));
  }

  async tipOrder(id: string) {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    return o && this.typeOf(o) === 'tip' && o.tip ? this.tipFacts(o) : null;
  }

  private tipFacts(o: OrderRecord) {
    return {
      id: o.id,
      userId: o.userId,
      status: o.status,
      amountKobo: o.priceKobo,
      feeKobo: o.feeKobo,
      netKobo: o.sellerNetKobo,
      paidAt: o.paidAt,
      ...o.tip!,
    };
  }

  /** R1 admin (ledger): the order's type, what was bought and a bundle's items. */
  async adminOrderRef(id: string) {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    if (!o) return null;
    const type = this.typeOf(o);
    return {
      id: o.id,
      type,
      title:
        type === 'tip'
          ? `Tip to ${o.tip?.storeName ?? ''}`
          : (o.bundle?.title ?? o.item?.title ?? (o.campaign || o.ticket ? this.titleOf(o) : '')),
      storeName: o.tip?.storeName ?? o.ticket?.organiserName ?? o.item?.store.name ?? '',
      bundle: o.bundle
        ? {
            bundleId: o.bundle.bundleId,
            slug: o.bundle.slug,
            title: o.bundle.title,
            items: o.bundle.items.map((i) => ({ ...i })),
          }
        : null,
    };
  }

  /** Admin: hide a tip message everywhere (the tip and its money are untouched). */
  async hideTipMessage(id: string) {
    await this.ensureLoaded();
    const o = this.db.orders[id];
    if (!o?.tip) return;
    o.tip.message = null;
    await this.persist();
  }

  /** Tests: change a payment's provider truth directly (e.g. an event racing a redirect). */
  async setProviderStatus(paymentId: string, status: PaymentStatus) {
    await this.ensureLoaded();
    const p = this.db.payments[paymentId];
    if (p) p.providerStatus = status;
  }
}
