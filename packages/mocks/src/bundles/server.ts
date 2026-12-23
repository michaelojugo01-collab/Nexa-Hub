import {
  BUNDLE_MAX_ITEMS,
  BUNDLE_MIN_ITEMS,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_MIN_PRICE_KOBO,
  PRODUCT_TITLE_MAX,
  R1_MAX_AMOUNT_KOBO,
  type Bundle,
  type BundleCandidate,
  type BundleCover,
  type BundleItem,
  type BundleSummary,
  type BundleUpdate,
  type BundleViewer,
  type OwnBundle,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { bundleFixtures, findProductType, slugify, type ProductRecord } from '../fixtures';
import type { MockLibraryServer } from '../library/server';
import { mockLog as logger } from '../log';
import { platformFeeKobo } from '../orders/fees';
import type { MockPersistence } from '../persistence';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { MOCK_UPLOAD_ORIGIN } from '../stores/server';
import { featureOff } from '../feature-off';

/**
 * R1 bundles (A13, all proposed), acting like the real server:
 * - A seller combines 2 to 20 of their OWN LIVE products at one price. Never a bundle inside a
 *   bundle; pay-what-you-want products can't go in (rule pending, docs/decisions.md).
 * - `worth` is the sum of the items' current prices and the savings are worked out here, never
 *   in the app.
 * - Buying grants an entitlement for every item inside (the orders mock asks `forOrder`); a
 *   buyer who owns some items pays the same price (default, pending) and is told so first;
 *   owning every item answers ALREADY_OWN_ALL.
 * - An item unpublished later stays with past buyers; a live bundle with fewer than 2 live items
 *   left is unpublished by the server.
 * - Behind the `bundles` flag: with it off every bundle endpoint answers 404.
 */

type BundleRecord = {
  id: string;
  slug: string;
  storeSlug: string;
  title: string;
  description: string | null;
  productIds: string[];
  priceKobo: number | null;
  coverImageUrl: string | null;
  state: 'draft' | 'live' | 'unpublished';
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  /** Set when the server unpublished it (too few live items). */
  autoUnpublished?: boolean;
  /** Never published: may be deleted. */
  everPublished: boolean;
};

type Db = { bundles: Record<string, BundleRecord>; seq: number };

export type MockBundleServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  library: MockLibraryServer;
  persistence: MockPersistence;
  flagOn?: (flag: string) => boolean;
  now?: () => number;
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
const notFound = () => err(404, 'NOT_FOUND', 'We couldn’t find that bundle.');

/** The server's rule for buyers who own some items (default, not final). */
export const PARTLY_OWNED_PRICE_NOTE =
  'The bundle price stays the same. The items you already own stay in your library.';

function freshDb(now: number): Db {
  const bundles: Record<string, BundleRecord> = {};
  for (const f of bundleFixtures) {
    const at = new Date(now - f.agoMs).toISOString();
    bundles[f.id] = {
      id: f.id,
      slug: slugify(f.title),
      storeSlug: f.storeSlug,
      title: f.title,
      description: f.description,
      productIds: [...f.productIds],
      priceKobo: f.priceKobo,
      coverImageUrl: null,
      state: f.state,
      createdAt: at,
      updatedAt: at,
      publishedAt: f.state === 'draft' ? null : at,
      everPublished: f.state !== 'draft',
    };
  }
  return { bundles, seq: 1 };
}

export class MockBundleServer {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private flagSource: (flag: string) => boolean;

  constructor(private readonly options: MockBundleServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.db = freshDb(this.now());
    this.flagSource = (flag) => options.flagOn?.(flag) ?? false;
    options.auth.onReset(() => this.reset());
    options.products.setBundleCheck((id) => this.inAnyBundle(id));
  }

  setFlagSource(flagOn: (flag: string) => boolean) {
    this.flagSource = flagOn;
  }

  on() {
    return this.flagSource('bundles');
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
      .catch(() => logger.warn('Mock bundles could not be saved'));
  }

  async reset() {
    this.db = freshDb(this.now());
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private iso(ms = this.now()) {
    return new Date(ms).toISOString();
  }

  // ── Rules ─────────────────────────────────────────────────────────────────

  private async records(ids: string[]) {
    const out: (ProductRecord | undefined)[] = [];
    for (const id of ids) out.push(await this.options.products.record(id));
    return out;
  }

  private itemView(p: ProductRecord): BundleItem {
    return {
      productId: p.id,
      slug: p.slug,
      title: p.title,
      typeName: findProductType(p.typeCode)?.name ?? p.typeCode,
      imageUrl: p.coverUrl,
      price: money(this.options.products.pricingOf(p).priceKobo),
      live: p.state === 'live',
    };
  }

  /** The sum of the items' current prices (the server's "worth"). */
  private worthKobo(items: ProductRecord[]) {
    return items.reduce((t, p) => t + this.options.products.pricingOf(p).priceKobo, 0);
  }

  private savingsPercent(worth: number, price: number | null) {
    if (price === null || worth <= 0 || price >= worth) return null;
    return Math.round(((worth - price) / worth) * 100);
  }

  private cover(b: BundleRecord, items: ProductRecord[]): BundleCover {
    if (b.coverImageUrl) return { mode: 'upload', imageUrls: [b.coverImageUrl] };
    return {
      mode: 'collage',
      imageUrls: items
        .map((p) => p.coverUrl)
        .filter((u): u is string => !!u)
        .slice(0, 4),
    };
  }

  /** Why a product can't go in this seller's bundle, or null. */
  private itemProblem(
    id: string,
    p: ProductRecord | undefined,
    storeSlug: string,
  ): { code: string; message: string } | null {
    if (id.startsWith('bdl_')) {
      return {
        code: 'BUNDLE_CANNOT_CONTAIN_BUNDLE',
        message: 'A bundle can’t contain another bundle.',
      };
    }
    if (!p || p.storeSlug !== storeSlug) {
      return {
        code: 'BUNDLE_ITEM_NOT_OWNED_BY_SELLER',
        message: 'You can only bundle your own products.',
      };
    }
    if (p.state !== 'live') {
      return {
        code: 'BUNDLE_ITEM_NOT_LIVE',
        message: `“${p.title}” isn’t live. Publish it first.`,
      };
    }
    if (p.contentMode === 'PHYSICAL' || p.contentMode === 'SERVICE') {
      return {
        code: 'BUNDLE_ITEM_NOT_DIGITAL',
        message: 'Only digital products can go in a bundle.',
      };
    }
    if (p.pricingMode === 'pwyw') {
      return {
        code: 'BUNDLE_ITEM_PAY_WHAT_YOU_WANT',
        message: 'Pay-what-you-want products can’t go in a bundle.',
      };
    }
    return null;
  }

  /** The first item problem of a list (with every product id that has it). */
  private async itemsError(ids: string[], storeSlug: string) {
    const records = await this.records(ids);
    const problems = ids.map((id, i) => ({
      id,
      problem: this.itemProblem(id, records[i], storeSlug),
    }));
    const first = problems.find((p) => p.problem)?.problem;
    if (!first) return null;
    const productIds = problems.filter((p) => p.problem?.code === first.code).map((p) => p.id);
    return err(400, first.code, first.message, { productIds });
  }

  /** A live bundle with fewer than 2 live items left is taken off sale (past buyers keep all). */
  private async settle(b: BundleRecord) {
    if (b.state !== 'live') return false;
    const live = (await this.records(b.productIds)).filter((p) => p?.state === 'live');
    if (live.length >= BUNDLE_MIN_ITEMS) return false;
    b.state = 'unpublished';
    b.autoUnpublished = true;
    b.updatedAt = this.iso();
    return true;
  }

  private async settleAll() {
    let changed = false;
    for (const b of Object.values(this.db.bundles)) changed = (await this.settle(b)) || changed;
    if (changed) await this.persist();
  }

  /** Items as a buyer sees them: the live ones (unpublished items leave the bundle for new buyers). */
  private async liveItems(b: BundleRecord) {
    return (await this.records(b.productIds)).filter(
      (p): p is ProductRecord => !!p && p.state === 'live',
    );
  }

  private async storeOf(slug: string) {
    return (await this.options.stores.allStoreRecords()).find((s) => s.slug === slug);
  }

  private async summary(b: BundleRecord): Promise<BundleSummary> {
    const items = await this.liveItems(b);
    const worth = this.worthKobo(items);
    const pct = this.savingsPercent(worth, b.priceKobo);
    const store = await this.storeOf(b.storeSlug);
    return {
      id: b.id,
      slug: b.slug,
      title: b.title,
      cover: this.cover(b, items),
      price: money(b.priceKobo ?? 0),
      worthLabel: `Worth ${naira(worth)}`,
      savingsLabel: pct ? `Save ${pct}%` : null,
      itemCount: items.length,
      store: { slug: b.storeSlug, name: store?.name ?? b.storeSlug },
    };
  }

  private async ownView(b: BundleRecord): Promise<OwnBundle> {
    const records = (await this.records(b.productIds)).filter((p): p is ProductRecord => !!p);
    const worth = records.length ? this.worthKobo(records) : null;
    const pct = worth === null ? null : this.savingsPercent(worth, b.priceKobo);
    const fee = b.priceKobo ? platformFeeKobo(b.priceKobo) : null;
    return {
      id: b.id,
      slug: b.slug,
      state: b.state,
      title: b.title,
      description: b.description,
      cover: this.cover(b, records),
      items: records.map((p) => this.itemView(p)),
      price: b.priceKobo === null ? null : money(b.priceKobo),
      worth: worth === null ? null : money(worth),
      worthLabel: worth === null ? null : `Worth ${naira(worth)}`,
      savingsLabel: pct ? `Buyers save ${pct}%` : null,
      youReceive:
        b.priceKobo && fee !== null
          ? {
              price: money(b.priceKobo),
              fee: money(fee),
              youReceive: money(Math.max(0, b.priceKobo - fee)),
              label: '5% + ₦10 per sale',
            }
          : null,
      publishedAt: b.publishedAt,
      updatedAt: b.updatedAt,
      url: b.state === 'live' ? `https://nexahub.app/${b.storeSlug}/bundles/${b.slug}` : null,
    };
  }

  private async viewer(b: BundleRecord, userId: string | null): Promise<BundleViewer | null> {
    if (!userId) return null;
    const items = await this.liveItems(b);
    const store = await this.storeOf(b.storeSlug);
    let owned = 0;
    for (const p of items) {
      if (await this.options.library.activeEntitlement(userId, p.id)) owned++;
    }
    const ownsAll = items.length > 0 && owned === items.length;
    return {
      ownedCount: owned,
      itemCount: items.length,
      ownershipLabel: owned > 0 ? `You own ${owned} of ${items.length}` : null,
      ownsAll,
      isOwnBundle: store?.ownerId === userId,
      priceNote: owned > 0 && !ownsAll ? PARTLY_OWNED_PRICE_NOTE : null,
    };
  }

  // ── Access ────────────────────────────────────────────────────────────────

  private async seller(authorization: string | undefined) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!this.on()) return { error: featureOff() };
    if (!user.roles.includes('seller')) {
      return { error: err(403, 'NOT_SELLER', 'Start selling first to make bundles.') };
    }
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    if (!store) return { error: err(409, 'STORE_REQUIRED', 'Set up your store first.') };
    return { user, store };
  }

  private async own(authorization: string | undefined, id: string) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return { error: ctx.error };
    const bundle = this.db.bundles[id];
    if (!bundle || bundle.storeSlug !== ctx.store.slug) return { error: notFound() };
    await this.settle(bundle);
    return { ...ctx, bundle };
  }

  private async viewerId(authorization: string | undefined) {
    if (!authorization) return null;
    const { user } = await this.options.auth.resolveUser(authorization);
    return user?.id ?? null;
  }

  private uniqueSlug(storeSlug: string, title: string, selfId: string) {
    const base = slugify(title) || 'bundle';
    let slug = base;
    for (let n = 2; this.slugTaken(storeSlug, slug, selfId); n++) slug = `${base}-${n}`;
    return slug;
  }

  private slugTaken(storeSlug: string, slug: string, selfId: string) {
    return Object.values(this.db.bundles).some(
      (b) => b.storeSlug === storeSlug && b.slug === slug && b.id !== selfId,
    );
  }

  // ── Seller endpoints ──────────────────────────────────────────────────────

  /** GET /v1/bundles */
  async listMine(authorization: string | undefined) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    await this.settleAll();
    const rows = Object.values(this.db.bundles)
      .filter((b) => b.storeSlug === ctx.store.slug)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return ok({ data: await Promise.all(rows.map((b) => this.ownView(b))), nextCursor: null });
  }

  /** R1 checklist: how many bundles (any state) a store has. */
  async countFor(storeSlug: string) {
    await this.ensureLoaded();
    return Object.values(this.db.bundles).filter((b) => b.storeSlug === storeSlug).length;
  }

  /** POST /v1/bundles */
  async create(authorization: string | undefined, body: BundleUpdate | undefined) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const id = `bdl_n${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const at = this.iso();
    const bundle: BundleRecord = {
      id,
      slug: this.uniqueSlug(ctx.store.slug, body?.title ?? 'bundle', id),
      storeSlug: ctx.store.slug,
      title: '',
      description: null,
      productIds: [],
      priceKobo: null,
      coverImageUrl: null,
      state: 'draft',
      createdAt: at,
      updatedAt: at,
      publishedAt: null,
      everPublished: false,
    };
    const problem = await this.apply(bundle, body ?? {}, ctx.store.slug);
    if (problem) return problem;
    this.db.bundles[id] = bundle;
    await this.persist();
    return ok(await this.ownView(bundle), 201);
  }

  /** GET /v1/bundles/{id} */
  async get(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    return ok(await this.ownView(ctx.bundle));
  }

  /** PATCH /v1/bundles/{id} (autosave) */
  async update(authorization: string | undefined, id: string, body: BundleUpdate | undefined) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    if (!body || Object.keys(body).length === 0) {
      return err(400, 'VALIDATION_ERROR', 'Nothing to update.');
    }
    const problem = await this.apply(ctx.bundle, body, ctx.store.slug);
    if (problem) return problem;
    await this.persist();
    return ok(await this.ownView(ctx.bundle));
  }

  /** Checks then applies a change. Items are checked on every save. */
  private async apply(b: BundleRecord, body: BundleUpdate, storeSlug: string) {
    if (body.title !== undefined && body.title.trim().length > PRODUCT_TITLE_MAX) {
      return err(400, 'TITLE_TOO_LONG', 'Titles can be up to 80 characters.');
    }
    if (
      body.description !== undefined &&
      body.description !== null &&
      body.description.trim().length > PRODUCT_DESCRIPTION_MAX
    ) {
      return err(400, 'VALIDATION_ERROR', 'Descriptions can be up to 500 characters.');
    }
    if (body.productIds !== undefined) {
      const ids = [...new Set(body.productIds)];
      if (ids.length > BUNDLE_MAX_ITEMS) {
        return err(400, 'VALIDATION_ERROR', `A bundle holds up to ${BUNDLE_MAX_ITEMS} products.`);
      }
      const problem = await this.itemsError(ids, storeSlug);
      if (problem) return problem;
      if (b.state === 'live' && ids.length < BUNDLE_MIN_ITEMS) {
        return err(400, 'BUNDLE_TOO_FEW_ITEMS', 'A bundle needs at least 2 products.');
      }
    }
    if (body.price !== undefined && body.price !== null) {
      const k = body.price.amountKobo;
      if (!Number.isSafeInteger(k) || body.price.currency !== 'NGN') {
        return err(400, 'VALIDATION_ERROR', 'Prices are whole kobo in NGN.');
      }
      if (k < PRODUCT_MIN_PRICE_KOBO)
        return err(400, 'PRICE_TOO_LOW', 'The minimum price is ₦100.');
      if (k > R1_MAX_AMOUNT_KOBO) {
        return err(400, 'AMOUNT_TOO_HIGH', 'The most a bundle can cost is ₦500,000.', {
          maximum: money(R1_MAX_AMOUNT_KOBO),
        });
      }
    }
    if (b.state === 'live' && body.price === null) {
      return err(400, 'VALIDATION_ERROR', 'A live bundle needs a price.');
    }
    if (
      body.coverImageUrl &&
      !body.coverImageUrl.startsWith(`${MOCK_UPLOAD_ORIGIN}/`) &&
      !body.coverImageUrl.startsWith('https://')
    ) {
      return err(400, 'VALIDATION_ERROR', 'Upload the cover first.');
    }
    if (body.title !== undefined) {
      b.title = body.title.trim();
      if (!b.everPublished) b.slug = this.uniqueSlug(storeSlug, b.title, b.id);
    }
    if (body.description !== undefined) b.description = body.description?.trim() || null;
    if (body.productIds !== undefined) b.productIds = [...new Set(body.productIds)];
    if (body.price !== undefined) b.priceKobo = body.price?.amountKobo ?? null;
    if (body.coverImageUrl !== undefined) b.coverImageUrl = body.coverImageUrl;
    b.updatedAt = this.iso();
    return null;
  }

  /** POST /v1/bundles/{id}/publish */
  async publish(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const b = ctx.bundle;
    if (b.state === 'live') return ok(await this.ownView(b));
    if (!b.title.trim()) return err(400, 'VALIDATION_ERROR', 'Give your bundle a title.');
    if (b.productIds.length < BUNDLE_MIN_ITEMS) {
      return err(400, 'BUNDLE_TOO_FEW_ITEMS', 'A bundle needs at least 2 products.');
    }
    const problem = await this.itemsError(b.productIds, ctx.store.slug);
    if (problem) return problem;
    if (b.priceKobo === null) return err(400, 'VALIDATION_ERROR', 'Set a price for your bundle.');
    b.state = 'live';
    b.autoUnpublished = false;
    b.everPublished = true;
    b.publishedAt = this.iso();
    b.updatedAt = b.publishedAt;
    await this.persist();
    return ok(await this.ownView(b));
  }

  /** POST /v1/bundles/{id}/unpublish: past buyers keep every item. */
  async unpublish(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const b = ctx.bundle;
    if (b.state === 'live') {
      b.state = 'unpublished';
      b.updatedAt = this.iso();
      await this.persist();
    }
    return ok(await this.ownView(b));
  }

  /** DELETE /v1/bundles/{id}: drafts that were never published only. */
  async remove(authorization: string | undefined, id: string): Promise<MockResult<null>> {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    if (ctx.bundle.everPublished) {
      return err(
        409,
        'VALIDATION_ERROR',
        'Published bundles can’t be deleted. Unpublish it instead.',
      );
    }
    delete this.db.bundles[id];
    await this.persist();
    return { status: 204, body: null };
  }

  /** GET /v1/bundles/candidates */
  async candidates(authorization: string | undefined, q: string | undefined) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const needle = (q ?? '').trim().toLowerCase();
    const mine = (await this.options.products.allRecords())
      .filter((p) => p.storeSlug === ctx.store.slug && p.state !== 'draft')
      .filter((p) => !needle || p.title.toLowerCase().includes(needle))
      .sort((a, b) => Number(b.state === 'live') - Number(a.state === 'live'));
    const data: BundleCandidate[] = mine.map((p) => {
      const problem = this.itemProblem(p.id, p, ctx.store.slug);
      return {
        productId: p.id,
        title: p.title,
        typeName: findProductType(p.typeCode)?.name ?? p.typeCode,
        imageUrl: p.coverUrl,
        price: p.price ? money(this.options.products.pricingOf(p).priceKobo) : null,
        eligible: !problem,
        reason: problem?.message ?? null,
      };
    });
    return ok({ data, nextCursor: null });
  }

  // ── Public endpoints ──────────────────────────────────────────────────────

  private async publicStore(slug: string) {
    const store = await this.options.stores.findStoreRecord(slug);
    return store && store.visibility === 'public' ? store : null;
  }

  /** GET /v1/stores/{slug}/bundles */
  async listForStore(slug: string) {
    await this.ensureLoaded();
    if (!this.on()) return featureOff();
    const store = await this.publicStore(slug);
    if (!store) return err(404, 'NOT_FOUND', 'We couldn’t find that store.');
    await this.settleAll();
    const rows = Object.values(this.db.bundles)
      .filter((b) => b.storeSlug === store.slug && b.state === 'live')
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
    return ok({ data: await Promise.all(rows.map((b) => this.summary(b))), nextCursor: null });
  }

  /** GET /v1/products/{id}/bundles ("Also in this bundle") */
  async listWithProduct(productId: string) {
    await this.ensureLoaded();
    if (!this.on()) return featureOff();
    await this.settleAll();
    const rows = Object.values(this.db.bundles).filter(
      (b) => b.state === 'live' && b.productIds.includes(productId),
    );
    const out: BundleSummary[] = [];
    for (const b of rows) if (await this.publicStore(b.storeSlug)) out.push(await this.summary(b));
    return ok({ data: out.slice(0, 5), nextCursor: null });
  }

  /** GET /v1/stores/{storeSlug}/bundles/{bundleSlug} */
  async getPublic(
    authorization: string | undefined,
    storeSlug: string,
    bundleSlug: string,
  ): Promise<MockResult<Bundle>> {
    await this.ensureLoaded();
    if (!this.on()) return featureOff();
    const store = await this.publicStore(storeSlug);
    const b = Object.values(this.db.bundles).find(
      (x) => x.storeSlug === store?.slug && x.slug === bundleSlug,
    );
    if (!store || !b) return notFound();
    if (await this.settle(b)) await this.persist();
    if (b.state !== 'live') return notFound();
    const userId = await this.viewerId(authorization);
    const items = await this.liveItems(b);
    const worth = this.worthKobo(items);
    const viewItems: BundleItem[] = [];
    for (const p of items) {
      const view = this.itemView(p);
      if (userId) view.owned = !!(await this.options.library.activeEntitlement(userId, p.id));
      viewItems.push(view);
    }
    return ok({
      ...(await this.summary(b)),
      description: b.description,
      items: viewItems,
      worth: money(worth),
      seller: {
        slug: store.slug,
        name: store.name,
        avatarUrl: store.avatar?.small ?? null,
        verified: store.verified,
      },
      publishedAt: b.publishedAt,
      viewer: await this.viewer(b, userId),
    });
  }

  // ── Hooks for the orders, library and admin mocks ─────────────────────────

  /** Is a product in any bundle that isn't off sale (pay what you want can't be switched on)? */
  async inAnyBundle(productId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.bundles).some(
      (b) => b.state !== 'unpublished' && b.productIds.includes(productId),
    );
  }

  /** For POST /v1/orders: the live bundle and its items as the buyer would get them. */
  async forOrder(bundleId: string) {
    await this.ensureLoaded();
    if (!this.on()) return null;
    const b = this.db.bundles[bundleId];
    if (!b) return null;
    if (await this.settle(b)) await this.persist();
    if (b.state !== 'live' || b.priceKobo === null) return null;
    const store = await this.publicStore(b.storeSlug);
    if (!store) return null;
    const items = await this.liveItems(b);
    const cover = this.cover(b, items);
    return {
      id: b.id,
      slug: b.slug,
      title: b.title,
      priceKobo: b.priceKobo,
      storeSlug: store.slug,
      storeName: store.name,
      ownerId: store.ownerId,
      imageUrl: cover.imageUrls[0] ?? null,
      items: items.map((p) => ({ record: p, view: this.itemView(p) })),
    };
  }

  /** Admin (F12): the bundle's title and item ids, whatever its state. */
  async adminFacts(bundleId: string) {
    await this.ensureLoaded();
    const b = this.db.bundles[bundleId];
    return b ? { id: b.id, title: b.title, productIds: [...b.productIds], state: b.state } : null;
  }
}
