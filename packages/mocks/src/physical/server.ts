import {
  PHYSICAL_PHOTOS_MAX,
  STOCK_RESERVATION_MS,
  type DeliveryOption,
  type DeliverySettings,
  type InventoryItem,
  type ListingSuggestion,
  type NotificationEvent,
  type NotificationTarget,
  type StockAdjustRequest,
  type StockMovement,
  type VariantsRequest,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { ProductRecord } from '../fixtures';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import {
  checkVariants,
  cleanDelivery,
  DELIVERY_AREAS,
  deliveryProblem,
  PHYSICAL_CATEGORIES,
  PHYSICAL_NOT_ALLOWED,
  stockRows,
  stockStatus,
  variantLabel,
  type MovementRecord,
  type PhysicalRecord,
  type VariantRecord,
} from '../products/physical';
import { KEMI_DELIVERY, KEMI_STORE } from '../fixtures/kemi';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { coverVariants } from '../fixtures/image-variants';
import { featureOff } from '../feature-off';

/**
 * Fake physical-products backend (R4, proposed). Stock is the server's truth: every change is
 * a movement with a reason; `expectedStock` stops two devices overwriting each other; buyers
 * only see availability. Checkouts hold stock for 15 minutes (`reserve`); the real API must
 * do this inside a database transaction with row locks (docs/launch-readiness.md). Title and
 * category suggestions stand in for the server's vision model.
 */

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
const notFound = () => err(404, 'NOT_FOUND', 'We couldn’t find that item.');
const unavailable = () => featureOff('Physical products aren’t available yet.');

type Reservation = {
  ref: string;
  productId: string;
  itemId: string;
  quantity: number;
  expiresAt: number;
};

type Alert = { userId: string; productId: string; variantId: string | null; createdAt: string };

type Db = {
  /** store slug → delivery defaults */
  defaults: Record<string, DeliveryOption[]>;
  alerts: Alert[];
  reservations: Reservation[];
  /** `${userId}:${key}` → the adjust result already given (Idempotency-Key). */
  idempotent: Record<string, { itemId: string; body: unknown }>;
};

/** Adaeze sells a few physical things in the fixtures (store `adaezeprints`). */
const fixtureDefaults = (): Db['defaults'] => ({
  adaezeprints: cleanDelivery([
    {
      kind: 'pickup',
      areas: ['lagos'],
      fee: null,
      etaDays: null,
      note: 'Yaba, weekdays after 4pm.',
    },
    {
      kind: 'local_delivery',
      areas: ['lagos'],
      fee: { amountKobo: 250_000, currency: 'NGN' },
      etaDays: { min: 1, max: 2 },
      note: null,
    },
    {
      kind: 'nationwide',
      areas: [],
      fee: { amountKobo: 500_000, currency: 'NGN' },
      etaDays: { min: 3, max: 5 },
      note: null,
    },
  ]),
  // R6: Kemi Threads (fixtures/kemi.ts).
  [KEMI_STORE]: cleanDelivery(KEMI_DELIVERY),
});

const freshDb = (): Db => ({
  defaults: fixtureDefaults(),
  alerts: [],
  reservations: [],
  idempotent: {},
});

/** Words a photo's file name might carry → what the "vision model" would say. */
const VISION: { re: RegExp; title: string; category: string; tags: string[] }[] = [
  {
    re: /wig|hair|bundle|braid/,
    title: 'Human hair wig, shoulder length',
    category: 'hair-wigs',
    tags: ['wig', 'hair'],
  },
  {
    re: /dress|ankara|gown|kaftan|agbada/,
    title: 'Ankara dress, made to fit',
    category: 'fashion',
    tags: ['ankara', 'dress'],
  },
  {
    re: /shoe|sneaker|heel|slipper|sandal/,
    title: 'Leather slippers, handmade',
    category: 'fashion',
    tags: ['shoes', 'leather'],
  },
  { re: /bag|tote|purse/, title: 'Ankara tote bag', category: 'fashion', tags: ['bag', 'ankara'] },
  {
    re: /phone|iphone|case|charger|earpiece|airpod/,
    title: 'Phone case with card holder',
    category: 'phones-accessories',
    tags: ['phone', 'case'],
  },
  {
    re: /cable|powerbank|power-bank|speaker/,
    title: 'Power bank, 20,000 mAh',
    category: 'electronics-accessories',
    tags: ['power bank'],
  },
  { re: /book|novel|planner|notebook/, title: 'Paperback book', category: 'books', tags: ['book'] },
  {
    re: /cream|lipstick|serum|makeup|perfume|soap/,
    title: 'Shea butter body cream',
    category: 'beauty',
    tags: ['skincare', 'shea'],
  },
  {
    re: /bead|painting|craft|adire/,
    title: 'Hand-dyed adire fabric, 2 yards',
    category: 'arts-crafts',
    tags: ['adire', 'handmade'],
  },
  {
    re: /jersey|boot|football|gym/,
    title: 'Football jersey',
    category: 'sports-gear',
    tags: ['jersey', 'football'],
  },
];

export type MockPhysicalServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  persistence: MockPersistence;
  now?: () => number;
  flagOn?: (flag: string) => boolean;
};

type Notify = (e: {
  event: NotificationEvent;
  userId: string;
  target: NotificationTarget;
  productTitle: string;
}) => Promise<void>;

export class MockPhysicalServer {
  private db: Db = freshDb();
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private flagSource: (flag: string) => boolean;
  private notify: Notify = async () => {};
  private seq = 1;
  /** Dev settings: the vision model is down (SUGGESTION_UNAVAILABLE). */
  suggestionsDown = false;

  constructor(private readonly options: MockPhysicalServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.flagSource = (flag) => options.flagOn?.(flag) ?? false;
    options.auth.onReset(() => this.reset());
    options.products.attachPhysical(this, {
      reservedOf: (itemId) => this.reservedOf(itemId),
      deliveryDefaultsOf: async (slug) => {
        await this.ensureLoaded();
        return this.db.defaults[slug] ?? [];
      },
      onStockChange: (product, before) => void this.stockChanged(product, before),
    });
  }

  setNotifier(notify: Notify) {
    this.notify = notify;
  }

  private on() {
    return this.flagSource('physicalProducts');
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
      .catch(() => logger.warn('Mock physical products could not be saved'));
  }

  async reset() {
    this.db = freshDb();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private iso(ms = this.now()) {
    return new Date(ms).toISOString();
  }

  // ── Catalogue data ────────────────────────────────────────────────────────

  categories() {
    return ok({
      data: PHYSICAL_CATEGORIES.map(({ slug, name, description }) => ({ slug, name, description })),
      nextCursor: null,
      notAllowed: PHYSICAL_NOT_ALLOWED,
    });
  }

  areas() {
    return ok({ data: DELIVERY_AREAS, nextCursor: null });
  }

  // ── Listing ───────────────────────────────────────────────────────────────

  private async own(authorization: string | undefined, id: string) {
    if (!this.on()) return { error: unavailable() };
    await this.ensureLoaded();
    const ctx = await this.options.products.ownPhysical(authorization, id);
    if (ctx.error) return { error: ctx.error };
    return { product: ctx.product, phys: ctx.product.physical!, store: ctx.store, user: ctx.user };
  }

  /** POST /v1/products/{id}/suggestions: a stand-in for the server's vision model. */
  async suggest(authorization: string | undefined, id: string, photoId: unknown) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const asset = ctx.product.assets.find((a) => a.id === photoId && a.kind === 'photo');
    if (!asset || !ctx.phys.photoIds.includes(asset.id)) {
      return err(400, 'VALIDATION_ERROR', 'Choose one of this product’s photos.');
    }
    const down = () =>
      err(
        503,
        'SUGGESTION_UNAVAILABLE',
        'We couldn’t suggest anything from this photo. Type your own title.',
      );
    if (this.suggestionsDown) return down();
    const name = asset.fileName.toLowerCase();
    const hit = VISION.find((v) => v.re.test(name));
    if (hit) {
      return ok<ListingSuggestion>({
        title: hit.title,
        categorySlug: hit.category,
        tags: hit.tags,
        confidence: 'high',
      });
    }
    // Camera photos have no telling name: the mock "model" makes a modest guess, or none.
    const n = [...asset.id].reduce((a, c) => a + c.charCodeAt(0), 0);
    if (n % 4 === 0) return down();
    const guess = VISION[n % VISION.length]!;
    return ok<ListingSuggestion>({
      title: guess.title,
      categorySlug: guess.category,
      tags: guess.tags.slice(0, 1),
      confidence: n % 3 === 0 ? 'medium' : 'low',
    });
  }

  /** PUT /v1/products/{id}/photos: order (first = cover); left-out photos are removed. */
  async arrangePhotos(authorization: string | undefined, id: string, order: unknown) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    if (!Array.isArray(order) || order.some((p) => typeof p !== 'string')) {
      return err(400, 'VALIDATION_ERROR', 'Send the photo ids in order.');
    }
    if (order.length > PHYSICAL_PHOTOS_MAX) {
      return err(400, 'TOO_MANY_PHOTOS', 'You can add up to 5 photos.');
    }
    const ids = order as string[];
    if (new Set(ids).size !== ids.length || ids.some((p) => !ctx.phys.photoIds.includes(p))) {
      return err(400, 'VALIDATION_ERROR', 'That photo isn’t on this product.');
    }
    if (ids.length === 0 && ctx.product.state !== 'draft') {
      return err(400, 'VALIDATION_ERROR', 'A live product needs at least one photo.');
    }
    const removed = new Set(ctx.phys.photoIds.filter((p) => !ids.includes(p)));
    ctx.phys.photoIds = ids;
    ctx.product.assets = ctx.product.assets.filter((a) => !removed.has(a.id));
    const first = ctx.product.assets.find((a) => a.id === ids[0]);
    ctx.product.coverAssetId = first?.id ?? null;
    ctx.product.coverUrl = first?.storageUri ?? null;
    await this.options.products.savePhysical(ctx.product);
    return ok(this.options.products.ownViewOf(ctx.product));
  }

  /** PUT /v1/products/{id}/variants. */
  async setVariants(authorization: string | undefined, id: string, body: VariantsRequest) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { product, phys } = ctx;
    if (!Number.isInteger(body?.expectedVersion)) {
      return err(400, 'VALIDATION_ERROR', 'Send the version you edited.');
    }
    if (body.expectedVersion !== phys.version) {
      return err(409, 'STALE_VERSION', 'This product changed on another device. Reload it.');
    }
    const checked = checkVariants(body.options, body.variants);
    if ('problem' in checked) {
      const { status, code, message } = checked.problem;
      return err(status, code, message);
    }
    const before = this.options.products.stockBefore(product);
    const keyOf = (values: Record<string, string>) =>
      checked.options.map((o) => (values[o.name] ?? '').toLowerCase()).join('|');
    const oldByKey = new Map(phys.variants.map((v) => [keyOf(v.options), v]));
    const oldById = new Map(phys.variants.map((v) => [v.id, v]));
    const at = this.iso();
    const moves: MovementRecord[] = [];
    const next: VariantRecord[] = checked.variants.map((v) => {
      const old = (v.id && oldById.get(v.id)) || oldByKey.get(keyOf(v.options));
      const id = old?.id ?? this.options.products.newId('var');
      const was = old?.stock ?? 0;
      if (v.stock !== was) {
        moves.push(this.movement(id, v.stock - was, v.stock, 'variants_changed', null, at));
      }
      return {
        id,
        options: v.options,
        priceKobo: v.price?.amountKobo ?? null,
        stock: v.stock,
      };
    });
    const kept = new Set(next.map((v) => v.id));
    for (const old of phys.variants) {
      if (!kept.has(old.id) && old.stock > 0) {
        moves.push(this.movement(old.id, -old.stock, 0, 'variants_changed', 'Removed', at));
      }
    }
    // Going to variants: the single count moves onto them; going back starts at 0.
    if (phys.variants.length === 0 && next.length > 0 && phys.stock > 0) {
      moves.push(this.movement(product.id, -phys.stock, 0, 'variants_changed', null, at));
      phys.stock = 0;
    }
    phys.options = checked.options;
    phys.variants = next;
    phys.version += 1;
    phys.movements.unshift(...moves);
    await this.options.products.savePhysical(product, before);
    return ok(this.options.products.ownViewOf(product));
  }

  private movement(
    itemId: string,
    delta: number,
    stockAfter: number,
    reason: MovementRecord['reason'],
    note: string | null,
    createdAt = this.iso(),
    by = 'You',
  ): MovementRecord {
    return {
      id: this.options.products.newId('mov'),
      itemId,
      delta,
      stockAfter,
      reason,
      note,
      by,
      createdAt,
    };
  }

  // ── Inventory ─────────────────────────────────────────────────────────────

  /** R5: units of a stock row held by open checkouts (the cart's "left" number). */
  reservedOfItem(itemId: string) {
    return this.reservedOf(itemId);
  }

  private reservedOf(itemId: string) {
    const now = this.now();
    return this.db.reservations
      .filter((r) => r.itemId === itemId && r.expiresAt > now)
      .reduce((sum, r) => sum + r.quantity, 0);
  }

  private itemsOf(product: ProductRecord): InventoryItem[] {
    const phys = product.physical!;
    const cover = product.coverUrl ? coverVariants(product.coverUrl) : null;
    return stockRows(product.id, phys).map((row) => {
      const reserved = this.reservedOf(row.itemId);
      return {
        id: row.itemId,
        productId: product.id,
        variantId: row.variantId,
        title: product.title || 'Untitled',
        variantLabel: row.label,
        image: cover,
        stock: row.stock,
        reserved,
        status: stockStatus(Math.max(0, row.stock - reserved), phys.lowStockThreshold),
        lowStockThreshold: phys.lowStockThreshold,
        published: product.state === 'live' || product.state === 'pending_review',
        updatedAt: product.updatedAt,
      };
    });
  }

  private async sellerProducts(authorization: string | undefined) {
    if (!this.on()) return { error: unavailable() };
    await this.ensureLoaded();
    const ctx = await this.options.products.sellerOf(authorization);
    if (ctx.error) return { error: ctx.error };
    return {
      user: ctx.user,
      store: ctx.store,
      products: await this.options.products.physicalOf(ctx.store.slug),
    };
  }

  /** GET /v1/me/inventory: out of stock first, then low, then the rest (by title). */
  async inventory(authorization: string | undefined, query: Map<string, string>) {
    const ctx = await this.sellerProducts(authorization);
    if (ctx.error) return ctx.error;
    const filter = query.get('filter') ?? 'all';
    if (!['all', 'low', 'out'].includes(filter)) {
      return err(400, 'VALIDATION_ERROR', 'Filter by all, low or out.');
    }
    const rank = { out_of_stock: 0, low_stock: 1, in_stock: 2 } as const;
    const all = ctx.products
      .flatMap((p) => this.itemsOf(p))
      .sort(
        (a, b) =>
          rank[a.status] - rank[b.status] ||
          a.title.localeCompare(b.title) ||
          (a.variantLabel ?? '').localeCompare(b.variantLabel ?? ''),
      );
    const counts = {
      all: all.length,
      low: all.filter((i) => i.status === 'low_stock').length,
      out: all.filter((i) => i.status === 'out_of_stock').length,
    };
    const wanted =
      filter === 'low'
        ? all.filter((i) => i.status === 'low_stock')
        : filter === 'out'
          ? all.filter((i) => i.status === 'out_of_stock')
          : all;
    const page = pageOf(wanted, query.get('cursor'), 20);
    if (page.error) return page.error;
    return ok({ data: page.data, nextCursor: page.nextCursor, counts });
  }

  private findRow(products: ProductRecord[], itemId: string) {
    for (const product of products) {
      const phys = product.physical!;
      if (product.id === itemId && phys.variants.length === 0)
        return { product, phys, variant: null };
      const variant = phys.variants.find((v) => v.id === itemId);
      if (variant) return { product, phys, variant };
    }
    return null;
  }

  /** POST /v1/me/inventory/{id}/adjust. */
  async adjust(
    authorization: string | undefined,
    itemId: string,
    body: StockAdjustRequest,
    idempotencyKey: string | undefined,
  ) {
    const ctx = await this.sellerProducts(authorization);
    if (ctx.error) return ctx.error;
    if (!idempotencyKey) {
      return err(400, 'VALIDATION_ERROR', 'Send an Idempotency-Key with each change.');
    }
    const replayKey = `${ctx.user.id}:${idempotencyKey}`;
    const replay = this.db.idempotent[replayKey];
    if (replay) {
      return replay.itemId === itemId
        ? ok(replay.body)
        : err(409, 'IDEMPOTENCY_KEY_REUSED', 'That key was used for another change.');
    }
    const row = this.findRow(ctx.products, itemId);
    if (!row) return notFound();
    const reasons = ['restock', 'correction', 'damaged', 'sold_elsewhere', 'returned', 'other'];
    if (
      !body ||
      (body.mode !== 'set' && body.mode !== 'delta') ||
      !Number.isSafeInteger(body.quantity) ||
      !reasons.includes(body.reason) ||
      !Number.isSafeInteger(body.expectedStock) ||
      (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 140))
    ) {
      return err(
        400,
        'VALIDATION_ERROR',
        'Send set or delta, a whole number, a reason and the stock you saw.',
      );
    }
    const current = row.variant ? row.variant.stock : row.phys.stock;
    if (body.expectedStock !== current) {
      return err(
        409,
        'STOCK_CHANGED',
        `The stock changed to ${current} while you were editing. Check it and try again.`,
        { currentStock: current },
      );
    }
    const next = body.mode === 'set' ? body.quantity : current + body.quantity;
    if (next < 0) return err(400, 'STOCK_NEGATIVE', 'Stock can’t go below 0.');
    const before = this.options.products.stockBefore(row.product);
    if (row.variant) row.variant.stock = next;
    else row.phys.stock = next;
    const move = this.movement(
      itemId,
      next - current,
      next,
      body.reason,
      body.note?.trim() || null,
    );
    if (move.delta !== 0) row.phys.movements.unshift(move);
    await this.options.products.savePhysical(row.product, before);
    const item = this.itemsOf(row.product).find((i) => i.id === itemId)!;
    const result = { item, movement: this.movementView(move) };
    this.db.idempotent[replayKey] = { itemId, body: result };
    await this.persist();
    return ok(result);
  }

  private movementView(m: MovementRecord): StockMovement {
    return {
      id: m.id,
      delta: m.delta,
      stockAfter: m.stockAfter,
      reason: m.reason,
      note: m.note,
      by: m.by,
      createdAt: m.createdAt,
    };
  }

  /** GET /v1/me/inventory/{id}/movements, newest first. */
  async movements(authorization: string | undefined, itemId: string, cursor: string | undefined) {
    const ctx = await this.sellerProducts(authorization);
    if (ctx.error) return ctx.error;
    const row = this.findRow(ctx.products, itemId);
    if (!row) return notFound();
    const all = row.phys.movements
      .filter((m) => m.itemId === itemId)
      .map((m) => this.movementView(m));
    const page = pageOf(all, cursor, 20);
    if (page.error) return page.error;
    return ok({ data: page.data, nextCursor: page.nextCursor });
  }

  // ── Delivery defaults ─────────────────────────────────────────────────────

  async getDefaults(authorization: string | undefined) {
    const ctx = await this.sellerProducts(authorization);
    if (ctx.error) return ctx.error;
    return ok<DeliverySettings>({ options: this.db.defaults[ctx.store.slug] ?? [] });
  }

  /** PUT: saved, and every product that uses the defaults follows. */
  async setDefaults(authorization: string | undefined, body: DeliverySettings) {
    const ctx = await this.sellerProducts(authorization);
    if (ctx.error) return ctx.error;
    const problem = deliveryProblem(body?.options);
    if (problem) return err(400, 'VALIDATION_ERROR', problem);
    const options = cleanDelivery(body.options);
    this.db.defaults[ctx.store.slug] = options;
    await this.persist();
    for (const p of ctx.products) {
      if (p.physical!.delivery.useStoreDefaults) {
        p.physical!.delivery.options = options;
        await this.options.products.savePhysical(p);
      }
    }
    return ok<DeliverySettings>({ options });
  }

  // ── Restock alerts (buyers) ───────────────────────────────────────────────

  private async liveProduct(id: string) {
    const product = await this.options.products.record(id);
    if (!product?.physical || product.state !== 'live') return null;
    return product;
  }

  async requestAlert(authorization: string | undefined, id: string, variantId: unknown) {
    if (!this.on()) return unavailable();
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    const product = await this.liveProduct(id);
    if (!product) return notFound();
    const variant = typeof variantId === 'string' ? variantId : null;
    if (variant && !product.physical!.variants.some((v) => v.id === variant)) return notFound();
    const exists = this.db.alerts.some(
      (a) => a.userId === user.id && a.productId === id && a.variantId === variant,
    );
    if (!exists) {
      this.db.alerts.push({
        userId: user.id,
        productId: id,
        variantId: variant,
        createdAt: this.iso(),
      });
      await this.persist();
    }
    return ok({
      productId: id,
      variantId: variant,
      active: true,
      message: 'We’ll let you know when it’s back.',
    });
  }

  async cancelAlert(authorization: string | undefined, id: string, variantId: string | undefined) {
    if (!this.on()) return unavailable();
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    this.db.alerts = this.db.alerts.filter(
      (a) => !(a.userId === user.id && a.productId === id && a.variantId === (variantId ?? null)),
    );
    await this.persist();
    return { status: 204, body: null } as MockResult;
  }

  /** Whether this signed-in viewer asked to hear about this product (any variant). */
  async hasAlert(authorization: string | undefined, productId: string) {
    if (!authorization) return undefined;
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return undefined;
    return this.db.alerts.some((a) => a.userId === user.id && a.productId === productId);
  }

  // ── Stock alerts ──────────────────────────────────────────────────────────

  private async stockChanged(product: ProductRecord, before: Map<string, number>) {
    if (!product.physical || product.state !== 'live') return;
    await this.ensureLoaded();
    const phys = product.physical;
    const store = await this.options.stores.findStoreRecord(product.storeSlug);
    for (const row of stockRows(product.id, phys)) {
      const was = before.get(row.itemId) ?? 0;
      const now = row.stock;
      const title = row.label ? `${product.title} (${row.label})` : product.title;
      if (store && was > 0 && now === 0) {
        await this.notify({
          event: 'out_of_stock',
          userId: store.ownerId,
          target: { type: 'inventory', id: row.itemId },
          productTitle: title,
        });
      } else if (
        store &&
        now > 0 &&
        now <= phys.lowStockThreshold &&
        was > phys.lowStockThreshold
      ) {
        await this.notify({
          event: 'low_stock',
          userId: store.ownerId,
          target: { type: 'inventory', id: row.itemId },
          productTitle: title,
        });
      }
      if (was === 0 && now > 0) {
        const told = this.db.alerts.filter(
          (a) =>
            a.productId === product.id && (a.variantId === null || a.variantId === row.variantId),
        );
        for (const a of told) {
          await this.notify({
            event: 'back_in_stock',
            userId: a.userId,
            target: { type: 'product', id: `${product.storeSlug}/${product.slug}` },
            productTitle: title,
          });
        }
        this.db.alerts = this.db.alerts.filter((a) => !told.includes(a));
      }
    }
    await this.persist();
  }

  // ── Reservations (mock of the order step; the real API uses row locks) ─────

  /**
   * Holds `quantity` of a row for 15 minutes. Synchronous between the check and the write, so
   * concurrent callers can never take more than is in stock (the concurrency test).
   */
  async reserve(productId: string, variantId: string | null, quantity: number, ref?: string) {
    await this.ensureLoaded();
    const product = await this.options.products.record(productId);
    if (!product?.physical) return notFound();
    return this.reserveNow(product, variantId, quantity, ref);
  }

  private reserveNow(
    product: ProductRecord,
    variantId: string | null,
    quantity: number,
    ref = `rsv_${(this.seq++).toString(36)}`,
  ) {
    const phys = product.physical!;
    const itemId = variantId ?? product.id;
    const stock = variantId
      ? phys.variants.find((v) => v.id === variantId)?.stock
      : phys.variants.length === 0
        ? phys.stock
        : undefined;
    if (stock === undefined) return err(400, 'VALIDATION_ERROR', 'Choose an option.');
    if (!Number.isInteger(quantity) || quantity < 1) {
      return err(400, 'VALIDATION_ERROR', 'Choose how many.');
    }
    this.db.reservations = this.db.reservations.filter((r) => r.expiresAt > this.now());
    if (stock - this.reservedOf(itemId) < quantity) {
      return err(409, 'OUT_OF_STOCK', 'This just sold out.');
    }
    const reservation = {
      ref,
      productId: product.id,
      itemId,
      quantity,
      expiresAt: this.now() + STOCK_RESERVATION_MS,
    };
    this.db.reservations.push(reservation);
    void this.persist();
    return ok({ ref, itemId, expiresAt: this.iso(reservation.expiresAt) });
  }

  /** Payment failed or the buyer left: the units go back at once. */
  async release(ref: string) {
    await this.ensureLoaded();
    this.db.reservations = this.db.reservations.filter((r) => r.ref !== ref);
    await this.persist();
  }

  /** Payment confirmed: stock goes down by the reserved units (a movement "An order"). */
  async commit(ref: string) {
    await this.ensureLoaded();
    const r = this.db.reservations.find((x) => x.ref === ref);
    if (!r || r.expiresAt <= this.now()) return err(409, 'OUT_OF_STOCK', 'The hold ran out.');
    const product = await this.options.products.record(r.productId);
    if (!product?.physical) return notFound();
    const phys = product.physical;
    const variant = phys.variants.find((v) => v.id === r.itemId);
    const before = this.options.products.stockBefore(product);
    const current = variant ? variant.stock : phys.stock;
    const next = current - r.quantity;
    if (next < 0) return err(409, 'OUT_OF_STOCK', 'This just sold out.');
    if (variant) variant.stock = next;
    else phys.stock = next;
    phys.movements.unshift(
      this.movement(r.itemId, -r.quantity, next, 'order', null, this.iso(), 'An order'),
    );
    this.db.reservations = this.db.reservations.filter((x) => x.ref !== ref);
    await this.options.products.savePhysical(product, before);
    await this.persist();
    return ok({ itemId: r.itemId, stock: next });
  }

  /**
   * R5: an order that took stock was refunded before it left (declined, not accepted in
   * time): the units go back, as a movement "Order cancelled".
   */
  async returnStock(productId: string, itemId: string, quantity: number) {
    await this.ensureLoaded();
    const product = await this.options.products.record(productId);
    if (!product?.physical) return;
    const phys = product.physical;
    const variant = phys.variants.find((v) => v.id === itemId);
    if (!variant && itemId !== productId) return; // the option was removed since
    const before = this.options.products.stockBefore(product);
    const next = (variant ? variant.stock : phys.stock) + quantity;
    if (variant) variant.stock = next;
    else phys.stock = next;
    phys.movements.unshift(
      this.movement(
        itemId,
        quantity,
        next,
        'reservation_released',
        'Order cancelled',
        this.iso(),
        'An order',
      ),
    );
    await this.options.products.savePhysical(product, before);
  }

  /** R5: whether a hold is still on (the physical orders mock checks before paying). */
  async holdActive(ref: string) {
    await this.ensureLoaded();
    return this.db.reservations.some((r) => r.ref === ref && r.expiresAt > this.now());
  }

  // ── Admin (read only, Part 7) ─────────────────────────────────────────────

  async adminInventory(productId: string) {
    await this.ensureLoaded();
    const product = await this.options.products.record(productId);
    if (!product?.physical) return null;
    return {
      productId,
      title: product.title,
      items: this.itemsOf(product),
      movements: product.physical.movements
        .slice(0, 50)
        .map((m) => ({ ...this.movementView(m), itemId: m.itemId })),
    };
  }

  /** Words for a row ("Ankara tote (M · Blue)"), for notifications and the admin panel. */
  labelOf(product: ProductRecord, itemId: string) {
    const v = product.physical?.variants.find((x) => x.id === itemId);
    return v
      ? `${product.title} (${variantLabel(product.physical!.options, v.options)})`
      : product.title;
  }
}

/** Offset cursors like the rest of the mock (`cur_…`). */
function pageOf<T>(all: T[], cursor: string | undefined | null, limit: number) {
  const offset = cursor ? (cursor.startsWith('cur_') ? parseInt(cursor.slice(4), 36) : NaN) : 0;
  if (Number.isNaN(offset)) {
    return { error: err(400, 'VALIDATION_ERROR', 'Invalid cursor.') };
  }
  const data = all.slice(offset, offset + limit);
  const next = offset + limit;
  return { data, nextCursor: next < all.length ? `cur_${next.toString(36)}` : null };
}

export type { PhysicalRecord };
