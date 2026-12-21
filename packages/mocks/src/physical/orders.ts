import {
  ACCEPT_REMINDER_MS,
  ACCEPT_WINDOW_MS,
  ADDRESSES_MAX,
  AUTO_CONFIRM_COURIER_DAYS,
  AUTO_CONFIRM_SELF_DAYS,
  CART_LINE_MAX_QUANTITY,
  DELIVERY_QUOTE_TTL_MS,
  PICKUP_CODE_ATTEMPTS,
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
  type PhysicalStage,
  type SellerOrder,
  type SellerOrderPage,
  type SellerOrderTab,
  type ShipmentEvent,
  type TimelineEvent,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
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
import type { MockPhysicalServer } from './server';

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
 *   auto-confirm too. Couriers, returns and WhatsApp come with Part B.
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
  /** Days for self-delivery ETA, kept for the order. */
  pickup: { location: string; hours: string } | null;
  expiresAt: number;
  available: boolean;
  unavailableCode: string | null;
  unavailableReason: string | null;
};

type PhysicalState =
  | 'pending'
  | 'paid'
  | 'accepted'
  | 'dispatched'
  | 'delivered'
  | 'confirmed'
  | 'returned'
  | 'refunded';

type OrderRecordR5 = {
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
  refundedBecause: 'declined' | 'accept_window' | 'sold_out' | null;
  whatsappUpdates: boolean;
  createdAt: number;
};

type Db = {
  carts: Record<string, CartRecord>;
  addresses: Record<string, AddressRecord>;
  quotes: Record<string, QuoteRecord>;
  orders: Record<string, OrderRecordR5>;
  /** `${userId}:${key}` → the order and what was asked (Idempotency-Key). */
  keys: Record<string, { orderId: string; fingerprint: string }>;
  seq: number;
  numberSeq: number;
};

const freshDb = (): Db => ({
  carts: {},
  addresses: {},
  quotes: {},
  orders: {},
  keys: {},
  seq: 1,
  numberSeq: 4820,
});

export type MockPhysicalOrderServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  physical: MockPhysicalServer;
  orders: MockOrderServer;
  earnings: MockEarningsServer;
  persistence: MockPersistence;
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
  private db: Db = freshDb();
  private loaded: Promise<void> | null = null;
  private notify: Notify = async () => {};
  private readonly random: () => number;

  constructor(private readonly options: MockPhysicalOrderServerOptions) {
    this.random = options.random ?? Math.random;
    options.auth.onReset(() => this.reset());
    options.orders.setPhysicalPolicy({
      stillPayable: (id) => this.stillPayable(id),
      onPaid: (id) => this.onPaid(id),
      info: (id) => this.buyerInfo(id),
      events: (id) => this.buyerEvents(id),
      visible: () => this.on(),
    });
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
        if (json) this.db = { ...freshDb(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = freshDb();
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock physical orders could not be saved'));
  }

  async reset() {
    this.db = freshDb();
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
    const { user, error } = await this.user(authorization);
    if (error) return error;
    return ok({
      data: this.addressesOf(user.id).map((a) => this.addressView(a)),
      nextCursor: null,
    });
  }

  /** POST /v1/me/addresses */
  async createAddress(authorization: string | undefined, body: Partial<AddressInput>) {
    const { user, error } = await this.user(authorization);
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
    const { user, error } = await this.user(authorization);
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
    const { user, error } = await this.user(authorization);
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
      courier: null,
      pickup: q.pickup,
      expiresAt: this.iso(q.expiresAt),
      available: q.available,
      unavailableCode: q.unavailableCode,
      unavailableReason: q.unavailableReason,
    };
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
        pickup: null,
        available: serves,
        unavailableCode: serves ? null : 'ADDRESS_NOT_SERVICEABLE',
        unavailableReason: serves
          ? null
          : `The seller doesn’t deliver to ${areaName(address.state)}. Choose pickup or another address.`,
      });
    }
    // Local delivery is cheaper than nationwide where both serve the address: offer the
    // cheapest working option of each method first (the server's order).
    quotes.sort((a, b) =>
      a.available === b.available ? (a.feeKobo ?? 0) - (b.feeKobo ?? 0) : a.available ? -1 : 1,
    );
    for (const q of quotes) this.db.quotes[q.id] = q;
    return quotes;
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
    const fingerprint = JSON.stringify([body.cartVersion, body.quoteId, body.addressId ?? null]);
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
    if (quote.method !== 'pickup' && (!address || address.userId !== user.id)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a delivery address.');
    }
    if (quote.expiresAt <= this.now() || quote.cartVersion !== cart.version) {
      const fresh = await this.makeQuotes(
        user.id,
        cart,
        quote.method === 'pickup' ? null : address!,
      );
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
    if (quote.method !== 'pickup' && quote.addressId !== addressId) {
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
      // The one fee rule, on the items only: the delivery fee goes to whoever delivers.
      feeKobo: platformFeeKobo(subtotalKobo),
      key,
      fingerprint,
    });
    if ('conflict' in created) {
      for (const h of holds) await this.options.physical.release(h.ref);
      return err(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for a different checkout.');
    }
    const orderId = created.order.id;
    this.db.keys[`${user.id}:${key}`] = { orderId, fingerprint };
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
      address: quote.method === 'pickup' || !address ? null : this.addressView(address),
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
      whatsappUpdates: false,
      createdAt: this.now(),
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
        await this.confirm(o, 'system', o.autoConfirmAt);
        changed = true;
      }
    }
    if (changed) await this.persist();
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

  /** Delivered → confirmed (buyer or automatic): the only place money is released. */
  private async confirm(o: OrderRecordR5, actor: 'buyer' | 'system', at = this.now()) {
    o.state = 'confirmed';
    o.confirmedAt = at;
    o.release = 'released';
    o.autoConfirmAt = null;
    this.event(o, actor === 'buyer' ? 'confirmed_received' : 'auto_confirmed', actor, null, at);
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

  private async markDelivered(o: OrderRecordR5, actor: TimelineEvent['actor']) {
    const days =
      o.dispatchMethod === 'courier' ? AUTO_CONFIRM_COURIER_DAYS : AUTO_CONFIRM_SELF_DAYS;
    o.state = 'delivered';
    o.deliveredAt = this.now();
    o.autoConfirmAt = o.deliveredAt + days * DAY;
    o.shipment.push({
      id: this.id('se'),
      type: 'delivered',
      at: this.iso(),
      label: 'Delivered',
      note: null,
      source: actor === 'seller' ? 'seller' : 'system',
    });
    this.event(o, 'delivered', actor, null);
    await this.options.earnings.setReleaseLabel(
      o.orderId,
      `Releases when the buyer confirms, or automatically on ${dayWords(o.autoConfirmAt)}.`,
    );
    await this.options.orders.setPhysicalStatus(o.orderId, 'delivered');
    await this.persist();
    await this.tellBuyer(
      o,
      `${o.storeName} says your order was delivered. Tap “I’ve received it” if all is well.`,
    );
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
        return 'Return in progress.';
      case 'cancelled':
        return o.state === 'refunded'
          ? `Cancelled. ${naira(o.totalKobo)} is being refunded to you in full.`
          : 'The hold on your items ended before payment. Nothing was charged.';
    }
  }

  private fulfilment(o: OrderRecordR5, viewer: 'buyer' | 'seller'): Fulfilment {
    return {
      method: o.delivery.method,
      acceptBy: o.state === 'paid' && o.acceptBy ? this.iso(o.acceptBy) : null,
      packedAt: o.packedAt ? this.iso(o.packedAt) : null,
      dispatchedAt: o.dispatchedAt ? this.iso(o.dispatchedAt) : null,
      deliveredAt: o.deliveredAt ? this.iso(o.deliveredAt) : null,
      confirmedAt: o.confirmedAt ? this.iso(o.confirmedAt) : null,
      autoConfirmAt: o.autoConfirmAt ? this.iso(o.autoConfirmAt) : null,
      // R5-10: the rider's phone is shown to the buyer (and the seller, who entered it).
      rider: o.rider ? { ...o.rider } : null,
      courier: null,
      trackingNumber: null,
      trackingUrl: null,
      etaLabel: o.state === 'dispatched' ? o.delivery.etaLabel : null,
      // R5-6: only the buyer ever sees the pickup code.
      pickupCode: viewer === 'buyer' && o.state === 'dispatched' ? o.pickupCode : null,
      pickup: o.pickup,
      proofPhotoUrl: null,
      events: o.shipment.map((e) => ({ ...e })),
    };
  }

  private releaseFor(o: OrderRecordR5, viewer: 'buyer' | 'seller') {
    const label =
      o.release === 'not_paid'
        ? 'Not paid yet.'
        : o.release === 'released'
          ? viewer === 'buyer'
            ? 'Paid to the seller.'
            : 'Released to your earnings.'
          : o.release === 'refunded'
            ? 'Refunded to the buyer in full.'
            : o.release === 'reversed'
              ? 'Taken back from your earnings.'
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
      statusLine: this.buyerStatusLine(o),
      fulfilment: this.fulfilment(o, 'buyer'),
      release: this.releaseFor(o, 'buyer'),
      can: {
        confirmReceived: o.state === 'delivered',
        requestReturn: false, // Part B
        reportProblem: false, // Part B
        pay: o.state === 'pending' && !o.holdReleased && o.holdExpiresAt > this.now(),
      },
      buyerProtection:
        o.release === 'released'
          ? 'You confirmed your order, so the seller has been paid.'
          : 'Your money is held until you confirm you got your order.',
      whatsappUpdates: o.whatsappUpdates,
      sellerWhatsapp: null, // Part B
      returnWindowEndsAt: null, // Part B
      return: null,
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
          : 'Send it: add the rider’s name and phone.';
      case 'in_transit':
        return 'On the way. Add updates, then mark it delivered.';
      case 'ready_for_pickup':
        return `Waiting for ${buyerFirst} to collect it. Ask for their 6-digit code.`;
      case 'delivered':
        return `Delivered. The money is released when ${buyerFirst} confirms, or automatically.`;
      case 'done':
        return 'Completed. The money is in your earnings.';
      case 'returns':
        return 'Return in progress.';
      default:
        return o.refundedBecause === 'declined'
          ? 'You declined this order. The buyer was refunded in full.'
          : o.refundedBecause === 'accept_window'
            ? 'Not accepted in time. The buyer was refunded in full.'
            : 'Cancelled. The buyer was refunded in full.';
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
    const first = buyer?.displayName?.split(' ')[0] ?? 'The buyer';
    // R5-10: the full address and the buyer's phone only after accepting (and while the
    // order is open); before, the first name and area only.
    const accepted = ['accepted', 'dispatched', 'delivered'].includes(o.state);
    const area = o.address ? `${o.address.lga}, ${o.address.stateName}` : null;
    const pickup = o.delivery.method === 'pickup';
    const packed = o.packedAt !== null;
    return {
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
      statusLine: this.sellerStatusLine(o, first),
      can: {
        accept: o.state === 'paid',
        decline: o.state === 'paid',
        pack: o.state === 'accepted' && !packed,
        dispatch:
          o.state === 'accepted' && packed
            ? pickup
              ? ['pickup']
              : this.options.flagOn?.('courierDelivery')
                ? ['self', 'courier']
                : ['self']
            : [],
        addTrackingUpdate: o.state === 'dispatched' && o.dispatchMethod === 'self',
        markDelivered: o.state === 'dispatched' && o.dispatchMethod === 'self',
        confirmPickup: o.state === 'dispatched' && o.dispatchMethod === 'pickup',
        handleReturn: false, // Part B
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
      return: null,
      createdAt: this.iso(o.createdAt),
      paidAt: o.paidAt ? this.iso(o.paidAt) : null,
    };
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
    if (method === 'courier') {
      return err(
        409,
        'COURIER_BOOKING_FAILED',
        'Courier booking isn’t available yet. Deliver it yourself and add the rider.',
      );
    }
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
    return ok(await this.sellerView(o));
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
      }));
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
