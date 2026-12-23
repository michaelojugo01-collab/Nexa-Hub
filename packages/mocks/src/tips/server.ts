import {
  R1_MAX_AMOUNT_KOBO,
  R1_MIN_AMOUNT_KOBO,
  TIP_MESSAGE_MAX,
  TIP_THANK_YOU_MAX,
  type AdminTipMessage,
  type OwnTipSettings,
  type ReceivedTip,
  type Report,
  type ReportReason,
  type SupporterPage,
  type TipSettings,
  type TipSettingsUpdate,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockEarningsServer } from '../earnings/server';
import { lagosMonthStart } from '../earnings/server';
import { tipFixtures, tipSettingsFixtures } from '../fixtures';
import { mockLog as logger } from '../log';
import { TIP_FEE_LABEL } from '../orders/fees';
import type { MockOrderServer, TipPolicy } from '../orders/server';
import type { MockPersistence } from '../persistence';
import type { MockStoreServer } from '../stores/server';
import { featureOff } from '../feature-off';

/**
 * R1 tips (K1, K2; all proposed), acting like the real server:
 * - A tip is an ORDER of type `tip` (no product) through the normal checkout; this mock only
 *   answers the tip rules the orders mock asks (`TipPolicy`), the settings, Top Supporters and
 *   the seller's tip detail.
 * - Presets, the minimum (₦100), the cap and every rank come from here. Top Supporters is a
 *   monthly rollup (Lagos months) of PUBLIC paid tips only; refunded tips leave it. No amounts.
 * - Messages are screened with the admin keyword list (MESSAGE_NOT_ALLOWED); a seller can report
 *   one and it lands in the admin moderation queue (hide or keep).
 * - Behind the `tips` flag: with it off, every store reads as "tips off".
 */

/** The server's preset tip amounts (₦500, ₦1,000, ₦2,000, ₦5,000). Not final. */
export const TIP_PRESETS_KOBO = [50_000, 100_000, 200_000, 500_000];

type ReportRecord = {
  id: string;
  orderId: string;
  sellerId: string;
  reason: ReportReason;
  detail: string | null;
  reportedAt: string;
  status: 'open' | 'hidden' | 'kept';
  /** The text as reported (kept for the admin even after hiding). */
  message: string;
  decision: AdminTipMessage['decision'];
  version: number;
};

type Db = {
  settings: Record<string, { enabled: boolean; thankYouNote: string | null }>;
  reports: Record<string, ReportRecord>;
  seq: number;
};

export type MockTipServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  orders: MockOrderServer;
  earnings: MockEarningsServer;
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
const PAID = ['paid', 'fulfilled', 'completed'];

const MONTH = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'Africa/Lagos',
});
/** YYYY-MM of a Lagos month start. */
const monthValue = (startMs: number) => new Date(startMs + 3_600_000).toISOString().slice(0, 7);
const monthOf = (value: string) => {
  const [y, m] = value.split('-').map(Number) as [number, number];
  return Date.UTC(y, m - 1, 1) - 3_600_000;
};
const nextMonth = (startMs: number) => lagosMonthStart(startMs + 32 * 86_400_000);

function freshDb(now: number): Db {
  const reports: Record<string, ReportRecord> = {};
  let n = 0;
  for (const t of tipFixtures) {
    if (!t.reported || !t.message) continue;
    const id = `trp_fx_${++n}`;
    reports[id] = {
      id,
      orderId: t.orderId,
      sellerId: t.storeSlug === 'adaezeprints' ? 'usr_adaeze' : 'usr_amaka',
      reason: t.reported.reason,
      detail: t.reported.detail,
      reportedAt: new Date(now - t.agoMs + 3_600_000).toISOString(),
      status: 'open',
      message: t.message,
      decision: null,
      version: 1,
    };
  }
  return {
    settings: Object.fromEntries(
      Object.entries(tipSettingsFixtures).map(([k, v]) => [k, { ...v }]),
    ),
    reports,
    seq: 1,
  };
}

export class MockTipServer implements TipPolicy {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private flagSource: (flag: string) => boolean;
  private keywordHits: (text: string) => string[] = () => [];

  constructor(private readonly options: MockTipServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.db = freshDb(this.now());
    this.flagSource = (flag) => options.flagOn?.(flag) ?? false;
    options.auth.onReset(() => this.reset());
    options.orders.setTipPolicy(this);
  }

  setFlagSource(flagOn: (flag: string) => boolean) {
    this.flagSource = flagOn;
  }

  /** F12 Part B plugs in its screening keywords (the same list products use). */
  setScreening(keywordHits: (text: string) => string[]) {
    this.keywordHits = keywordHits;
  }

  on() {
    return this.flagSource('tips');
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
      .catch(() => logger.warn('Mock tips could not be saved'));
  }

  async reset() {
    this.db = freshDb(this.now());
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private settingsOf(slug: string) {
    return this.db.settings[slug] ?? { enabled: false, thankYouNote: null };
  }

  private async publicStore(slug: string) {
    const store = await this.options.stores.findStoreRecord(slug);
    return store && store.visibility === 'public' ? store : null;
  }

  private async viewerId(authorization: string | undefined) {
    if (!authorization) return null;
    const { user } = await this.options.auth.resolveUser(authorization);
    return user?.id ?? null;
  }

  // ── TipPolicy (asked by the orders mock) ──────────────────────────────────

  async checkTip(input: {
    userId: string;
    storeSlug: string;
    amountKobo: number | undefined;
    message: string | null;
  }) {
    await this.ensureLoaded();
    const store = await this.publicStore(input.storeSlug);
    if (!store) return { error: err(404, 'NOT_FOUND', 'We couldn’t find that store.') };
    if (store.ownerId === input.userId) {
      return { error: err(409, 'CANNOT_TIP_SELF', 'You can’t tip your own store.') };
    }
    if (!this.on()) return { error: featureOff('Tips aren’t available yet.') };
    if (!this.settingsOf(store.slug).enabled) {
      return {
        error: err(409, 'TIPS_DISABLED', `${store.name} isn’t taking tips right now.`),
      };
    }
    if (input.message && this.keywordHits(input.message).length > 0) {
      return {
        error: err(
          400,
          'MESSAGE_NOT_ALLOWED',
          'Your message can’t be sent as it is. Please change it and try again.',
        ),
      };
    }
    return {
      store: {
        slug: store.slug,
        name: store.name,
        avatarUrl: store.avatar?.small ?? null,
        ownerId: store.ownerId,
      },
    };
  }

  async stillOpen(storeSlug: string) {
    await this.ensureLoaded();
    return this.on() && this.settingsOf(storeSlug).enabled;
  }

  async thankYouNote(storeSlug: string) {
    await this.ensureLoaded();
    return this.settingsOf(storeSlug).thankYouNote;
  }

  // ── Public endpoints ──────────────────────────────────────────────────────

  /** GET /v1/stores/{slug}/tip-settings */
  async storeSettings(
    authorization: string | undefined,
    slug: string,
  ): Promise<MockResult<TipSettings>> {
    await this.ensureLoaded();
    const store = await this.publicStore(slug);
    if (!store) return err(404, 'NOT_FOUND', 'We couldn’t find that store.');
    const viewer = await this.viewerId(authorization);
    return ok({
      enabled: this.on() && this.settingsOf(store.slug).enabled,
      presets: TIP_PRESETS_KOBO.map(money),
      minimum: money(R1_MIN_AMOUNT_KOBO),
      maximum: money(R1_MAX_AMOUNT_KOBO),
      messageMaxLength: TIP_MESSAGE_MAX,
      visibilityHelp: {
        public: 'Your first name can appear in Top Supporters. The amount never does.',
        private: `Only ${store.name} sees it. You won’t appear in Top Supporters.`,
      },
      isOwnStore: viewer === store.ownerId,
    });
  }

  /** GET /v1/stores/{slug}/supporters: public paid tips only, ranks and names only. */
  async supporters(
    authorization: string | undefined,
    slug: string,
    month: string | null,
    cursor: string | null,
    limit: number,
  ): Promise<MockResult<SupporterPage>> {
    await this.ensureLoaded();
    const store = await this.publicStore(slug);
    if (!this.on()) return featureOff();
    if (!store) return err(404, 'NOT_FOUND', 'We couldn’t find that store.');
    if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return err(400, 'VALIDATION_ERROR', 'month is YYYY-MM.');
    }
    const current = lagosMonthStart(this.now());
    const start = month ? monthOf(month) : current;
    const end = nextMonth(start);
    const tips = (await this.options.orders.tipOrders(store.slug)).filter(
      (t) => PAID.includes(t.status) && t.visibility === 'public',
    );
    // Months offered: this month and every month with a public tip, newest first (up to 12).
    const months = new Set<number>([current]);
    for (const t of tips) months.add(lagosMonthStart(Date.parse(t.paidAt!)));
    const monthList = [...months]
      .sort((a, b) => b - a)
      .slice(0, 12)
      .map((m) => ({ value: monthValue(m), label: MONTH.format(m + 3_600_000) }));
    // The rollup: total per supporter in the month (server side only), earlier first on ties.
    const totals = new Map<string, { total: number; first: number; name: string }>();
    for (const t of tips) {
      const at = Date.parse(t.paidAt!);
      if (at < start || at >= end) continue;
      const row = totals.get(t.userId) ?? { total: 0, first: at, name: t.supporterName };
      row.total += t.amountKobo;
      row.first = Math.min(row.first, at);
      totals.set(t.userId, row);
    }
    const viewer = await this.viewerId(authorization);
    const ranked = [...totals.entries()]
      .sort(([, a], [, b]) => b.total - a.total || a.first - b.first)
      .map(([userId, r], i) => ({
        rank: i + 1,
        name: r.name,
        avatarUrl: null,
        isYou: userId === viewer,
      }));
    const from = cursor ? Number(cursor) || 0 : 0;
    const size = Math.min(50, Math.max(1, limit || 20));
    const data = ranked.slice(from, from + size);
    return ok({
      month: { value: monthValue(start), label: MONTH.format(start + 3_600_000) },
      months: monthList,
      data,
      nextCursor: from + size < ranked.length ? String(from + size) : null,
    });
  }

  // ── Seller endpoints ──────────────────────────────────────────────────────

  private async seller(authorization: string | undefined) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!this.on()) return { error: featureOff('Tips aren’t available yet.') };
    if (!user.roles.includes('seller')) {
      return { error: err(403, 'NOT_SELLER', 'Start selling first to take tips.') };
    }
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    if (!store) return { error: err(409, 'STORE_REQUIRED', 'Set up your store first.') };
    return { user, store };
  }

  private ownView(slug: string): OwnTipSettings {
    const s = this.settingsOf(slug);
    return {
      enabled: s.enabled,
      thankYouNote: s.thankYouNote,
      thankYouNoteMaxLength: TIP_THANK_YOU_MAX,
      feeLabel: TIP_FEE_LABEL,
    };
  }

  /** GET /v1/me/tip-settings */
  async mySettings(authorization: string | undefined) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    return ok(this.ownView(ctx.store.slug));
  }

  /** PATCH /v1/me/tip-settings */
  async updateMySettings(authorization: string | undefined, body: TipSettingsUpdate | undefined) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (!body || Object.keys(body).length === 0) {
      return err(400, 'VALIDATION_ERROR', 'Nothing to update.');
    }
    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
      return err(400, 'VALIDATION_ERROR', 'enabled is true or false.');
    }
    const note = body.thankYouNote === undefined ? undefined : body.thankYouNote?.trim() || null;
    if (note && note.length > TIP_THANK_YOU_MAX) {
      return err(400, 'VALIDATION_ERROR', `Notes can be up to ${TIP_THANK_YOU_MAX} characters.`);
    }
    if (note && this.keywordHits(note).length > 0) {
      return err(
        400,
        'MESSAGE_NOT_ALLOWED',
        'Your note can’t be saved as it is. Please change it and try again.',
      );
    }
    const current = { ...this.settingsOf(ctx.store.slug) };
    if (body.enabled !== undefined) current.enabled = body.enabled;
    if (note !== undefined) current.thankYouNote = note;
    this.db.settings[ctx.store.slug] = current;
    await this.persist();
    return ok(this.ownView(ctx.store.slug));
  }

  private reportOf(orderId: string) {
    return Object.values(this.db.reports)
      .filter((r) => r.orderId === orderId)
      .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0];
  }

  private reportView(r: ReportRecord | undefined): Report | null {
    if (!r) return null;
    return {
      id: r.id,
      productId: null,
      reason: r.reason,
      status: r.status === 'open' ? 'received' : 'resolved',
      createdAt: r.reportedAt,
    };
  }

  /** GET /v1/me/tips/{id} */
  async receivedTip(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<ReceivedTip>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const tip = await this.options.orders.tipOrder(id);
    if (!tip || tip.storeSlug !== ctx.store.slug || !tip.paidAt) {
      return err(404, 'NOT_FOUND', 'We couldn’t find that tip.');
    }
    const entries = await this.options.earnings.entriesForOrder(id);
    const report = this.reportOf(id);
    return ok({
      id: tip.id,
      status: tip.status === 'refunded' ? 'refunded' : 'paid',
      amount: money(tip.amountKobo),
      fee: money(tip.feeKobo),
      net: money(tip.netKobo),
      feeLabel: TIP_FEE_LABEL,
      message: report?.status === 'hidden' ? null : tip.message,
      messageHidden: report?.status === 'hidden',
      visibility: tip.visibility,
      supporterName: tip.supporterName,
      createdAt: tip.paidAt,
      earningsEntryId: entries.find((e) => e.type === 'tip')?.id ?? null,
      report: this.reportView(report),
    });
  }

  /** POST /v1/reports with target { type: 'tip', id: orderId }: the seller reports a message. */
  async report(
    authorization: string | undefined,
    body: { target?: { id?: string }; reason?: string; detail?: string },
  ): Promise<MockResult<Report>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const tip = await this.options.orders.tipOrder(body.target?.id ?? '');
    if (!tip || tip.storeSlug !== ctx.store.slug || !tip.message) {
      return err(404, 'NOT_FOUND', 'We couldn’t find that message.');
    }
    const reasons: ReportReason[] = [
      'offensive',
      'spam',
      'scam',
      'harassment',
      'inappropriate',
      'other',
    ];
    if (!reasons.includes(body.reason as ReportReason)) {
      return err(400, 'VALIDATION_ERROR', 'Choose what’s wrong with the message.');
    }
    const existing = this.reportOf(tip.id);
    if (existing?.status === 'open') return ok(this.reportView(existing)!);
    const id = `trp_${(this.db.seq++).toString(36)}`;
    this.db.reports[id] = {
      id,
      orderId: tip.id,
      sellerId: ctx.user.id,
      reason: body.reason as ReportReason,
      detail: body.detail?.trim().slice(0, 500) || null,
      reportedAt: new Date(this.now()).toISOString(),
      status: 'open',
      message: tip.message,
      decision: null,
      version: 1,
    };
    await this.persist();
    return ok(this.reportView(this.db.reports[id])!, 201);
  }

  // ── Admin (F12 moderation queue) ──────────────────────────────────────────

  async adminList(status: string | null) {
    await this.ensureLoaded();
    const stores = await this.options.stores.allStoreRecords();
    const rows = Object.values(this.db.reports)
      .filter((r) => !status || r.status === status)
      .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));
    const out: AdminTipMessage[] = [];
    for (const r of rows) {
      const tip = await this.options.orders.tipOrder(r.orderId);
      if (!tip) continue;
      const store = stores.find((s) => s.slug === tip.storeSlug);
      out.push({
        id: r.id,
        status: r.status,
        orderId: r.orderId,
        message: r.message,
        reportReason: r.reason,
        reportDetail: r.detail,
        supporterFirstName: tip.supporterName,
        seller: {
          userId: store?.ownerId ?? r.sellerId,
          storeName: tip.storeName,
          storeSlug: tip.storeSlug,
        },
        amount: money(tip.amountKobo),
        createdAt: tip.paidAt ?? r.reportedAt,
        reportedAt: r.reportedAt,
        decision: r.decision,
        version: r.version,
        can: { decide: r.status === 'open' },
      });
    }
    return out;
  }

  async adminOne(id: string) {
    return (await this.adminList(null)).find((r) => r.id === id) ?? null;
  }

  /** Hide or keep; the admin server checks the role, reason and version and writes the audit. */
  async adminDecide(id: string, action: 'hide' | 'keep', reason: string, by: string) {
    await this.ensureLoaded();
    const r = this.db.reports[id];
    if (!r) return null;
    r.status = action === 'hide' ? 'hidden' : 'kept';
    r.decision = { action, reason, by, at: new Date(this.now()).toISOString() };
    r.version += 1;
    if (action === 'hide') await this.options.orders.hideTipMessage(r.orderId);
    await this.persist();
    return this.adminOne(id);
  }

  async adminVersion(id: string) {
    await this.ensureLoaded();
    const r = this.db.reports[id];
    return r ? { version: r.version, status: r.status } : null;
  }

  /** Admin Home / counts. */
  async openCount() {
    await this.ensureLoaded();
    return Object.values(this.db.reports).filter((r) => r.status === 'open').length;
  }
}
