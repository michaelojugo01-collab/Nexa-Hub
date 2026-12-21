import {
  DEVICE_REMOVAL_COOLDOWN_DAYS,
  LIBRARY_DEVICE_LIMIT,
  REPORT_DETAIL_MAX,
  SIGNED_URL_TTL_SEC,
  type ContentAccess,
  type ContentKind,
  type DevicePage,
  type DownloadTicket,
  type EntitlementStatus,
  type LibraryItem,
  type LibraryProgress,
  type LibraryTab,
  type ProgressUpdate,
  type Report,
  type ReportCreate,
  type ReportReason,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { maskEmail, maskPhone } from '../auth/server';
import {
  DEFAULT_DOWNLOAD_LIMIT,
  entitlementFixtures,
  type DeviceRecord,
  type EntitlementFixture,
} from '../fixtures/library';
import type { ProductRecord } from '../fixtures';
import { refundOrderFixtures } from '../fixtures/refunds';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';

/**
 * Fake library backend (F5), following the spec's rules:
 * - The server decides access on every open (entitlement active, not expired, not revoked).
 * - Files are reached only through short-lived signed URLs bound to the user and the device
 *   (5 minutes by default; an expired one returns SIGNED_URL_EXPIRED from the "gateway").
 * - Maximum 2 devices per entitlement (DEVICE_LIMIT_REACHED for a third).
 * - PDFs are stamped with the buyer's watermark asynchronously on first access (for new
 *   purchases: from the moment of purchase) and cached: WATERMARK_PENDING until then.
 * - Downloads are counted (DOWNLOAD_LIMIT_REACHED); a paused download resumes uncounted.
 * - Library responses never contain links or file URLs.
 *
 * Files are small samples kept in the app (apps/mobile/assets/mock-content): every PDF is the
 * same 12-page sample, every video the same 10 s clip, and so on.
 */

/** Where mock signed URLs point. The app's mock gateway checks them and serves the samples. */
export const MOCK_FILES_ORIGIN = 'https://files.mock.nexahub.app';

/** The sample file behind each content kind, and its real facts. */
export const SAMPLE_CONTENT = {
  pdf: { file: 'sample.pdf', pageCount: 12, durationSec: null },
  video: { file: 'sample.mp4', pageCount: null, durationSec: 10 },
  audio: { file: 'sample.m4a', pageCount: null, durationSec: 20 },
  image: { file: 'page-1.jpg', pageCount: null, durationSec: null },
  file: { file: 'sample.zip', pageCount: null, durationSec: null },
} as const;
export const SAMPLE_FIRST_PAGE = 'page-1.jpg';
export type SampleFile = (typeof SAMPLE_CONTENT)[keyof typeof SAMPLE_CONTENT]['file'];

const DAY = 86_400_000;
const DOWNLOAD_RESUME_MS = DAY;
const REASONS: ReportReason[] = [
  'not_as_described',
  'broken',
  'copied',
  'offensive',
  'other',
  // R4: physical items.
  'counterfeit',
  'copied_photos',
];

type EntitlementRecord = {
  id: string;
  userId: string;
  productId: string;
  purchasedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  downloadLimit: number;
  downloadsUsed: number;
  downloads: Record<string, { deviceId: string; createdAt: string }>;
  devices: DeviceRecord[];
  lastRemovalAt: string | null;
  /** When the buyer's stamped copy is (or will be) ready; null = not started. */
  stampReadyAt: string | null;
  progress: LibraryProgress | null;
  /** The order that granted it (F6), or null (fixtures, Simulate purchase). */
  sourceOrderId?: string | null;
  /** R1: granted by a bundle purchase (the library groups these by order). */
  bundle?: { orderId: string; bundleId: string; title: string } | null;
};

type Db = {
  entitlements: Record<string, EntitlementRecord>;
  /** `${userId}:${productId}` → latest report */
  reports: Record<string, Report>;
  /** report id → the reporter's detail (admin only; never sent back to the app). */
  reportDetails?: Record<string, string | null>;
  seq: number;
};

export type MockLibraryServerOptions = {
  auth: MockAuthServer;
  products: MockProductServer;
  stores: MockStoreServer;
  persistence: MockPersistence;
  now?: () => number;
  /** Signed URL lifetime, read on every grant (Dev settings can shorten it to 20 s). */
  signedUrlTtlSec?: () => number;
  /** How long stamping the buyer's PDF takes (0 in most tests). */
  stampMs?: () => number;
  random?: () => number;
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

function fromFixture(f: EntitlementFixture, purchasedAtFallback: string): EntitlementRecord {
  return {
    id: f.id,
    userId: f.userId,
    productId: f.productId,
    purchasedAt: f.purchasedAt ?? purchasedAtFallback,
    expiresAt: f.expiresAt ?? null,
    revokedAt: f.revokedAt ?? null,
    downloadLimit: f.downloadLimit ?? DEFAULT_DOWNLOAD_LIMIT,
    downloadsUsed: f.downloadsUsed ?? 0,
    downloads: {},
    devices: (f.devices ?? []).map((d) => ({ ...d })),
    lastRemovalAt: null,
    stampReadyAt: f.stamped ? f.purchasedAt : null,
    progress: f.progress ? { ...f.progress } : null,
  };
}

/** F8 fixture purchases, dated relative to now (shared with orders, earnings, disputes). */
function refundEntitlements(now: number): EntitlementRecord[] {
  return refundOrderFixtures.map((f) => {
    const purchasedAt = new Date(now - f.paidAgoMs).toISOString();
    const e = fromFixture(
      {
        id: f.entitlementId,
        userId: f.userId,
        productId: f.productId,
        purchasedAt,
        downloadsUsed: f.downloadsUsed ?? 0,
        revokedAt: f.revokedAgoMs ? new Date(now - f.revokedAgoMs).toISOString() : null,
        progress: f.progress ? { ...f.progress, updatedAt: purchasedAt } : null,
        stamped: true,
      },
      purchasedAt,
    );
    e.sourceOrderId = f.orderId;
    return e;
  });
}

function freshDb(now: number): Db {
  return {
    entitlements: Object.fromEntries([
      ...entitlementFixtures.map((f) => [f.id, fromFixture(f, f.purchasedAt)] as const),
      ...refundEntitlements(now).map((e) => [e.id, e] as const),
    ]),
    reports: {},
    seq: 1,
  };
}

/** What the app opens a product with, from its main file (or LINK mode). */
export function contentKindOf(product: ProductRecord): ContentKind {
  if (product.contentMode === 'LINK') return 'link';
  const main = product.assets.find((a) => a.id === product.mainAssetId);
  const type = main?.contentType ?? '';
  if (type === 'application/pdf') return 'pdf';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type.startsWith('image/')) return 'image';
  return 'file';
}

/** Tiny keyed hash standing in for an HMAC signature (mock only, not security). */
function sign(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
const SECRET = 'mock-signing-key';

export type GatewayResult =
  | { ok: true; file: SampleFile; contentType: string }
  | { ok: false; status: number; code: string; message: string };

export class MockLibraryServer {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(private readonly options: MockLibraryServerOptions) {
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
        if (!json) return;
        const saved = JSON.parse(json) as Partial<Db>;
        const fresh = freshDb(this.now());
        this.db = {
          entitlements: { ...fresh.entitlements, ...saved.entitlements },
          reports: saved.reports ?? {},
          reportDetails: saved.reportDetails ?? {},
          seq: saved.seq ?? 1,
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
      .catch(() => logger.warn('Mock library could not be saved'));
  }

  async reset() {
    this.db = freshDb(this.now());
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${this.random().toString(36).slice(2, 8)}`;
  }

  private iso(ms = this.now()) {
    return new Date(ms).toISOString();
  }

  private ttlMs() {
    const sec = this.options.signedUrlTtlSec?.() ?? SIGNED_URL_TTL_SEC;
    return Math.max(20, sec) * 1000;
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  private statusOf(e: EntitlementRecord): EntitlementStatus {
    if (e.revokedAt) return 'revoked';
    if (e.expiresAt && Date.parse(e.expiresAt) <= this.now()) return 'expired';
    return 'active';
  }

  private async storeName(slug: string) {
    const all = await this.options.stores.allStoreRecords();
    return all.find((s) => s.slug === slug)?.name ?? slug;
  }

  private async itemView(e: EntitlementRecord): Promise<LibraryItem | null> {
    const product = await this.options.products.record(e.productId);
    if (!product) return null;
    const kind = contentKindOf(product);
    const sample = kind === 'link' ? null : SAMPLE_CONTENT[kind];
    const main = product.assets.find((a) => a.id === product.mainAssetId);
    const report = this.db.reports[`${e.userId}:${e.productId}`] ?? null;
    return {
      id: e.id,
      status: this.statusOf(e),
      accessMode: product.contentMode,
      contentKind: kind,
      product: {
        id: product.id,
        title: product.title,
        typeCode: product.typeCode,
        typeName: (await this.typeName(product.typeCode)) ?? product.typeCode,
        imageUrl: product.coverUrl,
        store: { slug: product.storeSlug, name: await this.storeName(product.storeSlug) },
        onSale: product.state === 'live',
      },
      purchasedAt: e.purchasedAt,
      expiresAt: e.expiresAt,
      revokedAt: e.revokedAt,
      fileName: main?.fileName ?? null,
      sizeBytes: main?.sizeBytes ?? null,
      pageCount: sample?.pageCount ?? null,
      durationSec: sample?.durationSec ?? null,
      downloads:
        product.contentMode === 'DOWNLOAD_LIMITED'
          ? { used: e.downloadsUsed, limit: e.downloadLimit }
          : null,
      progress: e.progress,
      report,
      bundle: e.bundle ?? null,
      orderId: e.sourceOrderId ?? e.bundle?.orderId ?? null,
    };
  }

  private typeNames: Map<string, string> | null = null;
  private async typeName(code: string) {
    if (!this.typeNames) {
      const res = await this.options.products.listTypes();
      const types = (res.body as { data: { code: string; name: string }[] }).data;
      this.typeNames = new Map(types.map((t) => [t.code, t.name]));
    }
    return this.typeNames.get(code);
  }

  // ── Access checks ─────────────────────────────────────────────────────────

  private async owner(authorization: string | undefined) {
    await this.ensureLoaded();
    return this.options.auth.resolveUser(authorization);
  }

  /** The entitlement if it belongs to the user, else the 404 to send. */
  private find(userId: string, id: string) {
    const e = this.db.entitlements[id];
    if (!e || e.userId !== userId) {
      return {
        error: err(404, 'ENTITLEMENT_NOT_FOUND', 'We couldn’t find this item in your library.'),
      };
    }
    return { e };
  }

  private blocked(e: EntitlementRecord) {
    const status = this.statusOf(e);
    if (status === 'revoked') {
      return err(
        410,
        'ENTITLEMENT_REVOKED',
        'You were refunded, so this item was removed from your library.',
      );
    }
    if (status === 'expired') {
      const day = new Date(e.expiresAt!).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      });
      return err(403, 'ENTITLEMENT_EXPIRED', `Your access to this item ended on ${day}.`);
    }
    return null;
  }

  /** Registers the device (first use) or refuses a third one. */
  private useDevice(e: EntitlementRecord, deviceId: string) {
    const existing = e.devices.find((d) => d.id === deviceId);
    if (existing) {
      existing.lastUsedAt = this.iso();
      return null;
    }
    if (e.devices.length >= LIBRARY_DEVICE_LIMIT) {
      return err(
        409,
        'DEVICE_LIMIT_REACHED',
        `This item is already used on ${LIBRARY_DEVICE_LIMIT} devices. Remove one to use it here.`,
      );
    }
    e.devices.push({
      id: deviceId,
      name: `Phone …${deviceId.slice(-4)}`,
      platform: 'unknown',
      firstUsedAt: this.iso(),
      lastUsedAt: this.iso(),
    });
    return null;
  }

  private deviceOf(authorization: string | undefined, override?: string | null) {
    return override || this.options.auth.deviceOf(authorization) || 'dev_unknown';
  }

  private signedUrl(e: EntitlementRecord, file: string, deviceId: string, expiresAt: number) {
    const base = `${MOCK_FILES_ORIGIN}/e/${e.id}/${file}`;
    const query = `exp=${expiresAt}&dev=${encodeURIComponent(deviceId)}`;
    return `${base}?${query}&sig=${sign(`${base}?${query}${SECRET}`)}`;
  }

  private watermarkLabel(user: {
    displayName: string | null;
    phone: string | null;
    email: string | null;
  }) {
    const contact = user.phone ? maskPhone(user.phone) : user.email ? maskEmail(user.email) : '';
    const date = new Date(this.now()).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Africa/Lagos',
    });
    return [user.displayName ?? 'Nexa Hub buyer', contact, date].filter(Boolean).join(' · ');
  }

  // ── Endpoints ─────────────────────────────────────────────────────────────

  /** GET /v1/library (unpaginated here; the route paginates). */
  async list(
    authorization: string | undefined,
    tab: string | undefined,
    q: string | undefined,
  ): Promise<MockResult<LibraryItem[]>> {
    const { user, error } = await this.owner(authorization);
    if (error) return error;
    if (tab && !['products', 'subscriptions', 'services'].includes(tab)) {
      return err(400, 'VALIDATION_ERROR', 'tab must be products, subscriptions or services.');
    }
    // Subscriptions (R3) and services (R9) are release modules: nothing to show yet.
    if ((tab as LibraryTab | undefined) && tab !== 'products') return ok([]);
    const mine = Object.values(this.db.entitlements)
      .filter((e) => e.userId === user.id)
      .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));
    const items = (await Promise.all(mine.map((e) => this.itemView(e)))).filter(
      (i): i is LibraryItem => !!i,
    );
    const needle = q?.trim().toLowerCase();
    return ok(
      needle
        ? items.filter(
            (i) =>
              i.product.title.toLowerCase().includes(needle) ||
              i.product.store.name.toLowerCase().includes(needle),
          )
        : items,
    );
  }

  /** GET /v1/library/{id}/access */
  async access(
    authorization: string | undefined,
    id: string,
    deviceOverride?: string | null,
  ): Promise<MockResult<ContentAccess>> {
    const { user, error } = await this.owner(authorization);
    if (error) return error;
    const { e, error: notFound } = this.find(user.id, id);
    if (notFound) return notFound;
    const blocked = this.blocked(e);
    if (blocked) return blocked;
    const product = await this.options.products.record(e.productId);
    if (!product) return err(404, 'ENTITLEMENT_NOT_FOUND', 'We couldn’t find this item.');

    const deviceId = this.deviceOf(authorization, deviceOverride);
    const deviceError = this.useDevice(e, deviceId);
    if (deviceError) {
      logger.warn(`[library] device limit on ${e.id}`);
      return deviceError;
    }

    const kind = contentKindOf(product);
    const label = this.watermarkLabel(user);
    if (kind === 'link') {
      await this.persist();
      return ok({
        entitlementId: e.id,
        contentKind: kind,
        url: null,
        link: product.linkUrl,
        expiresAt: null,
        fileName: null,
        contentType: null,
        sizeBytes: null,
        firstPageUrl: null,
        watermark: { status: 'none', label: null },
      });
    }

    if (kind === 'pdf') {
      // Stamp asynchronously on first access, then cache.
      if (!e.stampReadyAt) {
        e.stampReadyAt = this.iso(this.now() + (this.options.stampMs?.() ?? 0));
      }
      if (Date.parse(e.stampReadyAt) > this.now()) {
        await this.persist();
        return err(
          409,
          'WATERMARK_PENDING',
          'We’re preparing your copy. This takes a few seconds.',
        );
      }
    }

    const expiresAt = this.now() + this.ttlMs();
    const sample = SAMPLE_CONTENT[kind];
    const main = product.assets.find((a) => a.id === product.mainAssetId);
    await this.persist();
    return ok({
      entitlementId: e.id,
      contentKind: kind,
      url: this.signedUrl(e, sample.file, deviceId, expiresAt),
      link: null,
      expiresAt: this.iso(expiresAt),
      fileName: main?.fileName ?? sample.file,
      contentType: main?.contentType ?? 'application/octet-stream',
      sizeBytes: main?.sizeBytes ?? null,
      firstPageUrl:
        kind === 'pdf' ? this.signedUrl(e, SAMPLE_FIRST_PAGE, deviceId, expiresAt) : null,
      watermark: { status: kind === 'pdf' ? 'ready' : 'none', label },
    });
  }

  /** POST /v1/library/{id}/progress — the latest client time wins. */
  async saveProgress(
    authorization: string | undefined,
    id: string,
    body: Partial<ProgressUpdate>,
  ): Promise<MockResult<LibraryProgress>> {
    const { user, error } = await this.owner(authorization);
    if (error) return error;
    const { e, error: notFound } = this.find(user.id, id);
    if (notFound) return notFound;
    const blocked = this.blocked(e);
    if (blocked) return blocked;
    const at = Date.parse(body.clientUpdatedAt ?? '');
    const isPdf = body.page !== undefined;
    const valid =
      Number.isFinite(at) &&
      (isPdf
        ? Number.isInteger(body.page) &&
          body.page! >= 1 &&
          (body.pageCount === undefined || body.page! <= body.pageCount)
        : typeof body.positionSec === 'number' && body.positionSec >= 0);
    if (!valid) return err(400, 'VALIDATION_ERROR', 'Send a page or a position.');
    if (!e.progress || at > Date.parse(e.progress.updatedAt)) {
      e.progress = {
        page: isPdf ? body.page! : null,
        pageCount: isPdf ? (body.pageCount ?? null) : null,
        positionSec: isPdf ? null : body.positionSec!,
        durationSec: isPdf ? null : (body.durationSec ?? null),
        updatedAt: new Date(at).toISOString(),
      };
      await this.persist();
    }
    return ok(e.progress);
  }

  /** POST /v1/library/{id}/downloads (proposed) */
  async requestDownload(
    authorization: string | undefined,
    id: string,
    body: { downloadId?: string },
    deviceOverride?: string | null,
  ): Promise<MockResult<DownloadTicket>> {
    const { user, error } = await this.owner(authorization);
    if (error) return error;
    const { e, error: notFound } = this.find(user.id, id);
    if (notFound) return notFound;
    const blocked = this.blocked(e);
    if (blocked) return blocked;
    const product = await this.options.products.record(e.productId);
    if (!product || product.contentMode !== 'DOWNLOAD_LIMITED') {
      return err(409, 'NOT_DOWNLOADABLE', 'This item can only be opened in the app.');
    }
    const deviceId = this.deviceOf(authorization, deviceOverride);
    const deviceError = this.useDevice(e, deviceId);
    if (deviceError) return deviceError;

    let downloadId = body.downloadId;
    const earlier = downloadId ? e.downloads[downloadId] : undefined;
    const resumable =
      !!earlier &&
      earlier.deviceId === deviceId &&
      this.now() - Date.parse(earlier.createdAt) < DOWNLOAD_RESUME_MS;
    if (!resumable) {
      if (e.downloadsUsed >= e.downloadLimit) {
        return err(
          409,
          'DOWNLOAD_LIMIT_REACHED',
          `You’ve used all ${e.downloadLimit} downloads for this item. You can still open it in the app.`,
        );
      }
      e.downloadsUsed += 1;
      downloadId = this.id('dl');
      e.downloads[downloadId] = { deviceId, createdAt: this.iso() };
    }
    const kind = contentKindOf(product);
    const sample = SAMPLE_CONTENT[kind === 'link' ? 'file' : kind];
    const main = product.assets.find((a) => a.id === product.mainAssetId);
    const expiresAt = this.now() + this.ttlMs();
    await this.persist();
    return ok({
      downloadId: downloadId!,
      url: this.signedUrl(e, sample.file, deviceId, expiresAt),
      expiresAt: this.iso(expiresAt),
      fileName: main?.fileName ?? sample.file,
      contentType: main?.contentType ?? 'application/octet-stream',
      sizeBytes: main?.sizeBytes ?? 0,
      downloads: { used: e.downloadsUsed, limit: e.downloadLimit },
      counted: !resumable,
    });
  }

  private devicePage(e: EntitlementRecord, current: string): DevicePage {
    const next = e.lastRemovalAt
      ? Date.parse(e.lastRemovalAt) + DEVICE_REMOVAL_COOLDOWN_DAYS * DAY
      : 0;
    return {
      data: e.devices.map((d) => ({ ...d, isCurrent: d.id === current })),
      nextCursor: null,
      limit: LIBRARY_DEVICE_LIMIT,
      removalAvailableAt: next > this.now() ? this.iso(next) : null,
    };
  }

  /** GET /v1/library/{id}/devices (proposed) */
  async listDevices(
    authorization: string | undefined,
    id: string,
    deviceOverride?: string | null,
  ): Promise<MockResult<DevicePage>> {
    const { user, error } = await this.owner(authorization);
    if (error) return error;
    const { e, error: notFound } = this.find(user.id, id);
    if (notFound) return notFound;
    return ok(this.devicePage(e, this.deviceOf(authorization, deviceOverride)));
  }

  /** DELETE /v1/library/{id}/devices/{deviceId} (proposed): one removal every 30 days. */
  async removeDevice(
    authorization: string | undefined,
    id: string,
    deviceId: string,
    deviceOverride?: string | null,
  ): Promise<MockResult<DevicePage>> {
    const { user, error } = await this.owner(authorization);
    if (error) return error;
    const { e, error: notFound } = this.find(user.id, id);
    if (notFound) return notFound;
    const current = this.deviceOf(authorization, deviceOverride);
    const page = this.devicePage(e, current);
    if (!e.devices.some((d) => d.id === deviceId)) {
      return err(404, 'NOT_FOUND', 'That device isn’t using this item.');
    }
    if (page.removalAvailableAt) {
      const day = new Date(page.removalAvailableAt).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        timeZone: 'Africa/Lagos',
      });
      return err(409, 'DEVICE_REMOVAL_LIMITED', `You can remove another device on ${day}.`);
    }
    e.devices = e.devices.filter((d) => d.id !== deviceId);
    e.lastRemovalAt = this.iso();
    await this.persist();
    return ok(this.devicePage(e, current));
  }

  /** Admin (F12 Part B): every product report, with who sent it. */
  async allReports() {
    await this.ensureLoaded();
    return Object.entries(this.db.reports).map(([key, report]) => ({
      ...report,
      reporterId: key.split(':')[0]!,
      detail: this.db.reportDetails?.[report.id] ?? null,
    }));
  }

  /** Admin (F12 Part B): what the reporter sees on their library item. */
  async setReportStatus(reportId: string, status: Report['status']) {
    await this.ensureLoaded();
    const report = Object.values(this.db.reports).find((r) => r.id === reportId);
    if (!report) return;
    report.status = status;
    await this.persist();
  }

  /** POST /v1/reports (proposed) */
  async createReport(
    authorization: string | undefined,
    body: Partial<ReportCreate>,
  ): Promise<MockResult<Report>> {
    const { user, error } = await this.owner(authorization);
    if (error) return error;
    if (!body.reason || !REASONS.includes(body.reason)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a reason.');
    }
    if ((body.detail ?? '').length > REPORT_DETAIL_MAX) {
      return err(400, 'VALIDATION_ERROR', `Keep it under ${REPORT_DETAIL_MAX} characters.`);
    }
    const product = body.productId ? await this.options.products.record(body.productId) : null;
    if (!product) return err(404, 'NOT_FOUND', 'We couldn’t find that product.');
    const key = `${user.id}:${product.id}`;
    const report: Report = {
      id: this.db.reports[key]?.id ?? this.id('rep'),
      productId: product.id,
      reason: body.reason,
      status: 'received',
      createdAt: this.iso(),
    };
    this.db.reports[key] = report;
    this.db.reportDetails = {
      ...this.db.reportDetails,
      [report.id]: body.detail?.trim() ? body.detail.trim() : null,
    };
    await this.persist();
    return ok(report, 201);
  }

  // ── The file/stream "gateway" (what a CDN with signed URLs does) ──────────

  /** Checks a mock signed URL for this device. The app's mock gateway calls this. */
  async verifySignedUrl(url: string, deviceId: string): Promise<GatewayResult> {
    await this.ensureLoaded();
    const m =
      /^https:\/\/files\.mock\.nexahub\.app\/e\/([^/]+)\/([^?]+)\?exp=(\d+)&dev=([^&]+)&sig=(\w+)$/.exec(
        url,
      );
    const invalid = {
      ok: false as const,
      status: 403,
      code: 'SIGNED_URL_INVALID',
      message: 'This link doesn’t work here. Open the item again from your library.',
    };
    if (!m) return invalid;
    const [, entId, file, exp, dev, sig] = m;
    const base = url.slice(0, url.indexOf('&sig='));
    if (sign(`${base}${SECRET}`) !== sig) return invalid;
    if (decodeURIComponent(dev!) !== deviceId) return invalid;
    if (Number(exp) <= this.now()) {
      return {
        ok: false,
        status: 403,
        code: 'SIGNED_URL_EXPIRED',
        message: 'This link has expired. Open the item again from your library.',
      };
    }
    const e = this.db.entitlements[entId!];
    const blocked = e ? this.blocked(e) : err(404, 'ENTITLEMENT_NOT_FOUND', 'Not found.');
    if (blocked) {
      const body = blocked.body as { code: string; message: string };
      return { ok: false, status: blocked.status, ...body };
    }
    const contentType = file!.endsWith('.pdf')
      ? 'application/pdf'
      : file!.endsWith('.mp4')
        ? 'video/mp4'
        : file!.endsWith('.m4a')
          ? 'audio/mp4'
          : file!.endsWith('.jpg')
            ? 'image/jpeg'
            : 'application/zip';
    return { ok: true, file: file as SampleFile, contentType };
  }

  // ── Dev and test controls (not API endpoints) ─────────────────────────────

  /**
   * Dev "Simulate purchase": grants an entitlement as checkout (F6) will, newest first. The
   * buyer's stamped PDF starts at once (the server stamps from the moment of purchase).
   * Returns the existing one if already owned.
   */
  async simulatePurchase(
    authorization: string | undefined,
    productId: string,
  ): Promise<MockResult<LibraryItem>> {
    const { user, error } = await this.owner(authorization);
    if (error) return error;
    const product = await this.options.products.record(productId);
    if (!product || (product.state !== 'live' && product.state !== 'unpublished')) {
      return err(404, 'NOT_FOUND', 'We couldn’t find that product.');
    }
    let e = Object.values(this.db.entitlements).find(
      (x) => x.userId === user.id && x.productId === productId && this.statusOf(x) === 'active',
    );
    if (!e) {
      const id = this.id('ent');
      e = fromFixture({ id, userId: user.id, productId, purchasedAt: this.iso() }, this.iso());
      if (contentKindOf(product) === 'pdf') {
        e.stampReadyAt = this.iso(this.now() + (this.options.stampMs?.() ?? 0));
      }
      this.db.entitlements[id] = e;
      await this.persist();
    }
    return ok((await this.itemView(e))!);
  }

  /** Checkout (F6): the user's active entitlement to a product, if any. */
  async activeEntitlement(userId: string, productId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.entitlements).find(
      (x) => x.userId === userId && x.productId === productId && this.statusOf(x) === 'active',
    );
  }

  /**
   * Checkout (F6): fulfilment grants the entitlement, only after the mock payments server
   * marked the payment successful. Idempotent per order: a second call returns the same one.
   */
  async grantForOrder(
    userId: string,
    productId: string,
    orderId: string,
    bundle: { orderId: string; bundleId: string; title: string } | null = null,
  ) {
    await this.ensureLoaded();
    // Once per order and product (a bundle order grants one per item).
    const existing = Object.values(this.db.entitlements).find(
      (x) => x.sourceOrderId === orderId && x.productId === productId,
    );
    if (existing) return existing;
    const id = this.id('ent');
    const e = fromFixture({ id, userId, productId, purchasedAt: this.iso() }, this.iso());
    e.sourceOrderId = orderId;
    e.bundle = bundle;
    const product = await this.options.products.record(productId);
    if (product && contentKindOf(product) === 'pdf') {
      // The buyer's copy is stamped from the moment of payment.
      e.stampReadyAt = this.iso(this.now() + (this.options.stampMs?.() ?? 0));
    }
    this.db.entitlements[id] = e;
    await this.persist();
    return e;
  }

  /** Dev/test: refund (revoke) or expire an entitlement. */
  async setState(id: string, state: 'revoked' | 'expired' | 'active') {
    await this.ensureLoaded();
    const e = this.db.entitlements[id];
    if (!e) return;
    e.revokedAt = state === 'revoked' ? this.iso() : null;
    e.expiresAt = state === 'expired' ? this.iso(this.now() - 1000) : null;
    await this.persist();
  }

  /**
   * Refunds (F8): what the buyer did with an entitlement, for the server's "substantially
   * used" rule and the seller's usage line. Never sent to the app as numbers to judge.
   */
  async usageOf(id: string) {
    await this.ensureLoaded();
    const e = this.db.entitlements[id];
    if (!e) return null;
    const product = await this.options.products.record(e.productId);
    return {
      kind: product ? contentKindOf(product) : null,
      progress: e.progress,
      downloadsUsed: e.downloadsUsed,
      opened: e.devices.length > 0 || e.progress !== null,
    };
  }

  /** Tests: the raw record. */
  async entitlement(id: string) {
    await this.ensureLoaded();
    return this.db.entitlements[id];
  }

  /** Tests/dev: who owns what. */
  async entitlementsOf(userId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.entitlements).filter((e) => e.userId === userId);
  }
}
