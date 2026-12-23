import {
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_MIN_PRICE_KOBO,
  PRODUCT_TAGS_MAX,
  PRODUCT_TITLE_MAX,
  type AdminImport,
  type AdminImportDetail,
  type Import,
  type ImportBulkUpdate,
  type ImportCategoryMapping,
  type ImportConsent,
  type ImportConsentPurpose,
  type ImportConsentRequest,
  type ImportConsentText,
  type ImportContact,
  type ImportCounts,
  type ImportFieldMapping,
  type ImportFileLink,
  type ImportInvite,
  type ImportInviteSend,
  type ImportItemResult,
  type ImportItemResults,
  type ImportKind,
  type ImportMappingUpdate,
  type ImportMissing,
  type ImportOriginalPrice,
  type ImportOutcome,
  type ImportPreview,
  type ImportPreviewRow,
  type ImportReason,
  type ImportRow,
  type ImportSourceId,
  type ImportStartRequest,
  type ImportStatus,
  type ImportSuggestedPrice,
  type ImportTodoItem,
  type ImportTodoTotals,
  type ImportUploadRequest,
  type NotificationEvent,
  type UploadTicket,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { categories, findProductType } from '../fixtures';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import type { ImportedDraftInput, MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { MOCK_UPLOAD_ORIGIN } from '../stores/server';
import { decodeCsvBytes, detectSeparator, parseCsv, toCsvLine, type Separator } from './csv';
import { autoMap, fieldsOf, matchCategory, matchType, sourcesFor, TEMPLATE_CSV } from './fields';
import { currencyFrom, nairaText, parsePrice, suggestNaira } from './prices';
import { featureOff } from '../feature-off';

/**
 * R2 imports by CSV (all endpoints proposed), acting like the real server:
 * - CSV only. The source only picks a column preset; detection always runs. No connection to
 *   any other platform, no file transfer from them, no real email.
 * - Every imported product is a DRAFT made through the products server (normal F4 checks at
 *   publish: prohibited category, keywords, rights, file ready).
 * - Money: prices are parsed here, never in the app. A foreign price is kept as written and
 *   the seller sets the naira price; a suggestion is labelled and never applied (D7).
 * - Customers (NDPA): a recorded consent before any upload and again before the one invite
 *   email; contacts are the seller's only; unused contacts go after 90 days (D4).
 * - A job with progress (`jobMs`), cancel keeps the drafts already made, F9 notification at
 *   the end. Behind `imports` (+ `importCustomers`, `importInvites`).
 */

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS: Record<ImportKind, number> = { products: 500, customers: 5000 };
const CONSENT_TTL_MS = 30 * 60_000;
const LINK_TTL_MS = 15 * 60_000;
const UPLOAD_TTL_MS = 60 * 60_000;
const CONTACT_RETENTION_MS = 90 * 86_400_000;
const REVIEW_TTL_MS = 24 * 3_600_000;
export const MOCK_FILE_ORIGIN = 'https://files.mock.nexahub.app';
export const CONSENT_TEXT_VERSION = '2026-12-17.draft';

const CSV_TYPES = [
  'text/csv',
  'text/plain',
  'text/comma-separated-values',
  'text/tab-separated-values',
  'application/csv',
  'application/vnd.ms-excel',
  'application/octet-stream',
];

type Received = { ok: true; text: string; encoding: string } | { ok: false; code: string };

type UploadRec = {
  id: string;
  sellerId: string;
  kind: ImportKind;
  fileName: string;
  consentId: string | null;
  expiresAt: number;
  received: Received | null;
  used: boolean;
};

type ConsentRec = {
  id: string;
  sellerId: string;
  purpose: ImportConsentPurpose;
  textVersion: string;
  recordedAt: number;
  expiresAt: number;
  importId: string | null;
  usedAt: number | null;
};

type RowResult = {
  rowNumber: number;
  outcome: ImportOutcome;
  title: string | null;
  reasons: ImportReason[];
  productId: string | null;
  originalPrice: ImportOriginalPrice | null;
  contactKey: string | null;
};

type ImportRec = {
  id: string;
  sellerId: string;
  storeSlug: string;
  kind: ImportKind;
  status: ImportStatus;
  source: ImportSourceId | null;
  fileName: string;
  createdAt: number;
  finishedAt: number | null;
  encoding: string;
  separator: Separator;
  headers: string[];
  rows: { cells: string[]; row: number }[];
  mapping: ImportFieldMapping[];
  categoryOverrides: Record<string, string | null>;
  version: number;
  startedAt: number | null;
  done: number;
  results: RowResult[];
  invite: { sentAt: number; sent: number; bounced: number } | null;
  /** Seeded for the admin panel: a job that stopped moving. */
  stuck?: boolean;
  failures: number;
  /** Contacts deleted by the seller (D4): counts stay, details go. */
  contactsDeleted?: boolean;
  cancelledBy?: 'seller' | 'admin' | 'expired';
};

type Contact = {
  sellerId: string;
  storeSlug: string;
  email: string;
  name: string | null;
  phone: string | null;
  importId: string;
  addedAt: number;
  invitedAt: number | null;
  token: string;
};

export type SentEmail = {
  to: string;
  from: string;
  subject: string;
  paragraphs: string[];
  unsubscribeUrl: string;
  bounced: boolean;
};

type Db = {
  uploads: Record<string, UploadRec>;
  consents: Record<string, ConsentRec>;
  imports: Record<string, ImportRec>;
  /** `${sellerId}|${email}` → contact. */
  contacts: Record<string, Contact>;
  /** `${storeSlug}|${email}`: unsubscribed from this store's emails (kept after deletion). */
  unsubscribed: Record<string, number>;
  /** Unsubscribe token → contact key. */
  tokens: Record<string, string>;
  /** Idempotency key (per seller) → stored response. */
  idem: Record<string, { status: number; body: unknown }>;
  sent: SentEmail[];
  seq: number;
};

export type MockImportServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  persistence: MockPersistence;
  flagOn?: (flag: string) => boolean;
  now?: () => number;
  /** How long a whole import job takes (0 = at once, in tests). */
  jobMs?: number;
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
const notFound = () => err(404, 'NOT_FOUND', 'We couldn’t find that import.');
const titleKey = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const reason = (code: string, message: string): ImportReason => ({ code, message });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function freshDb(now: number): Db {
  // Seeded history for the admin panel (stores without a mock login): one finished, one
  // stuck and one failed import. No row contents.
  const seed = (
    id: string,
    storeSlug: string,
    sellerId: string,
    status: ImportStatus,
    agoMs: number,
    counts: [number, number, number],
    extra: Partial<ImportRec> = {},
  ): ImportRec => {
    const results: RowResult[] = [];
    const [imported, attention, skipped] = counts;
    let n = 2;
    for (let i = 0; i < imported; i++)
      results.push({
        rowNumber: n++,
        outcome: 'imported',
        title: null,
        reasons: [],
        productId: null,
        originalPrice: null,
        contactKey: null,
      });
    for (let i = 0; i < attention; i++)
      results.push({
        rowNumber: n++,
        outcome: 'needs_attention',
        title: null,
        reasons: [reason('NO_NAIRA_PRICE', 'The price is in USD. Set the naira price.')],
        productId: null,
        originalPrice: null,
        contactKey: null,
      });
    for (let i = 0; i < skipped; i++)
      results.push({
        rowNumber: n++,
        outcome: 'skipped',
        title: null,
        reasons: [reason('PRICE_BELOW_MINIMUM', 'The price is below ₦100, the minimum.')],
        productId: null,
        originalPrice: null,
        contactKey: null,
      });
    const total = imported + attention + skipped + (extra.rows ? extra.rows.length : 0);
    return {
      id,
      sellerId,
      storeSlug,
      kind: 'products',
      status,
      source: 'gumroad',
      fileName: 'products.csv',
      createdAt: now - agoMs,
      finishedAt: status === 'running' ? null : now - agoMs + 40_000,
      encoding: 'UTF-8',
      separator: 'comma',
      headers: ['name', 'price'],
      rows: Array.from({ length: total }, (_, i) => ({ cells: ['', ''], row: i + 2 })),
      mapping: [],
      categoryOverrides: {},
      version: 3,
      startedAt: now - agoMs,
      done: results.length,
      results,
      invite: null,
      failures: 0,
      ...extra,
    };
  };
  const imports: Record<string, ImportRec> = {
    imp_fx_done: seed(
      'imp_fx_done',
      'fitwithfunmi',
      'usr_funmi',
      'completed',
      3 * 86_400_000,
      [41, 4, 2],
    ),
    imp_fx_stuck: seed(
      'imp_fx_stuck',
      'kolacreates',
      'usr_kola',
      'running',
      5 * 3_600_000,
      [12, 1, 0],
      {
        stuck: true,
        rows: Array.from({ length: 30 }, (_, i) => ({ cells: ['', ''], row: i + 2 })),
      },
    ),
    imp_fx_failed: seed(
      'imp_fx_failed',
      'beatsbytobi',
      'usr_tobi',
      'failed',
      26 * 3_600_000,
      [0, 0, 0],
      {
        failures: 18,
        rows: Array.from({ length: 18 }, (_, i) => ({ cells: ['', ''], row: i + 2 })),
      },
    ),
  };
  return {
    uploads: {},
    consents: {},
    imports,
    contacts: {},
    unsubscribed: {},
    tokens: {},
    idem: {},
    sent: [],
    seq: 1,
  };
}

/** What a row will do (dry run) or did (job). */
type Evaluated = {
  rowNumber: number;
  outcome: ImportOutcome;
  reasons: ImportReason[];
  title: string | null;
  originalPrice: ImportOriginalPrice | null;
  suggested: ImportSuggestedPrice | null;
  priceKobo: number | null;
  categoryName: string | null;
  typeName: string | null;
  draft?: Omit<ImportedDraftInput, 'imported'>;
  updateId?: string;
  contact?: { email: string; name: string | null; phone: string | null };
};

type EvalCtx = {
  existing: Map<string, { id: string; state: string; importId: string | null }>;
  seen: Map<string, number>;
  contactsSeen: Map<string, number>;
};

export class MockImportServer {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private flagSource: (flag: string) => boolean;
  private notify:
    | ((e: {
        event: NotificationEvent;
        userId: string;
        importId: string;
        detail: string;
      }) => Promise<void>)
    | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  jobMs: number;

  constructor(private readonly options: MockImportServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.db = freshDb(this.now());
    this.flagSource = (flag) => options.flagOn?.(flag) ?? false;
    this.jobMs = options.jobMs ?? 0;
    options.auth.onReset(() => this.reset());
  }

  setFlagSource(flagOn: (flag: string) => boolean) {
    this.flagSource = flagOn;
  }

  /** F9: the backend wires the notification worker in. */
  setNotifier(notify: MockImportServer['notify']) {
    this.notify = notify;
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
      .catch(() => logger.warn('Mock imports could not be saved'));
  }

  async reset() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.db = freshDb(this.now());
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  }

  private iso(ms: number) {
    return new Date(ms).toISOString();
  }

  // ── Access ────────────────────────────────────────────────────────────────

  private disabled(what = 'Importing isn’t available yet.') {
    return featureOff(what);
  }

  private kindError(kind: ImportKind | undefined) {
    if (kind !== 'products' && kind !== 'customers') {
      return err(400, 'VALIDATION_ERROR', 'kind is products or customers.');
    }
    if (kind === 'customers' && !this.flagSource('importCustomers')) {
      return this.disabled('Importing customers isn’t available yet.');
    }
    return null;
  }

  private async seller(authorization: string | undefined) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!this.flagSource('imports')) return { error: this.disabled() };
    if (!user.roles.includes('seller')) {
      return { error: err(403, 'NOT_SELLER', 'Start selling first to import products.') };
    }
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    if (!store) return { error: err(409, 'STORE_REQUIRED', 'Set up your store first.') };
    await this.tick();
    return { user, store };
  }

  private async own(authorization: string | undefined, id: string) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return { error: ctx.error };
    const imp = this.db.imports[id];
    if (!imp || imp.sellerId !== ctx.user.id) return { error: notFound() };
    if (imp.kind === 'customers' && !this.flagSource('importCustomers')) {
      return { error: this.disabled('Importing customers isn’t available yet.') };
    }
    return { ...ctx, imp };
  }

  private async idem(
    sellerId: string,
    key: string | undefined,
    run: () => Promise<MockResult<unknown>>,
  ) {
    if (!key) return err(400, 'VALIDATION_ERROR', 'Idempotency-Key header is required.');
    const k = `${sellerId}|${key}`;
    const seen = this.db.idem[k];
    if (seen) return seen as MockResult<unknown>;
    const res = await run();
    if (res.status < 500) this.db.idem[k] = { status: res.status, body: res.body };
    await this.persist();
    return res;
  }

  // ── Reading ───────────────────────────────────────────────────────────────

  async sources(authorization: string | undefined, kind: ImportKind) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const bad = this.kindError(kind);
    if (bad) return bad;
    return ok({ data: sourcesFor(kind), nextCursor: null });
  }

  async template(authorization: string | undefined, kind: ImportKind) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const bad = this.kindError(kind);
    if (bad) return bad;
    return ok<ImportFileLink>({
      fileName: `nexa-${kind}-template.csv`,
      url: `${MOCK_FILE_ORIGIN}/imports/templates/${kind}.csv?signature=mock`,
      expiresAt: this.iso(this.now() + LINK_TTL_MS),
    });
  }

  /** The mock "storage": what a file link downloads (the app's mock writes it to a file). */
  async fileText(url: string): Promise<string | null> {
    await this.ensureLoaded();
    const m = /\/imports\/(templates\/(products|customers)|reports\/([^/?]+))\.csv/.exec(url);
    if (!m) return null;
    if (m[2]) return TEMPLATE_CSV[m[2] as ImportKind];
    const imp = this.db.imports[m[3]!];
    return imp ? this.reportCsv(imp) : null;
  }

  consentText(purpose: ImportConsentPurpose, storeName: string): ImportConsentText {
    if (purpose === 'customer_upload') {
      return {
        purpose,
        version: CONSENT_TEXT_VERSION,
        draft: true,
        title: 'Before you upload your customers',
        paragraphs: [
          'Your customers’ names, emails and phone numbers are personal data under the Nigeria Data Protection Act.',
          'Only upload people who bought from you or agreed to hear from you. Nexa keeps the list for your store only and never shows it to anyone else.',
          'Nobody gets a message automatically. If you don’t use the list, we delete it after 90 days, and you can delete it any time.',
        ],
        confirmLabel:
          'I confirm these people bought from me or agreed to hear from me, and I may share their details with Nexa.',
        lawfulBasis: 'legitimate_interest',
      };
    }
    return {
      purpose,
      version: CONSENT_TEXT_VERSION,
      draft: true,
      title: 'Before you send the invite',
      paragraphs: [
        `Nexa will send one email in the name of ${storeName} to the customers in this list.`,
        'Every email has an unsubscribe link. People who unsubscribe won’t get emails from your store again.',
        'You can only send this invite once per list.',
      ],
      confirmLabel: 'I confirm these people agreed to hear from me and I want to send this email.',
      lawfulBasis: 'consent',
    };
  }

  async getConsentText(authorization: string | undefined, purpose: ImportConsentPurpose) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (purpose !== 'customer_upload' && purpose !== 'customer_email') {
      return err(400, 'VALIDATION_ERROR', 'purpose is customer_upload or customer_email.');
    }
    const bad = this.kindError('customers');
    if (bad) return bad;
    if (purpose === 'customer_email' && !this.flagSource('importInvites')) {
      return this.disabled('Invite emails aren’t available yet.');
    }
    return ok(this.consentText(purpose, ctx.store.name));
  }

  async recordConsent(authorization: string | undefined, body: ImportConsentRequest) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const bad = this.kindError('customers');
    if (bad) return bad;
    const purpose = body?.purpose;
    if (purpose !== 'customer_upload' && purpose !== 'customer_email') {
      return err(400, 'VALIDATION_ERROR', 'purpose is customer_upload or customer_email.');
    }
    if (purpose === 'customer_email' && !this.flagSource('importInvites')) {
      return this.disabled('Invite emails aren’t available yet.');
    }
    if (body.confirmed !== true) {
      return err(400, 'CONSENT_REQUIRED', 'Tick the box to confirm.');
    }
    if (body.textVersion !== CONSENT_TEXT_VERSION) {
      return err(409, 'VERSION_CONFLICT', 'The wording changed. Read it again and confirm.');
    }
    let importId: string | null = null;
    if (purpose === 'customer_email') {
      const imp = body.importId ? this.db.imports[body.importId] : undefined;
      if (!imp || imp.sellerId !== ctx.user.id || imp.kind !== 'customers') return notFound();
      importId = imp.id;
    }
    const now = this.now();
    const rec: ConsentRec = {
      id: this.id('icn'),
      sellerId: ctx.user.id,
      purpose,
      textVersion: body.textVersion,
      recordedAt: now,
      expiresAt: now + CONSENT_TTL_MS,
      importId,
      usedAt: null,
    };
    this.db.consents[rec.id] = rec;
    await this.persist();
    return ok(this.consentView(rec), 201);
  }

  private consentView(c: ConsentRec): ImportConsent {
    return {
      id: c.id,
      purpose: c.purpose,
      textVersion: c.textVersion,
      lawfulBasis: this.consentText(c.purpose, '').lawfulBasis,
      recordedAt: this.iso(c.recordedAt),
      expiresAt: this.iso(c.expiresAt),
      importId: c.importId,
    };
  }

  /** A usable consent of this purpose (not used, not expired, this seller). */
  private consentOk(
    sellerId: string,
    id: string | null | undefined,
    purpose: ImportConsentPurpose,
    importId?: string,
  ) {
    const c = id ? this.db.consents[id] : undefined;
    return (
      !!c &&
      c.sellerId === sellerId &&
      c.purpose === purpose &&
      c.usedAt === null &&
      c.expiresAt > this.now() &&
      (importId === undefined || c.importId === importId)
    );
  }

  /** All consents (tests: the record is kept). */
  consentsOf(sellerId: string) {
    return Object.values(this.db.consents).filter((c) => c.sellerId === sellerId);
  }

  // ── Upload ────────────────────────────────────────────────────────────────

  async requestUpload(authorization: string | undefined, body: ImportUploadRequest) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const bad = this.kindError(body?.kind);
    if (bad) return bad;
    const fileName = String(body.fileName ?? '').trim();
    if (!fileName || fileName.length > 200) return err(400, 'VALIDATION_ERROR', 'Choose a file.');
    const ext = fileName.toLowerCase().split('.').pop() ?? '';
    const type = String(body.contentType ?? '')
      .toLowerCase()
      .split(';')[0]!
      .trim();
    if (
      ['xlsx', 'xls', 'numbers', 'ods'].includes(ext) ||
      !(['csv', 'txt', 'tsv'].includes(ext) || CSV_TYPES.includes(type))
    ) {
      return err(
        400,
        'FILE_NOT_CSV',
        'This isn’t a CSV file. In Excel or Sheets, save or download it as CSV (UTF-8) first.',
      );
    }
    if (!Number.isInteger(body.sizeBytes) || body.sizeBytes < 1) {
      return err(400, 'VALIDATION_ERROR', 'This file is empty.');
    }
    if (body.sizeBytes > IMPORT_MAX_BYTES) {
      return err(400, 'FILE_TOO_LARGE', 'This file is over 5 MB. Split it into smaller files.', {
        maxBytes: IMPORT_MAX_BYTES,
      });
    }
    if (
      body.kind === 'customers' &&
      !this.consentOk(ctx.user.id, body.consentId, 'customer_upload')
    ) {
      return err(403, 'CONSENT_REQUIRED', 'Confirm you may share these customers’ details first.');
    }
    const open = this.openImport(ctx.user.id, body.kind);
    if (open) {
      return err(409, 'IMPORT_IN_PROGRESS', 'Finish or cancel your other import first.', {
        importId: open.id,
      });
    }
    const uploadId = this.id('iup');
    const expiresAt = this.now() + UPLOAD_TTL_MS;
    this.db.uploads[uploadId] = {
      id: uploadId,
      sellerId: ctx.user.id,
      kind: body.kind,
      fileName,
      consentId: body.consentId ?? null,
      expiresAt,
      received: null,
      used: false,
    };
    await this.persist();
    return ok<UploadTicket>(
      {
        uploadId,
        uploadUrl: `${MOCK_UPLOAD_ORIGIN}/imports/${uploadId}?signature=mock`,
        method: 'PUT',
        headers: { 'Content-Type': 'text/csv' },
        expiresAt: this.iso(expiresAt),
        maxBytes: IMPORT_MAX_BYTES,
      },
      201,
    );
  }

  /**
   * Called by the mock uploader when its simulated PUT finishes (the real storage receives the
   * bytes). The server reads the file itself: the phone's content type is not trusted.
   */
  async receiveUpload(uploadId: string, bytes: Uint8Array) {
    await this.ensureLoaded();
    const up = this.db.uploads[uploadId];
    if (!up || up.expiresAt < this.now()) return { status: 404 };
    if (bytes.length > IMPORT_MAX_BYTES) {
      up.received = { ok: false, code: 'FILE_TOO_LARGE' };
    } else {
      const decoded = decodeCsvBytes(bytes);
      up.received = decoded.ok
        ? { ok: true, text: decoded.text, encoding: decoded.encoding }
        : decoded;
    }
    await this.persist();
    return { status: 200 };
  }

  private openImport(sellerId: string, kind: ImportKind) {
    return Object.values(this.db.imports).find(
      (i) =>
        i.sellerId === sellerId &&
        i.kind === kind &&
        (i.status === 'ready_for_review' || i.status === 'running'),
    );
  }

  async start(
    authorization: string | undefined,
    body: ImportStartRequest,
    key: string | undefined,
  ) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    return this.idem(ctx.user.id, key, async () => {
      const bad = this.kindError(body?.kind);
      if (bad) return bad;
      const up = this.db.uploads[body.uploadId];
      if (!up || up.sellerId !== ctx.user.id || up.kind !== body.kind || up.used) {
        return err(400, 'VALIDATION_ERROR', 'Upload the file again.');
      }
      if (!up.received) return err(409, 'UPLOAD_NOT_FINISHED', 'The file is still uploading.');
      if (body.kind === 'customers') {
        const consentId = body.consentId ?? up.consentId;
        if (!this.consentOk(ctx.user.id, consentId, 'customer_upload')) {
          return err(
            403,
            'CONSENT_REQUIRED',
            'Confirm you may share these customers’ details first.',
          );
        }
      }
      const open = this.openImport(ctx.user.id, body.kind);
      if (open) {
        return err(409, 'IMPORT_IN_PROGRESS', 'Finish or cancel your other import first.', {
          importId: open.id,
        });
      }
      const r = up.received;
      if (!r.ok) {
        if (r.code === 'FILE_TOO_LARGE') {
          return err(
            400,
            'FILE_TOO_LARGE',
            'This file is over 5 MB. Split it into smaller files.',
            { maxBytes: IMPORT_MAX_BYTES },
          );
        }
        if (r.code === 'ENCODING_UNSUPPORTED') {
          return err(
            400,
            'ENCODING_UNSUPPORTED',
            'We can’t read this file’s text. Save it as “CSV UTF-8” and try again.',
          );
        }
        return err(
          400,
          'FILE_NOT_CSV',
          'This isn’t a CSV file. In Excel or Sheets, save or download it as CSV (UTF-8) first.',
        );
      }
      const separator = detectSeparator(r.text);
      const records = parseCsv(r.text, separator);
      if (records.length < 2) {
        return err(400, 'FILE_EMPTY', 'This file has no rows under the column names.');
      }
      const [head, ...rows] = records;
      const max = IMPORT_MAX_ROWS[body.kind];
      if (rows.length > max) {
        return err(
          400,
          'TOO_MANY_ROWS',
          `This file has ${rows.length.toLocaleString('en-US')} rows. The most is ${max.toLocaleString('en-US')} at a time: split it into smaller files.`,
          {
            maxRows: max,
            rows: rows.length,
          },
        );
      }
      // Headers made unique ("Price", "Price (2)") and never empty.
      const seen = new Map<string, number>();
      const headers = head!.cells.map((h, i) => {
        const base = h || `Column ${i + 1}`;
        const n = (seen.get(base.toLowerCase()) ?? 0) + 1;
        seen.set(base.toLowerCase(), n);
        return n === 1 ? base : `${base} (${n})`;
      });
      const source = body.source ?? null;
      up.used = true;
      if (body.kind === 'customers') {
        const consent = this.db.consents[(body.consentId ?? up.consentId)!]!;
        consent.usedAt = this.now();
      }
      const imp: ImportRec = {
        id: this.id('imp'),
        sellerId: ctx.user.id,
        storeSlug: ctx.store.slug,
        kind: body.kind,
        status: 'ready_for_review',
        source,
        fileName: up.fileName,
        createdAt: this.now(),
        finishedAt: null,
        encoding: r.encoding,
        separator,
        headers,
        rows,
        mapping: autoMap(body.kind, headers, source),
        categoryOverrides: {},
        version: 1,
        startedAt: null,
        done: 0,
        results: [],
        invite: null,
        failures: 0,
      };
      if (body.kind === 'customers') {
        const consent = this.db.consents[(body.consentId ?? up.consentId)!]!;
        consent.importId = imp.id;
      }
      this.db.imports[imp.id] = imp;
      await this.persist();
      return ok(await this.view(imp), 201);
    });
  }

  // ── Evaluation (dry run and job) ──────────────────────────────────────────

  private cell(imp: ImportRec, cells: string[], field: string) {
    const column = imp.mapping.find((m) => m.field === field)?.column;
    if (!column) return '';
    const i = imp.headers.indexOf(column);
    return i < 0 ? '' : (cells[i] ?? '').trim();
  }

  private async evalCtx(imp: ImportRec): Promise<EvalCtx> {
    const existing = new Map<string, { id: string; state: string; importId: string | null }>();
    if (imp.kind === 'products') {
      for (const p of await this.options.products.importIndex(imp.storeSlug)) {
        // Products this import made itself are not duplicates of their own row.
        if (p.importId === imp.id) continue;
        existing.set(titleKey(p.title), p);
      }
    }
    return { existing, seen: new Map(), contactsSeen: new Map() };
  }

  private evaluate(imp: ImportRec, row: { cells: string[]; row: number }, ctx: EvalCtx): Evaluated {
    return imp.kind === 'products'
      ? this.evaluateProduct(imp, row, ctx)
      : this.evaluateContact(imp, row, ctx);
  }

  private evaluateContact(
    imp: ImportRec,
    { cells, row }: { cells: string[]; row: number },
    ctx: EvalCtx,
  ): Evaluated {
    const email = this.cell(imp, cells, 'email').toLowerCase();
    const name = this.cell(imp, cells, 'name') || null;
    const phone = this.cell(imp, cells, 'phone') || null;
    const base = {
      rowNumber: row,
      title: name ?? (email || null),
      originalPrice: null,
      suggested: null,
      priceKobo: null,
      categoryName: null,
      typeName: null,
    };
    if (!EMAIL.test(email)) {
      return {
        ...base,
        outcome: 'skipped',
        reasons: [
          reason('INVALID_EMAIL', email ? 'This email address isn’t valid.' : 'No email address.'),
        ],
      };
    }
    const first = ctx.contactsSeen.get(email);
    if (first !== undefined) {
      return {
        ...base,
        outcome: 'skipped',
        reasons: [reason('DUPLICATE_EMAIL', `Same email as row ${first}.`)],
      };
    }
    ctx.contactsSeen.set(email, row);
    return { ...base, outcome: 'imported', reasons: [], contact: { email, name, phone } };
  }

  private evaluateProduct(
    imp: ImportRec,
    { cells, row }: { cells: string[]; row: number },
    ctx: EvalCtx,
  ): Evaluated {
    const screening = this.options.products.screeningNow();
    let title = this.cell(imp, cells, 'title').replace(/\s+/g, ' ');
    const base: Evaluated = {
      rowNumber: row,
      outcome: 'skipped',
      reasons: [],
      title: title || null,
      originalPrice: null,
      suggested: null,
      priceKobo: null,
      categoryName: null,
      typeName: null,
    };
    const skip = (code: string, message: string): Evaluated => ({
      ...base,
      outcome: 'skipped',
      reasons: [reason(code, message)],
    });
    if (!title) return skip('MISSING_TITLE', 'No title.');

    const key = titleKey(title);
    const first = ctx.seen.get(key);
    if (first !== undefined) return skip('DUPLICATE', `Same product as row ${first}.`);
    ctx.seen.set(key, row);

    const type = matchType(this.cell(imp, cells, 'type'), title);
    if (!type.ok) {
      return type.reason === 'MEMBERSHIPS_UNAVAILABLE'
        ? skip('MEMBERSHIPS_UNAVAILABLE', 'Memberships aren’t available yet.')
        : skip('UNSUPPORTED_TYPE', 'Nexa sells digital products only. This type isn’t supported.');
    }
    base.typeName = type.name;
    const typeDef = findProductType(type.code)!;

    // Category: the seller's choice for this value wins, then matching, then the type's default.
    const needs: ImportReason[] = [];
    const catValue = this.cell(imp, cells, 'category');
    let categorySlug: string | null = typeDef.defaultCategorySlug;
    if (catValue) {
      const match = matchCategory(catValue, screening.prohibited, screening.prohibitedList());
      if (match.kind === 'prohibited') {
        return skip('PROHIBITED_CATEGORY', `“${match.name}” isn’t allowed on Nexa.`);
      }
      const override = this.overrideFor(imp, catValue);
      if (override !== undefined) {
        categorySlug = override;
      } else {
        categorySlug = match.kind === 'allowed' ? match.slug : null;
      }
      if (!categorySlug) {
        needs.push(
          reason(
            'NO_CATEGORY_MATCH',
            `We couldn’t match “${catValue}” to a Nexa category. Choose one.`,
          ),
        );
      }
    }
    base.categoryName = categories.find((c) => c.slug === categorySlug)?.name ?? null;

    // Price: parsed here only. Naira below ₦100 is skipped; foreign or missing waits for the seller.
    const parsed = parsePrice(this.cell(imp, cells, 'price'), {
      currency: currencyFrom(this.cell(imp, cells, 'currency')),
      europeanHint: imp.separator === 'semicolon',
    });
    let priceKobo: number | null = null;
    if (parsed.kind === 'unreadable') {
      return skip('PRICE_UNREADABLE', `We couldn’t read the price “${parsed.text}”.`);
    }
    if (parsed.kind === 'price') {
      base.originalPrice = {
        text: parsed.text,
        currency: parsed.currency,
        amountMinor: parsed.amountMinor,
      };
      if (parsed.currency === 'NGN') {
        if (parsed.amountMinor < PRODUCT_MIN_PRICE_KOBO) {
          return skip('PRICE_BELOW_MINIMUM', 'The price is below ₦100, the minimum.');
        }
        priceKobo = parsed.amountMinor;
        base.originalPrice = null;
      } else {
        base.suggested = suggestNaira(base.originalPrice);
        needs.push(
          reason('NO_NAIRA_PRICE', `The price is in ${parsed.currency}. Set the naira price.`),
        );
      }
    } else {
      needs.push(reason('NO_NAIRA_PRICE', 'No price in the file. Set the naira price.'));
    }
    base.priceKobo = priceKobo;

    // Cover: public https images only (D2); the server copies it, a failure needs attention.
    const coverRaw = this.cell(imp, cells, 'cover_image_url');
    let coverUrl: string | null = null;
    if (coverRaw) {
      const cover = checkCoverUrl(coverRaw);
      if (cover === 'invalid')
        return skip('INVALID_URL', 'The cover image link isn’t a public https link.');
      if (cover === 'failed') {
        needs.push(reason('COVER_NOT_FETCHED', 'We couldn’t copy the cover image. Add one.'));
      } else {
        coverUrl = cover;
      }
    }

    // Duplicates: a live product is never copied; a draft from an earlier import is updated.
    const existing = ctx.existing.get(key);
    let updateId: string | undefined;
    if (existing) {
      if (existing.state === 'draft' && existing.importId) {
        updateId = existing.id;
        needs.push(reason('UPDATED_DRAFT', 'Updated the draft from your last import.'));
      } else {
        return skip(
          'DUPLICATE',
          existing.state === 'draft'
            ? 'You already have a draft with this title.'
            : 'Already in your store.',
        );
      }
    }

    if (title.length > PRODUCT_TITLE_MAX) {
      title = title.slice(0, PRODUCT_TITLE_MAX).trim();
      needs.push(reason('TITLE_SHORTENED', 'The title was shortened to 80 characters.'));
    }
    let description = this.cell(imp, cells, 'description');
    if (description.length > PRODUCT_DESCRIPTION_MAX) {
      description = description.slice(0, PRODUCT_DESCRIPTION_MAX).trim();
      needs.push(
        reason('DESCRIPTION_SHORTENED', 'The description was shortened to 500 characters.'),
      );
    }
    const hits = screening.keywordHits(`${title} ${description}`);
    if (hits.length > 0) {
      needs.push(
        reason(
          'KEYWORD_FLAGGED',
          `Check the wording (“${hits[0]}”). It will be reviewed before it goes live.`,
        ),
      );
    }
    const tags = [
      ...new Set(
        this.cell(imp, cells, 'tags')
          .split(/[,;|]/)
          .map((t) => t.trim().toLowerCase())
          .filter((t) => t && t.length <= 30),
      ),
    ].slice(0, PRODUCT_TAGS_MAX);

    return {
      ...base,
      title,
      outcome: needs.length ? 'needs_attention' : 'imported',
      reasons: needs,
      draft: { title, description, typeCode: type.code, categorySlug, tags, priceKobo, coverUrl },
      updateId,
    };
  }

  private overrideFor(imp: ImportRec, value: string) {
    const k = Object.keys(imp.categoryOverrides).find(
      (v) => v.toLowerCase() === value.trim().toLowerCase(),
    );
    return k === undefined ? undefined : imp.categoryOverrides[k];
  }

  private async dryRun(imp: ImportRec) {
    const ctx = await this.evalCtx(imp);
    return imp.rows.map((r) => this.evaluate(imp, r, ctx));
  }

  private countsOf(outcomes: { outcome: ImportOutcome }[], rows: number): ImportCounts {
    return {
      rows,
      imported: outcomes.filter((o) => o.outcome === 'imported').length,
      needsAttention: outcomes.filter((o) => o.outcome === 'needs_attention').length,
      skipped: outcomes.filter((o) => o.outcome === 'skipped').length,
    };
  }

  // ── Preview and mapping ───────────────────────────────────────────────────

  private async preview(imp: ImportRec): Promise<ImportPreview> {
    const evaluated = await this.dryRun(imp);
    const categoriesInFile: ImportCategoryMapping[] = [];
    if (imp.kind === 'products') {
      const screening = this.options.products.screeningNow();
      const values = new Map<string, number>();
      for (const r of imp.rows) {
        const v = this.cell(imp, r.cells, 'category');
        if (!v) continue;
        const k = [...values.keys()].find((x) => x.toLowerCase() === v.toLowerCase()) ?? v;
        values.set(k, (values.get(k) ?? 0) + 1);
      }
      for (const [value, rows] of values) {
        const match = matchCategory(value, screening.prohibited, screening.prohibitedList());
        const override = this.overrideFor(imp, value);
        const slug =
          match.kind === 'prohibited'
            ? null
            : override !== undefined
              ? override
              : match.kind === 'allowed'
                ? match.slug
                : null;
        categoriesInFile.push({
          value,
          rows,
          categorySlug: slug,
          categoryName: categories.find((c) => c.slug === slug)?.name ?? null,
          prohibited: match.kind === 'prohibited',
          note:
            match.kind === 'prohibited'
              ? 'Not allowed on Nexa. These rows will be skipped.'
              : slug
                ? null
                : 'No match. Choose a category or fix these drafts later.',
        });
      }
    }
    const columns = imp.headers.map((header, i) => ({
      header,
      samples: imp.rows
        .slice(0, 3)
        .map((r) => r.cells[i] ?? '')
        .map((s) => (s.length > 60 ? `${s.slice(0, 57)}…` : s)),
    }));
    const sample: ImportPreviewRow[] = evaluated.slice(0, 3).map((e) => ({
      rowNumber: e.rowNumber,
      title: e.title,
      priceText: e.priceKobo !== null ? nairaText(e.priceKobo) : null,
      originalPrice: e.originalPrice,
      categoryName: e.categoryName,
      typeName: e.typeName,
      outcome: e.outcome,
      reasons: e.reasons,
    }));
    return {
      importId: imp.id,
      kind: imp.kind,
      version: imp.version,
      detected: { encoding: imp.encoding, separator: imp.separator, rows: imp.rows.length },
      columns,
      fields: fieldsOf(imp.kind),
      mapping: imp.mapping,
      categories: categoriesInFile,
      categoryChoices: categories.map((c) => ({ slug: c.slug, name: c.name })),
      sample,
      counts: this.countsOf(evaluated, imp.rows.length),
    };
  }

  async getPreview(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    return ok(await this.preview(ctx.imp));
  }

  async saveMapping(authorization: string | undefined, id: string, body: ImportMappingUpdate) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { imp } = ctx;
    if (imp.status !== 'ready_for_review') {
      return err(409, 'IMPORT_STARTED', 'This import has already started.');
    }
    if (body?.expectedVersion !== imp.version) {
      return err(409, 'VERSION_CONFLICT', 'This import changed. Check it again.');
    }
    const fields = fieldsOf(imp.kind).map((f) => f.field);
    const used = new Set<string>();
    const mapping: ImportFieldMapping[] = fields.map((field) => ({ field, column: null }));
    for (const m of body.mapping ?? []) {
      const slot = mapping.find((x) => x.field === m.field);
      if (!slot) return err(400, 'VALIDATION_ERROR', `${m.field} isn’t a field for this import.`);
      if (m.column === null) continue;
      if (!imp.headers.includes(m.column))
        return err(400, 'VALIDATION_ERROR', 'Choose a column from your file.');
      if (used.has(m.column))
        return err(400, 'COLUMN_USED_TWICE', `“${m.column}” is already used for another field.`);
      used.add(m.column);
      slot.column = m.column;
    }
    const overrides: Record<string, string | null> = {};
    for (const c of body.categories ?? []) {
      if (c.categorySlug !== null && !categories.some((x) => x.slug === c.categorySlug)) {
        return err(400, 'CATEGORY_NOT_ALLOWED', 'That category isn’t allowed on Nexa Hub.');
      }
      overrides[c.value] = c.categorySlug;
    }
    imp.mapping = mapping;
    imp.categoryOverrides = { ...imp.categoryOverrides, ...overrides };
    imp.version += 1;
    await this.persist();
    return ok(await this.preview(imp));
  }

  // ── The job ───────────────────────────────────────────────────────────────

  async confirm(
    authorization: string | undefined,
    id: string,
    expectedVersion: number,
    key: string | undefined,
  ) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    return this.idem(ctx.user.id, key, async () => {
      const { imp } = ctx;
      if (imp.status !== 'ready_for_review') {
        return err(409, 'IMPORT_STARTED', 'This import has already started.');
      }
      if (expectedVersion !== imp.version) {
        return err(409, 'VERSION_CONFLICT', 'This import changed. Check it again.');
      }
      const missing = fieldsOf(imp.kind)
        .filter((f) => f.required && !imp.mapping.find((m) => m.field === f.field)?.column)
        .map((f) => f.field);
      if (missing.length) {
        return err(
          400,
          'REQUIRED_COLUMN_MISSING',
          `Choose the column for: ${missing.join(', ')}.`,
          { fields: missing },
        );
      }
      imp.status = 'running';
      imp.startedAt = this.now();
      imp.version += 1;
      await this.advance(imp);
      this.schedule();
      await this.persist();
      return ok(await this.view(imp));
    });
  }

  /** Every running job moves on (called on reads, and by a timer while one runs). */
  private async tick() {
    for (const imp of Object.values(this.db.imports)) {
      if (imp.status === 'running' && !imp.stuck) await this.advance(imp);
      if (imp.status === 'ready_for_review' && this.now() - imp.createdAt > REVIEW_TTL_MS) {
        imp.status = 'cancelled';
        imp.cancelledBy = 'expired';
        imp.finishedAt = this.now();
      }
    }
    this.purgeContacts();
  }

  private schedule() {
    if (this.timer || this.jobMs <= 0) return;
    const run = () => {
      this.timer = null;
      void this.tick()
        .then(() => this.persist())
        .then(() => {
          if (Object.values(this.db.imports).some((i) => i.status === 'running' && !i.stuck)) {
            this.timer = setTimeout(run, 250);
          }
        });
    };
    this.timer = setTimeout(run, 250);
  }

  private async advance(imp: ImportRec) {
    if (imp.status !== 'running' || imp.startedAt === null) return;
    const total = imp.rows.length;
    const target =
      this.jobMs <= 0
        ? total
        : Math.min(total, Math.floor(((this.now() - imp.startedAt) / this.jobMs) * total));
    if (imp.done >= target) return;
    const ctx = await this.evalCtx(imp);
    // Rows already done count for in-file duplicates (first time a title or email appeared).
    for (const row of imp.rows.slice(0, imp.done)) {
      if (imp.kind === 'products') {
        const t = this.cell(imp, row.cells, 'title').replace(/\s+/g, ' ');
        if (t && !ctx.seen.has(titleKey(t))) ctx.seen.set(titleKey(t), row.row);
      } else {
        const e = this.cell(imp, row.cells, 'email').toLowerCase();
        if (EMAIL.test(e) && !ctx.contactsSeen.has(e)) ctx.contactsSeen.set(e, row.row);
      }
    }
    while (imp.done < target && imp.status === 'running') {
      const row = imp.rows[imp.done]!;
      const e = this.evaluate(imp, row, ctx);
      const result: RowResult = {
        rowNumber: e.rowNumber,
        outcome: e.outcome,
        title: e.title,
        reasons: e.reasons,
        productId: null,
        originalPrice: e.originalPrice,
        contactKey: null,
      };
      if (e.draft) {
        const imported = {
          importId: imp.id,
          originalPrice: e.originalPrice,
          suggestedPrice: e.suggested,
        };
        if (e.updateId) {
          await this.options.products.updateImported(e.updateId, { ...e.draft, imported });
          result.productId = e.updateId;
        } else {
          result.productId = await this.options.products.createImported(imp.storeSlug, {
            ...e.draft,
            imported,
          });
        }
      }
      if (e.contact) {
        const k = `${imp.sellerId}|${e.contact.email}`;
        const prev = this.db.contacts[k];
        const token = prev?.token ?? this.id('uns');
        this.db.contacts[k] = {
          sellerId: imp.sellerId,
          storeSlug: imp.storeSlug,
          email: e.contact.email,
          name: e.contact.name,
          phone: e.contact.phone,
          importId: imp.id,
          addedAt: this.now(),
          invitedAt: prev?.invitedAt ?? null,
          token,
        };
        this.db.tokens[token] = k;
        result.contactKey = k;
      }
      imp.results.push(result);
      imp.done += 1;
    }
    if (imp.done >= total && imp.status === 'running') {
      imp.status = 'completed';
      imp.finishedAt = this.now();
      imp.version += 1;
      await this.notify?.({
        event: 'import_finished',
        userId: imp.sellerId,
        importId: imp.id,
        detail: this.summary(imp),
      });
    }
  }

  async cancel(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { imp } = ctx;
    if (!this.cancellable(imp))
      return err(409, 'NOT_CANCELLABLE', 'This import has already finished.');
    this.stop(imp, 'seller');
    await this.persist();
    return ok(await this.view(imp));
  }

  private cancellable(imp: ImportRec) {
    return imp.status === 'ready_for_review' || imp.status === 'running';
  }

  /** Stop: rows done stay done (their drafts are kept), the rest are not processed. */
  private stop(imp: ImportRec, by: 'seller' | 'admin') {
    imp.status = 'cancelled';
    imp.cancelledBy = by;
    imp.finishedAt = this.now();
    imp.version += 1;
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  private summary(imp: ImportRec) {
    const c = this.countsOf(imp.results, imp.rows.length);
    if (imp.status === 'failed')
      return `Didn’t finish: ${plural(imp.failures, 'row')} couldn’t be read`;
    if (imp.status === 'ready_for_review') return `${plural(imp.rows.length, 'row')} to check`;
    const made = c.imported + c.needsAttention;
    const parts = imp.kind === 'products' ? [plural(made, 'draft')] : [plural(made, 'customer')];
    if (c.skipped) parts.push(`${c.skipped} skipped`);
    const text = parts.join(', ');
    if (imp.status === 'running') return `${imp.done} of ${imp.rows.length} rows done`;
    if (imp.status === 'cancelled') return `Cancelled: ${text}`;
    return text;
  }

  private async todoTotals(imp: ImportRec): Promise<ImportTodoTotals | null> {
    if (imp.kind !== 'products' || imp.results.every((r) => !r.productId)) return null;
    const items = await this.todoItems(imp);
    const records = await this.options.products.importedRecords(imp.id);
    return this.totals(items, records.filter((p) => p.state !== 'draft').length);
  }

  private totals(items: ImportTodoItem[], published: number): ImportTodoTotals {
    const ready = items.filter((i) => i.ready).length;
    return {
      ready,
      total: items.length,
      published,
      progressLabel:
        items.length === 0 ? 'All published' : `${ready} of ${items.length} ready to publish`,
    };
  }

  private async view(imp: ImportRec): Promise<Import> {
    const counts =
      imp.status === 'ready_for_review'
        ? this.countsOf(await this.dryRun(imp), imp.rows.length)
        : this.countsOf(imp.results, imp.rows.length);
    const total = imp.rows.length;
    return {
      id: imp.id,
      kind: imp.kind,
      status: imp.status,
      source: imp.source,
      fileName: imp.fileName,
      createdAt: this.iso(imp.createdAt),
      finishedAt: imp.finishedAt === null ? null : this.iso(imp.finishedAt),
      progress:
        imp.status === 'running'
          ? { done: imp.done, total, percent: total ? Math.floor((imp.done / total) * 100) : 100 }
          : null,
      counts,
      summary: this.summary(imp),
      canCancel: this.cancellable(imp),
      canConfirm: imp.status === 'ready_for_review',
      version: imp.version,
      todo: await this.todoTotals(imp),
      inviteStatus:
        imp.kind === 'customers' && imp.status === 'completed' && this.flagSource('importInvites')
          ? imp.invite
            ? 'sent'
            : 'not_sent'
          : null,
    };
  }

  async list(authorization: string | undefined, paginate: (all: Import[]) => MockResult<unknown>) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const customersOn = this.flagSource('importCustomers');
    const mine = Object.values(this.db.imports)
      .filter((i) => i.sellerId === ctx.user.id && (customersOn || i.kind === 'products'))
      .sort((a, b) => b.createdAt - a.createdAt);
    return paginate(await Promise.all(mine.map((i) => this.view(i))));
  }

  async get(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    await this.persist();
    return ok(await this.view(ctx.imp));
  }

  private fixFor(r: RowResult): ImportRow['fix'] {
    if (!r.productId || r.outcome !== 'needs_attention') return null;
    const codes = r.reasons.map((x) => x.code);
    if (codes.includes('NO_NAIRA_PRICE')) return { label: 'Set naira price', step: 'details' };
    if (codes.includes('NO_CATEGORY_MATCH')) return { label: 'Choose a category', step: 'details' };
    if (codes.includes('KEYWORD_FLAGGED')) return { label: 'Check the wording', step: 'details' };
    if (codes.includes('COVER_NOT_FETCHED')) return { label: 'Add a cover', step: 'cover' };
    return { label: 'Check the draft', step: 'details' };
  }

  private contactOf(r: RowResult): ImportContact | null {
    if (!r.contactKey) return null;
    const c = this.db.contacts[r.contactKey];
    return c ? { name: c.name, email: c.email, phone: c.phone } : null;
  }

  async rows(
    authorization: string | undefined,
    id: string,
    outcome: string | undefined,
    paginate: (all: ImportRow[]) => MockResult<unknown>,
  ) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    if (outcome && !['imported', 'needs_attention', 'skipped'].includes(outcome)) {
      return err(400, 'VALIDATION_ERROR', 'outcome is imported, needs_attention or skipped.');
    }
    const { imp } = ctx;
    const all: ImportRow[] =
      imp.status === 'ready_for_review'
        ? (await this.dryRun(imp)).map((e) => ({
            rowNumber: e.rowNumber,
            outcome: e.outcome,
            title: e.title,
            reasons: e.reasons,
            productId: null,
            fix: null,
            originalPrice: e.originalPrice,
            contact: e.contact
              ? { name: e.contact.name, email: e.contact.email, phone: e.contact.phone }
              : null,
          }))
        : imp.results.map((r) => ({
            rowNumber: r.rowNumber,
            outcome: r.outcome,
            title: r.title,
            reasons: r.reasons,
            productId: r.productId,
            fix: this.fixFor(r),
            originalPrice: r.originalPrice,
            contact: this.contactOf(r),
          }));
    return paginate(outcome ? all.filter((r) => r.outcome === outcome) : all);
  }

  private reportCsv(imp: ImportRec) {
    const lines = [toCsvLine(['Row', 'Result', 'Title', 'Why'])];
    const label: Record<ImportOutcome, string> = {
      imported: 'Imported',
      needs_attention: 'Needs attention',
      skipped: 'Skipped',
    };
    for (const r of imp.results) {
      lines.push(
        toCsvLine([
          r.rowNumber,
          label[r.outcome],
          r.title,
          r.reasons.map((x) => x.message).join(' '),
        ]),
      );
    }
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  async reportLink(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { imp } = ctx;
    if (imp.status === 'ready_for_review' || imp.status === 'running') {
      return err(409, 'IMPORT_NOT_FINISHED', 'The report is ready when the import finishes.');
    }
    const day = this.iso(imp.createdAt).slice(0, 10);
    return ok<ImportFileLink>({
      fileName: `nexa-import-report-${day}.csv`,
      url: `${MOCK_FILE_ORIGIN}/imports/reports/${imp.id}.csv?signature=mock`,
      expiresAt: this.iso(this.now() + LINK_TTL_MS),
    });
  }

  // ── To-do list, bulk edits, publish ───────────────────────────────────────

  private async todoItems(imp: ImportRec): Promise<ImportTodoItem[]> {
    const { products } = this.options;
    const screening = products.screeningNow();
    const order = new Map(imp.results.map((r, i) => [r.productId, i]));
    const records = (await products.importedRecords(imp.id))
      .filter((p) => p.state === 'draft')
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    return records.map((p) => {
      const type = findProductType(p.typeCode)!;
      const missing: ImportMissing[] = [];
      if (!p.price || p.price.amountKobo < PRODUCT_MIN_PRICE_KOBO) {
        missing.push({ code: 'naira_price', label: 'Set the naira price', step: 'details' });
      }
      if (!p.categorySlug || screening.prohibited(p.categorySlug)) {
        missing.push({ code: 'category', label: 'Choose a category', step: 'details' });
      }
      if (!products.contentReady(p)) {
        missing.push({
          code: 'file',
          label: p.contentMode === 'LINK' ? 'Add the link buyers get' : 'Upload the file',
          step: 'content',
        });
      }
      if (!p.coverUrl) missing.push({ code: 'cover', label: 'Add a cover', step: 'cover' });
      if (type.rightsRequired && !p.rightsDeclaredAt) {
        missing.push({
          code: 'rights_declaration',
          label: 'Confirm you own the rights',
          step: 'publish',
        });
      }
      if (screening.keywordHits(`${p.title} ${p.description}`).length > 0) {
        missing.push({
          code: 'flagged_text',
          label: 'Check the wording (it will be reviewed)',
          step: 'details',
        });
      }
      return {
        productId: p.id,
        title: p.title,
        coverUrl: p.coverUrl,
        state: p.state,
        price: p.price,
        originalPrice: p.imported?.originalPrice ?? null,
        suggestedPrice: p.price ? null : (p.imported?.suggestedPrice ?? null),
        categoryName: categories.find((c) => c.slug === p.categorySlug)?.name ?? null,
        missing,
        // Flagged words don't stop publishing: the listing goes to review.
        ready: missing.every((m) => m.code === 'flagged_text'),
      };
    });
  }

  async todo(
    authorization: string | undefined,
    id: string,
    paginate: (all: ImportTodoItem[]) => MockResult<unknown>,
  ) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    if (ctx.imp.kind !== 'products') return notFound();
    const items = await this.todoItems(ctx.imp);
    const page = paginate(items);
    if (page.status !== 200) return page;
    const records = await this.options.products.importedRecords(ctx.imp.id);
    return ok({
      ...(page.body as object),
      totals: this.totals(items, records.filter((p) => p.state !== 'draft').length),
    });
  }

  private async ownedIds(imp: ImportRec, ids: unknown) {
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100) return null;
    const mine = new Set((await this.options.products.importedRecords(imp.id)).map((p) => p.id));
    return ids.every((i) => typeof i === 'string' && mine.has(i)) ? (ids as string[]) : null;
  }

  private async results(
    imp: ImportRec,
    results: ImportItemResult[],
    summary: string,
  ): Promise<ImportItemResults> {
    const items = await this.todoItems(imp);
    const records = await this.options.products.importedRecords(imp.id);
    return {
      results,
      summary,
      totals: this.totals(items, records.filter((p) => p.state !== 'draft').length),
    };
  }

  async bulkUpdate(authorization: string | undefined, id: string, body: ImportBulkUpdate) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const { imp } = ctx;
    if (imp.kind !== 'products') return notFound();
    const ids = await this.ownedIds(imp, body?.productIds);
    if (!ids) return err(400, 'VALIDATION_ERROR', 'Choose up to 100 products from this import.');
    const hasPrice = body.price !== undefined;
    const hasCategory = body.categorySlug !== undefined;
    if (hasPrice === hasCategory) return err(400, 'VALIDATION_ERROR', 'Set a price or a category.');
    const patch = hasPrice ? { price: body.price } : { categorySlug: body.categorySlug };
    const results: ImportItemResult[] = [];
    for (const productId of ids) {
      const res = await this.options.products.update(authorization, productId, patch as never);
      const body2 = res.body as { title?: string; code?: string; message?: string };
      const title =
        (await this.options.products.importedRecords(imp.id)).find((p) => p.id === productId)
          ?.title ?? '';
      results.push(
        res.status === 200
          ? { productId, title, outcome: 'updated', code: null, message: 'Updated.' }
          : {
              productId,
              title,
              outcome: 'refused',
              code: body2.code ?? 'VALIDATION_ERROR',
              message: body2.message ?? 'Not updated.',
            },
      );
    }
    const updated = results.filter((r) => r.outcome === 'updated').length;
    const refused = results.length - updated;
    const summary = [
      plural(updated, 'product') + ' updated',
      refused ? `${refused} not updated` : null,
    ]
      .filter(Boolean)
      .join(', ');
    return ok(await this.results(imp, results, summary));
  }

  async publish(
    authorization: string | undefined,
    id: string,
    body: { productIds?: unknown },
    key: string | undefined,
  ) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    return this.idem(ctx.user.id, key, async () => {
      const { imp } = ctx;
      if (imp.kind !== 'products') return notFound();
      const ids = await this.ownedIds(imp, body?.productIds);
      if (!ids) return err(400, 'VALIDATION_ERROR', 'Choose up to 100 products from this import.');
      const results: ImportItemResult[] = [];
      for (const productId of ids) {
        // The normal F4 publish: every check runs there (prohibited, keywords, rights, file).
        const res = await this.options.products.publish(authorization, productId, 'public');
        const b = res.body as { title?: string; state?: string; code?: string; message?: string };
        const title =
          (await this.options.products.importedRecords(imp.id)).find((p) => p.id === productId)
            ?.title ?? '';
        if (res.status === 200) {
          results.push(
            b.state === 'pending_review'
              ? { productId, title, outcome: 'in_review', code: null, message: 'Sent for review.' }
              : { productId, title, outcome: 'published', code: null, message: 'Published.' },
          );
        } else {
          results.push({
            productId,
            title,
            outcome: 'refused',
            code: b.code ?? 'VALIDATION_ERROR',
            message: b.message ?? 'Not published.',
          });
        }
      }
      const n = (o: ImportItemResult['outcome']) => results.filter((r) => r.outcome === o).length;
      const summary = [
        n('published') ? `${n('published')} published` : null,
        n('in_review') ? `${n('in_review')} sent for review` : null,
        n('refused') ? `${n('refused')} not ready yet` : null,
      ]
        .filter(Boolean)
        .join(', ');
      return ok(await this.results(imp, results, summary || 'Nothing published'));
    });
  }

  // ── Customers: invite, unsubscribe, deletion ──────────────────────────────

  private recipients(imp: ImportRec) {
    return Object.values(this.db.contacts).filter(
      (c) => c.importId === imp.id && !this.db.unsubscribed[`${c.storeSlug}|${c.email}`],
    );
  }

  private inviteView(imp: ImportRec, storeName: string): ImportInvite {
    const unsubscribed = Object.values(this.db.contacts).filter(
      (c) => c.importId === imp.id && this.db.unsubscribed[`${c.storeSlug}|${c.email}`],
    ).length;
    return {
      importId: imp.id,
      status: imp.invite ? 'sent' : 'not_sent',
      recipients: this.recipients(imp).length,
      from: `${storeName} (via Nexa)`,
      subject: `${storeName} is now on Nexa`,
      paragraphs: [
        'Hello,',
        `You bought from ${storeName} before. You can now find my products on Nexa, where you can pay safely in naira and get your files straight away.`,
        `Visit my store: nexa.ng/${imp.storeSlug}`,
        `Thank you, ${storeName}`,
      ],
      unsubscribeLine: `You’re getting this because you bought from ${storeName}. Don’t want these emails? Unsubscribe.`,
      result: imp.invite
        ? {
            sent: imp.invite.sent,
            bounced: imp.invite.bounced,
            unsubscribed,
            sentAt: this.iso(imp.invite.sentAt),
          }
        : null,
    };
  }

  private inviteGate(imp: ImportRec) {
    if (!this.flagSource('importInvites'))
      return this.disabled('Invite emails aren’t available yet.');
    if (imp.kind !== 'customers') return notFound();
    if (imp.status !== 'completed')
      return err(409, 'IMPORT_NOT_FINISHED', 'Finish the import first.');
    if (imp.contactsDeleted) return err(409, 'CONTACTS_DELETED', 'You deleted this customer list.');
    return null;
  }

  async getInvite(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const gate = this.inviteGate(ctx.imp);
    if (gate) return gate;
    return ok(this.inviteView(ctx.imp, ctx.store.name));
  }

  async sendInvite(
    authorization: string | undefined,
    id: string,
    body: ImportInviteSend,
    key: string | undefined,
  ) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    return this.idem(ctx.user.id, key, async () => {
      const { imp, store } = ctx;
      const gate = this.inviteGate(imp);
      if (gate) return gate;
      if (imp.invite)
        return err(409, 'INVITE_ALREADY_SENT', 'You’ve already sent the invite for this list.');
      if (!this.consentOk(ctx.user.id, body?.consentId, 'customer_email', imp.id)) {
        return err(403, 'CONSENT_REQUIRED', 'Confirm these people agreed to hear from you first.');
      }
      const recipients = this.recipients(imp);
      if (body.expectedRecipients !== recipients.length) {
        return err(409, 'VERSION_CONFLICT', 'The number of people changed. Check it again.');
      }
      if (recipients.length === 0)
        return err(409, 'NO_RECIPIENTS', 'Nobody in this list can get an email.');
      this.db.consents[body.consentId]!.usedAt = this.now();
      const view = this.inviteView(imp, store.name);
      let bounced = 0;
      for (const c of recipients) {
        // The mock never sends email: it records what the real one would send.
        const bounce = /@bounce\.test$/i.test(c.email);
        if (bounce) bounced += 1;
        c.invitedAt = this.now();
        this.db.sent.push({
          to: c.email,
          from: view.from,
          subject: view.subject,
          paragraphs: view.paragraphs,
          unsubscribeUrl: `https://nexa.ng/unsubscribe/${c.token}`,
          bounced: bounce,
        });
      }
      imp.invite = { sentAt: this.now(), sent: recipients.length - bounced, bounced };
      imp.version += 1;
      return ok(this.inviteView(imp, store.name));
    });
  }

  /** R2 checklist item: a product import for this store has finished. */
  async hasFinishedProductImport(storeSlug: string) {
    await this.ensureLoaded();
    return Object.values(this.db.imports).some(
      (i) => i.storeSlug === storeSlug && i.kind === 'products' && i.status === 'completed',
    );
  }

  /** What the mock "sent" (tests and Dev settings; nothing leaves the mock). */
  sentEmails() {
    return [...this.db.sent];
  }

  async unsubscribe(token: string) {
    await this.ensureLoaded();
    const k = this.db.tokens[token];
    const c = k ? this.db.contacts[k] : undefined;
    if (!c) return err(404, 'NOT_FOUND', 'This link has expired.');
    this.db.unsubscribed[`${c.storeSlug}|${c.email}`] = this.now();
    await this.persist();
    const store = await this.options.stores.findStoreRecord(c.storeSlug);
    const storeName = store?.name ?? c.storeSlug;
    return ok({ storeName, message: `You won’t get emails from ${storeName} again.` });
  }

  async deleteContacts(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    if (ctx.imp.kind !== 'customers') return notFound();
    this.dropContacts((c) => c.importId === ctx.imp.id);
    ctx.imp.contactsDeleted = true;
    ctx.imp.version += 1;
    await this.persist();
    return { status: 204, body: null } as MockResult<null>;
  }

  private dropContacts(match: (c: Contact) => boolean) {
    for (const [k, c] of Object.entries(this.db.contacts)) {
      if (!match(c)) continue;
      delete this.db.contacts[k];
      delete this.db.tokens[c.token];
    }
  }

  /** D4: contacts never invited are deleted 90 days after they were added. */
  private purgeContacts() {
    const cutoff = this.now() - CONTACT_RETENTION_MS;
    this.dropContacts((c) => c.invitedAt === null && c.addedAt < cutoff);
  }

  /** The seller's contacts (tests: only theirs, never anyone else's). */
  contactsOf(sellerId: string) {
    return Object.values(this.db.contacts).filter((c) => c.sellerId === sellerId);
  }

  // ── Admin (support, super-admin) ──────────────────────────────────────────

  private async adminView(imp: ImportRec): Promise<AdminImport> {
    const store = await this.options.stores.findStoreRecord(imp.storeSlug);
    const counts = this.countsOf(imp.results, imp.rows.length);
    return {
      id: imp.id,
      store: {
        id: store?.id ?? imp.storeSlug,
        name: store?.name ?? imp.storeSlug,
        handle: imp.storeSlug,
      },
      kind: imp.kind,
      status: imp.status,
      counts,
      failures: imp.failures,
      summary: this.summary(imp),
      createdAt: this.iso(imp.createdAt),
      finishedAt: imp.finishedAt === null ? null : this.iso(imp.finishedAt),
      version: imp.version,
      canCancel: this.cancellable(imp),
    };
  }

  async adminList(filter: { status?: string; kind?: string; q?: string }) {
    await this.ensureLoaded();
    await this.tick();
    const q = filter.q?.trim().toLowerCase();
    const rows: AdminImport[] = [];
    for (const imp of Object.values(this.db.imports).sort((a, b) => b.createdAt - a.createdAt)) {
      if (filter.status && imp.status !== filter.status) continue;
      if (filter.kind && imp.kind !== filter.kind) continue;
      const v = await this.adminView(imp);
      if (q && !`${v.id} ${v.store.name} ${v.store.handle}`.toLowerCase().includes(q)) continue;
      rows.push(v);
    }
    return rows;
  }

  async adminGet(id: string): Promise<AdminImportDetail | null> {
    await this.ensureLoaded();
    await this.tick();
    const imp = this.db.imports[id];
    if (!imp) return null;
    const reasons = new Map<string, { code: string; message: string; rows: number }>();
    for (const r of imp.results) {
      for (const x of r.reasons) {
        // Counts per code only: no row contents (titles, emails) reach the admin.
        const e = reasons.get(x.code) ?? { code: x.code, message: genericMessage(x.code), rows: 0 };
        e.rows += 1;
        reasons.set(x.code, e);
      }
    }
    const total = imp.rows.length;
    return {
      ...(await this.adminView(imp)),
      fileName: imp.fileName,
      source: imp.source,
      progress:
        imp.status === 'running'
          ? { done: imp.done, total, percent: total ? Math.floor((imp.done / total) * 100) : 100 }
          : null,
      reasons: [...reasons.values()],
    };
  }

  async adminCancel(id: string) {
    await this.ensureLoaded();
    const imp = this.db.imports[id];
    if (!imp || !this.cancellable(imp)) return null;
    this.stop(imp, 'admin');
    await this.persist();
    return this.adminGet(id);
  }
}

/** The admin's words for a reason (no row details). */
function genericMessage(code: string) {
  const words: Record<string, string> = {
    MISSING_TITLE: 'No title',
    PRICE_BELOW_MINIMUM: 'Price below ₦100',
    PRICE_UNREADABLE: 'Price unreadable',
    PROHIBITED_CATEGORY: 'Prohibited category',
    UNSUPPORTED_TYPE: 'Unsupported type',
    MEMBERSHIPS_UNAVAILABLE: 'Membership',
    DUPLICATE: 'Duplicate',
    INVALID_URL: 'Invalid cover link',
    INVALID_EMAIL: 'Invalid email',
    DUPLICATE_EMAIL: 'Duplicate email',
    NO_NAIRA_PRICE: 'No naira price',
    KEYWORD_FLAGGED: 'Keyword flagged',
    NO_CATEGORY_MATCH: 'No category match',
    COVER_NOT_FETCHED: 'Cover not copied',
    UPDATED_DRAFT: 'Updated an earlier draft',
    TITLE_SHORTENED: 'Title shortened',
    DESCRIPTION_SHORTENED: 'Description shortened',
  };
  return words[code] ?? code;
}

const PRIVATE_HOST =
  /^(localhost|.*\.local|.*\.internal|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i;

/**
 * D2: the server fetches public https images only (5 MB, no private addresses). In the mock:
 * `.invalid` hosts and links that aren't images "fail"; others become a stand-in picture.
 */
export function checkCoverUrl(raw: string): string | 'invalid' | 'failed' {
  const m = /^https:\/\/([^/?#\s]+)(\/[^\s]*)?$/i.exec(raw.trim());
  if (!m) return 'invalid';
  const host = m[1]!.toLowerCase();
  if (PRIVATE_HOST.test(host) || !host.includes('.')) return 'invalid';
  const path = (m[2] ?? '').split(/[?#]/)[0]!.toLowerCase();
  if (host.endsWith('.invalid') || !/\.(jpe?g|png|webp|gif)$/.test(path)) return 'failed';
  let hash = 0;
  for (const ch of raw) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return `https://picsum.photos/seed/nexa-import-${hash.toString(36)}/800/600`;
}
