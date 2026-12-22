import {
  ACCEPT_REMINDER_MS,
  ACCEPT_WINDOW_MS,
  ADDRESSES_MAX,
  AUTO_CONFIRM_COURIER_DAYS,
  AUTO_CONFIRM_SELF_DAYS,
  CART_LINE_MAX_QUANTITY,
  DELIVERY_QUOTE_TTL_MS,
  PICKUP_CODE_ATTEMPTS,
  PROBLEM_WINDOW_DAYS,
  RETURN_ESCALATE_DAYS,
  RETURN_PHOTOS_MAX,
  RETURN_RESPOND_MS,
  RETURN_WINDOW_DAYS,
  type Address,
  type AddressInput,
  type Cart,
  type CartLine,
  type DeclineReason,
  type DeliveryMethod,
  type DeliveryOption,
  type DeliveryQuote,
  type DeliveryQuoteSet,
  type Fulfilment,
  type NotificationEvent,
  type NotificationTarget,
  type Order,
  type OrderStatus,
  type PhysicalOrderInfo,
  type PhysicalOrderLine,
  type PhysicalProblem,
  type PhysicalProblemKind,
  type PhysicalStage,
  type ReturnInfo,
  type ReturnReason,
  type SellerOrder,
  type SellerOrderPage,
  type SellerOrderTab,
  type ShipmentEvent,
  type TimelineEvent,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockCampusServer } from '../campus/server';
import type { MockDisputeServer } from '../disputes/server';
import type { MockEarningsServer } from '../earnings/server';
import { findProductType } from '../fixtures';
import { coverVariants } from '../fixtures/image-variants';
import { mockLog as logger } from '../log';
import { platformFeeKobo } from '../orders/fees';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';
import { availability, DELIVERY_AREAS, variantLabel } from '../products/physical';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { CourierAdapter, hours, MockExpressCourier } from './courier';
import type { MockPhysicalServer } from './server';
import { kemiPhysicalRecords } from '../fixtures/kemi-records';

/**
 * Fake physical orders backend (R5 Part A, proposed; docs/decisions.md 2026-12-21).
 *
 * - One seller per cart. Prices, delivery fees and totals are worked out here only.
 * - Checkout holds stock for 15 minutes (the R4 reservations); payment goes through the F6
 *   orders mock (`/v1/orders/{id}/pay`), which calls `onPaid` once the payment is verified.
 * - The state machine (Part 5): pending → paid → accepted (packed) → dispatched → delivered →
 *   confirmed. Declined or not accepted in 24 h → refunded. Money is released in the F7
 *   earnings mock only at `confirmed` (buyer or automatic).
 * - The clock is the earnings mock's, so Dev "Advance time" moves the accept window and
 *   auto-confirm too.
 * - Part B (docs/decisions.md 2026-12-21, R5 Part B): courier quotes, booking and tracking
 *   through `CourierAdapter`; returns (requested → approved/declined → received → refunded, or
 *   Nexa decides); "report a problem" (pauses auto-confirm, Nexa decides); WhatsApp order
 *   updates (opt-in, template log) and the store's OTP-verified number; the admin views.
 */

const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const err = (
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): MockResult<never> => ({
  status,
  body: { code, message, ...(details ? { details } : {}) },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
const notFound = () => err(404, 'NOT_FOUND', 'We couldn’t find that order.');
const off = () =>
  err(
    403,
    'PHYSICAL_ORDERS_UNAVAILABLE',
    'You can’t order physical items in the app yet. Message the seller to buy it.',
  );

/** Manual grouping: the mock also runs inside the app (Hermes), where locales vary. */
const naira = (kobo: number) => {
  const whole = Math.floor(kobo / 100);
  const rest = kobo % 100;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `₦${grouped}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
};

/** "24 Dec" in Lagos time (WAT = UTC+1). */
const dayWords = (ms: number) => {
  const d = new Date(ms + 3_600_000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

/** Nigerian mobile numbers to E.164 (the same rule as the app's `lib/phone.ts`). */
export function nigerianE164(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const compact = input.replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  let rest = compact.replace(/^\+/, '');
  if (rest.startsWith('234')) rest = rest.slice(3);
  if (rest.startsWith('0')) rest = rest.slice(1);
  return /^[789][01]\d{8}$/.test(rest) ? `+234${rest}` : null;
}

// ── Records ──────────────────────────────────────────────────────────────────

type CartLineRecord = { id: string; productId: string; variantId: string | null; quantity: number };

type CartRecord = {
  userId: string;
  version: number;
  storeSlug: string | null;
  lines: CartLineRecord[];
  /** Words for lines the server changed since the buyer last looked (line id → words). */
  warnings: Record<string, string>;
  /** R6: the attribution the app sent with the last add (used if checkout sends none). */
  attribution?: unknown;
};

type AddressRecord = Omit<Address, 'summary' | 'stateName'> & { userId: string; createdAt: string };

type QuoteRecord = {
  id: string;
  userId: string;
  cartVersion: number;
  addressId: string | null;
  method: DeliveryMethod;
  label: string;
  feeKobo: number | null;
  etaLabel: string | null;
  /** R6: the last day of the quoted ETA (days after payment), for the on-time rate. */
  etaDaysMax?: number | null;
  /** Days for self-delivery ETA, kept for the order. */
  pickup: { location: string; hours: string } | null;
  expiresAt: number;
  available: boolean;
  unavailableCode: string | null;
  unavailableReason: string | null;
  /** Part B: courier quotes only. */
  courier?: { name: string; service: string } | null;
  /** Part B: a seller's re-quote at dispatch is tied to the order. */
  orderId?: string | null;
  /** R7: campus pickup (one approved point) or hostel delivery (the seller's hostels). */
  campus?: CampusQuote | null;
};

type CampusQuote = {
  kind: 'campus_pickup' | 'hostel_delivery';
  pointId: string | null;
  hostels: string[];
};

export type ReturnRecord = {
  id: string;
  status: ReturnInfo['status'];
  reason: ReturnReason;
  note: string | null;
  photoIds: string[];
  instructions: string | null;
  declineReason: string | null;
  refundKobo: number | null;
  createdAt: number;
  /** The seller answers by then, or it goes to Nexa (auto_escalated). */
  respondBy: number;
  declinedAt: number | null;
};

export type ProblemRecord = {
  kind: PhysicalProblemKind;
  note: string | null;
  status: PhysicalProblem['status'];
  createdAt: number;
};

type WhatsappRecord = {
  id: string;
  template: 'order_confirmation' | 'payment_receipt' | 'dispatch';
  to: string;
  orderId: string;
  sentAt: number;
  deliveredAt: number | null;
  status: 'sent' | 'delivered' | 'failed';
  error: string | null;
};

type StoreWhatsappRecord = {
  phone: string | null;
  pendingPhone: string | null;
  verified: boolean;
  challengeId: string | null;
  tries: number;
};

export type PhysicalState =
  | 'pending'
  | 'paid'
  | 'accepted'
  | 'dispatched'
  | 'delivered'
  | 'confirmed'
  | 'returned'
  | 'refunded';

export type OrderRecordR5 = {
  orderId: string;
  number: string;
  userId: string;
  storeSlug: string;
  storeName: string;
  lines: PhysicalOrderLine[];
  subtotalKobo: number;
  deliveryFeeKobo: number | null;
  totalKobo: number;
  delivery: { method: DeliveryMethod; label: string; etaLabel: string | null };
  /** The buyer's copy (null for pickup). */
  address: Address | null;
  pickup: { location: string; hours: string } | null;
  holds: { ref: string; productId: string; itemId: string; quantity: number }[];
  holdExpiresAt: number;
  holdReleased: boolean;
  state: PhysicalState;
  paidAt: number | null;
  acceptBy: number | null;
  reminderSent: boolean;
  acceptedAt: number | null;
  packedAt: number | null;
  dispatchedAt: number | null;
  deliveredAt: number | null;
  confirmedAt: number | null;
  autoConfirmAt: number | null;
  dispatchMethod: 'self' | 'pickup' | 'courier' | null;
  rider: { name: string; phone: string } | null;
  pickupCode: string | null;
  pickupTries: number;
  shipment: ShipmentEvent[];
  timeline: TimelineEvent[];
  release: 'not_paid' | 'held' | 'released' | 'refunded' | 'reversed';
  /** Who caused a refund (R5-5: the delivery fee is refunded when the seller is at fault). */
  refundedBecause:
    'declined' | 'accept_window' | 'sold_out' | 'returned' | 'nexa' | 'returned_to_sender' | null;
  whatsappUpdates: boolean;
  createdAt: number;
  // Part B (optional: orders saved before Part B lack them).
  /** The service the buyer paid for (courier orders). */
  courierService?: string | null;
  courier?: {
    providerKey: string;
    name: string;
    service: string;
    label: string;
    trackingNumber: string;
    bookedAt: number;
    /** Tracking steps already applied. */
    step: number;
  } | null;
  /** A booking failed: the seller may deliver it with their own rider. */
  courierFailed?: boolean;
  returnRec?: ReturnRecord | null;
  /** Where the order was when the return opened (delivered or confirmed). */
  stateBeforeReturn?: 'delivered' | 'confirmed' | null;
  problem?: ProblemRecord | null;
  /**
   * R7: campus orders. The hostel and room are seen only by the buyer and this order's seller
   * (masked for admins, never in notifications).
   */
  campus?: {
    kind: CampusQuote['kind'];
    pointId: string | null;
    hostelDelivery: { hostel: string; room: string } | null;
  } | null;
  // R6 (optional: orders saved before R6 lack them).
  /** The last day of the quoted ETA, in days after dispatch (null for pickup or no ETA). */
  etaDaysMax?: number | null;
  /** Who confirmed: the buyer, automatically, or Nexa (admin). */
  confirmedBy?: 'buyer' | 'auto' | 'admin' | null;
  /** Generated history: the buyer's first name (history buyers have no account). */
  buyerFirstName?: string | null;
};

/** R6: what analytics reads of a physical order (the server's record; read only, never changed). */
export type PhysicalOrderFact = Readonly<OrderRecordR5>;

type Db = {
  carts: Record<string, CartRecord>;
  addresses: Record<string, AddressRecord>;
  quotes: Record<string, QuoteRecord>;
  orders: Record<string, OrderRecordR5>;
  /** `${userId}:${key}` → the order and what was asked (Idempotency-Key). */
  keys: Record<string, { orderId: string; fingerprint: string }>;
  seq: number;
  numberSeq: number;
  /** Part B: the buyer's WhatsApp order updates setting (user id → setting). */
  orderUpdates: Record<string, { whatsapp: boolean; phone: string | null }>;
  /** Part B: the store's WhatsApp number (store slug → record). */
  storeWhatsapp: Record<string, StoreWhatsappRecord>;
  /** Part B: every template message the provider was asked to send (newest last). */
  whatsappLog: WhatsappRecord[];
  /** Dev: the WhatsApp provider is down (messages fail). */
  whatsappDown: boolean;
};

/** R6: Kemi's generated physical orders (fixtures/kemi.ts), by order id. */
const historyOrders = (now: number): Record<string, OrderRecordR5> =>
  Object.fromEntries(kemiPhysicalRecords(now).map((o) => [o.orderId, o]));

const freshDb = (now = Date.now()): Db => ({
  carts: {},
  addresses: {},
  quotes: {},
  orders: historyOrders(now),
  keys: {},
  seq: 1,
  numberSeq: 4820,
  orderUpdates: {},
  storeWhatsapp: {},
  whatsappLog: [],
  whatsappDown: false,
});

/** The mock's one-time code for the store's WhatsApp number (like the auth mock's 123456). */
const WHATSAPP_MOCK_CODE = '123456';
const WHATSAPP_CODE_TRIES = 5;

const RETURN_WORDS: Record<ReturnReason, string> = {
  wrong_item: 'Wrong item',
  damaged: 'Damaged',
  not_as_described: 'Not as described',
};

const PROBLEM_WORDS: Record<PhysicalProblemKind, string> = {
  not_received: 'Never arrived',
  damaged_late: 'Damaged (after the return window)',
  other: 'Something else',
};

const maskPhone = (e164: string) => `•••• ${e164.slice(-4)}`;

export type MockPhysicalOrderServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  physical: MockPhysicalServer;
  orders: MockOrderServer;
  earnings: MockEarningsServer;
  persistence: MockPersistence;
  /** Part B: return photos reuse F8's evidence uploads. */
  disputes?: MockDisputeServer;
  flagOn?: (flag: string) => boolean;
  /** Pickup codes (tests make them predictable). */
  random?: () => number;
};

type Notify = (e: {
  event: NotificationEvent;
  userId: string;
  target: NotificationTarget;
  productTitle?: string;
  buyerFirstName?: string | null;
  detail?: string;
}) => Promise<void>;

const SELLER_TABS: SellerOrderTab[] = [
  'to_accept',
  'to_pack',
  'to_dispatch',
  'in_transit',
  'delivered',
  'returns',
  'done',
];

const DECLINE_WORDS: Record<DeclineReason, string> = {
  out_of_stock: 'It’s out of stock.',
  cant_deliver: 'They can’t deliver to you.',
  price_error: 'There was a mistake in the price.',
  other: 'They couldn’t take this order.',
};

const TRACKING_WORDS = {
  picked_up: 'Picked up by the rider',
  in_transit: 'On the way',
  out_for_delivery: 'Out for delivery',
  failed_attempt: 'Delivery attempt failed',
} as const;

export class MockPhysicalOrderServer {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private notify: Notify = async () => {};
  private readonly random: () => number;
  /** Part B: the courier adapter (one mock provider). */
  readonly couriers = new CourierAdapter([new MockExpressCourier()]);

  constructor(private readonly options: MockPhysicalOrderServerOptions) {
    this.random = options.random ?? Math.random;
    this.db = freshDb(options.earnings.now());
    options.auth.onReset(() => this.reset());
    options.products.setWhatsappLookup((slug) => this.storeWhatsappOf(slug));
    options.orders.setPhysicalPolicy({
      stillPayable: (id) => this.stillPayable(id),
      onPaid: (id) => this.onPaid(id),
      info: (id) => this.buyerInfo(id),
      events: (id) => this.buyerEvents(id),
      visible: () => this.on(),
    });
  }

  private campus: MockCampusServer | null = null;

  /** R7: campus pickup points, hostel delivery and safety tips (`studentMarketplace`). */
  setCampus(campus: MockCampusServer) {
    this.campus = campus;
  }

  private campusOn() {
    return !!this.campus && this.campus.on();
  }

  setNotifier(notify: Notify) {
    this.notify = notify;
  }

  private on() {
    return this.options.flagOn?.('physicalOrders') ?? false;
  }

  /** The earnings mock's clock (Dev "Advance time" moves the accept window and auto-confirm). */
  now() {
    return this.options.earnings.now();
  }

  private iso(ms = this.now()) {
    return new Date(ms).toISOString();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.floor(this.random() * 1e6).toString(36)}`;
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (!json) return;
        const saved = JSON.parse(json) as Partial<Db>;
        // R6: history orders missing from older saved data come from the seed.
        this.db = {
          ...freshDb(this.options.earnings.now()),
          ...saved,
          orders: { ...historyOrders(this.options.earnings.now()), ...saved.orders },
        };
      })
      .catch(() => {
        this.db = freshDb(this.options.earnings.now());
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock physical orders could not be saved'));
  }

  async reset() {
    this.db = freshDb(this.now());
    this.couriers.reset();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private async user(authorization: string | undefined) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!this.on()) return { error: off() };
    await this.tick();
    return { user };
  }

  /** The address book also serves R12 reward claims, without the rest of physical orders. */
  private async addressUser(authorization: string | undefined) {
    if (this.on() || !this.options.flagOn?.('rewards')) return this.user(authorization);
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    return error ? { error } : { user };
  }

  /** R12: one of this person's own addresses, or null. */
  async addressOf(userId: string, addressId: string): Promise<Address | null> {
    await this.ensureLoaded();
    const a = this.db.addresses[addressId];
    return a?.userId === userId ? this.addressView(a) : null;
  }

  private async storeOf(slug: string) {
    const all = await this.options.stores.allStoreRecords();
    return all.find((s) => s.slug === slug) ?? null;
  }

  // ── Cart ──────────────────────────────────────────────────────────────────

  private cartOf(userId: string): CartRecord {
    return (this.db.carts[userId] ??= {
      userId,
      version: 1,
      storeSlug: null,
      lines: [],
      warnings: {},
    });
  }

  /** What one line can be bought for now: the product, the price and the stock left. */
  private async lineFacts(line: { productId: string; variantId: string | null }) {
    const product = await this.options.products.record(line.productId);
    if (!product?.physical || product.state !== 'live') {
      return null;
    }
    const phys = product.physical;
    const base = this.options.products.pricingOf(product).priceKobo;
    const variant = line.variantId ? phys.variants.find((v) => v.id === line.variantId) : null;
    if (line.variantId && !variant) return null;
    if (!line.variantId && phys.variants.length > 0) return null;
    const stock = variant ? variant.stock : phys.stock;
    const itemId = variant ? variant.id : product.id;
    const left = Math.max(0, stock - this.options.physical.reservedOfItem(itemId));
    return {
      product,
      unitKobo: variant?.priceKobo ?? base,
      left,
      label: variant ? variantLabel(phys.options, variant.options) : null,
      threshold: phys.lowStockThreshold,
      itemId,
    };
  }

  private async cartView(cart: CartRecord): Promise<Cart> {
    const lines: CartLine[] = [];
    let subtotal = 0;
    let problem: string | null = null;
    let count = 0;
    for (const l of cart.lines) {
      const facts = await this.lineFacts(l);
      if (!facts) {
        problem ??= 'Something in your cart isn’t on sale any more. Remove it to check out.';
        lines.push({
          id: l.id,
          productId: l.productId,
          variantId: l.variantId,
          storeSlug: cart.storeSlug ?? '',
          productSlug: '',
          title: 'No longer available',
          variantLabel: null,
          imageUrl: null,
          unitPrice: money(0),
          quantity: l.quantity,
          maxQuantity: 0,
          lineTotal: money(0),
          availability: { state: 'sold_out', left: null, label: 'Not available' },
          warning: 'This item isn’t on sale any more.',
        });
        continue;
      }
      const max = Math.min(CART_LINE_MAX_QUANTITY, facts.left);
      const soldOut = facts.left === 0;
      if (soldOut) problem ??= 'Something in your cart sold out. Remove it to check out.';
      const total = facts.unitKobo * l.quantity;
      if (!soldOut) subtotal += total;
      count += l.quantity;
      const p = facts.product;
      lines.push({
        id: l.id,
        productId: l.productId,
        variantId: l.variantId,
        storeSlug: p.storeSlug,
        productSlug: p.slug,
        title: p.title,
        variantLabel: facts.label,
        imageUrl: p.coverUrl ? (coverVariants(p.coverUrl)?.small ?? p.coverUrl) : null,
        unitPrice: money(facts.unitKobo),
        quantity: l.quantity,
        maxQuantity: max,
        lineTotal: money(total),
        availability: availability(facts.left, facts.threshold),
        warning: soldOut ? 'This sold out. Remove it to check out.' : (cart.warnings[l.id] ?? null),
      });
    }
    const store = cart.storeSlug ? await this.storeOf(cart.storeSlug) : null;
    return {
      version: cart.version,
      store: store ? { slug: store.slug, name: store.name, avatarUrl: store.avatarUrl } : null,
      lines,
      subtotal: lines.length ? money(subtotal) : null,
      itemCount: count,
      canCheckout: lines.length > 0 && problem === null,
      problem,
    };
  }

  /**
   * Stock may have fallen since the line was added: quantities above what is left come down
   * (with the server's words), so checkout never asks for more than exists.
   */
  private async settleCart(cart: CartRecord) {
    let changed = false;
    for (const l of cart.lines) {
      const facts = await this.lineFacts(l);
      if (!facts || facts.left === 0) continue;
      const max = Math.min(CART_LINE_MAX_QUANTITY, facts.left);
      if (l.quantity > max) {
        l.quantity = max;
        cart.warnings[l.id] = `Only ${max} left, so we changed your quantity to ${max}.`;
        changed = true;
      }
    }
    if (changed) cart.version++;
    return changed;
  }

  /** GET /v1/cart */
  async getCart(authorization: string | undefined) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const cart = this.cartOf(user.id);
    if (await this.settleCart(cart)) await this.persist();
    return ok(await this.cartView(cart));
  }

  /** DELETE /v1/cart */
  async clearCart(authorization: string | undefined) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const cart = this.cartOf(user.id);
    cart.lines = [];
    cart.storeSlug = null;
    cart.warnings = {};
    cart.version++;
    await this.persist();
    return ok(await this.cartView(cart));
  }

  /** POST /v1/cart/items */
  async addItem(authorization: string | undefined, body: Record<string, unknown>) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const productId = typeof body.productId === 'string' ? body.productId : '';
    const variantId = typeof body.variantId === 'string' ? body.variantId : null;
    const quantity = body.quantity;
    if (!Number.isInteger(quantity) || (quantity as number) < 1) {
      return err(400, 'VALIDATION_ERROR', 'Choose how many.');
    }
    const product = await this.options.products.record(productId);
    if (!product?.physical || product.state !== 'live') return notFound();
    if (product.physical.variants.length > 0 && !variantId) {
      return err(409, 'VARIANT_REQUIRED', 'Choose an option first.');
    }
    const store = await this.storeOf(product.storeSlug);
    if (store?.ownerId === user.id) {
      return err(409, 'OWN_PRODUCT', 'This is your own product.');
    }
    const cart = this.cartOf(user.id);
    if (cart.storeSlug && cart.storeSlug !== product.storeSlug && cart.lines.length > 0) {
      if (body.replace !== true) {
        const other = await this.storeOf(cart.storeSlug);
        return err(
          409,
          'CART_DIFFERENT_SELLER',
          `Your cart has items from ${other?.name ?? 'another store'}. You can buy from one store at a time.`,
          { storeName: other?.name ?? cart.storeSlug },
        );
      }
      cart.lines = [];
      cart.warnings = {};
    }
    const facts = await this.lineFacts({ productId, variantId });
    if (!facts) return err(400, 'VALIDATION_ERROR', 'Choose an option first.');
    const existing = cart.lines.find((l) => l.productId === productId && l.variantId === variantId);
    const wanted = (existing?.quantity ?? 0) + (quantity as number);
    const max = Math.min(CART_LINE_MAX_QUANTITY, facts.left);
    if (max === 0) return err(409, 'OUT_OF_STOCK', 'This just sold out.');
    if (wanted > max) {
      return err(
        409,
        'OUT_OF_STOCK',
        max === CART_LINE_MAX_QUANTITY
          ? `You can buy up to ${max} at a time.`
          : `Only ${max} left${existing ? `, and ${existing.quantity} ${existing.quantity === 1 ? 'is' : 'are'} in your cart` : ''}.`,
      );
    }
    if (existing) existing.quantity = wanted;
    else cart.lines.push({ id: this.id('cl'), productId, variantId, quantity: wanted });
    cart.storeSlug = product.storeSlug;
    if (body.attribution && typeof body.attribution === 'object') {
      cart.attribution = body.attribution;
    }
    cart.version++;
    await this.persist();
    return ok(await this.cartView(cart));
  }

  /** PATCH /v1/cart/items/{lineId} */
  async updateItem(
    authorization: string | undefined,
    lineId: string,
    body: Record<string, unknown>,
  ) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const cart = this.cartOf(user.id);
    const line = cart.lines.find((l) => l.id === lineId);
    if (!line) return err(404, 'NOT_FOUND', 'That item isn’t in your cart.');
    const next = {
      productId: line.productId,
      variantId: body.variantId === undefined ? line.variantId : (body.variantId as string | null),
      quantity: body.quantity === undefined ? line.quantity : body.quantity,
    };
    if (!Number.isInteger(next.quantity) || (next.quantity as number) < 1) {
      return err(400, 'VALIDATION_ERROR', 'Choose how many.');
    }
    const facts = await this.lineFacts(next);
    if (!facts) return err(400, 'VALIDATION_ERROR', 'Choose an option.');
    const max = Math.min(CART_LINE_MAX_QUANTITY, facts.left);
    if ((next.quantity as number) > max) {
      return err(409, 'OUT_OF_STOCK', max === 0 ? 'This sold out.' : `Only ${max} left.`);
    }
    line.variantId = next.variantId;
    line.quantity = next.quantity as number;
    delete cart.warnings[line.id];
    cart.version++;
    await this.persist();
    return ok(await this.cartView(cart));
  }

  /** DELETE /v1/cart/items/{lineId} */
  async removeItem(authorization: string | undefined, lineId: string) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const cart = this.cartOf(user.id);
    cart.lines = cart.lines.filter((l) => l.id !== lineId);
    delete cart.warnings[lineId];
    if (cart.lines.length === 0) cart.storeSlug = null;
    cart.version++;
    await this.persist();
    return ok(await this.cartView(cart));
  }

  // ── Addresses ─────────────────────────────────────────────────────────────

  private addressView(a: AddressRecord): Address {
    const area = DELIVERY_AREAS.find((x) => x.slug === a.state);
    const stateName = area?.name ?? a.state;
    return {
      id: a.id,
      name: a.name,
      phone: a.phone,
      street: a.street,
      state: a.state,
      stateName,
      lga: a.lga,
      landmark: a.landmark,
      notes: a.notes,
      isDefault: a.isDefault,
      summary: `${a.street}, ${a.lga}, ${stateName}`,
    };
  }

  private addressesOf(userId: string) {
    return Object.values(this.db.addresses)
      .filter((a) => a.userId === userId)
      .sort((a, b) =>
        a.isDefault === b.isDefault ? b.createdAt.localeCompare(a.createdAt) : a.isDefault ? -1 : 1,
      );
  }

  /** The server's checks for an address form; null = fine. */
  private addressProblem(body: Partial<AddressInput>) {
    const fields: Record<string, string> = {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 60) fields.name = 'Enter the name of who will receive it.';
    if (!nigerianE164(body.phone)) fields.phone = 'Enter a Nigerian mobile number.';
    const street = typeof body.street === 'string' ? body.street.trim() : '';
    if (street.length < 3 || street.length > 120) fields.street = 'Enter the street and number.';
    const area = DELIVERY_AREAS.find((a) => a.slug === body.state);
    if (!area) fields.state = 'Choose a state.';
    const lga = typeof body.lga === 'string' ? body.lga.trim() : '';
    if (!lga) fields.lga = 'Choose the area.';
    else if (area?.lgas && !area.lgas.includes(lga)) fields.lga = 'Choose an area from the list.';
    if (typeof body.landmark === 'string' && body.landmark.length > 80) {
      fields.landmark = 'Keep the landmark under 80 characters.';
    }
    if (typeof body.notes === 'string' && body.notes.length > 140) {
      fields.notes = 'Keep the notes under 140 characters.';
    }
    return Object.keys(fields).length
      ? err(400, 'VALIDATION_ERROR', 'Check the highlighted fields.', { fields })
      : null;
  }

  /** GET /v1/me/addresses */
  async listAddresses(authorization: string | undefined) {
    const { user, error } = await this.addressUser(authorization);
    if (error) return error;
    return ok({
      data: this.addressesOf(user.id).map((a) => this.addressView(a)),
      nextCursor: null,
    });
  }

  /** POST /v1/me/addresses */
  async createAddress(authorization: string | undefined, body: Partial<AddressInput>) {
    const { user, error } = await this.addressUser(authorization);
    if (error) return error;
    const problem = this.addressProblem(body);
    if (problem) return problem;
    const mine = this.addressesOf(user.id);
    if (mine.length >= ADDRESSES_MAX) {
      return err(400, 'VALIDATION_ERROR', `You can save up to ${ADDRESSES_MAX} addresses.`);
    }
    const isDefault = body.isDefault === true || mine.length === 0;
    if (isDefault) mine.forEach((a) => (a.isDefault = false));
    const record: AddressRecord = {
      id: this.id('adr'),
      userId: user.id,
      name: body.name!.trim(),
      phone: nigerianE164(body.phone)!,
      street: body.street!.trim(),
      state: body.state!,
      lga: body.lga!.trim(),
      landmark: body.landmark?.trim() || null,
      notes: body.notes?.trim() || null,
      isDefault,
      createdAt: this.iso(),
    };
    this.db.addresses[record.id] = record;
    await this.persist();
    return ok(this.addressView(record), 201);
  }

  /** PATCH /v1/me/addresses/{id} */
  async updateAddress(authorization: string | undefined, id: string, body: Partial<AddressInput>) {
    const { user, error } = await this.addressUser(authorization);
    if (error) return error;
    const a = this.db.addresses[id];
    if (!a || a.userId !== user.id) return err(404, 'NOT_FOUND', 'We couldn’t find that address.');
    const merged = { ...this.addressView(a), ...body };
    const problem = this.addressProblem(merged);
    if (problem) return problem;
    if (merged.isDefault) this.addressesOf(user.id).forEach((x) => (x.isDefault = false));
    Object.assign(a, {
      name: merged.name.trim(),
      phone: nigerianE164(merged.phone)!,
      street: merged.street.trim(),
      state: merged.state,
      lga: merged.lga.trim(),
      landmark: merged.landmark?.trim() || null,
      notes: merged.notes?.trim() || null,
      isDefault: merged.isDefault || a.isDefault,
    });
    await this.persist();
    return ok(this.addressView(a));
  }

  /** DELETE /v1/me/addresses/{id} */
  async deleteAddress(authorization: string | undefined, id: string) {
    const { user, error } = await this.addressUser(authorization);
    if (error) return error;
    const a = this.db.addresses[id];
    if (!a || a.userId !== user.id) return err(404, 'NOT_FOUND', 'We couldn’t find that address.');
    delete this.db.addresses[id];
    if (a.isDefault) {
      const next = this.addressesOf(user.id)[0];
      if (next) next.isDefault = true;
    }
    await this.persist();
    return { status: 204, body: null };
  }

  // ── Delivery quotes ───────────────────────────────────────────────────────

  /** The delivery options every product in the cart offers (by kind, the first product's). */
  private async cartDelivery(cart: CartRecord): Promise<DeliveryOption[]> {
    const first = cart.lines[0];
    if (!first) return [];
    const product = await this.options.products.record(first.productId);
    return product?.physical?.delivery.options ?? [];
  }

  private quoteView(q: QuoteRecord): DeliveryQuote {
    return {
      id: q.id,
      method: q.method,
      label: q.label,
      fee: q.feeKobo === null ? null : money(q.feeKobo),
      etaLabel: q.etaLabel,
      courier: q.courier ? { ...q.courier } : null,
      pickup: q.pickup,
      expiresAt: this.iso(q.expiresAt),
      available: q.available,
      unavailableCode: q.unavailableCode,
      unavailableReason: q.unavailableReason,
      ...(q.campus && this.campus
        ? {
            campus: {
              kind: q.campus.kind,
              pickupPoint: this.pointView(q.campus.pointId),
              hostels: [...q.campus.hostels],
              safetyTips: this.campus.safetyTips(),
            },
          }
        : {}),
    };
  }

  private pointView(id: string | null) {
    const point = id && this.campus ? this.campus.pickupPoint(id) : null;
    return point ? this.campus!.pointView(point) : null;
  }

  /** R7: one pickup quote per approved point, and hostel delivery (no address needed). */
  private campusQuotes(
    o: DeliveryOption,
    base: Pick<QuoteRecord, 'userId' | 'cartVersion' | 'addressId' | 'expiresAt'>,
  ): QuoteRecord[] {
    const campus = this.campus!;
    const none = { available: true, unavailableCode: null, unavailableReason: null };
    if (o.kind === 'campus_pickup') {
      return (o.pickupPointIds ?? []).flatMap((id) => {
        const point = campus.pickupPoint(id);
        if (!point || point.status !== 'approved') return [];
        const short = campus.campus(point.campusId)?.shortName ?? '';
        return [
          {
            ...base,
            ...none,
            id: this.id('dq'),
            method: 'pickup' as const,
            label: `Pickup at ${point.name}${short ? `, ${short}` : ''}`,
            feeKobo: null,
            etaLabel: 'Ready when the seller says',
            pickup: {
              location: `${point.name}${short ? `, ${short}` : ''}`,
              hours: point.hours ?? 'Arrange a time with the seller.',
            },
            campus: { kind: 'campus_pickup' as const, pointId: point.id, hostels: [] },
          },
        ];
      });
    }
    const h = o.hostels;
    if (!h || h.hostels.length === 0) return [];
    const short = campus.campus(h.campusId)?.shortName ?? 'your campus';
    return [
      {
        ...base,
        ...none,
        id: this.id('dq'),
        method: 'seller_delivery' as const,
        label: `Hostel delivery at ${short}`,
        feeKobo: o.fee?.amountKobo ?? null,
        etaLabel: o.etaDays
          ? o.etaDays.min === o.etaDays.max
            ? `${o.etaDays.min} day${o.etaDays.min === 1 ? '' : 's'}`
            : `${o.etaDays.min}–${o.etaDays.max} days`
          : null,
        pickup: null,
        campus: { kind: 'hostel_delivery' as const, pointId: null, hostels: [...h.hostels] },
      },
    ];
  }

  /** Fresh quotes for the cart and address (pickup always; delivery when an address is given). */
  private async makeQuotes(userId: string, cart: CartRecord, address: AddressRecord | null) {
    const options = await this.cartDelivery(cart);
    const store = cart.storeSlug ? await this.storeOf(cart.storeSlug) : null;
    const expiresAt = this.now() + DELIVERY_QUOTE_TTL_MS;
    const eta = (o: DeliveryOption) =>
      o.etaDays
        ? o.etaDays.min === o.etaDays.max
          ? `${o.etaDays.min} day${o.etaDays.min === 1 ? '' : 's'}`
          : `${o.etaDays.min}–${o.etaDays.max} days`
        : null;
    const areaName = (slug: string) => DELIVERY_AREAS.find((a) => a.slug === slug)?.name ?? slug;
    const quotes: QuoteRecord[] = [];
    const base = { userId, cartVersion: cart.version, addressId: address?.id ?? null, expiresAt };
    for (const o of options) {
      if (o.kind === 'campus_pickup' || o.kind === 'hostel_delivery') {
        if (this.campusOn()) quotes.push(...this.campusQuotes(o, base));
        continue;
      }
      if (o.kind === 'pickup') {
        quotes.push({
          ...base,
          id: this.id('dq'),
          method: 'pickup',
          label: `Pickup in ${o.areas.map(areaName).join(', ') || 'person'}`,
          feeKobo: null,
          etaLabel: 'Ready when the seller says',
          pickup: {
            location: `${store?.name ?? 'The seller'}, ${o.areas.map(areaName).join(', ')}`,
            hours: o.note ?? 'Arrange a time with the seller.',
          },
          available: true,
          unavailableCode: null,
          unavailableReason: null,
        });
        continue;
      }
      if (!address) continue;
      const serves = o.kind === 'nationwide' || o.areas.includes(address.state);
      quotes.push({
        ...base,
        id: this.id('dq'),
        method: 'seller_delivery',
        label:
          o.kind === 'nationwide'
            ? 'Seller delivery anywhere in Nigeria'
            : `Seller delivery in ${o.areas.map(areaName).join(', ')}`,
        feeKobo: o.fee?.amountKobo ?? null,
        etaLabel: eta(o),
        etaDaysMax: o.etaDays?.max ?? null,
        pickup: null,
        available: serves,
        unavailableCode: serves ? null : 'ADDRESS_NOT_SERVICEABLE',
        unavailableReason: serves
          ? null
          : `The seller doesn’t deliver to ${areaName(address.state)}. Choose pickup or another address.`,
      });
    }
    // Part B: courier quotes from the adapter for any delivery address (courierDelivery).
    if (address && this.options.flagOn?.('courierDelivery')) {
      quotes.push(
        ...this.courierQuotes(options, address.state).map((c) => ({
          ...base,
          ...c,
        })),
      );
    }
    // Local delivery is cheaper than nationwide where both serve the address: offer the
    // cheapest working option of each method first (the server's order).
    quotes.sort((a, b) =>
      a.available === b.available ? (a.feeKobo ?? 0) - (b.feeKobo ?? 0) : a.available ? -1 : 1,
    );
    for (const q of quotes) this.db.quotes[q.id] = q;
    return quotes;
  }

  /** The store's state for courier prices: its pickup area, else Lagos (mock). */
  private fromState(options: DeliveryOption[]) {
    return options.find((o) => o.kind === 'pickup')?.areas[0] ?? 'lagos';
  }

  /** Courier services as quote fields (no ids or times); empty when the provider is down. */
  private courierQuotes(options: DeliveryOption[], toState: string) {
    const provider = this.couriers.active;
    try {
      return provider.quote({ fromState: this.fromState(options), toState }).map((c) => ({
        id: this.id('dq'),
        method: 'courier' as const,
        label: c.label,
        feeKobo: c.feeKobo,
        etaLabel: c.etaLabel,
        etaDaysMax: c.etaDaysMax,
        pickup: null,
        available: true,
        unavailableCode: null,
        unavailableReason: null,
        courier: { name: provider.name, service: c.service },
      }));
    } catch (e) {
      this.couriers.record(provider, 'quote', e, this.now());
      return [];
    }
  }

  /** POST /v1/cart/delivery-quotes */
  async quote(authorization: string | undefined, body: Record<string, unknown>) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const cart = this.cartOf(user.id);
    if (cart.lines.length === 0) {
      return err(409, 'STOCK_CHANGED', 'Your cart is empty.');
    }
    const addressId = typeof body.addressId === 'string' ? body.addressId : null;
    const address = addressId ? this.db.addresses[addressId] : null;
    if (addressId && (!address || address.userId !== user.id)) {
      return err(404, 'NOT_FOUND', 'We couldn’t find that address.');
    }
    const quotes = await this.makeQuotes(user.id, cart, address ?? null);
    await this.persist();
    const set: DeliveryQuoteSet = {
      data: quotes.map((q) => this.quoteView(q)),
      nextCursor: null,
      cartVersion: cart.version,
      address: address ? this.addressView(address) : null,
    };
    return ok(set);
  }

  // ── Checkout ──────────────────────────────────────────────────────────────

  private inflight = new Map<string, Promise<MockResult<Order>>>();

  /** POST /v1/checkout/physical */
  async checkout(
    authorization: string | undefined,
    body: Record<string, unknown>,
    key: string | undefined,
    flags: { checkoutDisabled?: boolean } = {},
    fixedId?: string,
  ): Promise<MockResult<Order>> {
    const slot = `${authorization ?? ''}:${key ?? ''}`;
    const running = this.inflight.get(slot);
    if (running) {
      await running;
      return this.checkoutOnce(authorization, body, key, flags, fixedId);
    }
    const attempt = this.checkoutOnce(authorization, body, key, flags, fixedId);
    this.inflight.set(slot, attempt);
    try {
      return await attempt;
    } finally {
      this.inflight.delete(slot);
    }
  }

  private async checkoutOnce(
    authorization: string | undefined,
    body: Record<string, unknown>,
    key: string | undefined,
    flags: { checkoutDisabled?: boolean },
    fixedId?: string,
  ): Promise<MockResult<Order>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (flags.checkoutDisabled) {
      return err(
        503,
        'CHECKOUT_DISABLED',
        'Payments are paused for a short while. Nothing was charged. Please try again soon.',
      );
    }
    if (!key || key.length < 16 || key.length > 64) {
      return err(400, 'VALIDATION_ERROR', 'Send an Idempotency-Key (16–64 characters).');
    }
    const fingerprint = JSON.stringify([
      body.cartVersion,
      body.quoteId,
      body.addressId ?? null,
      ...(body.hostelDelivery ? [body.hostelDelivery] : []),
    ]);
    // The same key again: the same order (the real server uses a unique constraint).
    const again = this.db.keys[`${user.id}:${key}`];
    if (again) {
      if (again.fingerprint !== fingerprint) {
        return err(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for a different checkout.');
      }
      return ok((await this.options.orders.orderView(again.orderId))!);
    }
    const cart = this.cartOf(user.id);
    if (await this.settleCart(cart)) await this.persist();
    const view = await this.cartView(cart);
    if (!view.canCheckout || !cart.storeSlug) {
      return err(409, 'OUT_OF_STOCK', view.problem ?? 'Your cart is empty.');
    }
    if (body.cartVersion !== cart.version) {
      return err(409, 'STOCK_CHANGED', 'Your cart changed. Check it and try again.');
    }
    const quote = typeof body.quoteId === 'string' ? this.db.quotes[body.quoteId] : undefined;
    if (!quote || quote.userId !== user.id) {
      return err(400, 'VALIDATION_ERROR', 'Choose how you want to get it.');
    }
    const addressId = typeof body.addressId === 'string' ? body.addressId : null;
    const address = addressId ? this.db.addresses[addressId] : undefined;
    // R7: hostel delivery needs the hostel and room instead of an address.
    const hostelQuote = quote.campus?.kind === 'hostel_delivery';
    const needsAddress = quote.method !== 'pickup' && !hostelQuote;
    if (needsAddress && (!address || address.userId !== user.id)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a delivery address.');
    }
    let hostelDelivery: { hostel: string; room: string } | null = null;
    if (hostelQuote) {
      const raw = (body.hostelDelivery ?? null) as { hostel?: unknown; room?: unknown } | null;
      const hostel = typeof raw?.hostel === 'string' ? raw.hostel.trim() : '';
      const room = typeof raw?.room === 'string' ? raw.room.trim() : '';
      if (!hostel || !room || room.length > 20 || !quote.campus!.hostels.includes(hostel)) {
        return err(
          400,
          'HOSTEL_REQUIRED',
          !hostel || !quote.campus!.hostels.includes(hostel)
            ? 'Choose your hostel from the seller’s list.'
            : 'Add your room number (up to 20 characters).',
        );
      }
      hostelDelivery = { hostel, room };
    }
    if (quote.expiresAt <= this.now() || quote.cartVersion !== cart.version) {
      const fresh = await this.makeQuotes(user.id, cart, needsAddress ? address! : null);
      await this.persist();
      return err(409, 'QUOTE_EXPIRED', 'Delivery prices were updated. Check the new price.', {
        quotes: fresh.map((q) => this.quoteView(q)),
      });
    }
    if (!quote.available) {
      return err(
        409,
        quote.unavailableCode ?? 'DELIVERY_OPTION_UNAVAILABLE',
        quote.unavailableReason ?? 'That delivery option isn’t available.',
      );
    }
    if (needsAddress && quote.addressId !== addressId) {
      return err(409, 'DELIVERY_OPTION_UNAVAILABLE', 'Get delivery prices for this address first.');
    }

    // Hold every line for 15 minutes; all or nothing.
    const holds: OrderRecordR5['holds'] = [];
    let holdExpiresAt = this.now();
    for (const l of cart.lines) {
      const res = await this.options.physical.reserve(l.productId, l.variantId, l.quantity);
      if (res.status !== 200) {
        for (const h of holds) await this.options.physical.release(h.ref);
        return res as MockResult<never>;
      }
      const body = res.body as { ref: string; itemId: string; expiresAt: string };
      holds.push({
        ref: body.ref,
        productId: l.productId,
        itemId: body.itemId,
        quantity: l.quantity,
      });
      holdExpiresAt = Date.parse(body.expiresAt);
    }

    const store = (await this.storeOf(cart.storeSlug))!;
    const lines: PhysicalOrderLine[] = view.lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId,
      title: l.title,
      variantLabel: l.variantLabel,
      imageUrl: l.imageUrl,
      unitPrice: l.unitPrice,
      quantity: l.quantity,
      lineTotal: l.lineTotal,
      storeSlug: l.storeSlug,
      productSlug: l.productSlug,
    }));
    const subtotalKobo = view.subtotal!.amountKobo;
    const totalKobo = subtotalKobo + (quote.feeKobo ?? 0);
    const firstProduct = (await this.options.products.record(lines[0]!.productId))!;
    const more = lines.length > 1 ? ` and ${lines.length - 1} more` : '';
    const created = await this.options.orders.createPhysicalOrder({
      id: fixedId,
      userId: user.id,
      storeSlug: store.slug,
      item: {
        productId: firstProduct.id,
        slug: firstProduct.slug,
        title: `${firstProduct.title}${more}`,
        typeName: findProductType(firstProduct.typeCode)?.name ?? 'Physical item',
        imageUrl: firstProduct.coverUrl,
        contentMode: firstProduct.contentMode,
        store: { slug: store.slug, name: store.name },
      },
      priceKobo: totalKobo,
      // The one fee rule, on the items only: the delivery fee goes to whoever delivers. A
      // courier's fee is collected by Nexa and paid to the courier, so it stays out of the
      // seller's net (Part B; shown inside the fee line for now, an open money question).
      feeKobo:
        platformFeeKobo(subtotalKobo) + (quote.method === 'courier' ? (quote.feeKobo ?? 0) : 0),
      key,
      fingerprint,
      // R6: the app's attribution (checkout's, else the cart's); the orders mock decides.
      attribution: body.attribution ?? this.cartOf(user.id).attribution ?? null,
    });
    if ('conflict' in created) {
      for (const h of holds) await this.options.physical.release(h.ref);
      return err(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for a different checkout.');
    }
    const orderId = created.order.id;
    this.db.keys[`${user.id}:${key}`] = { orderId, fingerprint };
    // Part B: WhatsApp updates only when the buyer ticked the box (R5-7: off by default). The
    // choice (and number) is kept for next time.
    const wa = (body.whatsappUpdates ?? null) as { whatsapp?: unknown; phone?: unknown } | null;
    const waPhone =
      wa?.phone === undefined || wa.phone === null
        ? (this.db.orderUpdates[user.id]?.phone ?? user.phone ?? null)
        : nigerianE164(wa.phone);
    const whatsappUpdates = this.whatsappOn() && wa?.whatsapp === true && waPhone !== null;
    if (this.whatsappOn() && typeof wa?.whatsapp === 'boolean') {
      this.db.orderUpdates[user.id] = { whatsapp: whatsappUpdates, phone: waPhone };
    }
    this.db.orders[orderId] = {
      orderId,
      number: `NXH-P-${++this.db.numberSeq}`,
      userId: user.id,
      storeSlug: store.slug,
      storeName: store.name,
      lines,
      subtotalKobo,
      deliveryFeeKobo: quote.feeKobo,
      totalKobo,
      delivery: { method: quote.method, label: quote.label, etaLabel: quote.etaLabel },
      etaDaysMax: quote.method === 'pickup' ? null : (quote.etaDaysMax ?? null),
      address: !needsAddress || !address ? null : this.addressView(address),
      pickup: quote.pickup,
      holds,
      holdExpiresAt,
      holdReleased: false,
      state: 'pending',
      paidAt: null,
      acceptBy: null,
      reminderSent: false,
      acceptedAt: null,
      packedAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      confirmedAt: null,
      autoConfirmAt: null,
      dispatchMethod: null,
      rider: null,
      pickupCode: null,
      pickupTries: 0,
      shipment: [],
      timeline: [],
      release: 'not_paid',
      refundedBecause: null,
      whatsappUpdates,
      createdAt: this.now(),
      courierService: quote.courier?.service ?? null,
      courier: null,
      courierFailed: false,
      returnRec: null,
      stateBeforeReturn: null,
      problem: null,
      campus: quote.campus
        ? { kind: quote.campus.kind, pointId: quote.campus.pointId, hostelDelivery }
        : null,
    };
    await this.persist();
    return ok((await this.options.orders.orderView(orderId))!, 201);
  }

  // ── Hooks from the orders mock (F6) ───────────────────────────────────────

  private async stillPayable(orderId: string): Promise<MockResult<never> | null> {
    await this.ensureLoaded();
    await this.tick();
    const o = this.db.orders[orderId];
    if (!o) return err(410, 'PRODUCT_UNAVAILABLE', 'This order can’t be paid.');
    if (o.holdReleased || o.holdExpiresAt <= this.now()) {
      return err(
        409,
        'RESERVATION_EXPIRED',
        'We held your items for 15 minutes and the time ran out. Check your cart to try again.',
      );
    }
    return null;
  }

  /** The payment was verified (and the held sale recorded in F7): take the stock, start the clock. */
  private async onPaid(orderId: string) {
    await this.ensureLoaded();
    const o = this.db.orders[orderId];
    if (!o || o.state !== 'pending') return;
    o.paidAt = this.now();
    o.state = 'paid';
    o.release = 'held';
    // Commit each hold; a payment that arrived after the hold ended tries to take the stock
    // again, and is refunded in full if it sold out meanwhile.
    let soldOut = false;
    for (const h of o.holds) {
      let res = await this.options.physical.commit(h.ref);
      if (res.status !== 200) {
        const variantId = h.itemId === h.productId ? null : h.itemId;
        const again = await this.options.physical.reserve(h.productId, variantId, h.quantity);
        if (again.status === 200) {
          h.ref = (again.body as { ref: string }).ref;
          res = await this.options.physical.commit(h.ref);
        }
      }
      if (res.status !== 200) soldOut = true;
    }
    const cart = this.db.carts[o.userId];
    if (cart && cart.storeSlug === o.storeSlug) {
      cart.lines = [];
      cart.storeSlug = null;
      cart.warnings = {};
      cart.version++;
    }
    if (soldOut) {
      await this.refund(o, 'sold_out', 'system');
      return;
    }
    o.acceptBy = o.paidAt + ACCEPT_WINDOW_MS;
    await this.options.orders.setPhysicalStatus(o.orderId, 'paid');
    await this.persist();
    const store = await this.storeOf(o.storeSlug);
    const buyer = await this.options.auth.findUserById(o.userId);
    if (store) {
      await this.notify({
        event: 'physical_order_new',
        userId: store.ownerId,
        target: { type: 'physical_sale', id: o.orderId },
        productTitle: this.titleOf(o),
        buyerFirstName: buyer?.displayName?.split(' ')[0] ?? null,
      });
    }
    await this.sendWhatsapp(o, 'order_confirmation');
    await this.sendWhatsapp(o, 'payment_receipt');
  }

  // ── The clock ─────────────────────────────────────────────────────────────

  /**
   * Applies what the clock says should have happened: holds that ended, the accept reminder
   * and window, and auto-confirm. The real server runs these as scheduled jobs.
   */
  async tick() {
    await this.ensureLoaded();
    const now = this.now();
    let changed = false;
    for (const o of Object.values(this.db.orders)) {
      if (o.state === 'pending' && !o.holdReleased && o.holdExpiresAt <= now) {
        o.holdReleased = true;
        for (const h of o.holds) await this.options.physical.release(h.ref);
        this.event(o, 'reservation_expired', 'system', null, o.holdExpiresAt);
        changed = true;
      }
      if (o.state === 'paid' && o.acceptBy !== null) {
        if (!o.reminderSent && now >= o.acceptBy - (ACCEPT_WINDOW_MS - ACCEPT_REMINDER_MS)) {
          o.reminderSent = true;
          changed = true;
          const store = await this.storeOf(o.storeSlug);
          const buyer = await this.options.auth.findUserById(o.userId);
          if (store && now < o.acceptBy) {
            await this.notify({
              event: 'physical_accept_reminder',
              userId: store.ownerId,
              target: { type: 'physical_sale', id: o.orderId },
              productTitle: this.titleOf(o),
              buyerFirstName: buyer?.displayName?.split(' ')[0] ?? null,
            });
          }
        }
        if (now >= o.acceptBy) {
          await this.refund(o, 'accept_window', 'system', o.acceptBy);
          changed = true;
        }
      }
      if (o.state === 'delivered' && o.autoConfirmAt !== null && now >= o.autoConfirmAt) {
        await this.confirm(o, 'auto', o.autoConfirmAt);
        changed = true;
      }
      if (o.state === 'dispatched' && o.dispatchMethod === 'courier' && o.courier) {
        if (await this.applyTracking(o, now)) changed = true;
      }
      const r = o.returnRec;
      if (o.state === 'returned' && r) {
        if (r.status === 'requested' && now >= r.respondBy) {
          r.status = 'escalated';
          this.event(
            o,
            'auto_escalated',
            'system',
            'The seller didn’t answer in 48 hours.',
            r.respondBy,
          );
          await this.tellBuyer(
            o,
            `${o.storeName} didn’t answer your return in time, so Nexa will decide.`,
          );
          changed = true;
        }
        const closeAt = r.declinedAt === null ? null : r.declinedAt + RETURN_ESCALATE_DAYS * DAY;
        if (r.status === 'declined' && closeAt !== null && now >= closeAt) {
          r.status = 'closed';
          this.event(o, 'closed', 'system', 'The buyer didn’t ask Nexa to decide.', closeAt);
          await this.settleForSeller(o, 'auto', closeAt);
          changed = true;
        }
      }
    }
    if (changed) await this.persist();
  }

  /** Courier tracking: applies every step that is due (the real server polls or gets webhooks). */
  private async applyTracking(o: OrderRecordR5, now: number) {
    const c = o.courier!;
    const provider = this.couriers.providers.find((p) => p.key === c.providerKey);
    if (!provider) return false;
    let steps;
    try {
      steps = provider.tracking(c.trackingNumber);
    } catch (e) {
      this.couriers.record(provider, 'track', e, now);
      return false;
    }
    let changed = false;
    while (c.step < steps.length && now >= c.bookedAt + hours(steps[c.step]!.afterHours)) {
      const step = steps[c.step]!;
      const at = c.bookedAt + hours(step.afterHours);
      c.step++;
      changed = true;
      if (step.type === 'delivered') {
        await this.markDelivered(o, 'system', 'courier', at);
        break;
      }
      o.shipment.push({
        id: this.id('se'),
        type: step.type,
        at: this.iso(at),
        label: step.label,
        note: null,
        source: 'courier',
      });
      this.event(o, 'tracking_update', 'system', step.label, at);
      if (step.type === 'out_for_delivery')
        await this.tellBuyer(o, 'Your order is out for delivery.');
    }
    return changed;
  }

  // ── State changes ─────────────────────────────────────────────────────────

  private event(
    o: OrderRecordR5,
    type: TimelineEvent['type'],
    actor: TimelineEvent['actor'],
    note: string | null,
    at = this.now(),
  ) {
    o.timeline.push({
      id: `tl_${o.orderId}_p${o.timeline.length + 1}`,
      at: this.iso(at),
      actor,
      type,
      note,
      evidence: [],
    });
  }

  private titleOf(o: OrderRecordR5) {
    const first = o.lines[0]?.title ?? 'your order';
    return o.lines.length > 1 ? `${first} and ${o.lines.length - 1} more` : first;
  }

  private async tellBuyer(o: OrderRecordR5, detail: string) {
    await this.notify({
      event: 'physical_order_update',
      userId: o.userId,
      target: { type: 'order', id: o.orderId },
      productTitle: this.titleOf(o),
      detail,
    });
  }

  /** Full refund before release: stock back if it was taken, money back through F7/F6. */
  private async refund(
    o: OrderRecordR5,
    because: NonNullable<OrderRecordR5['refundedBecause']>,
    actor: TimelineEvent['actor'],
    at = this.now(),
    note: string | null = null,
  ) {
    const stockWasTaken = because !== 'sold_out';
    if (stockWasTaken) {
      for (const h of o.holds) {
        await this.options.physical.returnStock(h.productId, h.itemId, h.quantity);
      }
    }
    o.state = 'refunded';
    o.release = 'refunded';
    o.refundedBecause = because;
    o.acceptBy = null;
    if (because === 'declined') this.event(o, 'order_declined', actor, note, at);
    if (because === 'accept_window') this.event(o, 'accept_window_missed', 'system', null, at);
    this.event(o, 'refunded', 'system', null, at);
    await this.options.earnings.refundPhysical(o.orderId);
    await this.options.orders.setPhysicalStatus(o.orderId, 'refunded');
    await this.persist();
    await this.tellBuyer(
      o,
      because === 'declined'
        ? `${o.storeName} couldn’t take your order. We’re refunding ${naira(o.totalKobo)} in full.`
        : because === 'accept_window'
          ? `${o.storeName} didn’t accept your order in time. We’re refunding ${naira(o.totalKobo)} in full.`
          : `Your item sold out before your payment arrived. We’re refunding ${naira(o.totalKobo)} in full.`,
    );
  }

  /**
   * → confirmed (the buyer, automatic, or Nexa siding with the seller): the only place money
   * is released.
   */
  private async confirm(o: OrderRecordR5, how: 'buyer' | 'auto' | 'admin', at = this.now()) {
    o.state = 'confirmed';
    o.confirmedAt = at;
    o.confirmedBy = how;
    o.release = 'released';
    o.autoConfirmAt = null;
    if (how === 'buyer') this.event(o, 'confirmed_received', 'buyer', null, at);
    if (how === 'auto') this.event(o, 'auto_confirmed', 'system', null, at);
    this.event(o, 'funds_released', 'system', null, at);
    await this.options.earnings.releasePhysical(o.orderId);
    await this.options.orders.setPhysicalStatus(o.orderId, 'confirmed');
    await this.persist();
    const store = await this.storeOf(o.storeSlug);
    const buyer = await this.options.auth.findUserById(o.userId);
    if (store) {
      await this.notify({
        event: 'physical_funds_released',
        userId: store.ownerId,
        target: { type: 'physical_sale', id: o.orderId },
        productTitle: this.titleOf(o),
        buyerFirstName: buyer?.displayName?.split(' ')[0] ?? null,
      });
    }
  }

  private async markDelivered(
    o: OrderRecordR5,
    actor: TimelineEvent['actor'],
    source: 'seller' | 'courier' | 'system' = actor === 'seller' ? 'seller' : 'system',
    at = this.now(),
  ) {
    const days =
      o.dispatchMethod === 'courier' ? AUTO_CONFIRM_COURIER_DAYS : AUTO_CONFIRM_SELF_DAYS;
    o.state = 'delivered';
    o.deliveredAt = at;
    o.autoConfirmAt = o.deliveredAt + days * DAY;
    o.shipment.push({
      id: this.id('se'),
      type: 'delivered',
      at: this.iso(at),
      label: 'Delivered',
      note: null,
      source,
    });
    this.event(o, 'delivered', actor, null, at);
    await this.options.earnings.setReleaseLabel(
      o.orderId,
      `Releases when the buyer confirms, or automatically on ${dayWords(o.autoConfirmAt)}.`,
    );
    await this.options.orders.setPhysicalStatus(o.orderId, 'delivered');
    await this.persist();
    await this.tellBuyer(
      o,
      source === 'courier'
        ? 'The courier delivered your order. Tap “I’ve received it” if all is well.'
        : `${o.storeName} says your order was delivered. Tap “I’ve received it” if all is well.`,
    );
  }

  /**
   * Full refund after the order left the seller (return received, returned to sender, or Nexa
   * decided): the buyer gets the whole total back (no partial refunds, R5-11). Before release
   * the held sale settles with its refund; after release the refund comes off the seller's
   * earnings (`reversed`). Stock comes back only when the item did.
   */
  private async refundInFull(
    o: OrderRecordR5,
    because: 'returned' | 'nexa' | 'returned_to_sender',
    actor: TimelineEvent['actor'],
    restock: boolean,
    at = this.now(),
  ) {
    if (restock) {
      for (const h of o.holds) {
        await this.options.physical.returnStock(h.productId, h.itemId, h.quantity);
      }
    }
    const wasReleased = o.release === 'released';
    o.state = 'refunded';
    o.release = wasReleased ? 'reversed' : 'refunded';
    o.refundedBecause = because;
    o.acceptBy = null;
    o.autoConfirmAt = null;
    if (o.returnRec && o.returnRec.status !== 'closed') {
      o.returnRec.status = 'refunded';
      o.returnRec.refundKobo = o.totalKobo;
    }
    if (o.problem?.status === 'open') o.problem.status = 'resolved';
    this.event(o, 'refunded', 'system', null, at);
    if (wasReleased) await this.options.earnings.recordRefund(o.orderId, 'refund');
    else await this.options.earnings.refundPhysical(o.orderId);
    await this.options.orders.setPhysicalStatus(o.orderId, 'refunded');
    await this.persist();
    await this.tellBuyer(
      o,
      because === 'returned_to_sender'
        ? `The courier couldn’t deliver your order and took it back to ${o.storeName}. We’re refunding ${naira(o.totalKobo)} in full.`
        : because === 'returned'
          ? `${o.storeName} got your return. We’re refunding ${naira(o.totalKobo)} in full.`
          : `Nexa decided to refund you. We’re refunding ${naira(o.totalKobo)} in full.`,
    );
    void actor;
  }

  /**
   * Nexa (or the clock) sided with the seller: the return or problem closes and the money is
   * released if it was still held; an order already released just goes back to confirmed.
   */
  private async settleForSeller(o: OrderRecordR5, how: 'auto' | 'admin', at = this.now()) {
    if (o.problem?.status === 'open') o.problem.status = 'resolved';
    if (o.returnRec && !['refunded', 'closed'].includes(o.returnRec.status)) {
      o.returnRec.status = 'closed';
    }
    o.stateBeforeReturn = null;
    if (o.release === 'held') {
      if (o.deliveredAt === null) o.deliveredAt = at;
      await this.confirm(o, how, at);
      return;
    }
    o.state = 'confirmed';
    await this.options.orders.setPhysicalStatus(o.orderId, 'confirmed');
    await this.persist();
  }

  // ── Buyer ─────────────────────────────────────────────────────────────────

  /** POST /v1/orders/{id}/confirm-received */
  async confirmReceived(authorization: string | undefined, orderId: string) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const o = this.db.orders[orderId];
    if (!o || o.userId !== user.id) return notFound();
    if (o.state === 'confirmed') return ok((await this.options.orders.orderView(orderId))!);
    if (o.state !== 'delivered') {
      return err(409, 'ORDER_NOT_ACCEPTABLE', 'You can confirm once the order has been delivered.');
    }
    await this.confirm(o, 'buyer');
    return ok((await this.options.orders.orderView(orderId))!);
  }

  // ── Returns and problems (Part B) ─────────────────────────────────────────

  private returnWindowEnd(o: OrderRecordR5) {
    return o.deliveredAt === null ? null : o.deliveredAt + RETURN_WINDOW_DAYS * DAY;
  }

  private canRequestReturn(o: OrderRecordR5) {
    const end = this.returnWindowEnd(o);
    return (
      (o.state === 'delivered' || o.state === 'confirmed') &&
      end !== null &&
      this.now() < end &&
      !o.returnRec &&
      o.problem?.status !== 'open'
    );
  }

  /** The problem kinds the buyer may report now (empty = none). */
  private problemKinds(o: OrderRecordR5): PhysicalProblemKind[] {
    if (o.problem || (o.returnRec && o.returnRec.status !== 'closed')) return [];
    const now = this.now();
    if (o.state === 'dispatched' && o.dispatchMethod !== 'pickup') {
      return now < (o.dispatchedAt ?? now) + PROBLEM_WINDOW_DAYS * DAY
        ? ['not_received', 'other']
        : [];
    }
    if (o.state === 'delivered') return ['not_received', 'other'];
    const end = this.returnWindowEnd(o);
    if (o.state === 'confirmed' && end !== null && o.deliveredAt !== null) {
      if (now >= end && now < o.deliveredAt + PROBLEM_WINDOW_DAYS * DAY) {
        return ['damaged_late', 'other'];
      }
    }
    return [];
  }

  private async returnView(o: OrderRecordR5): Promise<ReturnInfo | null> {
    const r = o.returnRec;
    if (!r) return null;
    const types: TimelineEvent['type'][] = [
      'return_requested',
      'return_approved',
      'return_declined',
      'return_received',
      'escalated',
      'auto_escalated',
      'admin_decided_refund',
      'admin_decided_no_refund',
    ];
    const from = this.iso(r.createdAt);
    return {
      id: r.id,
      status: r.status,
      reason: r.reason,
      note: r.note,
      photos: (await this.options.disputes?.evidenceOf(r.photoIds)) ?? [],
      instructions: r.instructions,
      declineReason: r.declineReason,
      refund: r.refundKobo === null ? null : money(r.refundKobo),
      createdAt: from,
      timeline: o.timeline
        .filter((e) => types.includes(e.type) && e.at >= from)
        .map((e) => ({ ...e })),
    };
  }

  private problemView(o: OrderRecordR5): PhysicalProblem | null {
    const p = o.problem;
    return p
      ? { kind: p.kind, note: p.note, status: p.status, createdAt: this.iso(p.createdAt) }
      : null;
  }

  private async buyerOrder(authorization: string | undefined, orderId: string) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    const o = this.db.orders[orderId];
    if (!o || o.userId !== user.id) return { error: notFound() };
    return { user, o };
  }

  private async tellSeller(o: OrderRecordR5, detail: string) {
    const store = await this.storeOf(o.storeSlug);
    if (!store) return;
    await this.notify({
      event: 'physical_order_update',
      userId: store.ownerId,
      target: { type: 'physical_sale', id: o.orderId },
      productTitle: this.titleOf(o),
      detail,
    });
  }

  /** GET /v1/orders/{id}/return */
  async getReturn(authorization: string | undefined, orderId: string) {
    const { o, error } = await this.buyerOrder(authorization, orderId);
    if (error) return error;
    const view = await this.returnView(o);
    return view ? ok(view) : err(404, 'NOT_FOUND', 'There’s no return for this order.');
  }

  /** POST /v1/orders/{id}/return */
  async requestReturn(
    authorization: string | undefined,
    orderId: string,
    body: Record<string, unknown>,
  ) {
    const { user, o, error } = await this.buyerOrder(authorization, orderId);
    if (error) return error;
    const reason = body.reason as ReturnReason;
    if (!(reason in RETURN_WORDS)) {
      return err(400, 'VALIDATION_ERROR', 'Choose what’s wrong with it.');
    }
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > 500) {
      return err(400, 'VALIDATION_ERROR', 'Keep the note under 500 characters.');
    }
    if (o.returnRec) return ok((await this.returnView(o))!);
    if (!this.canRequestReturn(o)) {
      const end = this.returnWindowEnd(o);
      if (
        (o.state === 'delivered' || o.state === 'confirmed') &&
        end !== null &&
        this.now() >= end
      ) {
        return err(
          409,
          'RETURN_WINDOW_CLOSED',
          'Returns closed 7 days after delivery. You can still report a problem.',
        );
      }
      return err(
        409,
        'RETURN_NOT_ALLOWED',
        'You can ask for a return once the order is delivered.',
      );
    }
    const id = this.id('ret');
    const photos = this.options.disputes
      ? await this.options.disputes.claimEvidenceFor(user.id, body.photoUploadIds, id, {
          min: 1,
          max: RETURN_PHOTOS_MAX,
        })
      : [];
    if (!Array.isArray(photos)) return photos;
    const now = this.now();
    o.stateBeforeReturn = o.state as 'delivered' | 'confirmed';
    o.state = 'returned';
    o.autoConfirmAt = null;
    o.returnRec = {
      id,
      status: 'requested',
      reason,
      note: note || null,
      photoIds: photos,
      instructions: null,
      declineReason: null,
      refundKobo: null,
      createdAt: now,
      respondBy: now + RETURN_RESPOND_MS,
      declinedAt: null,
    };
    this.event(
      o,
      'return_requested',
      'buyer',
      note ? `${RETURN_WORDS[reason]}: ${note}` : RETURN_WORDS[reason],
    );
    await this.options.earnings.setReleaseLabel(
      o.orderId,
      'On hold: the buyer asked to return it.',
    );
    await this.options.orders.setPhysicalStatus(o.orderId, 'returned');
    await this.persist();
    const store = await this.storeOf(o.storeSlug);
    const buyerUser = await this.options.auth.findUserById(o.userId);
    if (store) {
      await this.notify({
        event: 'return_requested',
        userId: store.ownerId,
        target: { type: 'physical_sale', id: o.orderId },
        productTitle: this.titleOf(o),
        buyerFirstName: buyerUser?.displayName?.split(' ')[0] ?? null,
      });
    }
    return ok((await this.returnView(o))!, 201);
  }

  /** POST /v1/orders/{id}/return/escalate */
  async escalateReturn(
    authorization: string | undefined,
    orderId: string,
    body: Record<string, unknown>,
  ) {
    const { o, error } = await this.buyerOrder(authorization, orderId);
    if (error) return error;
    const note = typeof body?.note === 'string' ? body.note.trim() : '';
    if (note.length > 500) {
      return err(400, 'VALIDATION_ERROR', 'Keep the note under 500 characters.');
    }
    const r = o.returnRec;
    if (r?.status === 'escalated') return ok((await this.returnView(o))!);
    if (!r || r.status !== 'declined' || o.state !== 'returned') {
      return err(409, 'RETURN_NOT_ALLOWED', 'This return can’t be changed now.');
    }
    r.status = 'escalated';
    this.event(o, 'escalated', 'buyer', note || 'The buyer asked Nexa to decide.');
    await this.persist();
    await this.tellSeller(o, 'The buyer asked Nexa to decide the return. The money stays held.');
    return ok((await this.returnView(o))!);
  }

  /** POST /v1/orders/{id}/problem */
  async reportProblem(
    authorization: string | undefined,
    orderId: string,
    body: Record<string, unknown>,
  ) {
    const { o, error } = await this.buyerOrder(authorization, orderId);
    if (error) return error;
    const kind = body.kind as PhysicalProblemKind;
    if (!(kind in PROBLEM_WORDS)) return err(400, 'VALIDATION_ERROR', 'Choose what happened.');
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > 500) {
      return err(400, 'VALIDATION_ERROR', 'Keep the note under 500 characters.');
    }
    if (o.problem) return ok((await this.options.orders.orderView(orderId))!);
    if (!this.problemKinds(o).includes(kind)) {
      return err(
        409,
        'PROBLEM_NOT_ALLOWED',
        o.state === 'delivered' || o.state === 'confirmed'
          ? 'Ask for a return instead: it’s still within 7 days of delivery.'
          : 'You can’t report a problem with this order now.',
      );
    }
    o.problem = { kind, note: note || null, status: 'open', createdAt: this.now() };
    o.autoConfirmAt = null;
    this.event(
      o,
      'problem_reported',
      'buyer',
      note ? `${PROBLEM_WORDS[kind]}: ${note}` : PROBLEM_WORDS[kind],
    );
    await this.options.earnings.setReleaseLabel(
      o.orderId,
      'On hold: the buyer reported a problem. Nexa is looking at it.',
    );
    await this.persist();
    await this.tellSeller(
      o,
      'The buyer reported a problem. Nexa is looking at it; the money stays held.',
    );
    return ok((await this.options.orders.orderView(orderId))!);
  }

  private stage(o: OrderRecordR5): PhysicalStage {
    switch (o.state) {
      case 'pending':
        return o.holdReleased ? 'cancelled' : 'awaiting_payment';
      case 'paid':
        return 'to_accept';
      case 'accepted':
        return o.packedAt ? 'to_dispatch' : 'to_pack';
      case 'dispatched':
        return o.dispatchMethod === 'pickup' ? 'ready_for_pickup' : 'in_transit';
      case 'delivered':
        return 'delivered';
      case 'confirmed':
        return 'done';
      case 'returned':
        return 'returns';
      case 'refunded':
        return 'cancelled';
    }
  }

  private buyerStatusLine(o: OrderRecordR5) {
    const s = o.storeName;
    switch (this.stage(o)) {
      case 'awaiting_payment':
        return 'Pay to complete your order. We’re holding your items.';
      case 'to_accept':
        return `Paid. Waiting for ${s} to accept your order.`;
      case 'to_pack':
      case 'to_dispatch':
        return `${s} accepted your order and is getting it ready.`;
      case 'in_transit':
        return o.rider ? `${o.rider.name} is bringing your order.` : 'Your order is on the way.';
      case 'ready_for_pickup':
        return 'Ready for pickup. Show your code when you collect it.';
      case 'delivered':
        return 'Delivered. Tap “I’ve received it” if everything is right.';
      case 'done':
        return 'Completed. Thanks for buying on Nexa Hub.';
      case 'returns':
        return this.buyerReturnLine(o);
      case 'cancelled':
        return o.state === 'refunded'
          ? `Cancelled. ${naira(o.totalKobo)} is being refunded to you in full.`
          : 'The hold on your items ended before payment. Nothing was charged.';
    }
  }

  private buyerReturnLine(o: OrderRecordR5) {
    const r = o.returnRec;
    const s = o.storeName;
    switch (r?.status) {
      case 'requested':
        return `You asked to return it. ${s} has until ${dayWords(r.respondBy)} ${this.time(r.respondBy)} to answer.`;
      case 'approved':
        return `${s} approved your return. Send it back as shown below.`;
      case 'declined':
        return `${s} declined your return. You can ask Nexa to decide.`;
      case 'escalated':
        return 'Nexa is looking at your return. We’ll tell you what we decide.';
      default:
        return 'Return in progress.';
    }
  }

  /** R7: the campus part of the fulfilment (the hostel and room only for the buyer and seller). */
  private campusFulfilment(o: OrderRecordR5, viewer: 'buyer' | 'seller' | 'admin') {
    if (!o.campus || !this.campus) return {};
    // Like an address (R5-10): the seller gets it once they accept, while there is work to do.
    const sellerMay = ['accepted', 'dispatched', 'delivered'].includes(o.state);
    const h = viewer === 'seller' && !sellerMay ? null : o.campus.hostelDelivery;
    return {
      campus: {
        kind: o.campus.kind,
        pickupPoint: this.pointView(o.campus.pointId),
        hostelDelivery: !h ? null : viewer === 'admin' ? { hostel: '•••', room: '•••' } : { ...h },
        safetyTips: this.campus.safetyTips(),
      },
    };
  }

  private fulfilment(o: OrderRecordR5, viewer: 'buyer' | 'seller' | 'admin'): Fulfilment {
    return {
      ...this.campusFulfilment(o, viewer),
      method: o.delivery.method,
      acceptBy: o.state === 'paid' && o.acceptBy ? this.iso(o.acceptBy) : null,
      packedAt: o.packedAt ? this.iso(o.packedAt) : null,
      dispatchedAt: o.dispatchedAt ? this.iso(o.dispatchedAt) : null,
      deliveredAt: o.deliveredAt ? this.iso(o.deliveredAt) : null,
      confirmedAt: o.confirmedAt ? this.iso(o.confirmedAt) : null,
      autoConfirmAt: o.autoConfirmAt ? this.iso(o.autoConfirmAt) : null,
      // R5-10: the rider's phone is shown to the buyer (and the seller, who entered it).
      rider: o.rider ? { ...o.rider } : null,
      courier: o.courier
        ? { name: o.courier.name, service: o.courier.label.replace(`${o.courier.name} · `, '') }
        : null,
      trackingNumber: o.courier?.trackingNumber ?? null,
      trackingUrl: null,
      etaLabel: o.state === 'dispatched' ? o.delivery.etaLabel : null,
      // R5-6: only the buyer ever sees the pickup code.
      pickupCode: viewer === 'buyer' && o.state === 'dispatched' ? o.pickupCode : null,
      pickup: o.pickup,
      proofPhotoUrl: null,
      events: o.shipment.map((e) => ({ ...e })),
    };
  }

  private releaseFor(o: OrderRecordR5, viewer: 'buyer' | 'seller' | 'admin') {
    if (viewer === 'admin') {
      // Nexa's own words: neither side's "you".
      const admin =
        o.release === 'not_paid'
          ? 'Not paid yet.'
          : o.release === 'released'
            ? 'Released to the seller.'
            : o.release === 'refunded'
              ? 'Refunded to the buyer in full.'
              : o.release === 'reversed'
                ? 'Refunded to the buyer; taken back from the seller’s earnings.'
                : o.problem?.status === 'open' || o.state === 'returned'
                  ? 'Held while the return or problem is sorted out.'
                  : o.autoConfirmAt
                    ? `Held; releases when the buyer confirms, or on ${dayWords(o.autoConfirmAt)}.`
                    : 'Held until the buyer confirms they got it.';
      return { state: o.release, label: admin };
    }
    const label =
      o.release === 'not_paid'
        ? 'Not paid yet.'
        : o.release === 'released'
          ? viewer === 'buyer'
            ? 'Paid to the seller.'
            : 'Released to your earnings.'
          : o.release === 'refunded' || (o.release === 'reversed' && viewer === 'buyer')
            ? viewer === 'buyer'
              ? 'Refunded to you in full.'
              : 'Refunded to the buyer in full.'
            : o.release === 'reversed'
              ? 'Taken back from your earnings: the buyer was refunded.'
              : o.problem?.status === 'open' || o.state === 'returned'
                ? viewer === 'buyer'
                  ? 'Held while this is sorted out.'
                  : 'On hold while the return or problem is sorted out.'
                : viewer === 'buyer'
                  ? 'Held until you confirm you got your order.'
                  : o.autoConfirmAt
                    ? `Releases when the buyer confirms, or automatically on ${dayWords(o.autoConfirmAt)}.`
                    : 'Held until the buyer confirms they got it.';
    return { state: o.release, label };
  }

  private async buyerInfo(orderId: string): Promise<PhysicalOrderInfo | null> {
    await this.ensureLoaded();
    await this.tick();
    const o = this.db.orders[orderId];
    if (!o) return null;
    return {
      lines: o.lines.map((l) => ({ ...l })),
      subtotal: money(o.subtotalKobo),
      deliveryFee: o.deliveryFeeKobo === null ? null : money(o.deliveryFeeKobo),
      total: money(o.totalKobo),
      delivery: { ...o.delivery },
      address: o.address ? { ...o.address } : null,
      reservation:
        o.state === 'pending'
          ? { expiresAt: this.iso(o.holdExpiresAt), released: o.holdReleased }
          : null,
      stage: this.stage(o),
      statusLine:
        o.problem?.status === 'open'
          ? 'You reported a problem. Nexa is looking at it, and your money stays held.'
          : this.buyerStatusLine(o),
      fulfilment: this.fulfilment(o, 'buyer'),
      release: this.releaseFor(o, 'buyer'),
      can: {
        confirmReceived: o.state === 'delivered' && o.problem?.status !== 'open',
        requestReturn: this.canRequestReturn(o),
        reportProblem: this.problemKinds(o).length > 0,
        escalateReturn: o.state === 'returned' && o.returnRec?.status === 'declined',
        pay: o.state === 'pending' && !o.holdReleased && o.holdExpiresAt > this.now(),
      },
      buyerProtection:
        o.release === 'released'
          ? 'You confirmed your order, so the seller has been paid.'
          : o.release === 'refunded' || o.release === 'reversed'
            ? 'You were refunded in full.'
            : 'Your money is held until you confirm you got your order.',
      whatsappUpdates: o.whatsappUpdates,
      sellerWhatsapp: o.state === 'pending' ? null : this.storeWhatsappOf(o.storeSlug),
      returnWindowEndsAt:
        ['delivered', 'confirmed', 'returned'].includes(o.state) && o.deliveredAt !== null
          ? this.iso(this.returnWindowEnd(o)!)
          : null,
      return: await this.returnView(o),
      problem: this.problemView(o),
      problemKinds: this.problemKinds(o),
    };
  }

  private async buyerEvents(orderId: string): Promise<Order['timeline']> {
    await this.ensureLoaded();
    return (this.db.orders[orderId]?.timeline ?? []).map((e) => ({ ...e }));
  }

  // ── Seller ────────────────────────────────────────────────────────────────

  private async seller(authorization: string | undefined) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    const stores = (await this.options.stores.allStoreRecords()).filter(
      (s) => s.ownerId === user.id,
    );
    if (stores.length === 0) {
      return { error: err(403, 'NOT_SELLER', 'Set up your store to sell.') };
    }
    return { user, slugs: new Set(stores.map((s) => s.slug)) };
  }

  private tabOf(o: OrderRecordR5): SellerOrderTab | null {
    const stage = this.stage(o);
    if (stage === 'awaiting_payment') return null; // not the seller's business yet
    if (stage === 'ready_for_pickup') return 'in_transit';
    if (stage === 'cancelled') return o.state === 'refunded' ? 'done' : null;
    return stage as SellerOrderTab;
  }

  private sellerStatusLine(o: OrderRecordR5, buyerFirst: string) {
    switch (this.stage(o)) {
      case 'to_accept':
        return `Accept by ${dayWords(o.acceptBy!)} ${this.time(o.acceptBy!)} or it will be cancelled and refunded.`;
      case 'to_pack':
        return 'Pack the order, then mark it packed.';
      case 'to_dispatch':
        return o.delivery.method === 'pickup'
          ? `Tell ${buyerFirst} it’s ready for pickup.`
          : o.delivery.method === 'courier'
            ? o.courierFailed
              ? 'The courier booking didn’t go through. Try again, or send it with your own rider.'
              : `Book the courier ${buyerFirst} paid for.`
            : 'Send it: add the rider’s name and phone.';
      case 'in_transit':
        return o.courier
          ? `${o.courier.name} has it. Tracking updates come in by themselves.`
          : 'On the way. Add updates, then mark it delivered.';
      case 'ready_for_pickup':
        return `Waiting for ${buyerFirst} to collect it. Ask for their 6-digit code.`;
      case 'delivered':
        return `Delivered. The money is released when ${buyerFirst} confirms, or automatically.`;
      case 'done':
        return 'Completed. The money is in your earnings.';
      case 'returns':
        return this.sellerReturnLine(o, buyerFirst);
      default:
        return o.refundedBecause === 'declined'
          ? 'You declined this order. The buyer was refunded in full.'
          : o.refundedBecause === 'accept_window'
            ? 'Not accepted in time. The buyer was refunded in full.'
            : 'Cancelled. The buyer was refunded in full.';
    }
  }

  private sellerReturnLine(o: OrderRecordR5, buyerFirst: string) {
    const r = o.returnRec;
    switch (r?.status) {
      case 'requested':
        return `${buyerFirst} wants to return it (${RETURN_WORDS[r.reason].toLowerCase()}). Answer by ${dayWords(r.respondBy)} ${this.time(r.respondBy)} or Nexa decides.`;
      case 'approved':
        return `Waiting for the item to come back. When you have it, tap “I got it back” and ${buyerFirst} is refunded in full.`;
      case 'declined':
        return `You declined the return. ${buyerFirst} can ask Nexa to decide.`;
      case 'escalated':
        return 'Nexa is deciding this return. The money stays held until then.';
      default:
        return 'Return in progress.';
    }
  }

  private time(ms: number) {
    const d = new Date(ms + 3_600_000);
    const h = d.getUTCHours();
    const m = String(d.getUTCMinutes()).padStart(2, '0');
    return `${h % 12 === 0 ? 12 : h % 12}:${m}${h < 12 ? 'am' : 'pm'}`;
  }

  private async sellerView(o: OrderRecordR5): Promise<SellerOrder> {
    const m = (await this.options.orders.physicalMoney(o.orderId))!;
    const buyer = await this.options.auth.findUserById(o.userId);
    const first = buyer?.displayName?.split(' ')[0] ?? o.buyerFirstName ?? 'The buyer';
    // R5-10: the full address and the buyer's phone only after accepting (and while the
    // order is open); before, the first name and area only.
    const accepted = ['accepted', 'dispatched', 'delivered'].includes(o.state);
    const area = o.address ? `${o.address.lga}, ${o.address.stateName}` : null;
    const packed = o.packedAt !== null;
    return {
      attribution: await this.options.orders.attributionOf(o.orderId),
      id: o.orderId,
      number: o.number,
      status: m.status,
      stage: this.stage(o),
      buyerFirstName: first,
      buyerArea: area,
      address: accepted && o.address ? { ...o.address } : null,
      buyerPhone: accepted ? (o.address?.phone ?? buyer?.phone ?? null) : null,
      lines: o.lines.map((l) => ({ ...l })),
      subtotal: money(o.subtotalKobo),
      deliveryFee: o.deliveryFeeKobo === null ? null : money(o.deliveryFeeKobo),
      total: money(o.totalKobo),
      sellerNet: money(m.sellerNetKobo),
      delivery: { method: o.delivery.method, label: o.delivery.label },
      fulfilment: this.fulfilment(o, 'seller'),
      release: this.releaseFor(o, 'seller'),
      statusLine:
        o.problem?.status === 'open'
          ? `${first} reported a problem (${PROBLEM_WORDS[o.problem.kind].toLowerCase()}). Nexa is looking at it; the money stays held.`
          : this.sellerStatusLine(o, first),
      can: {
        accept: o.state === 'paid',
        decline: o.state === 'paid',
        pack: o.state === 'accepted' && !packed,
        dispatch: o.state === 'accepted' && packed ? this.dispatchMethods(o) : [],
        addTrackingUpdate: o.state === 'dispatched' && o.dispatchMethod === 'self',
        markDelivered: o.state === 'dispatched' && o.dispatchMethod === 'self',
        confirmPickup: o.state === 'dispatched' && o.dispatchMethod === 'pickup',
        handleReturn:
          o.state === 'returned' &&
          (o.returnRec?.status === 'requested' || o.returnRec?.status === 'approved'),
      },
      timeline: [
        {
          id: `tl_${o.orderId}_paid`,
          at: this.iso(o.paidAt ?? o.createdAt),
          actor: 'system',
          type: 'payment_received',
          note: null,
          evidence: [],
        },
        ...o.timeline.map((e) => ({ ...e })),
      ],
      return: await this.returnView(o),
      createdAt: this.iso(o.createdAt),
      paidAt: o.paidAt ? this.iso(o.paidAt) : null,
    };
  }

  /**
   * How the seller may send it. Courier orders (the buyer paid for a courier) book one; after a
   * failed booking (or the provider being down) the seller may use their own rider instead.
   */
  private dispatchMethods(o: OrderRecordR5): ('self' | 'pickup' | 'courier')[] {
    if (o.delivery.method === 'pickup') return ['pickup'];
    if (o.delivery.method === 'courier') {
      if (!this.options.flagOn?.('courierDelivery')) return ['self'];
      return o.courierFailed ? ['courier', 'self'] : ['courier'];
    }
    return ['self'];
  }

  /** GET /v1/me/sales/physical?tab= */
  async listSales(authorization: string | undefined, query: Map<string, string>) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const tab = (query.get('tab') ?? 'to_accept') as SellerOrderTab;
    if (!SELLER_TABS.includes(tab)) return err(400, 'VALIDATION_ERROR', 'Unknown tab.');
    const mine = Object.values(this.db.orders).filter((o) => ctx.slugs.has(o.storeSlug));
    const counts: Record<string, number> = Object.fromEntries(SELLER_TABS.map((t) => [t, 0]));
    for (const o of mine) {
      const t = this.tabOf(o);
      if (t) counts[t] = (counts[t] ?? 0) + 1;
    }
    // Oldest first where the seller has work to do (accept deadlines); newest first after.
    const inTab = mine
      .filter((o) => this.tabOf(o) === tab)
      .sort((a, b) =>
        tab === 'done' || tab === 'delivered'
          ? b.createdAt - a.createdAt
          : (a.paidAt ?? a.createdAt) - (b.paidAt ?? b.createdAt),
      );
    const limit = Math.min(50, Math.max(1, Number(query.get('limit') ?? 20) || 20));
    const cursor = query.get('cursor');
    const offset = cursor ? parseInt(cursor.replace(/^cur_/, ''), 36) : 0;
    if (Number.isNaN(offset)) return err(400, 'VALIDATION_ERROR', 'Invalid cursor.');
    const page = inTab.slice(offset, offset + limit);
    const next = offset + limit;
    const body: SellerOrderPage = {
      data: await Promise.all(page.map((o) => this.sellerView(o))),
      nextCursor: next < inTab.length ? `cur_${next.toString(36)}` : null,
      counts,
    };
    return ok(body);
  }

  private async ownSale(authorization: string | undefined, id: string) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return { error: ctx.error };
    const o = this.db.orders[id];
    if (!o || !ctx.slugs.has(o.storeSlug) || this.tabOf(o) === null) {
      return { error: notFound() };
    }
    return { o };
  }

  private notNow(message: string) {
    return err(409, 'ORDER_NOT_ACCEPTABLE', message);
  }

  /** GET /v1/me/sales/physical/{id} */
  async getSale(authorization: string | undefined, id: string) {
    const { o, error } = await this.ownSale(authorization, id);
    if (error) return error;
    return ok(await this.sellerView(o));
  }

  /** POST …/accept */
  async accept(authorization: string | undefined, id: string) {
    const { o, error } = await this.ownSale(authorization, id);
    if (error) return error;
    if (o.state === 'accepted') return ok(await this.sellerView(o));
    if (o.state === 'refunded' && o.refundedBecause === 'accept_window') {
      return err(409, 'ACCEPT_WINDOW_PASSED', 'It’s too late to accept: the buyer was refunded.');
    }
    if (o.state !== 'paid') return this.notNow('This order can’t be accepted now.');
    o.state = 'accepted';
    o.acceptedAt = this.now();
    o.acceptBy = null;
    this.event(o, 'order_accepted', 'seller', null);
    await this.options.orders.setPhysicalStatus(o.orderId, 'accepted');
    await this.persist();
    await this.tellBuyer(o, `${o.storeName} accepted your order and is getting it ready.`);
    return ok(await this.sellerView(o));
  }

  /** POST …/decline */
  async decline(authorization: string | undefined, id: string, body: Record<string, unknown>) {
    const { o, error } = await this.ownSale(authorization, id);
    if (error) return error;
    const reason = body.reason as DeclineReason;
    if (!(reason in DECLINE_WORDS)) {
      return err(400, 'VALIDATION_ERROR', 'Choose why you can’t take this order.');
    }
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > 280)
      return err(400, 'VALIDATION_ERROR', 'Keep the note under 280 characters.');
    if (o.state !== 'paid') return this.notNow('This order can’t be declined now.');
    await this.refund(o, 'declined', 'seller', this.now(), note || DECLINE_WORDS[reason]);
    return ok(await this.sellerView(o));
  }

  /** POST …/pack */
  async pack(authorization: string | undefined, id: string) {
    const { o, error } = await this.ownSale(authorization, id);
    if (error) return error;
    if (o.state !== 'accepted') return this.notNow('Accept the order first.');
    if (o.packedAt) return ok(await this.sellerView(o));
    o.packedAt = this.now();
    this.event(o, 'packed', 'seller', null);
    await this.persist();
    return ok(await this.sellerView(o));
  }

  /** POST …/dispatch */
  async dispatch(authorization: string | undefined, id: string, body: Record<string, unknown>) {
    const { o, error } = await this.ownSale(authorization, id);
    if (error) return error;
    if (o.state === 'dispatched') return ok(await this.sellerView(o));
    if (o.state !== 'accepted' || !o.packedAt) return this.notNow('Pack the order first.');
    const method = body.method;
    const pickup = o.delivery.method === 'pickup';
    const allowed = this.dispatchMethods(o);
    if (method === 'courier' || method === 'self') {
      if (!allowed.includes(method)) {
        return err(
          400,
          'VALIDATION_ERROR',
          method === 'courier'
            ? 'The buyer didn’t choose a courier for this order.'
            : 'Book the courier the buyer paid for.',
        );
      }
    }
    if (method === 'courier') return this.bookCourier(o, body.quoteId);
    if (method === 'pickup') {
      if (!pickup) return err(400, 'VALIDATION_ERROR', 'The buyer chose delivery, not pickup.');
      o.pickupCode = String(Math.floor(this.random() * 900_000) + 100_000);
      o.dispatchMethod = 'pickup';
      o.state = 'dispatched';
      o.dispatchedAt = this.now();
      this.event(o, 'ready_for_pickup', 'seller', null);
      await this.options.orders.setPhysicalStatus(o.orderId, 'dispatched');
      await this.persist();
      await this.tellBuyer(
        o,
        `Your order is ready for pickup at ${o.pickup?.location ?? o.storeName}. Show your code when you collect it.`,
      );
      return ok(await this.sellerView(o));
    }
    if (method !== 'self') return err(400, 'VALIDATION_ERROR', 'Choose how you’ll send it.');
    if (pickup) return err(400, 'VALIDATION_ERROR', 'The buyer chose pickup.');
    const rider = (body.rider ?? {}) as { name?: unknown; phone?: unknown };
    const name = typeof rider.name === 'string' ? rider.name.trim() : '';
    const phone = nigerianE164(rider.phone);
    const fields: Record<string, string> = {};
    if (name.length < 2 || name.length > 60) fields.riderName = 'Enter the rider’s name.';
    if (!phone) fields.riderPhone = 'Enter the rider’s Nigerian mobile number.';
    if (Object.keys(fields).length) {
      return err(400, 'VALIDATION_ERROR', 'Check the rider’s details.', { fields });
    }
    o.rider = { name, phone: phone! };
    o.dispatchMethod = 'self';
    o.state = 'dispatched';
    o.dispatchedAt = this.now();
    this.event(o, 'dispatched', 'seller', `${name} is delivering it.`);
    await this.options.orders.setPhysicalStatus(o.orderId, 'dispatched');
    await this.persist();
    await this.tellBuyer(o, `${o.storeName} sent your order. ${name} is bringing it.`);
    await this.sendWhatsapp(o, 'dispatch');
    return ok(await this.sellerView(o));
  }

  /** POST …/courier-quotes: fresh courier prices for this order (the buyer's service first). */
  async quoteCourierForSale(authorization: string | undefined, id: string) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const o = this.db.orders[id];
    if (!o || !ctx.slugs.has(o.storeSlug) || this.tabOf(o) === null) return notFound();
    if (o.state !== 'accepted' || !o.packedAt) return this.notNow('Pack the order first.');
    if (!this.dispatchMethods(o).includes('courier') || !o.address) {
      return err(400, 'VALIDATION_ERROR', 'The buyer didn’t choose a courier for this order.');
    }
    const product = await this.options.products.record(o.lines[0]!.productId);
    const options = product?.physical?.delivery.options ?? [];
    const provider = this.couriers.active;
    let services;
    try {
      services = provider.quote({ fromState: this.fromState(options), toState: o.address.state });
    } catch (e) {
      this.couriers.record(provider, 'quote', e, this.now());
      o.courierFailed = true;
      this.event(o, 'courier_booking_failed', 'system', `${provider.name} didn’t answer.`);
      await this.persist();
      return err(
        503,
        'COURIER_UNAVAILABLE',
        `${provider.name} isn’t answering. Try again, or deliver it with your own rider.`,
      );
    }
    const expiresAt = this.now() + DELIVERY_QUOTE_TTL_MS;
    services.sort((a, b) =>
      a.service === o.courierService ? -1 : b.service === o.courierService ? 1 : 0,
    );
    const quotes: QuoteRecord[] = services.map((c) => ({
      id: this.id('dq'),
      userId: ctx.user.id,
      cartVersion: 0,
      addressId: null,
      method: 'courier',
      label: c.label,
      feeKobo: c.feeKobo,
      etaLabel: c.etaLabel,
      pickup: null,
      expiresAt,
      available: true,
      unavailableCode: null,
      unavailableReason: null,
      courier: { name: provider.name, service: c.service },
      orderId: o.orderId,
    }));
    for (const q of quotes) this.db.quotes[q.id] = q;
    await this.persist();
    const set: DeliveryQuoteSet = {
      data: quotes.map((q) => this.quoteView(q)),
      nextCursor: null,
      cartVersion: 0,
      address: null,
    };
    return ok(set);
  }

  /** Books the courier; a failure is recorded and lets the seller deliver it themselves. */
  private async bookCourier(o: OrderRecordR5, quoteId: unknown) {
    const q = typeof quoteId === 'string' ? this.db.quotes[quoteId] : undefined;
    if (!q || q.orderId !== o.orderId || !q.courier) {
      return err(400, 'VALIDATION_ERROR', 'Get courier prices for this order first.');
    }
    if (q.expiresAt <= this.now()) {
      return err(409, 'QUOTE_EXPIRED', 'The courier price expired. Get a new one.');
    }
    const provider = this.couriers.active;
    let booking;
    try {
      booking = provider.book({
        orderId: o.orderId,
        service: q.courier.service,
        toState: o.address?.state ?? 'lagos',
      });
    } catch (e) {
      this.couriers.record(provider, 'book', e, this.now());
      o.courierFailed = true;
      this.event(
        o,
        'courier_booking_failed',
        'system',
        e instanceof Error ? e.message : `${provider.name} couldn’t book it.`,
      );
      await this.persist();
      return err(
        409,
        'COURIER_BOOKING_FAILED',
        'We couldn’t book the courier. Try again, or deliver it with your own rider.',
      );
    }
    o.courier = {
      providerKey: provider.key,
      name: provider.name,
      service: q.courier.service,
      label: q.label,
      trackingNumber: booking.trackingNumber,
      bookedAt: this.now(),
      step: 0,
    };
    o.dispatchMethod = 'courier';
    o.state = 'dispatched';
    o.dispatchedAt = this.now();
    o.delivery.etaLabel = q.etaLabel;
    this.event(
      o,
      'courier_booked',
      'seller',
      `${q.label}. Tracking number ${booking.trackingNumber}.`,
    );
    await this.options.orders.setPhysicalStatus(o.orderId, 'dispatched');
    await this.persist();
    await this.tellBuyer(o, `${o.storeName} sent your order with ${provider.name}.`);
    await this.sendWhatsapp(o, 'dispatch');
    return ok(await this.sellerView(o));
  }

  /** POST …/return/{approve|decline|received} */
  async actOnReturn(
    authorization: string | undefined,
    id: string,
    action: string,
    body: Record<string, unknown>,
  ) {
    const { o, error } = await this.ownSale(authorization, id);
    if (error) return error;
    const r = o.returnRec;
    const notNow = () => err(409, 'RETURN_NOT_ALLOWED', 'This return can’t be changed now.');
    if (!r || o.state !== 'returned') {
      if (r?.status === 'refunded' && action === 'received') return ok(await this.sellerView(o));
      return notNow();
    }
    if (action === 'approve') {
      if (r.status === 'approved') return ok(await this.sellerView(o));
      if (r.status !== 'requested') return notNow();
      r.status = 'approved';
      // R5-4: the seller pays the return delivery.
      r.instructions =
        `Send it back to ${o.storeName} as you got it, with everything that came with it. ` +
        `${o.storeName} pays for the return delivery and will arrange it with you. ` +
        `You’ll get ${naira(o.totalKobo)} back in full once they have it.`;
      this.event(o, 'return_approved', 'seller', null);
      await this.persist();
      await this.tellBuyer(o, `${o.storeName} approved your return. See how to send it back.`);
      return ok(await this.sellerView(o));
    }
    if (action === 'decline') {
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (reason.length < 5 || reason.length > 280) {
        return err(400, 'VALIDATION_ERROR', 'Tell the buyer why (5 to 280 characters).', {
          fields: { reason: 'Tell the buyer why (5 to 280 characters).' },
        });
      }
      if (r.status !== 'requested') return notNow();
      r.status = 'declined';
      r.declineReason = reason;
      r.declinedAt = this.now();
      this.event(o, 'return_declined', 'seller', reason);
      await this.persist();
      await this.tellBuyer(o, `${o.storeName} declined your return. You can ask Nexa to decide.`);
      return ok(await this.sellerView(o));
    }
    if (action === 'received') {
      if (r.status !== 'approved') return notNow();
      r.status = 'received';
      this.event(o, 'return_received', 'seller', null);
      // The item came back, but the seller restocks it themselves if it can be sold again.
      await this.refundInFull(o, 'returned', 'seller', false);
      return ok(await this.sellerView(o));
    }
    return err(400, 'VALIDATION_ERROR', 'Unknown action.');
  }

  // ── WhatsApp (Part B; R5-7: opt-in, off by default; the app never sends) ──

  private whatsappOn() {
    return this.options.flagOn?.('whatsappOrderMessages') ?? false;
  }

  private whatsappOff() {
    return err(403, 'WHATSAPP_UNAVAILABLE', 'WhatsApp updates aren’t available yet.');
  }

  /** The store's verified number (E.164) for the wa.me link, or null. */
  /** R12: the delivery part of an order (never sales volume). */
  async deliveryFeeKoboOf(orderId: string) {
    await this.ensureLoaded();
    return this.db.orders[orderId]?.deliveryFeeKobo ?? 0;
  }

  storeWhatsappOf(slug: string): string | null {
    if (!this.whatsappOn()) return null;
    const rec = this.db.storeWhatsapp[slug];
    return rec?.verified && rec.phone ? rec.phone : null;
  }

  /** Asks the provider to send a template (mock: logged, delivered at once unless "down"). */
  private async sendWhatsapp(o: OrderRecordR5, template: WhatsappRecord['template']) {
    if (!this.whatsappOn() || !o.whatsappUpdates) return;
    const buyer = await this.options.auth.findUserById(o.userId);
    const to = this.db.orderUpdates[o.userId]?.phone ?? buyer?.phone ?? null;
    if (!to) return;
    const now = this.now();
    const down = this.db.whatsappDown;
    this.db.whatsappLog.push({
      id: this.id('wam'),
      template,
      to,
      orderId: o.orderId,
      sentAt: now,
      deliveredAt: down ? null : now,
      status: down ? 'failed' : 'delivered',
      error: down ? 'The WhatsApp provider didn’t answer (mock).' : null,
    });
    this.db.whatsappLog.splice(0, Math.max(0, this.db.whatsappLog.length - 500));
    await this.persist();
  }

  /** GET /v1/me/order-updates */
  async getOrderUpdates(authorization: string | undefined) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (!this.whatsappOn()) return this.whatsappOff();
    const s = this.db.orderUpdates[user.id];
    return ok({ whatsapp: s?.whatsapp ?? false, phone: s?.phone ?? user.phone ?? null });
  }

  /** PUT /v1/me/order-updates */
  async setOrderUpdates(authorization: string | undefined, body: Record<string, unknown>) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (!this.whatsappOn()) return this.whatsappOff();
    if (typeof body.whatsapp !== 'boolean') {
      return err(400, 'VALIDATION_ERROR', 'Say whether you want WhatsApp updates.');
    }
    const raw = body.phone ?? this.db.orderUpdates[user.id]?.phone ?? user.phone;
    const phone = raw === null || raw === undefined ? null : nigerianE164(raw);
    if (body.whatsapp && !phone) {
      return err(400, 'VALIDATION_ERROR', 'Enter a Nigerian mobile number.', {
        fields: { phone: 'Enter a Nigerian mobile number.' },
      });
    }
    this.db.orderUpdates[user.id] = { whatsapp: body.whatsapp, phone };
    await this.persist();
    return ok({ whatsapp: body.whatsapp, phone });
  }

  private storeWhatsappView(rec: StoreWhatsappRecord | undefined) {
    if (!rec) return { phone: null, verified: false, challengeId: null };
    return {
      phone:
        rec.challengeId && rec.pendingPhone
          ? maskPhone(rec.pendingPhone)
          : rec.verified
            ? rec.phone
            : null,
      verified: rec.verified,
      challengeId: rec.challengeId,
    };
  }

  /** GET /v1/me/store/whatsapp */
  async getStoreWhatsapp(authorization: string | undefined) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (!this.whatsappOn()) return this.whatsappOff();
    return ok(this.storeWhatsappView(this.db.storeWhatsapp[[...ctx.slugs][0]!]));
  }

  /** PUT /v1/me/store/whatsapp: sends a code to the new number (or removes it with null). */
  async startStoreWhatsapp(authorization: string | undefined, body: Record<string, unknown>) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (!this.whatsappOn()) return this.whatsappOff();
    const slugs = [...ctx.slugs];
    if (body.phone === null) {
      for (const slug of slugs) delete this.db.storeWhatsapp[slug];
      await this.persist();
      return ok(this.storeWhatsappView(undefined));
    }
    const phone = nigerianE164(body.phone);
    if (!phone) {
      return err(400, 'VALIDATION_ERROR', 'Enter a Nigerian mobile number.', {
        fields: { phone: 'Enter a Nigerian mobile number.' },
      });
    }
    const challengeId = this.id('wac');
    for (const slug of slugs) {
      this.db.storeWhatsapp[slug] = {
        phone: null,
        pendingPhone: phone,
        verified: false,
        challengeId,
        tries: 0,
      };
    }
    logger.sensitive(`Mock WhatsApp code for ${phone}: ${WHATSAPP_MOCK_CODE}`);
    await this.persist();
    return ok(this.storeWhatsappView(this.db.storeWhatsapp[slugs[0]!]));
  }

  /** POST /v1/me/store/whatsapp/verify */
  async verifyStoreWhatsapp(authorization: string | undefined, body: Record<string, unknown>) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (!this.whatsappOn()) return this.whatsappOff();
    const slugs = [...ctx.slugs];
    const rec = this.db.storeWhatsapp[slugs[0]!];
    if (!rec?.challengeId || rec.challengeId !== body.challengeId) {
      return err(409, 'CHALLENGE_EXPIRED', 'That code has expired. Send a new one.');
    }
    if (rec.tries >= WHATSAPP_CODE_TRIES) {
      return err(429, 'RATE_LIMITED', 'Too many wrong codes. Send a new one.');
    }
    if (body.code !== WHATSAPP_MOCK_CODE) {
      for (const slug of slugs) {
        const r = this.db.storeWhatsapp[slug];
        if (r) r.tries++;
      }
      await this.persist();
      return err(400, 'INVALID_CODE', 'That code isn’t right. Check the message and try again.', {
        fields: { code: 'That code isn’t right.' },
      });
    }
    for (const slug of slugs) {
      this.db.storeWhatsapp[slug] = {
        phone: rec.pendingPhone,
        pendingPhone: null,
        verified: true,
        challengeId: null,
        tries: 0,
      };
    }
    await this.persist();
    return ok(this.storeWhatsappView(this.db.storeWhatsapp[slugs[0]!]));
  }

  // ── Admin (Part B; the admin mock checks roles, reasons, versions and audits) ──

  /** The admin's view of one order (no pickup code, no address or phone). */
  /** R11: what the reviews mock needs to decide eligibility (the first line is the product). */
  async reviewFacts(orderId: string) {
    await this.ensureLoaded();
    const o = this.db.orders[orderId];
    if (!o) return null;
    const line = o.lines[0];
    return {
      state: o.state,
      confirmedAt: o.confirmedAt,
      productId: line?.productId ?? null,
      variantLabel: line?.variantLabel ?? null,
    };
  }

  async adminView(orderId: string) {
    await this.ensureLoaded();
    await this.tick();
    const o = this.db.orders[orderId];
    if (!o || o.state === 'pending') return null;
    const m = (await this.options.orders.physicalMoney(o.orderId))!;
    const buyer = await this.options.auth.findUserById(o.userId);
    const store = await this.storeOf(o.storeSlug);
    const open = ['dispatched', 'delivered', 'returned'].includes(o.state);
    const problemOpen = o.problem?.status === 'open';
    return {
      id: o.orderId,
      version: o.timeline.length + 1,
      number: o.number,
      status: m.status,
      stage: this.stage(o),
      buyer: { userId: o.userId, firstName: buyer?.displayName?.split(' ')[0] ?? null },
      sellerId: store?.ownerId ?? null,
      total: money(o.totalKobo),
      delivery: { method: o.delivery.method, label: o.delivery.label },
      fulfilment: this.fulfilment(o, 'admin'),
      timeline: o.timeline.map((e) => ({ ...e })),
      return: await this.returnView(o),
      problem: this.problemView(o),
      release: this.releaseFor(o, 'admin'),
      canForceConfirm:
        (open && o.release === 'held') ||
        (problemOpen && o.state === 'confirmed') ||
        (o.state === 'returned' && o.release === 'released'),
      canRefund: !['pending', 'refunded'].includes(o.state),
      needsNexa: problemOpen || o.returnRec?.status === 'escalated',
      createdAt: o.createdAt,
    };
  }

  /** The admin list: newest first, filtered by order status and "needs Nexa". */
  async adminList(filter: { status?: string | null; needsNexa?: boolean | null }) {
    await this.ensureLoaded();
    await this.tick();
    const all = await Promise.all(
      Object.values(this.db.orders)
        .filter((o) => o.state !== 'pending')
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((o) => this.adminView(o.orderId)),
    );
    return all.filter(
      (v): v is NonNullable<typeof v> =>
        v !== null &&
        (!filter.status || v.status === filter.status) &&
        (filter.needsNexa === null ||
          filter.needsNexa === undefined ||
          v.needsNexa === filter.needsNexa),
    );
  }

  /** Admin: Nexa sides with the seller (release the money, close the return or problem). */
  async adminForceConfirm(orderId: string, note: string) {
    await this.ensureLoaded();
    const o = this.db.orders[orderId];
    if (!o) return false;
    this.event(o, 'admin_decided_no_refund', 'admin', note);
    await this.settleForSeller(o, 'admin');
    await this.tellBuyer(o, 'Nexa looked at your order and released the money to the seller.');
    await this.tellSeller(
      o,
      'Nexa decided in your favour. The money is released to your earnings.',
    );
    return true;
  }

  /** Admin: Nexa refunds the buyer in full (stock back only if it never left the seller). */
  async adminRefund(orderId: string, note: string) {
    await this.ensureLoaded();
    const o = this.db.orders[orderId];
    if (!o) return false;
    this.event(o, 'admin_decided_refund', 'admin', note);
    if (o.returnRec && o.returnRec.status !== 'closed') o.returnRec.status = 'refunded';
    const restock = o.state === 'paid' || o.state === 'accepted';
    await this.refundInFull(o, 'nexa', 'admin', restock);
    await this.tellSeller(o, 'Nexa refunded the buyer in full for this order.');
    return true;
  }

  /** Admin: the WhatsApp template log, newest first (the admin mock masks the number). */
  async whatsappLog() {
    await this.ensureLoaded();
    return [...this.db.whatsappLog].reverse().map((m) => ({ ...m, to: maskPhone(m.to) }));
  }

  /** POST …/tracking-updates (self-delivery) */
  async addTracking(authorization: string | undefined, id: string, body: Record<string, unknown>) {
    const { o, error } = await this.ownSale(authorization, id);
    if (error) return error;
    const type = body.event as keyof typeof TRACKING_WORDS;
    if (!(type in TRACKING_WORDS)) return err(400, 'VALIDATION_ERROR', 'Choose an update.');
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > 140)
      return err(400, 'VALIDATION_ERROR', 'Keep the note under 140 characters.');
    if (o.state !== 'dispatched' || o.dispatchMethod !== 'self') {
      return this.notNow('Updates are for orders you are delivering.');
    }
    o.shipment.push({
      id: this.id('se'),
      type,
      at: this.iso(),
      label: TRACKING_WORDS[type],
      note: note || null,
      source: 'seller',
    });
    this.event(
      o,
      'tracking_update',
      'seller',
      note ? `${TRACKING_WORDS[type]}: ${note}` : TRACKING_WORDS[type],
    );
    await this.persist();
    await this.tellBuyer(o, `${TRACKING_WORDS[type]}${note ? `: ${note}` : '.'}`);
    return ok(await this.sellerView(o));
  }

  /** POST …/mark-delivered (self-delivery) */
  async markSaleDelivered(authorization: string | undefined, id: string) {
    const { o, error } = await this.ownSale(authorization, id);
    if (error) return error;
    if (o.state === 'delivered') return ok(await this.sellerView(o));
    if (o.state !== 'dispatched' || o.dispatchMethod !== 'self') {
      return this.notNow('Only orders you deliver yourself can be marked delivered.');
    }
    await this.markDelivered(o, 'seller');
    return ok(await this.sellerView(o));
  }

  /** POST …/confirm-pickup: the right code makes it delivered and confirmed at once (R5-6). */
  async confirmPickup(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ) {
    const { o, error } = await this.ownSale(authorization, id);
    if (error) return error;
    if (o.state === 'confirmed') return ok(await this.sellerView(o));
    if (o.state !== 'dispatched' || o.dispatchMethod !== 'pickup') {
      return this.notNow('This order isn’t waiting for pickup.');
    }
    if (o.pickupTries >= PICKUP_CODE_ATTEMPTS) {
      return err(429, 'RATE_LIMITED', 'Too many wrong codes. Try again in a few minutes.');
    }
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code) || code !== o.pickupCode) {
      o.pickupTries++;
      await this.persist();
      return err(409, 'INVALID_PICKUP_CODE', 'That code isn’t right. Ask the buyer to check it.');
    }
    o.state = 'delivered';
    o.deliveredAt = this.now();
    this.event(o, 'picked_up', 'seller', null);
    await this.confirm(o, 'buyer');
    return ok(await this.sellerView(o));
  }

  // ── Dev settings and tests ────────────────────────────────────────────────

  /** Dev: end an order's hold now (as if 15 minutes passed). */
  async devExpireHold(orderId: string) {
    await this.ensureLoaded();
    const o = this.db.orders[orderId];
    if (!o || o.state !== 'pending') return false;
    o.holdExpiresAt = this.now();
    await this.tick();
    return true;
  }

  /** Dev: every physical order (newest first), for the Dev settings list. */
  /** R6 (analytics): a store's physical order records, as copies (after the timers ran). */
  async analyticsRecords(storeSlug: string): Promise<PhysicalOrderFact[]> {
    await this.ensureLoaded();
    await this.tick();
    return Object.values(this.db.orders).filter((o) => o.storeSlug === storeSlug);
  }

  async devOrders() {
    await this.ensureLoaded();
    await this.tick();
    return Object.values(this.db.orders)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((o) => ({
        id: o.orderId,
        number: o.number,
        state: o.state,
        stage: this.stage(o),
        title: this.titleOf(o),
        storeSlug: o.storeSlug,
        /** Part B: a booked courier is carrying it (Dev settings' courier tools). */
        courierBooked: o.state === 'dispatched' && o.courier !== undefined && o.courier !== null,
      }));
  }

  /** Dev: apply the next courier tracking step now. */
  async devCourierNext(orderId: string) {
    await this.ensureLoaded();
    const o = this.db.orders[orderId];
    const c = o?.courier;
    if (!o || !c || o.state !== 'dispatched') return false;
    const provider = this.couriers.providers.find((p) => p.key === c.providerKey);
    const steps = (() => {
      try {
        return provider?.tracking(c.trackingNumber) ?? [];
      } catch {
        return [];
      }
    })();
    const next = steps[c.step];
    if (!next) return false;
    c.bookedAt = this.now() - hours(next.afterHours);
    await this.tick();
    return true;
  }

  /** Dev: the courier brings it back to the seller (dispatched courier orders): full refund. */
  async devReturnToSender(orderId: string) {
    await this.ensureLoaded();
    const o = this.db.orders[orderId];
    if (!o || o.state !== 'dispatched' || o.dispatchMethod !== 'courier') return false;
    o.shipment.push({
      id: this.id('se'),
      type: 'returned_to_sender',
      at: this.iso(),
      label: 'Returned to the seller',
      note: null,
      source: 'courier',
    });
    this.event(o, 'returned_to_sender', 'system', null);
    await this.refundInFull(o, 'returned_to_sender', 'system', true);
    return true;
  }

  /** Dev: the courier provider's API is down (or back). */
  devSetCourierDown(down: boolean) {
    for (const p of this.couriers.providers) {
      if (p instanceof MockExpressCourier) p.down = down;
    }
  }

  /** Dev and tests: the next courier booking fails once. */
  devFailNextBooking() {
    for (const p of this.couriers.providers) {
      if (p instanceof MockExpressCourier) p.failNextBooking = true;
    }
  }

  courierDown() {
    return this.couriers.status().providers.some((p) => !p.up);
  }

  /** Dev: the WhatsApp provider is down (messages fail) or back. */
  async devSetWhatsappDown(down: boolean) {
    await this.ensureLoaded();
    this.db.whatsappDown = down;
    await this.persist();
  }

  async whatsappDown() {
    await this.ensureLoaded();
    return this.db.whatsappDown;
  }

  /** Tests: the stored state of one order. */
  async stateOf(orderId: string): Promise<{ state: PhysicalState; status: OrderStatus } | null> {
    await this.ensureLoaded();
    const o = this.db.orders[orderId];
    const m = await this.options.orders.physicalMoney(orderId);
    return o && m ? { state: o.state, status: m.status } : null;
  }

  /** Tests and Dev: the buyer's pickup code (as if read off their phone). */
  async pickupCodeOf(orderId: string) {
    await this.ensureLoaded();
    return this.db.orders[orderId]?.pickupCode ?? null;
  }
}
