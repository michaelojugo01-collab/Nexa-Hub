import {
  isValidProductLink,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_MIN_PRICE_KOBO,
  PRODUCT_PREVIEW_PAGES_MAX,
  PRODUCT_TAGS_MAX,
  PRODUCT_TITLE_MAX,
  R1_MAX_AMOUNT_KOBO,
  R1_MIN_AMOUNT_KOBO,
  PHYSICAL_PHOTOS_MAX,
  PHYSICAL_PHOTO_MAX_BYTES,
  UPLOAD_PART_SIZE,
  type AssetStatus,
  type CompletedPart,
  type ContentMode,
  type DeliveryOption,
  type DiscoverHome,
  type FeePreview,
  type ImportedProductInfo,
  type MultipartUpload,
  type OwnProduct,
  type Product,
  type ProductAsset,
  type ProductCreate,
  type ProductState,
  type ProductSummary,
  type ProductTypeDef,
  type ProductUpdate,
  type ProductVisibility,
  type ServiceDetails,
  type SitemapEntry,
  type StudentBadge,
  type UploadStart,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import {
  CAMPUS_FIXTURE_STORES,
  categories,
  findProductType,
  isListed,
  productRecordsFresh,
  productTypes,
  prohibitedCategories,
  slugify,
  tagFixtures,
  entitlementFixtures,
  type AssetRecord,
  type ProductRecord,
} from '../fixtures';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import type { MockStoreServer } from '../stores/server';
import { MOCK_UPLOAD_ORIGIN } from '../stores/server';
import { platformFeeKobo } from '../orders/fees';
import { FEE_LABEL } from '../earnings/server';
import {
  applyServicePatch,
  freshService,
  isCampus,
  isCampusListing,
  lowestPackage,
  serviceCategories,
  serviceCategory,
  servicePatchProblem,
  servicePublishProblem,
  serviceView,
  type ServiceRecord,
} from '../services/listing';
import { coverVariants } from '../fixtures/image-variants';
import {
  BOOKING_PAUSED,
  BOOKING_SOON,
  CAMPUS_BLOCK_KEYWORDS,
  CAMPUS_FLAG_KEYWORDS,
  ORIGINAL_WORK_RULE,
} from '../campus/data';
import type { MockCampusServer } from '../campus/server';
import { effectivePricing, ownPricingView, pricingView, type EffectivePricing } from './pricing';
import {
  availability as availabilityOf,
  cleanDelivery,
  deliveryIssue,
  freshPhysical,
  ownDetails,
  physicalCategory,
  physicalCategoryRefused,
  priceSpan,
  publicDetails,
  SIZE_CLASSES,
  stockRows,
  type PhysicalRecord,
} from './physical';

/**
 * Fake products backend (F4), following the spec's rules: one Product model with a content
 * mode; draft → live (or pending_review when flagged) ⇄ unpublished, never deleted; title 80,
 * description 500, minimum price ₦100, category allowlist; per-type file rules; multipart
 * uploads that resume from the parts storage already has; scanning → processing → ready (or
 * rejected); publish only when the content is ready, the cover is set and rights are declared.
 * Public responses never contain the LINK URL or any file URL.
 */

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const errWith = (
  status: number,
  code: string,
  message: string,
  details: Record<string, unknown>,
): MockResult<never> => ({ status, body: { code, message, details } });
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const notFound = () => err(404, 'NOT_FOUND', 'We couldn’t find that product.');
const notAStudent = () =>
  err(403, 'NOT_A_STUDENT', 'Verify your student status first to offer a campus service.');

const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const COVER_MAX_BYTES = 10 * 1024 * 1024;
const PREVIEW_RULES = {
  video_clip: { types: ['video/mp4', 'video/quicktime'], maxBytes: 200 * 1024 * 1024 },
  audio_clip: { types: ['audio/mpeg', 'audio/wav', 'audio/x-wav'], maxBytes: 50 * 1024 * 1024 },
} as const;
/** Listing words that send a product to review (academic dishonesty, Ways To Earn Part 4). */
const FLAGGED = /\bleak(ed|s)?\b|\bexpo\b|answers? to (the )?(jamb|waec|neco)|\bcheat(ing)?\b/i;

/** Prohibited categories and screening keywords (F12). The admin lists replace the default. */
export type ProductScreening = {
  /** The category's name when it is prohibited now, else null. */
  prohibited: (slug: string) => string | null;
  /** The screening keywords found in this text (empty: none). */
  keywordHits: (text: string) => string[];
  /** R2: every category on the list now (imports match file values against it). */
  prohibitedList?: () => { slug: string; name: string }[];
  /** R7: the campus keyword list's hits (block refuses publishing, flag sends to review). */
  campusHits?: (text: string) => { block: string[]; flag: string[] };
};

/** R7: whole-word, case-insensitive phrase matches. */
export function phraseHits(text: string, phrases: readonly string[]) {
  const hay = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  return phrases.filter((p) =>
    hay.includes(
      ` ${p
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()} `,
    ),
  );
}

export const defaultCampusHits = (text: string) => ({
  block: phraseHits(text, CAMPUS_BLOCK_KEYWORDS),
  flag: phraseHits(text, CAMPUS_FLAG_KEYWORDS),
});

const ACADEMIC_BLOCK_NOTE =
  'We don’t allow writing assignments or projects for others, or selling exam questions.';
const ACADEMIC_BLOCK_MESSAGE = `${ACADEMIC_BLOCK_NOTE} Change the title and description to publish.`;

const defaultScreening: ProductScreening = {
  prohibited: (slug) => prohibitedCategories.find((c) => c.slug === slug)?.name ?? null,
  prohibitedList: () => prohibitedCategories.map((c) => ({ slug: c.slug, name: c.name })),
  keywordHits: (text) => {
    const m = FLAGGED.exec(text);
    return m ? [m[0].toLowerCase()] : [];
  },
  campusHits: defaultCampusHits,
};

type UploadSession = {
  uploadId: string;
  productId: string;
  assetId: string;
  kind: AssetRecord['kind'];
  fileName: string;
  contentType: string;
  sizeBytes: number;
  partSize: number;
  partCount: number;
  /** partNumber → etag, as "storage" received them. */
  parts: Record<number, string>;
  expiresAt: number;
};

type Db = {
  products: Record<string, ProductRecord>;
  uploads: Record<string, UploadSession>;
  /** asset id → decided outcome after processing */
  outcomes: Record<string, 'ready' | 'rejected'>;
  seq: number;
};

export type MockProductServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  persistence: MockPersistence;
  now?: () => number;
  /** How long a finished upload stays in each stage (0 in tests). */
  scanMs?: number;
  processMs?: number;
  /** Share of uploads rejected by the "virus scan" (read on each completion). */
  rejectRate?: () => number;
  random?: () => number;
  /**
   * F10: generated, read-only products (search/catalogue.ts) served under the fixtures. A
   * change to one copies it into the server's own data (copy on write); the rest is never saved.
   */
  catalogue?: readonly ProductRecord[] | (() => readonly ProductRecord[]);
  /** R1: release-module flags as the server sees them (set later by `createMockBackend`). */
  flagOn?: (flag: string) => boolean;
};

function freshDb(): Db {
  return {
    products: Object.fromEntries(productRecordsFresh().map((p) => [p.id, p])),
    uploads: {},
    outcomes: {},
    seq: 1,
  };
}

export type ImportedDraftInput = {
  title: string;
  description: string;
  typeCode: string;
  categorySlug: string | null;
  tags: string[];
  priceKobo: number | null;
  coverUrl: string | null;
  imported: ImportedProductInfo;
};

const extOf = (fileName: string) => fileName.toLowerCase().split('.').pop() ?? '';

export class MockProductServer {
  private db: Db = freshDb();
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private readonly random: () => number;
  private baseMap: Map<string, ProductRecord> | null = null;

  /** The generated catalogue, built on first use (keeps the app's start fast). */
  private get base(): Map<string, ProductRecord> {
    if (!this.baseMap) {
      const source = this.options.catalogue;
      const list = typeof source === 'function' ? source() : (source ?? []);
      this.baseMap = new Map(list.map((r) => [r.id, r]));
    }
    return this.baseMap;
  }
  private version = 0;

  constructor(private readonly options: MockProductServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.random = options.random ?? Math.random;
    options.auth.onReset(() => this.reset());
    options.stores.setProductCounter(
      (slug) =>
        this.all().filter(
          (p) =>
            p.storeSlug === slug &&
            (isListed(p) ||
              (((p.contentMode === 'PHYSICAL' && this.physicalOn()) ||
                (p.contentMode === 'SERVICE' && this.visibleKind(p))) &&
                p.state === 'live' &&
                p.visibility === 'public')),
        ).length,
    );
  }

  /** Every product: the server's own (fixtures, sellers' and changed copies), then the catalogue. */
  private all(): ProductRecord[] {
    const own = Object.values(this.db.products);
    if (this.base.size === 0) return own;
    const out = own.slice();
    for (const [id, p] of this.base) if (!(id in this.db.products)) out.push(p);
    return out;
  }

  private lookup(id: string): ProductRecord | undefined {
    return this.db.products[id] ?? this.base.get(id);
  }

  /** Bumped on every change, so the search mock knows when to rebuild its index (F10). */
  get dataVersion() {
    // R4: turning `physicalProducts` on or off changes what is listed.
    // R7: so does `studentMarketplace`.
    return this.version * 4 + (this.physicalOn() ? 1 : 0) + (this.studentOn() ? 2 : 0);
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (!json) return;
        const saved = JSON.parse(json) as Partial<Db>;
        const fresh = freshDb();
        this.db = {
          products: { ...fresh.products, ...saved.products },
          uploads: saved.uploads ?? {},
          outcomes: saved.outcomes ?? {},
          seq: saved.seq ?? 1,
        };
      })
      .catch(() => {
        this.db = freshDb();
      });
    return this.loaded;
  }

  private async persist() {
    this.version += 1;
    const fixtures = freshDb().products;
    const products = Object.fromEntries(
      Object.entries(this.db.products).filter(
        ([id, p]) => JSON.stringify(p) !== JSON.stringify(fixtures[id]),
      ),
    );
    await this.options.persistence
      .save(
        JSON.stringify({
          products,
          uploads: this.db.uploads,
          outcomes: this.db.outcomes,
          seq: this.db.seq,
        }),
      )
      .catch(() => logger.warn('Mock products could not be saved'));
  }

  async reset() {
    this.db = freshDb();
    this.version += 1;
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${this.random().toString(36).slice(2, 8)}`;
  }

  private iso(ms = this.now()) {
    return new Date(ms).toISOString();
  }

  // ── Derived views ─────────────────────────────────────────────────────────

  /** Asset status from time since upload finished: scanning → processing → ready/rejected. */
  private assetStatus(asset: AssetRecord): AssetStatus {
    if (asset.status) return asset.status;
    if (!asset.completedAt) return 'uploading';
    if (asset.kind === 'cover') return 'ready';
    const elapsed = this.now() - Date.parse(asset.completedAt);
    const scan = this.options.scanMs ?? 0;
    const proc = this.options.processMs ?? 0;
    const outcome = this.db.outcomes[asset.id] ?? 'ready';
    if (elapsed < scan) return 'scanning';
    if (outcome === 'rejected') return 'rejected';
    if (elapsed < scan + proc) return 'processing';
    return 'ready';
  }

  private assetView(asset: AssetRecord): ProductAsset {
    const status = this.assetStatus(asset);
    const ready = status === 'ready';
    const isPdf = asset.contentType === 'application/pdf';
    const isMedia = /^(video|audio)\//.test(asset.contentType);
    return {
      id: asset.id,
      kind: asset.kind,
      status,
      rejectionReason:
        status === 'rejected' ? (asset.rejectionReason ?? 'The file failed the virus scan.') : null,
      fileName: asset.fileName,
      contentType: asset.contentType,
      sizeBytes: asset.sizeBytes,
      pageCount:
        asset.pageCount ??
        (ready && isPdf ? Math.max(1, Math.round(asset.sizeBytes / 150_000)) : null),
      durationSeconds:
        asset.durationSeconds ??
        (ready && isMedia
          ? Math.max(
              1,
              Math.round(
                asset.sizeBytes / (asset.contentType.startsWith('video') ? 600_000 : 24_000),
              ),
            )
          : null),
      createdAt: asset.createdAt,
    };
  }

  private assetOf(product: ProductRecord, id: string | null) {
    return id ? product.assets.find((a) => a.id === id) : undefined;
  }

  private preview(product: ProductRecord, type: ProductTypeDef) {
    const main = this.assetOf(product, product.mainAssetId);
    const mainReady = main ? this.assetStatus(main) === 'ready' : false;
    const pages =
      type.preview === 'pages' && product.contentMode !== 'LINK' && mainReady
        ? Array.from(
            { length: Math.min(product.previewPages, PRODUCT_PREVIEW_PAGES_MAX) },
            (_, i) => `https://picsum.photos/seed/nexa-prv-${product.id}-${i + 1}/600/800`,
          )
        : [];
    const clipAsset = this.assetOf(product, product.previewAssetId);
    const clipUrl =
      clipAsset && this.assetStatus(clipAsset) === 'ready'
        ? clipAsset.storageUri
        : product.previewClipUrl;
    const clipKind: 'video' | 'audio' | null =
      type.preview === 'video_clip' ? 'video' : type.preview === 'audio_clip' ? 'audio' : null;
    return { pages, clipUrl: clipKind ? clipUrl : null, clipKind: clipUrl ? clipKind : null };
  }

  /** Store names live in the stores mock (they can change, and new stores exist). */
  private storeNames = new Map<string, string>();

  private async refreshStoreNames() {
    for (const s of await this.options.stores.allStoreRecords())
      this.storeNames.set(s.slug, s.name);
  }

  // ── R1: pay what you want (the flag and the bundle check come from createMockBackend) ──

  private flagSource: (flag: string) => boolean = (flag) => this.options.flagOn?.(flag) ?? false;
  private bundleCheck: (productId: string) => Promise<boolean> = async () => false;

  setFlagSource(flagOn: (flag: string) => boolean) {
    this.flagSource = flagOn;
  }

  /** R1: is the product in any of the seller's bundles (draft or live)? */
  // ── R4: physical products (the physical mock attaches itself) ──────────────

  /** Units held by unfinished checkouts, per stock row (the physical mock's reservations). */
  private reservedOf: (itemId: string) => number = () => 0;
  private deliveryDefaultsOf: (storeSlug: string) => Promise<DeliveryOption[]> = async () => [];
  private onStockChange: (product: ProductRecord, before: Map<string, number>) => void = () => {};
  /** The physical mock (inventory, suggestions, restock alerts), once attached. */
  physical: import('../physical/server').MockPhysicalServer | undefined;

  attachPhysical(
    physical: import('../physical/server').MockPhysicalServer,
    hooks: {
      reservedOf: (itemId: string) => number;
      deliveryDefaultsOf: (storeSlug: string) => Promise<DeliveryOption[]>;
      onStockChange: (product: ProductRecord, before: Map<string, number>) => void;
    },
  ) {
    this.physical = physical;
    this.reservedOf = hooks.reservedOf;
    this.deliveryDefaultsOf = hooks.deliveryDefaultsOf;
    this.onStockChange = hooks.onStockChange;
  }

  // ── R11: the reviews mock adds the cached rating (never recalculated here) ──
  private ratingHook: ((product: ProductRecord) => Partial<Product>) | null = null;
  private summaryRatingHook: ((product: ProductRecord) => Partial<ProductSummary>) | null = null;

  setReviewHooks(hooks: {
    summary: (product: ProductRecord) => Partial<ProductSummary>;
    product: (product: ProductRecord) => Partial<Product>;
  }) {
    this.summaryRatingHook = hooks.summary;
    this.ratingHook = hooks.product;
  }

  physicalOn() {
    return this.flagSource('physicalProducts');
  }

  private isPhysical(product: ProductRecord) {
    return product.contentMode === 'PHYSICAL' && !!product.physical;
  }

  /** R9: service listings and orders exist only while `services` is on. */
  servicesOn() {
    return this.flagSource('services');
  }

  private isService(product: ProductRecord) {
    return product.contentMode === 'SERVICE' && !!product.service;
  }

  /** R7: the campus mock (badges, campuses, verification), once attached. */
  campus: MockCampusServer | undefined;
  private onBlocked: (productId: string, matched: string[]) => void = () => {};

  attachCampus(campus: MockCampusServer) {
    this.campus = campus;
  }

  /** R7: the campus fields of a summary (badge and campus). */
  private campusSummary(
    product: ProductRecord,
  ): Pick<ProductSummary, 'campus'> & { storeBadge?: StudentBadge | null } {
    if (!this.studentOn() || !this.campus) return {};
    const badge = this.campus.badgeOfStore(product.storeSlug);
    const campus = this.campus.campusOfStore(product.storeSlug);
    return {
      campus,
      storeBadge: badge,
    };
  }

  /** R7: student sellers (a campus from verification, flag on) must accept the rule. */
  private originalWorkRequired(product: ProductRecord) {
    return this.studentOn() && !!this.campus?.campusOfStore(product.storeSlug);
  }

  /** R7: the delivery context of a store's owner (verified students only). */
  private campusDeliveryOf(userId: string) {
    return this.campus?.deliveryContext(userId) ?? null;
  }

  /** R7: the student marketplace flag (campus services, student fixtures, badges). */
  studentOn() {
    return this.flagSource('studentMarketplace');
  }

  /**
   * R7 and R9 joined: a campus service (its own type, or a campus category) is for verified
   * students and lives behind `studentMarketplace`; every other service lives behind `services`.
   */
  private isCampusService(product: ProductRecord) {
    return this.isService(product) && isCampusListing(product.typeCode, product.categorySlug);
  }

  /** May this service be listed and shown now? */
  private serviceKindOn(product: ProductRecord) {
    return this.isCampusService(product) ? this.studentOn() : this.servicesOn();
  }

  /**
   * Can a buyer order this service now (the server's answer for the page and the checkout)?
   * Campus services show before `services` opens ("Booking opens soon"), and one whose seller's
   * student check has lapsed stops taking orders until it is renewed.
   */
  bookingOf(product: ProductRecord): ServiceDetails['booking'] {
    if (!this.servicesOn()) return { open: false, message: BOOKING_SOON };
    if (
      this.isCampusService(product) &&
      !(this.studentOn() && this.campus?.verifiedStore(product.storeSlug))
    ) {
      return { open: false, message: BOOKING_PAUSED };
    }
    return { open: true, message: null };
  }

  /**
   * Physical products and services are hidden from buyers while their flag is off, and the
   * student fixture stores' listings while `studentMarketplace` is off.
   */
  private visibleKind(product: ProductRecord) {
    if (!this.studentOn() && product.storeSlug in CAMPUS_FIXTURE_STORES) return false;
    if (product.contentMode === 'SERVICE') return this.serviceKindOn(product);
    return product.contentMode !== 'PHYSICAL' || this.physicalOn();
  }

  private photoSources(product: ProductRecord) {
    return (product.physical?.photoIds ?? []).flatMap((id) => {
      const asset = product.assets.find((a) => a.id === id);
      return asset
        ? [
            {
              id,
              status: this.assetStatus(asset),
              url: asset.completedAt ? asset.storageUri : null,
            },
          ]
        : [];
    });
  }

  private readyPhotoUrls(product: ProductRecord) {
    return this.photoSources(product).flatMap((p) =>
      p.status === 'ready' && p.url ? [p.url] : [],
    );
  }

  /** The cover follows the first photo. */
  private syncCover(product: ProductRecord) {
    const first = this.photoSources(product)[0];
    product.coverAssetId = first?.id ?? null;
    product.coverUrl = first?.url ?? null;
  }

  /** For the physical mock: the seller's own product (any state). */
  async ownPhysical(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx;
    if (!this.isPhysical(ctx.product)) return { error: notFound() };
    return ctx;
  }

  /** For the physical mock: the signed-in seller and their store. */
  async sellerOf(authorization: string | undefined) {
    return this.seller(authorization);
  }

  /** For the physical mock: a store's own physical products (any state). */
  async physicalOf(storeSlug: string) {
    await this.ensureLoaded();
    return Object.values(this.db.products).filter(
      (p) => p.storeSlug === storeSlug && this.isPhysical(p),
    );
  }

  /** For the physical mock: save a change to a physical product (stock alerts follow). */
  async savePhysical(product: ProductRecord, before?: Map<string, number>) {
    product.updatedAt = this.iso();
    await this.persist();
    if (before) this.onStockChange(product, before);
  }

  /** Stock per row before a change (for low/out/back alerts). */
  stockBefore(product: ProductRecord) {
    return new Map(
      product.physical
        ? stockRows(product.id, product.physical).map((r) => [r.itemId, r.stock])
        : [],
    );
  }

  /** Mock id for new records (variants, movements). */
  newId(prefix: string) {
    return this.id(prefix);
  }

  nowIso() {
    return this.iso();
  }

  /** Buyers: a physical product's public details with this viewer's restock alert. */
  publicPhysicalOf(product: ProductRecord, restockAlert?: boolean) {
    if (!product.physical) return undefined;
    const pricing = this.pricingOf(product);
    const details = publicDetails(
      product.id,
      pricing.priceKobo,
      product.physical,
      this.readyPhotoUrls(product),
      this.reservedOf,
      restockAlert,
    );
    if (!this.flagSource('physicalOrders')) return details;
    // R5: the server says whether Add to cart and Buy now show, and why not.
    const soldOut = details.availability.state === 'sold_out';
    const noDelivery = details.delivery.length === 0;
    return {
      ...details,
      purchase: {
        available: !soldOut && !noDelivery,
        reason: soldOut
          ? 'Sold out.'
          : noDelivery
            ? 'The seller hasn’t set up delivery yet. Message them to buy.'
            : null,
      },
      ...(this.flagSource('whatsappOrderMessages')
        ? { sellerWhatsapp: this.whatsappOf(product.storeSlug) }
        : {}),
    };
  }

  /** R5 Part B: the store's verified WhatsApp number (the physical orders mock answers). */
  private whatsappOf: (storeSlug: string) => string | null = () => null;

  setWhatsappLookup(lookup: (storeSlug: string) => string | null) {
    this.whatsappOf = lookup;
  }

  setBundleCheck(check: (productId: string) => Promise<boolean>) {
    this.bundleCheck = check;
  }

  pwywOn() {
    return this.flagSource('payWhatYouWant');
  }

  /** What the product costs right now (the orders mock charges exactly this). */
  pricingOf(record: ProductRecord): EffectivePricing {
    return effectivePricing(record, this.pwywOn());
  }

  private summary(product: ProductRecord): ProductSummary {
    const name = this.storeNames.get(product.storeSlug) ?? product.storeSlug;
    const pricing = this.pricingOf(product);
    const pricingField = pricingView(pricing);
    const { storeBadge, ...campusFields } = this.campusSummary(product);
    return {
      ...(pricingField ? { pricing: pricingField } : {}),
      id: product.id,
      slug: product.slug,
      title: product.title,
      typeCode: product.typeCode,
      typeName: findProductType(product.typeCode)?.name ?? product.typeCode,
      contentMode: product.contentMode,
      price: { amountKobo: pricing.priceKobo, currency: 'NGN' },
      compareAtPrice: pricing.pwyw ? null : product.compareAtPrice,
      imageUrl: product.coverUrl,
      image: coverVariants(product.coverUrl),
      store: {
        slug: product.storeSlug,
        name,
        ...(storeBadge !== undefined ? { studentBadge: storeBadge } : {}),
      },
      featured: product.featured,
      ...this.physicalSummary(product, pricing.priceKobo),
      ...campusFields,
      ...(this.summaryRatingHook ? this.summaryRatingHook(product) : {}),
      ...this.serviceSummary(product, pricing.priceKobo),
    };
  }

  /** R9-D12: monthly packages exist for buyers only while retainers are on. */
  retainersOn() {
    return this.servicesOn() && this.flagSource('memberships') && this.flagSource('retainers');
  }

  private offered(service: ServiceRecord): ServiceRecord {
    return this.retainersOn()
      ? service
      : { ...service, packages: service.packages.filter((p) => !p.retainer) };
  }

  /** The live service that offers this monthly package (POST /v1/tiers/{id}/subscribe). */
  retainerOf(packageId: string) {
    if (!this.retainersOn()) return null;
    for (const product of Object.values(this.db.products)) {
      const pkg = this.isService(product)
        ? product.service!.packages.find((p) => p.id === packageId && p.retainer)
        : undefined;
      if (pkg && this.bookingOf(product).open) return { product, pkg };
    }
    return null;
  }

  /** R9: kind and the lowest package price ("From ₦X" when packages differ). */
  private serviceSummary(product: ProductRecord, priceKobo: number) {
    if (!this.isService(product)) return {};
    const span = lowestPackage(this.offered(product.service!));
    return {
      kind: 'service' as const,
      price: { amountKobo: span?.lowestKobo ?? priceKobo, currency: 'NGN' as const },
      priceFrom: span?.priceFrom ?? false,
      booking: this.bookingOf(product),
    };
  }

  /** R4: kind, the lowest price ("From ₦X") and the server's stock words for cards. */
  private physicalSummary(product: ProductRecord, priceKobo: number) {
    if (!this.isPhysical(product)) return {};
    const phys = product.physical!;
    const span = priceSpan(priceKobo, phys);
    const available = stockRows(product.id, phys).reduce(
      (sum, r) => sum + Math.max(0, r.stock - this.reservedOf(r.itemId)),
      0,
    );
    return {
      kind: 'physical' as const,
      price: { amountKobo: span.lowestKobo ?? priceKobo, currency: 'NGN' as const },
      priceFrom: span.priceFrom,
      availability: availabilityOf(available, phys.lowStockThreshold),
    };
  }

  private ownView(product: ProductRecord): OwnProduct {
    const type = findProductType(product.typeCode)!;
    const pricing = ownPricingView(product, this.pwywOn());
    return {
      ...(pricing ? { pricing } : {}),
      ...(this.isPhysical(product)
        ? {
            kind: 'physical' as const,
            physical: ownDetails(
              product.id,
              product.physical!,
              this.photoSources(product),
              this.reservedOf,
            ),
          }
        : {}),
      ...(this.isService(product)
        ? {
            kind: 'service' as const,
            service: serviceView(
              product.service!,
              this.isCampusService(product),
              true,
              product.service!.galleryAssetIds.map((id) => ({
                assetId: id,
                url: product.assets.find((a) => a.id === id)?.storageUri ?? null,
              })),
              this.bookingOf(product),
            ),
          }
        : {}),
      ...this.ownCampusView(product),
      id: product.id,
      slug: product.slug,
      typeCode: product.typeCode,
      typeName: type.name,
      contentMode: product.contentMode,
      state: product.state,
      visibility: product.visibility,
      title: product.title,
      description: product.description,
      categorySlug: product.categorySlug,
      tags: product.tags,
      price: product.price,
      coverUrl: product.coverUrl,
      linkUrl: product.linkUrl,
      previewPages: product.previewPages,
      assets: product.assets.map((a) => this.assetView(a)),
      mainAssetId: product.mainAssetId,
      coverAssetId: product.coverAssetId,
      previewAssetId: product.previewAssetId,
      preview: this.preview(product, type),
      rightsDeclaredAt: product.rightsDeclaredAt,
      salesCount: product.salesCount,
      store: {
        slug: product.storeSlug,
        name: this.storeNames.get(product.storeSlug) ?? product.storeSlug,
      },
      publishedAt: product.publishedAt,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
      imported: product.imported ?? null,
      review:
        product.review ??
        (product.state === 'pending_review'
          ? { status: 'in_review', note: null, decidedAt: null }
          : null),
    };
  }

  /** R7: campusId and the original-work rule (flag on only). */
  private ownCampusView(product: ProductRecord) {
    if (!this.studentOn()) return {};
    const campus = this.campus?.campusOfStore(product.storeSlug) ?? null;
    return {
      campusId: campus?.id ?? null,
      ...(campus
        ? {
            originalWork: {
              required: true,
              acceptedAt: product.originalWorkAcceptedAt ?? null,
              rule: ORIGINAL_WORK_RULE,
            },
          }
        : {}),
    };
  }

  // ── Access ────────────────────────────────────────────────────────────────

  private async seller(authorization: string | undefined) {
    await this.ensureLoaded();
    await this.refreshStoreNames();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!user.roles.includes('seller')) {
      return { error: err(403, 'NOT_SELLER', 'Start selling first to add products.') };
    }
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    if (!store) return { error: err(409, 'STORE_REQUIRED', 'Set up your store first.') };
    return { user, store };
  }

  private async own(authorization: string | undefined, id: string) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return { error: ctx.error };
    const product = this.db.products[id];
    if (!product || product.storeSlug !== ctx.store.slug) return { error: notFound() };
    return { ...ctx, product };
  }

  // ── Catalogue data ────────────────────────────────────────────────────────

  listTypes() {
    const physicalOn = this.physicalOn();
    const servicesOn = this.servicesOn();
    return ok({
      data: productTypes.filter(
        (t) =>
          (t.kind !== 'physical' || physicalOn) &&
          (t.kind !== 'service' || (isCampusListing(t.code, null) ? this.studentOn() : servicesOn)),
      ),
      nextCursor: null,
      // D6: the app shows these, never decides them.
      pricing: {
        minPrice: { amountKobo: PRODUCT_MIN_PRICE_KOBO, currency: 'NGN' as const },
        feeLabel: `${FEE_LABEL} per sale`,
      },
    });
  }

  /** Onboarding checklist: live (or in review) products in a store. */
  /** R1 checklist: whether a store has a product priced pay what you want. */
  async hasPwywIn(storeSlug: string) {
    return (await this.allRecords()).some(
      (p) => p.storeSlug === storeSlug && p.pricingMode === 'pwyw',
    );
  }

  /** R9 checklist: whether a store has a live (or in review) service. */
  async hasServiceIn(storeSlug: string) {
    return (await this.allRecords()).some(
      (p) =>
        p.storeSlug === storeSlug &&
        this.isService(p) &&
        (p.state === 'live' || p.state === 'pending_review'),
    );
  }

  async liveCountOf(storeSlug: string) {
    await this.ensureLoaded();
    return Object.values(this.db.products).filter(
      (p) =>
        p.storeSlug === storeSlug &&
        (p.state === 'live' || p.state === 'pending_review') &&
        this.visibleKind(p),
    ).length;
  }

  /** A store's drafts, newest first (onboarding nudges). */
  async draftsOf(storeSlug: string) {
    await this.ensureLoaded();
    return Object.values(this.db.products)
      .filter((p) => p.storeSlug === storeSlug && p.state === 'draft' && this.visibleKind(p))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => ({ id: p.id, title: p.title }));
  }

  listTags(q: string, limit: number) {
    const needle = q.trim().toLowerCase();
    const data = tagFixtures
      .filter((t) => !needle || t.slug.includes(needle) || t.name.includes(needle))
      .slice(0, Math.min(20, Math.max(1, limit || 10)));
    return ok({ data, nextCursor: null });
  }

  /** The fee is the server's business (5% + ₦10); the app only shows the result. */
  feePreview(priceKobo: number): MockResult<FeePreview> {
    if (!Number.isSafeInteger(priceKobo) || priceKobo < 0) {
      return err(400, 'VALIDATION_ERROR', 'priceKobo must be a whole number of kobo.');
    }
    const fee = platformFeeKobo(priceKobo);
    const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
    return ok({
      price: money(priceKobo),
      fee: money(fee),
      youReceive: money(Math.max(0, priceKobo - fee)),
      label: '5% + ₦10 per sale',
    });
  }

  // ── Validation ────────────────────────────────────────────────────────────

  // ── Screening (F12 Part B: the admin lists drive these) ──────────────────

  private screening: ProductScreening = defaultScreening;
  private onHeld: (
    productId: string,
    matched: string[],
    source: 'keyword' | 'academic_flag',
  ) => void = () => {};

  /** The admin server plugs in its prohibited-category and keyword lists. */
  setScreening(
    screening: ProductScreening,
    onHeld: (productId: string, matched: string[], source: 'keyword' | 'academic_flag') => void,
    onBlocked?: (productId: string, matched: string[]) => void,
  ) {
    this.screening = screening;
    this.onHeld = onHeld;
    if (onBlocked) this.onBlocked = onBlocked;
  }

  private prohibitedError(slug: string, status: 400 | 409) {
    const name = this.screening.prohibited(slug);
    if (!name) return null;
    return err(
      status,
      'PROHIBITED_CATEGORY',
      `Products in “${name}” aren’t allowed on Nexa Hub. Choose another category.`,
    );
  }

  private categoryError(
    slug: string | undefined | null,
    physical = false,
    service = false,
    typeCode = '',
  ) {
    if (slug === undefined || slug === null) return null;
    const prohibited = this.prohibitedError(slug, 400);
    if (prohibited) return prohibited;
    if (service) {
      // Services use their own list (GET /v1/service-categories): campus services (R7) the
      // campus group, every other service (R9) the general one.
      const wanted = isCampusListing(typeCode, null) ? 'campus' : 'general';
      return serviceCategory(slug)?.group === wanted
        ? null
        : err(
            400,
            'CATEGORY_NOT_ALLOWED',
            wanted === 'campus'
              ? 'Choose a campus service category.'
              : isCampus(slug)
                ? 'That category is for campus services.'
                : 'Choose a service category from the list.',
          );
    }
    if (isCampus(slug)) {
      return err(400, 'CATEGORY_NOT_ALLOWED', 'That category is for campus services.');
    }
    if (physical) {
      // R4-6: the physical allowlist (no food, drugs or adult products).
      return physicalCategoryRefused(slug)
        ? err(
            400,
            'CATEGORY_NOT_ALLOWED',
            'Food, medicine and adult products can’t be sold on Nexa Hub.',
          )
        : null;
    }
    if (!categories.some((c) => c.slug === slug)) {
      return err(400, 'CATEGORY_NOT_ALLOWED', 'That category isn’t allowed on Nexa Hub.');
    }
    return null;
  }

  /** Publish or republish: held for review when a screening keyword matches. */
  private screenAndPublish(product: ProductRecord) {
    const text = `${product.title} ${product.description}`;
    const campusFlags = this.studentOn()
      ? (this.screening.campusHits ?? defaultCampusHits)(text).flag
      : [];
    const matched = [...new Set([...this.screening.keywordHits(text), ...campusFlags])];
    if (matched.length > 0) {
      product.state = 'pending_review';
      product.review = { status: 'in_review', note: null, decidedAt: null };
      this.onHeld(product.id, matched, campusFlags.length > 0 ? 'academic_flag' : 'keyword');
    } else {
      product.state = 'live';
      product.review = null;
    }
  }

  private uniqueSlug(storeSlug: string, title: string, selfId: string) {
    const base = slugify(title || 'product');
    let slug = base;
    for (
      let i = 2;
      this.all().some((p) => p.storeSlug === storeSlug && p.slug === slug && p.id !== selfId);
      i++
    ) {
      slug = `${base.slice(0, 56)}-${i}`;
    }
    return slug;
  }

  /**
   * R7: a blocking campus keyword refuses publishing. The listing stays a draft marked not
   * approved and goes into the moderation queue (approving it there publishes it).
   */
  private academicBlock(product: ProductRecord) {
    if (!this.studentOn()) return null;
    const hits = (this.screening.campusHits ?? defaultCampusHits)(
      `${product.title} ${product.description}`,
    ).block;
    if (hits.length === 0) return null;
    product.review = {
      status: 'not_approved',
      note: ACADEMIC_BLOCK_NOTE,
      decidedAt: this.iso(),
    };
    product.academicBlock = hits;
    product.updatedAt = this.iso();
    this.onBlocked(product.id, hits);
    return errWith(409, 'LISTING_BLOCKED_ACADEMIC', ACADEMIC_BLOCK_MESSAGE, { matched: hits });
  }

  /** R7: a campus service needs a verified student; a student seller the original-work tick. */
  private campusBlocker(product: ProductRecord) {
    if (this.isCampusService(product)) {
      if (!this.studentOn()) return this.serviceKindError(product);
      if (!this.campus?.verifiedStore(product.storeSlug)) return notAStudent();
    }
    if (this.originalWorkRequired(product) && !product.originalWorkAcceptedAt) {
      return err(409, 'ORIGINAL_WORK_REQUIRED', 'Tick the original-work box to publish.');
    }
    return null;
  }

  /** What still stops publishing, as the error to send (null when ready). */
  private publishBlocker(product: ProductRecord) {
    const type = findProductType(product.typeCode)!;
    if (!product.title.trim()) return err(409, 'VALIDATION_ERROR', 'Add a title.');
    if (!product.categorySlug) return err(409, 'VALIDATION_ERROR', 'Choose a category.');
    // The list can change after the draft was saved: check it again at publish.
    const prohibited = this.prohibitedError(product.categorySlug, 409);
    if (prohibited) return prohibited;
    const campusBlock = this.campusBlocker(product);
    if (campusBlock) return campusBlock;
    if (!product.price || product.price.amountKobo < PRODUCT_MIN_PRICE_KOBO) {
      return err(409, 'PRICE_TOO_LOW', 'The minimum price is ₦100.');
    }
    if (this.isPhysical(product)) return this.physicalBlocker(product);
    if (product.contentMode === 'SERVICE') return this.serviceBlocker(product);
    if (product.contentMode === 'LINK') {
      if (!product.linkUrl || !isValidProductLink(product.linkUrl)) {
        return err(409, 'LINK_INVALID', 'Add the link buyers get after paying.');
      }
    } else {
      const main = this.assetOf(product, product.mainAssetId);
      const status = main ? this.assetStatus(main) : null;
      if (status !== 'ready') {
        return err(
          409,
          'ASSET_NOT_READY',
          status === 'rejected'
            ? 'Your file was rejected. Upload a different file.'
            : main
              ? 'Your file is still being checked. Try again in a moment.'
              : 'Upload the file buyers get.',
        );
      }
    }
    if (!product.coverUrl) return err(409, 'COVER_REQUIRED', 'Add a cover image.');
    if (type.rightsRequired && !product.rightsDeclaredAt) {
      return err(409, 'RIGHTS_DECLARATION_REQUIRED', 'Confirm you own the rights to this content.');
    }
    return null;
  }

  private serviceKindError(product: ProductRecord) {
    return this.isCampusService(product)
      ? err(403, 'STUDENT_MARKETPLACE_UNAVAILABLE', 'Campus services aren’t available yet.')
      : err(403, 'SERVICES_UNAVAILABLE', 'Services aren’t available yet.');
  }

  /** R9: a service needs the flag, a service category, a package and a gallery image. */
  private serviceBlocker(product: ProductRecord) {
    if (!product.service || !this.serviceKindOn(product)) return this.serviceKindError(product);
    const problem = servicePublishProblem(product.service, product.categorySlug);
    return problem ? err(409, problem.code, problem.message) : null;
  }

  /** R4: a physical listing needs a ready photo, a category on the list and a delivery option. */
  private physicalBlocker(product: ProductRecord) {
    if (!this.physicalOn()) {
      return err(403, 'PHYSICAL_UNAVAILABLE', 'Physical products aren’t available yet.');
    }
    if (physicalCategoryRefused(product.categorySlug ?? '')) {
      return err(409, 'CATEGORY_NOT_ALLOWED', 'Choose a category from the list.');
    }
    const photos = this.photoSources(product);
    if (!photos.some((p) => p.status === 'ready')) {
      return err(
        409,
        'COVER_REQUIRED',
        photos.length
          ? 'Your photo is still uploading. Try again in a moment.'
          : 'Add at least one photo.',
      );
    }
    if (product.physical!.delivery.options.length === 0) {
      return err(409, 'VALIDATION_ERROR', 'Add how buyers get it (pickup or delivery).');
    }
    return null;
  }

  // ── Seller endpoints ──────────────────────────────────────────────────────

  async listMine(
    authorization: string | undefined,
    state: string | undefined,
    paginate: (all: OwnProduct[]) => MockResult<unknown>,
  ) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const wanted: ProductState[] =
      state === 'draft'
        ? ['draft']
        : state === 'unpublished'
          ? ['unpublished']
          : ['live', 'pending_review'];
    const mine = Object.values(this.db.products)
      .filter(
        (p) => p.storeSlug === ctx.store.slug && wanted.includes(p.state) && this.visibleKind(p),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => this.ownView(p));
    return paginate(mine);
  }

  async create(authorization: string | undefined, body: ProductCreate) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const type = findProductType(body?.typeCode ?? '');
    if (!type) return err(400, 'VALIDATION_ERROR', 'Choose a product type.');
    const physical = type.kind === 'physical';
    if (physical && !this.physicalOn()) {
      return err(403, 'PHYSICAL_UNAVAILABLE', 'Physical products aren’t available yet.');
    }
    const service = type.kind === 'service';
    const campusType = isCampusListing(type.code, null);
    if (service && !campusType && !this.servicesOn()) {
      return err(403, 'SERVICES_UNAVAILABLE', 'Services aren’t available yet.');
    }
    if (campusType && !this.studentOn()) {
      return err(403, 'STUDENT_MARKETPLACE_UNAVAILABLE', 'Campus services aren’t available yet.');
    }
    if (campusType && !this.campus?.isVerified(ctx.user.id)) {
      return notAStudent();
    }
    const mode = body.contentMode ?? type.modes[0]!;
    if (!type.modes.includes(mode)) {
      return err(400, 'MODE_NOT_ALLOWED', 'This product type can’t be delivered that way.');
    }
    const title = (body.title ?? '').trim();
    if (title.length > PRODUCT_TITLE_MAX) {
      return err(400, 'TITLE_TOO_LONG', 'Titles can be up to 80 characters.');
    }
    const now = this.iso();
    const id = this.id('prd');
    const product: ProductRecord = {
      id,
      slug: this.uniqueSlug(ctx.store.slug, title || type.name, id),
      storeSlug: ctx.store.slug,
      typeCode: type.code,
      contentMode: mode,
      state: 'draft',
      visibility: 'public',
      title,
      description: '',
      // R4: a physical item's category is chosen (or suggested from a photo), never assumed.
      // R9: a service's category is chosen from the service list.
      categorySlug: physical || service ? null : type.defaultCategorySlug,
      tags: [],
      price: null,
      compareAtPrice: null,
      featured: false,
      coverUrl: null,
      coverAssetId: null,
      mainAssetId: null,
      previewAssetId: null,
      previousMainAssetId: null,
      linkUrl: null,
      previewPages: type.preview === 'pages' ? 3 : 0,
      previewClipUrl: null,
      rightsDeclaredAt: null,
      salesCount: 0,
      assets: [],
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
      ...(physical
        ? { physical: freshPhysical(await this.deliveryDefaultsOf(ctx.store.slug)) }
        : {}),
      ...(service ? { service: freshService() } : {}),
    };
    this.db.products[id] = product;
    await this.persist();
    return ok(this.ownView(product), 201);
  }

  async get(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    return ok(this.ownView(ctx.product));
  }

  async update(authorization: string | undefined, id: string, body: ProductUpdate) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { product } = ctx;
    const type = findProductType(product.typeCode)!;
    if (!body || Object.keys(body).length === 0) {
      return err(400, 'VALIDATION_ERROR', 'Nothing to update.');
    }
    if (body.title !== undefined && body.title.trim().length > PRODUCT_TITLE_MAX) {
      return err(400, 'TITLE_TOO_LONG', 'Titles can be up to 80 characters.');
    }
    if (
      body.description !== undefined &&
      body.description.trim().length > PRODUCT_DESCRIPTION_MAX
    ) {
      return err(400, 'VALIDATION_ERROR', 'Descriptions can be up to 500 characters.');
    }
    if (body.price !== undefined) {
      if (!Number.isSafeInteger(body.price.amountKobo) || body.price.currency !== 'NGN') {
        return err(400, 'VALIDATION_ERROR', 'Prices are whole kobo in NGN.');
      }
      if (body.price.amountKobo < PRODUCT_MIN_PRICE_KOBO) {
        return err(400, 'PRICE_TOO_LOW', 'The minimum price is ₦100.');
      }
    }
    const pricingError = await this.pricingError(product, body);
    if (pricingError) return pricingError;
    const categoryError = this.categoryError(
      body.categorySlug,
      this.isPhysical(product),
      this.isService(product),
      product.typeCode,
    );
    if (categoryError) return categoryError;
    if (body.service !== undefined) {
      if (!this.isService(product)) {
        return err(400, 'VALIDATION_ERROR', 'Only services have packages.');
      }
      if (!this.serviceKindOn(product)) return this.serviceKindError(product);
      const problem = servicePatchProblem(body.service, {
        retainersOn: this.retainersOn(),
        galleryReady: (assetId) => {
          const a = product.assets.find((x) => x.id === assetId && x.kind === 'cover');
          return !!a && this.assetStatus(a) === 'ready';
        },
      });
      if (problem) return err(400, problem.code, problem.message);
      if (
        product.state !== 'draft' &&
        ((body.service.packages !== undefined && body.service.packages.length === 0) ||
          (body.service.galleryAssetIds !== undefined && body.service.galleryAssetIds.length === 0))
      ) {
        return err(400, 'VALIDATION_ERROR', 'A live service needs a package and an image.');
      }
    }
    const physicalError = await this.physicalPatchError(product, body, ctx.user.id);
    if (physicalError) return physicalError;
    if (
      body.tags !== undefined &&
      (body.tags.length > PRODUCT_TAGS_MAX || body.tags.some((t) => !t.trim() || t.length > 30))
    ) {
      return err(400, 'VALIDATION_ERROR', 'Use up to 5 tags of 30 characters or fewer.');
    }
    if (body.contentMode !== undefined && body.contentMode !== product.contentMode) {
      if (!type.modes.includes(body.contentMode)) {
        return err(400, 'MODE_NOT_ALLOWED', 'This product type can’t be delivered that way.');
      }
      if (product.state !== 'draft') {
        return err(400, 'MODE_NOT_ALLOWED', 'You can’t change how buyers get a published product.');
      }
    }
    if (body.linkUrl && !isValidProductLink(body.linkUrl)) {
      return err(400, 'LINK_INVALID', 'Enter a full https:// link.');
    }
    if (
      body.previewPages !== undefined &&
      (!Number.isInteger(body.previewPages) ||
        body.previewPages < 0 ||
        body.previewPages > PRODUCT_PREVIEW_PAGES_MAX)
    ) {
      return err(400, 'VALIDATION_ERROR', 'Show 0 to 5 preview pages.');
    }
    if (
      body.visibility !== undefined &&
      body.visibility !== 'public' &&
      body.visibility !== 'unlisted'
    ) {
      return err(400, 'VALIDATION_ERROR', 'Visibility is public or unlisted.');
    }
    const asset = (assetId: string | null | undefined, kind: AssetRecord['kind']) =>
      assetId ? product.assets.find((a) => a.id === assetId && a.kind === kind) : undefined;
    if (body.coverAssetId !== undefined) {
      const cover = asset(body.coverAssetId, 'cover');
      if (!cover || this.assetStatus(cover) !== 'ready') {
        return err(400, 'ASSET_NOT_READY', 'That cover hasn’t finished uploading.');
      }
    }
    if (body.mainAssetId !== undefined && !asset(body.mainAssetId, 'main')) {
      return err(400, 'VALIDATION_ERROR', 'That file upload was not found.');
    }
    if (body.previewAssetId && !asset(body.previewAssetId, 'preview')) {
      return err(400, 'VALIDATION_ERROR', 'That preview upload was not found.');
    }

    if (body.title !== undefined) {
      product.title = body.title.trim();
      if (product.state === 'draft') {
        product.slug = this.uniqueSlug(product.storeSlug, product.title || type.name, product.id);
      }
    }
    if (body.description !== undefined) product.description = body.description.trim();
    if (body.categorySlug !== undefined) product.categorySlug = body.categorySlug;
    if (body.tags !== undefined)
      product.tags = [...new Set(body.tags.map((t) => t.trim().toLowerCase()))];
    if (body.price !== undefined)
      product.price = { amountKobo: body.price.amountKobo, currency: 'NGN' };
    this.applyPricing(product, body);
    if (body.contentMode !== undefined) product.contentMode = body.contentMode;
    if (body.linkUrl !== undefined) product.linkUrl = body.linkUrl?.trim() || null;
    if (body.previewPages !== undefined) product.previewPages = body.previewPages;
    if (body.coverAssetId !== undefined) {
      product.coverAssetId = body.coverAssetId;
      product.coverUrl = asset(body.coverAssetId, 'cover')!.storageUri;
    }
    if (body.mainAssetId !== undefined && body.mainAssetId !== product.mainAssetId) {
      // Live products: past buyers get the new file; the old one is kept 30 days.
      if (product.state !== 'draft') product.previousMainAssetId = product.mainAssetId;
      product.mainAssetId = body.mainAssetId;
    }
    if (body.previewAssetId !== undefined) product.previewAssetId = body.previewAssetId;
    if (body.visibility !== undefined) product.visibility = body.visibility;
    let before: Map<string, number> | undefined;
    if (body.physical && product.physical) {
      before = this.stockBefore(product);
      await this.applyPhysicalPatch(product, product.physical, body.physical);
    }
    if (body.service && product.service) this.applyService(product, body.service);
    if (body.originalWorkAccepted !== undefined) {
      product.originalWorkAcceptedAt = body.originalWorkAccepted
        ? (product.originalWorkAcceptedAt ?? this.iso())
        : null;
    }
    if (product.academicBlock && (body.title !== undefined || body.description !== undefined)) {
      // A changed title or description is checked again at the next publish.
      product.academicBlock = null;
      if (product.review?.status === 'not_approved') product.review = null;
    }
    if (body.rightsDeclared !== undefined) {
      // The server records when; the app only sends the tick.
      product.rightsDeclaredAt = body.rightsDeclared
        ? (product.rightsDeclaredAt ?? this.iso())
        : null;
    }
    product.updatedAt = this.iso();
    await this.persist();
    if (before) this.onStockChange(product, before);
    return ok(this.ownView(product));
  }

  /**
   * R9: applies a checked `service` PATCH. The product's price follows the lowest package (cards,
   * search and the price filter), the cover the first gallery image; removed images are dropped.
   */
  private applyService(product: ProductRecord, body: NonNullable<ProductUpdate['service']>) {
    const s = product.service!;
    const before = new Set(s.galleryAssetIds);
    applyServicePatch(s, body, (prefix) => this.id(prefix));
    const span = lowestPackage(s);
    product.price = span ? { amountKobo: span.lowestKobo, currency: 'NGN' } : null;
    if (body.galleryAssetIds !== undefined) {
      const kept = new Set(s.galleryAssetIds);
      product.assets = product.assets.filter(
        (a) => a.kind !== 'cover' || kept.has(a.id) || !before.has(a.id),
      );
      const first = product.assets.find((a) => a.id === s.galleryAssetIds[0]);
      product.coverAssetId = first?.id ?? null;
      product.coverUrl = first?.storageUri ?? null;
    }
  }

  /** R4: checks the physical fields of a PATCH (photos and variants have their own calls). */
  private async physicalPatchError(product: ProductRecord, body: ProductUpdate, userId: string) {
    const patch = body.physical;
    if (patch === undefined) return null;
    if (!this.isPhysical(product)) {
      return err(400, 'VALIDATION_ERROR', 'Only physical products have stock and delivery.');
    }
    if (!this.physicalOn()) {
      return err(403, 'PHYSICAL_UNAVAILABLE', 'Physical products aren’t available yet.');
    }
    if (patch.stock !== undefined) {
      if (!Number.isSafeInteger(patch.stock) || patch.stock < 0) {
        return err(400, 'STOCK_NEGATIVE', 'Stock can’t go below 0.');
      }
      if (product.physical!.variants.length > 0) {
        return err(400, 'VALIDATION_ERROR', 'This product has variants: set stock for each one.');
      }
      if (product.state !== 'draft') {
        return err(400, 'VALIDATION_ERROR', 'Change live stock from Inventory.');
      }
    }
    if (
      patch.lowStockThreshold !== undefined &&
      (!Number.isInteger(patch.lowStockThreshold) ||
        patch.lowStockThreshold < 0 ||
        patch.lowStockThreshold > 99)
    ) {
      return err(400, 'VALIDATION_ERROR', 'The low-stock alert is 0 to 99.');
    }
    if (patch.sizeClass !== undefined && !SIZE_CLASSES.includes(patch.sizeClass)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a parcel size.');
    }
    if (patch.delivery !== undefined) {
      if (typeof patch.delivery?.useStoreDefaults !== 'boolean') {
        return err(400, 'VALIDATION_ERROR', 'Say whether to use your usual delivery options.');
      }
      if (!patch.delivery.useStoreDefaults) {
        const issue = deliveryIssue(patch.delivery.options, this.campusDeliveryOf(userId));
        if (issue)
          return err(issue.code === 'NOT_A_STUDENT' ? 403 : 400, issue.code, issue.message);
      }
    }
    return null;
  }

  private async applyPhysicalPatch(
    product: ProductRecord,
    phys: PhysicalRecord,
    patch: NonNullable<ProductUpdate['physical']>,
  ) {
    if (patch.stock !== undefined && patch.stock !== phys.stock) {
      phys.movements.unshift({
        id: this.id('mov'),
        itemId: product.id,
        delta: patch.stock - phys.stock,
        stockAfter: patch.stock,
        reason: 'listing_created',
        note: null,
        by: 'You',
        createdAt: this.iso(),
      });
      phys.stock = patch.stock;
    }
    if (patch.lowStockThreshold !== undefined) phys.lowStockThreshold = patch.lowStockThreshold;
    if (patch.sizeClass !== undefined) phys.sizeClass = patch.sizeClass;
    if (patch.delivery !== undefined) {
      phys.delivery = patch.delivery.useStoreDefaults
        ? {
            useStoreDefaults: true,
            options: cleanDelivery(await this.deliveryDefaultsOf(product.storeSlug)),
          }
        : { useStoreDefaults: false, options: cleanDelivery(patch.delivery.options ?? []) };
    }
  }

  /** R1: checks a pay-what-you-want change (the minimum ₦100, the cap, suggested ≥ minimum). */
  private async pricingError(product: ProductRecord, body: ProductUpdate) {
    const touched =
      body.pricingMode !== undefined ||
      body.minimumPrice !== undefined ||
      body.suggestedPrice !== undefined;
    if (!touched) return null;
    if (!this.pwywOn()) {
      return err(400, 'VALIDATION_ERROR', 'Pay what you want isn’t available yet.');
    }
    const mode = body.pricingMode ?? product.pricingMode ?? 'fixed';
    if (mode !== 'fixed' && mode !== 'pwyw') {
      return err(400, 'VALIDATION_ERROR', 'Pricing is fixed or pay what you want.');
    }
    if (mode === 'fixed') return null;
    if (product.pricingMode !== 'pwyw' && (await this.bundleCheck(product.id))) {
      return err(
        409,
        'PRODUCT_IN_BUNDLE',
        'This product is in a bundle. Take it out of the bundle first.',
      );
    }
    for (const m of [body.minimumPrice, body.suggestedPrice]) {
      if (m !== undefined && (!Number.isSafeInteger(m.amountKobo) || m.currency !== 'NGN')) {
        return err(400, 'VALIDATION_ERROR', 'Prices are whole kobo in NGN.');
      }
    }
    const minimum = body.minimumPrice?.amountKobo ?? product.minimumPriceKobo ?? null;
    const suggested = body.suggestedPrice?.amountKobo ?? product.suggestedPriceKobo ?? null;
    if (minimum !== null && minimum < R1_MIN_AMOUNT_KOBO) {
      return errWith(400, 'AMOUNT_BELOW_MINIMUM', 'The smallest minimum is ₦100.', {
        minimum: { amountKobo: R1_MIN_AMOUNT_KOBO, currency: 'NGN' },
      });
    }
    for (const k of [minimum, suggested]) {
      if (k !== null && k > R1_MAX_AMOUNT_KOBO) {
        return errWith(400, 'AMOUNT_TOO_HIGH', 'The most you can set is ₦500,000.', {
          maximum: { amountKobo: R1_MAX_AMOUNT_KOBO, currency: 'NGN' },
        });
      }
    }
    if (minimum !== null && suggested !== null && suggested < minimum) {
      return err(400, 'VALIDATION_ERROR', 'The suggested price can’t be below the minimum.');
    }
    return null;
  }

  private applyPricing(product: ProductRecord, body: ProductUpdate) {
    if (body.pricingMode !== undefined) product.pricingMode = body.pricingMode;
    if (body.minimumPrice !== undefined) product.minimumPriceKobo = body.minimumPrice.amountKobo;
    if (body.suggestedPrice !== undefined)
      product.suggestedPriceKobo = body.suggestedPrice.amountKobo;
    if (product.pricingMode === 'pwyw') {
      // The listed price is the minimum ("from"); a missing suggestion defaults to it.
      if (product.minimumPriceKobo) {
        product.price = { amountKobo: product.minimumPriceKobo, currency: 'NGN' };
        product.compareAtPrice = null;
      }
      product.suggestedPriceKobo ??= product.minimumPriceKobo ?? null;
    } else if (body.pricingMode === 'fixed') {
      product.minimumPriceKobo = null;
      product.suggestedPriceKobo = null;
    }
  }

  async publish(authorization: string | undefined, id: string, visibility: ProductVisibility) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { product } = ctx;
    if (product.state !== 'draft') {
      return err(409, 'VALIDATION_ERROR', 'Only drafts can be published.');
    }
    if (visibility !== 'public' && visibility !== 'unlisted') {
      return err(400, 'VALIDATION_ERROR', 'Visibility is public or unlisted.');
    }
    const blocker = this.publishBlocker(product);
    if (blocker) return blocker;
    const academic = this.academicBlock(product);
    if (academic) {
      await this.persist();
      return academic;
    }
    product.visibility = visibility;
    this.screenAndPublish(product);
    product.publishedAt = this.iso();
    product.updatedAt = product.publishedAt;
    await this.persist();
    return ok(this.ownView(product));
  }

  async unpublish(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { product } = ctx;
    if (product.state !== 'live' && product.state !== 'pending_review') {
      return err(409, 'VALIDATION_ERROR', 'Only live products can be unpublished.');
    }
    product.state = 'unpublished';
    product.updatedAt = this.iso();
    await this.persist();
    return ok(this.ownView(product));
  }

  async republish(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { product } = ctx;
    if (product.state !== 'unpublished') {
      return err(409, 'VALIDATION_ERROR', 'Only unpublished products can be republished.');
    }
    const blocker = this.publishBlocker(product);
    if (blocker) return blocker;
    const academic = this.academicBlock(product);
    if (academic) {
      await this.persist();
      return academic;
    }
    this.screenAndPublish(product);
    product.updatedAt = this.iso();
    await this.persist();
    return ok(this.ownView(product));
  }

  // ── R2 imports (the imports mock creates drafts here, with the same rules) ──

  /** The screening lists as they are now (prohibited categories and keywords). */
  screeningNow() {
    const s = this.screening;
    return {
      prohibited: (slug: string) => s.prohibited(slug),
      prohibitedList: () => s.prohibitedList?.() ?? defaultScreening.prohibitedList!(),
      keywordHits: (text: string) => s.keywordHits(text),
    };
  }

  /** A store's own products (duplicate checks by title). */
  async importIndex(storeSlug: string) {
    await this.ensureLoaded();
    return Object.values(this.db.products)
      .filter((p) => p.storeSlug === storeSlug)
      .map((p) => ({
        id: p.id,
        title: p.title,
        state: p.state,
        importId: p.imported?.importId ?? null,
      }));
  }

  /** An imported row becomes a DRAFT (never published here). Returns its id. */
  async createImported(storeSlug: string, input: ImportedDraftInput) {
    await this.ensureLoaded();
    await this.refreshStoreNames();
    const type = findProductType(input.typeCode)!;
    const now = this.iso();
    const id = this.id('prd');
    const product: ProductRecord = {
      id,
      slug: this.uniqueSlug(storeSlug, input.title, id),
      storeSlug,
      typeCode: type.code,
      contentMode: type.modes[0]!,
      state: 'draft',
      visibility: 'public',
      title: input.title,
      description: input.description,
      categorySlug: input.categorySlug,
      tags: input.tags,
      price: input.priceKobo === null ? null : { amountKobo: input.priceKobo, currency: 'NGN' },
      compareAtPrice: null,
      featured: false,
      coverUrl: input.coverUrl,
      coverAssetId: null,
      mainAssetId: null,
      previewAssetId: null,
      previousMainAssetId: null,
      linkUrl: null,
      previewPages: type.preview === 'pages' ? 3 : 0,
      previewClipUrl: null,
      rightsDeclaredAt: null,
      salesCount: 0,
      assets: [],
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
      imported: input.imported,
    };
    this.db.products[id] = product;
    await this.persist();
    return id;
  }

  /** Re-import: a draft from an earlier import takes the row's values (type and files stay). */
  async updateImported(id: string, input: Omit<ImportedDraftInput, 'typeCode'>) {
    await this.ensureLoaded();
    const product = this.db.products[id];
    if (!product || product.state !== 'draft') return false;
    product.description = input.description || product.description;
    if (input.categorySlug) product.categorySlug = input.categorySlug;
    if (input.tags.length) product.tags = input.tags;
    if (input.priceKobo !== null) product.price = { amountKobo: input.priceKobo, currency: 'NGN' };
    if (input.coverUrl) product.coverUrl = input.coverUrl;
    product.imported = input.imported;
    product.updatedAt = this.iso();
    await this.persist();
    return true;
  }

  /** The products an import made (or updated), any state. */
  async importedRecords(importId: string) {
    await this.ensureLoaded();
    await this.refreshStoreNames();
    return Object.values(this.db.products).filter((p) => p.imported?.importId === importId);
  }

  /** The seller's view of one of their products (the imports to-do list reads it). */
  ownViewOf(product: ProductRecord) {
    return this.ownView(product);
  }

  /** Whether a main file is ready (or a valid link): the to-do list's "Upload the file". */
  contentReady(product: ProductRecord) {
    if (product.contentMode === 'LINK')
      return !!product.linkUrl && isValidProductLink(product.linkUrl);
    const main = this.assetOf(product, product.mainAssetId);
    return !!main && this.assetStatus(main) === 'ready';
  }

  /** Mock admin: approve listings in review (one, or all of them). Dev settings / tests. */
  async approveReview(id?: string) {
    await this.ensureLoaded();
    for (const product of Object.values(this.db.products)) {
      if (product.state === 'pending_review' && (!id || product.id === id)) {
        product.state = 'live';
        product.review = null;
      }
    }
    await this.persist();
  }

  // ── Admin (F12 Part B) ────────────────────────────────────────────────────

  /** Every product, any state (the admin server reads; it never deletes). */
  async allRecords(): Promise<ProductRecord[]> {
    await this.ensureLoaded();
    await this.refreshStoreNames();
    return this.all();
  }

  storeNameOf(storeSlug: string) {
    return this.storeNames.get(storeSlug) ?? storeSlug;
  }

  /** Moderation decided: approve (live again) or reject / take down (unpublished + note). */
  async moderate(id: string, outcome: 'approve' | 'reject', sellerNote: string | null) {
    await this.ensureLoaded();
    const product = this.lookup(id);
    if (!product) return null;
    const at = this.iso();
    if (outcome === 'approve') {
      if (product.state === 'pending_review') product.state = 'live';
      if (product.academicBlock && (product.state === 'draft' || product.state === 'unpublished')) {
        // R7: a moderator overrode the campus block; the listing goes live as the seller asked.
        product.state = 'live';
        product.publishedAt ??= at;
      }
      product.academicBlock = null;
      product.review = null;
    } else {
      product.academicBlock = null;
      if (product.state === 'live' || product.state === 'pending_review') {
        product.state = 'unpublished';
      }
      product.review = { status: 'not_approved', note: sellerNote, decidedAt: at };
    }
    product.updatedAt = at;
    await this.persist();
    return product;
  }

  // ── Multipart uploads ─────────────────────────────────────────────────────

  private uploadView(session: UploadSession): MultipartUpload {
    const remaining = Array.from({ length: session.partCount }, (_, i) => i + 1).filter(
      (n) => !session.parts[n],
    );
    return {
      uploadId: session.uploadId,
      assetId: session.assetId,
      partSize: session.partSize,
      partCount: session.partCount,
      completedParts: Object.entries(session.parts).map(([n, etag]) => ({
        partNumber: Number(n),
        etag,
      })),
      parts: remaining.map((partNumber) => ({
        partNumber,
        url: `${MOCK_UPLOAD_ORIGIN}/parts/${session.uploadId}/${partNumber}?expires=${session.expiresAt}`,
      })),
      expiresAt: this.iso(session.expiresAt),
    };
  }

  private fileRuleError(type: ProductTypeDef, mode: ContentMode, body: UploadStart) {
    const ext = extOf(body.fileName);
    if (body.kind === 'main') {
      if (mode === 'LINK' || !type.files) {
        return err(
          400,
          'FILE_TYPE_NOT_ALLOWED',
          'This product is a link: there’s no file to upload.',
        );
      }
      if (ext === 'epub') {
        return err(400, 'FILE_TYPE_NOT_ALLOWED', 'ePub isn’t supported yet. Upload a PDF.');
      }
      if (!type.files.extensions.includes(ext)) {
        return err(400, 'FILE_TYPE_NOT_ALLOWED', `Upload ${type.files.label.split(', up to')[0]}.`);
      }
      if (body.sizeBytes > type.files.maxBytes) {
        return err(
          400,
          'FILE_TOO_LARGE',
          `${type.name}: files can be up to ${type.files.label.split('up to ')[1]}.`,
        );
      }
      return null;
    }
    if (body.kind === 'cover') {
      if (!COVER_TYPES.includes(body.contentType)) {
        return err(400, 'FILE_TYPE_NOT_ALLOWED', 'Use a JPEG, PNG or WebP image.');
      }
      if (body.sizeBytes > COVER_MAX_BYTES) {
        return err(400, 'FILE_TOO_LARGE', 'Covers can be up to 10 MB.');
      }
      return null;
    }
    const rules =
      type.preview === 'video_clip' || type.preview === 'audio_clip'
        ? PREVIEW_RULES[type.preview]
        : null;
    if (!rules || !rules.types.includes(body.contentType as never)) {
      return err(400, 'FILE_TYPE_NOT_ALLOWED', 'That preview type isn’t allowed for this product.');
    }
    if (body.sizeBytes > rules.maxBytes) {
      return err(400, 'FILE_TOO_LARGE', 'Previews are short clips: up to 1 minute.');
    }
    return null;
  }

  /** R4: physical products take photos only (JPEG, PNG or WebP, up to 5). */
  private photoRuleError(product: ProductRecord, body: UploadStart) {
    if (!this.isPhysical(product) || body.kind !== 'photo') {
      return err(400, 'FILE_TYPE_NOT_ALLOWED', 'Physical products have photos only.');
    }
    if (!COVER_TYPES.includes(body.contentType)) {
      return err(400, 'FILE_TYPE_NOT_ALLOWED', 'Use a JPEG, PNG or WebP photo.');
    }
    if (body.sizeBytes > PHYSICAL_PHOTO_MAX_BYTES) {
      return err(400, 'FILE_TOO_LARGE', 'Photos can be up to 10 MB.');
    }
    const kept = product.physical!.photoIds.length;
    const pending = Object.values(this.db.uploads).filter(
      (u) => u.productId === product.id && u.kind === 'photo',
    ).length;
    if (kept + pending >= PHYSICAL_PHOTOS_MAX) {
      return err(400, 'TOO_MANY_PHOTOS', 'You can add up to 5 photos.');
    }
    return null;
  }

  async startUpload(authorization: string | undefined, id: string, body: UploadStart) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { product } = ctx;

    if (body?.uploadId) {
      const session = this.db.uploads[body.uploadId];
      if (!session || session.productId !== product.id) return notFound();
      session.expiresAt = this.now() + 24 * 3_600_000; // fresh URLs for the missing parts
      await this.persist();
      return ok(this.uploadView(session), 201);
    }
    if (
      !body ||
      !body.kind ||
      !body.fileName ||
      !Number.isSafeInteger(body.sizeBytes) ||
      body.sizeBytes < 1
    ) {
      return err(
        400,
        'VALIDATION_ERROR',
        'kind, fileName, contentType and sizeBytes are required.',
      );
    }
    const type = findProductType(product.typeCode)!;
    const ruleError =
      body.kind === 'photo' || this.isPhysical(product)
        ? this.photoRuleError(product, body)
        : this.fileRuleError(type, product.contentMode, body);
    if (ruleError) return ruleError;

    const assetId = this.id('ast');
    const partSize = UPLOAD_PART_SIZE;
    const session: UploadSession = {
      uploadId: this.id('mpu'),
      productId: product.id,
      assetId,
      kind: body.kind,
      fileName: body.fileName,
      contentType: body.contentType,
      sizeBytes: body.sizeBytes,
      partSize,
      partCount: Math.max(1, Math.ceil(body.sizeBytes / partSize)),
      parts: {},
      expiresAt: this.now() + 24 * 3_600_000,
    };
    this.db.uploads[session.uploadId] = session;
    product.assets.push({
      id: assetId,
      kind: body.kind,
      fileName: body.fileName,
      contentType: body.contentType,
      sizeBytes: body.sizeBytes,
      createdAt: this.iso(),
      completedAt: null,
      status: null,
      rejectionReason: null,
      pageCount: null,
      durationSeconds: null,
      storageUri: `mock://storage/${product.id}/${assetId}/${body.fileName}`,
    });
    await this.persist();
    return ok(this.uploadView(session), 201);
  }

  /**
   * Mock storage receiving one part (the app PUTs straight to the pre-signed URL; this stands
   * in for S3). Returns the ETag, or an HTTP status like storage would.
   */
  async receivePart(uploadId: string, partNumber: number, byteLength: number) {
    await this.ensureLoaded();
    const session = this.db.uploads[uploadId];
    if (!session) return { status: 404 as const };
    if (this.now() > session.expiresAt) return { status: 403 as const };
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > session.partCount) {
      return { status: 400 as const };
    }
    const expected =
      partNumber < session.partCount
        ? session.partSize
        : session.sizeBytes - session.partSize * (session.partCount - 1);
    if (byteLength !== expected) return { status: 400 as const };
    const etag = `"${uploadId}-${partNumber}"`;
    session.parts[partNumber] = etag;
    await this.persist();
    return { status: 200 as const, etag };
  }

  async completeUpload(
    authorization: string | undefined,
    id: string,
    uploadId: string,
    parts: CompletedPart[] | undefined,
  ) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const session = this.db.uploads[uploadId];
    if (!session || session.productId !== id) return notFound();
    const sent = new Map((parts ?? []).map((p) => [p.partNumber, p.etag]));
    for (let n = 1; n <= session.partCount; n++) {
      if (!session.parts[n] || sent.get(n) !== session.parts[n]) {
        return err(400, 'VALIDATION_ERROR', `Part ${n} is missing or doesn’t match.`);
      }
    }
    const asset = ctx.product.assets.find((a) => a.id === session.assetId)!;
    asset.completedAt = this.iso();
    if (asset.kind === 'photo' && ctx.product.physical) {
      // R4: photos are ready at once (like covers) and join the end of the list.
      asset.status = 'ready';
      ctx.product.physical.photoIds.push(asset.id);
      this.syncCover(ctx.product);
    } else if (asset.kind !== 'cover') {
      const rejectRate = this.options.rejectRate?.() ?? 0;
      this.db.outcomes[asset.id] = this.random() < rejectRate ? 'rejected' : 'ready';
    }
    delete this.db.uploads[uploadId];
    ctx.product.updatedAt = this.iso();
    await this.persist();
    return ok(this.assetView(asset));
  }

  /**
   * Mock-only: point an asset at the app's local copy of the file, so the seller sees their
   * own cover and preview clip (a real CDN would serve processed copies).
   */
  async attachLocalFile(productId: string, assetId: string, fileUri: string) {
    await this.ensureLoaded();
    const product = this.db.products[productId];
    const asset = product?.assets.find((a) => a.id === assetId);
    if (!product || !asset) return;
    asset.storageUri = fileUri;
    if (product.coverAssetId === assetId) product.coverUrl = fileUri;
    if (product.physical) this.syncCover(product);
    await this.persist();
  }

  async abortUpload(authorization: string | undefined, id: string, uploadId: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const session = this.db.uploads[uploadId];
    if (!session || session.productId !== id) return notFound();
    delete this.db.uploads[uploadId];
    ctx.product.assets = ctx.product.assets.filter((a) => a.id !== session.assetId);
    if (ctx.product.physical) {
      ctx.product.physical.photoIds = ctx.product.physical.photoIds.filter(
        (p) => p !== session.assetId,
      );
    }
    await this.persist();
    return { status: 204, body: null } as MockResult;
  }

  // ── Public reads ──────────────────────────────────────────────────────────

  /** Live, public products of public stores (optionally one store), newest first. */
  async listed(storeSlug?: string, includePrivateStore = false) {
    await this.ensureLoaded();
    await this.refreshStoreNames();
    const publicStores = new Set(
      (await this.options.stores.allStoreRecords())
        .filter((s) => s.visibility === 'public')
        .map((s) => s.slug),
    );
    return this.all()
      .filter(
        (p) =>
          p.state === 'live' &&
          p.visibility === 'public' &&
          this.visibleKind(p) &&
          (publicStores.has(p.storeSlug) || includePrivateStore) &&
          (!storeSlug || p.storeSlug === storeSlug),
      )
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
      .map((p) => this.summary(p));
  }

  /**
   * GET /v1/stores/{storeSlug}/products/{productSlug}. Live (public or unlisted) products of
   * public stores. Unpublished → 410. Never includes the link or file URLs.
   */
  async getPublic(storeSlug: string, productSlug: string) {
    await this.ensureLoaded();
    await this.refreshStoreNames();
    const store = await this.options.stores.findStoreRecord(storeSlug);
    if (!store || store.visibility !== 'public') return notFound();
    const product = this.all().find((p) => p.storeSlug === store.slug && p.slug === productSlug);
    if (
      !product ||
      product.state === 'draft' ||
      product.state === 'pending_review' ||
      !this.visibleKind(product)
    ) {
      return notFound();
    }
    if (product.state === 'unpublished') {
      return err(410, 'PRODUCT_UNPUBLISHED', 'This product is no longer available.');
    }
    const type = findProductType(product.typeCode)!;
    const main = this.assetOf(product, product.mainAssetId);
    const mainView = main ? this.assetView(main) : null;
    const physicalCat = this.isPhysical(product) ? physicalCategory(product.categorySlug) : null;
    const category = physicalCat
      ? { id: physicalCat.id, slug: physicalCat.slug, name: physicalCat.name }
      : (categories.find((c) => c.slug === product.categorySlug) ?? null);
    const summary = this.summary(product);
    const physicalView = this.publicPhysicalOf(product);
    const body: Product = {
      ...summary,
      store: { slug: store.slug, name: store.name },
      description: product.description || null,
      images: physicalView
        ? this.readyPhotoUrls(product)
        : this.isService(product)
          ? this.galleryUrls(product)
          : product.coverUrl
            ? [product.coverUrl]
            : [],
      ...(physicalView ? { physical: physicalView } : {}),
      ...(this.isService(product)
        ? {
            service: serviceView(
              this.offered(product.service!),
              this.isCampusService(product),
              false,
              [],
              this.bookingOf(product),
            ),
          }
        : {}),
      storeInfo: this.options.stores.storeSummary(store),
      publishedAt: product.publishedAt ?? product.createdAt,
      redirectTo: storeSlug !== store.slug ? store.slug : null,
      visibility: product.visibility,
      category,
      tags: product.tags.map((slug) => ({ slug, name: slug.replace(/-/g, ' ') })),
      preview: this.preview(product, type),
      content: {
        pageCount: mainView?.pageCount ?? null,
        durationSeconds: mainView?.durationSeconds ?? null,
        fileSizeBytes:
          product.contentMode === 'DOWNLOAD_LIMITED' ? (mainView?.sizeBytes ?? null) : null,
        fileLabel:
          product.contentMode === 'DOWNLOAD_LIMITED' && main
            ? extOf(main.fileName).toUpperCase()
            : null,
      },
      ...(this.ratingHook ? this.ratingHook(product) : {}),
    };
    return ok(body);
  }

  /** R9: the service's ready gallery images, in order. */
  private galleryUrls(product: ProductRecord) {
    return (product.service?.galleryAssetIds ?? []).flatMap((id) => {
      const a = product.assets.find((x) => x.id === id);
      return a && this.assetStatus(a) === 'ready' ? [a.storageUri] : [];
    });
  }

  /** R9: the services mock reads a listing (checkout, order snapshots). */
  serviceRecordOf(productId: string) {
    const product = this.db.products[productId];
    return product?.service && product.contentMode === 'SERVICE' ? product : null;
  }

  /** GET /v1/service-categories */
  listServiceCategories(typeCode?: string) {
    const groupsOn = { general: this.servicesOn(), campus: this.studentOn() };
    if (!groupsOn.general && !groupsOn.campus) {
      return err(503, 'SERVICES_DISABLED', 'Services aren’t available right now.');
    }
    const wanted = typeCode ? (isCampusListing(typeCode, null) ? 'campus' : 'general') : null;
    return ok({
      data: serviceCategories.filter((c) => groupsOn[c.group] && (!wanted || c.group === wanted)),
      nextCursor: null,
    });
  }

  /** GET /v1/sitemap: public stores, then listed products. Never unlisted, drafts or unpublished. */
  async sitemapEntries(): Promise<SitemapEntry[]> {
    const publicStores = (await this.options.stores.allStoreRecords()).filter(
      (s) => s.visibility === 'public',
    );
    const storeEntries = publicStores.map<SitemapEntry>((s) => ({
      type: 'store',
      path: `/${s.slug}`,
      updatedAt: s.createdAt,
    }));
    const listed = new Set((await this.listed()).map((p) => p.id));
    const productEntries = this.all()
      .filter((p) => listed.has(p.id))
      .map<SitemapEntry>((p) => ({
        type: 'product',
        path: `/${p.storeSlug}/${p.slug}`,
        updatedAt: p.updatedAt,
      }));
    return [...storeEntries, ...productEntries];
  }

  /** Discover home built from what is listed right now (the search mock replaces it, F10). */
  async discoverHome(): Promise<DiscoverHome> {
    const listed = await this.listed();
    const storeRecords = await this.options.stores.allStoreRecords();
    return {
      sections: [
        {
          id: 'sec_trending',
          type: 'trending',
          title: 'Trending this week',
          items: [...listed].sort((a, b) => Number(b.featured) - Number(a.featured)).slice(0, 8),
        },
        { id: 'sec_new', type: 'new_arrivals', title: 'New arrivals', items: listed.slice(0, 10) },
        {
          id: 'sec_stores',
          type: 'stores',
          title: 'Stores to explore',
          items: storeRecords
            .filter((s) => s.verified && s.visibility === 'public')
            .map((s) => this.options.stores.storeSummary(s)),
        },
      ],
    };
  }

  /** For tests and F5: the raw record (never deleted) and who owns it. */
  async record(id: string) {
    await this.ensureLoaded();
    return this.lookup(id);
  }

  // ── F10: for the search mock ──────────────────────────────────────────────

  /** Live, public products of public stores, as records (the search mock ranks them). */
  async listedRecords(): Promise<ProductRecord[]> {
    await this.ensureLoaded();
    await this.refreshStoreNames();
    const publicStores = new Set(
      (await this.options.stores.allStoreRecords())
        .filter((s) => s.visibility === 'public')
        .map((s) => s.slug),
    );
    return this.all().filter(
      (p) =>
        p.state === 'live' &&
        p.visibility === 'public' &&
        this.visibleKind(p) &&
        publicStores.has(p.storeSlug),
    );
  }

  /** The public summary of a record (call after `listedRecords`, which loads store names). */
  summaryOf(record: ProductRecord): ProductSummary {
    return this.summary(record);
  }

  /**
   * Dev settings / tests: change the catalogue while someone is paging. Publishes `add` new
   * products in existing public stores and changes the price of `reprice` listed products.
   */
  async devChurn({
    add = 0,
    reprice = 0,
    storeSlug,
  }: {
    add?: number;
    reprice?: number;
    /** Only change (and add to) this store's products. */
    storeSlug?: string;
  }) {
    const listed = (await this.listedRecords()).filter(
      (p) => !storeSlug || p.storeSlug === storeSlug,
    );
    const at = this.now();
    for (let i = 0; i < reprice && i < listed.length; i++) {
      const source = listed[Math.floor(this.random() * listed.length)]!;
      const copy: ProductRecord = JSON.parse(JSON.stringify(source)) as ProductRecord;
      const kobo = copy.price?.amountKobo ?? 100_000;
      copy.price = {
        amountKobo: Math.max(10_000, Math.round((kobo * 0.7) / 5000) * 5000),
        currency: 'NGN',
      };
      copy.updatedAt = this.iso(at);
      this.db.products[copy.id] = copy;
    }
    for (let i = 0; i < add && listed.length > 0; i++) {
      const template = listed[Math.floor(this.random() * listed.length)]!;
      const id = this.id('prd');
      const title = `${template.title} (new)`;
      this.db.products[id] = {
        ...(JSON.parse(JSON.stringify(template)) as ProductRecord),
        id,
        title,
        slug: this.uniqueSlug(template.storeSlug, title, id),
        salesCount: 0,
        publishedAt: this.iso(at + i),
        createdAt: this.iso(at + i),
        updatedAt: this.iso(at + i),
      };
    }
    await this.persist();
  }

  entitlementsOf(userId: string) {
    return entitlementFixtures.filter((e) => e.userId === userId);
  }
}
