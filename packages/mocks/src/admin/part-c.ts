import type {
  AdminAccount,
  AdminActor,
  AdminPayout,
  AdminPayoutSummary,
  AdminRole,
  AdminSellerRef,
  Adjustment,
  AdjustmentSide,
  FeaturedSlot,
  LedgerAccount,
  LedgerAccountKey,
  LedgerPosting,
  LedgerPostingKind,
  PlatformMetric,
  PlatformMetrics,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import type { AdminPayoutActionName, PayoutHistoryEvent } from '../earnings/server';
import { LEDGER_ACCOUNTS, type LedgerPostingRecord } from '../earnings/ledger';
import {
  ADJUSTMENT_EXPIRY_DAYS,
  ADJUSTMENT_SUPER_ADMIN_ABOVE_KOBO,
  FEATURED_MAX_DAYS,
  FEATURED_POSITIONS,
} from './catalogue';
import { FEED_FEATURED_POSITIONS } from '../discovery/config';
import type { MockDiscoveryServer } from '../discovery/server';
import { directoryUsers } from './directory';
import type { Account, AccountRecord, MockAdminServer } from './server';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
const naira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

const DAY = 86_400_000;
const HOUR = 3_600_000;
const LAGOS = HOUR; // Africa/Lagos is UTC+1 all year.
const lagosDayStart = (ms: number) => Math.floor((ms + LAGOS) / DAY) * DAY - LAGOS;
const lagosDate = (ms: number) => new Date(ms + LAGOS).toISOString().slice(0, 10);

const PAYOUT_ACTIONS: AdminPayoutActionName[] = ['pause', 'resume', 'retry', 'freeze', 'unfreeze'];
const LEDGER_KINDS: LedgerPostingKind[] = [
  'sale',
  'tip',
  'subscription',
  'release',
  'hold',
  'hold_release',
  'refund',
  'reversal',
  'payout_sent',
  'payout_paid',
  'adjustment',
  'referral',
  'ambassador',
  'airdrop',
  'campaign_funding',
  'campaign',
  'campaign_refund',
  'ticket',
];
/** Accounts an admin may adjust by hand (seller pending, escrow and payouts clearing: never). */
const PLATFORM_ADJUSTABLE: LedgerAccountKey[] = [
  'platform_revenue',
  'marketing_budget',
  'payments_clearing',
  'processor_fees',
  'refunds',
];
const SELLER_NOTE_MIN = 5;
const SELLER_NOTE_MAX = 200;
const ROLES: AdminRole[] = ['support', 'moderator', 'finance', 'super_admin'];

type AdjustmentRecord = {
  id: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  debit: AdjustmentSide;
  credit: AdjustmentSide;
  amountKobo: number;
  sellerNote: string | null;
  reason: string;
  orderId: string | null;
  payoutId: string | null;
  proposedBy: AdminActor;
  proposedAt: number;
  expiresAt: number;
  decidedBy: AdminActor | null;
  decidedAt: number | null;
  decisionReason: string | null;
  postingId: string | null;
  idempotencyKey: string;
  version: number;
};

type SlotRecord = {
  id: string;
  /** R10: Home's Featured row (default) or a fixed For You position. */
  placement?: 'home_row' | 'feed';
  /** R10: a feed slot can hold a collection (then productId is the collection id). */
  itemKind?: 'product' | 'collection';
  position: number;
  productId: string;
  startsAt: number;
  endsAt: number;
  createdBy: AdminActor;
  createdAt: number;
  removedBy: AdminActor | null;
  removedReason: string | null;
  removedAt: number | null;
  version: number;
};

type ProductInfo = {
  id: string;
  title: string;
  storeName: string;
  imageUrl: string | null;
  ownerId: string | null;
  listed: boolean;
  /** R10: a featured collection (feed slots only). */
  collection?: boolean;
};

/**
 * F12 Part C on the mock admin server: the payout queue (actions run in the earnings mock), the
 * ledger explorer (read only, from the earnings mock's journal), two-person adjustments,
 * featured slots on Home, platform metrics and admin accounts. The core server checks the role,
 * the reason and the version; every change is audited.
 */
export class AdminPartC {
  private adjustments = new Map<string, AdjustmentRecord>();
  private slots: SlotRecord[] | null = null;
  /** R10: the discovery mock (collections in feed slots) and the clock "Advance time" moves. */
  private discovery: MockDiscoveryServer | null = null;
  private clock: () => number = () => this.core.now();

  setDiscovery(discovery: MockDiscoveryServer, clock: () => number) {
    this.discovery = discovery;
    this.clock = clock;
  }

  constructor(private readonly core: MockAdminServer) {}

  reset() {
    this.adjustments = new Map();
    this.slots = null;
  }

  private get earnings() {
    return this.core.options.earnings;
  }

  // ── Shared ────────────────────────────────────────────────────────────────

  private sellerCache = new Map<string, AdminSellerRef>();

  async sellerRef(userId: string): Promise<AdminSellerRef> {
    const cached = this.sellerCache.get(userId);
    if (cached) return cached;
    const me = await this.core.options.auth.findUserById(userId);
    const dir = me ? null : directoryUsers(this.core.now()).find((u) => u.id === userId);
    const ref = {
      userId,
      name: me?.displayName ?? me?.username ?? dir?.displayName ?? userId,
      storeName: me?.store?.name ?? dir?.store?.name ?? null,
    };
    this.sellerCache.set(userId, ref);
    return ref;
  }

  private either(
    authorization: string | undefined,
    permissions: Parameters<MockAdminServer['can']>[1][],
  ) {
    const auth = this.core.guard(authorization, null);
    if ('error' in auth) return auth;
    if (!permissions.some((p) => this.core.can(auth.account.role, p))) {
      return { error: this.core.forbidden(auth.account.role) };
    }
    return auth;
  }

  // ── Payouts ───────────────────────────────────────────────────────────────

  private async payoutSummary(
    p: Awaited<
      ReturnType<NonNullable<MockAdminServer['options']['earnings']>['adminPayouts']>
    >[number],
  ): Promise<AdminPayoutSummary> {
    return {
      id: p.id,
      status: p.status,
      paused: !!p.paused,
      frozenBy: p.status === 'frozen' ? (p.frozenBy ?? 'system') : null,
      seller: await this.sellerRef(p.sellerId),
      amount: money(p.amountKobo),
      scheduledFor: this.core.iso(p.scheduledFor),
      paidAt: p.paidAt ? this.core.iso(p.paidAt) : null,
      attempts: p.attempts,
      account: { bankName: p.bankName, accountNumberMasked: p.accountNumberMasked },
      reference: p.reference,
      reason: p.reason,
      notice: p.notice ?? null,
      updatedAt: this.core.iso(p.updatedAt ?? p.createdAt),
      version: p.version ?? 1,
    };
  }

  async listPayouts(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'payouts.view');
    if ('error' in auth) return auth.error;
    if (!this.earnings) return ok({ data: [], nextCursor: null, total: 0 });
    const status = query.get('status');
    const view = query.get('view') ?? 'all';
    const sellerId = query.get('sellerId');
    const min = query.has('minKobo') ? Number(query.get('minKobo')) : null;
    const max = query.has('maxKobo') ? Number(query.get('maxKobo')) : null;
    const sort = query.get('sort') ?? 'scheduled_desc';
    if (!['all', 'attention', 'paused'].includes(view)) {
      return err(400, 'VALIDATION_ERROR', 'view must be all, attention or paused.');
    }
    const rows = (await this.earnings.adminPayouts()).filter(
      (p) =>
        (!status || p.status === status) &&
        (view !== 'attention' || ['failed', 'retrying', 'frozen'].includes(p.status)) &&
        (view !== 'paused' || (p.status === 'scheduled' && p.paused)) &&
        (!sellerId || p.sellerId === sellerId) &&
        (min === null || p.amountKobo >= min) &&
        (max === null || p.amountKobo <= max),
    );
    rows.sort((a, b) =>
      sort === 'amount_desc'
        ? b.amountKobo - a.amountKobo || b.createdAt - a.createdAt
        : sort === 'scheduled_asc'
          ? a.scheduledFor - b.scheduledFor || a.id.localeCompare(b.id)
          : b.scheduledFor - a.scheduledFor || b.id.localeCompare(a.id),
    );
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok({ ...page, data: await Promise.all(page.data.map((p) => this.payoutSummary(p))) });
  }

  private async payoutDetail(id: string, account: Account): Promise<AdminPayout | null> {
    const found = await this.earnings?.adminPayout(id);
    if (!found) return null;
    const allowed = this.earnings!.payoutActionsFor(found.record);
    const act = this.core.can(account.role, 'payouts.act');
    const freeze = this.core.can(account.role, 'payouts.freeze');
    const event = (h: PayoutHistoryEvent) => ({
      at: this.core.iso(h.at),
      action: h.action,
      by: h.by,
      note: h.note,
    });
    return {
      ...(await this.payoutSummary(found.record)),
      entries: found.entries,
      history: (found.record.history ?? []).map(event),
      can: {
        pause: act && allowed.pause,
        resume: act && allowed.resume,
        retry: act && allowed.retry,
        freeze: freeze && allowed.freeze,
        unfreeze: freeze && allowed.unfreeze,
      },
    };
  }

  async getPayout(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'payouts.view');
    if ('error' in auth) return auth.error;
    const detail = await this.payoutDetail(id, auth.account);
    return detail ? ok(detail) : err(404, 'NOT_FOUND', 'We couldn’t find that payout.');
  }

  async payoutAction(
    authorization: string | undefined,
    id: string,
    action: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    if (!PAYOUT_ACTIONS.includes(action as AdminPayoutActionName)) {
      return err(404, 'NOT_FOUND', 'Unknown payout action.');
    }
    const name = action as AdminPayoutActionName;
    const auth = this.core.guard(
      authorization,
      name === 'freeze' || name === 'unfreeze' ? 'payouts.freeze' : 'payouts.act',
    );
    if ('error' in auth) return auth.error;
    const found = await this.earnings?.adminPayout(id);
    if (!found) return err(404, 'NOT_FOUND', 'We couldn’t find that payout.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body?.expectedVersion, found.record.version ?? 1);
    if (stale) return stale;
    const before = { status: found.record.status, paused: !!found.record.paused };
    const result = await this.earnings!.adminPayoutAction(
      id,
      name,
      this.core.actor(auth.account),
      reason.reason,
    );
    if ('error' in result) {
      return err(result.error.status, result.error.code, result.error.message);
    }
    const seller = await this.sellerRef(result.payout.sellerId);
    this.core.audit(
      auth.account,
      `payouts.${name}`,
      { type: 'payout', id, label: `${result.payout.reference} · ${seller.name}` },
      before,
      { status: result.payout.status, paused: !!result.payout.paused },
      reason.reason,
    );
    return ok((await this.payoutDetail(id, auth.account))!);
  }

  // ── Ledger (read only) ────────────────────────────────────────────────────

  async ledgerAccounts(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'ledger.view');
    if ('error' in auth) return auth.error;
    if (!this.earnings) return err(404, 'NOT_FOUND', 'No ledger.');
    const j = await this.earnings.ledger();
    const sellerId = query.get('sellerId') || null;
    const defs = sellerId ? LEDGER_ACCOUNTS.filter((a) => a.perSeller) : LEDGER_ACCOUNTS;
    const data: LedgerAccount[] = defs.map((a) => ({
      key: a.key,
      name: a.name,
      description: a.description,
      normalSide: a.normalSide,
      balance: money(j.balance(a.key, sellerId)),
      perSeller: a.perSeller,
      inUse: a.inUse,
    }));
    const totals = j.totals();
    return ok({
      data,
      seller: sellerId ? await this.sellerRef(sellerId) : null,
      totals: {
        debits: money(totals.debits),
        credits: money(totals.credits),
        balanced: totals.balanced,
      },
      asOf: this.core.iso(),
    });
  }

  private async postingView(p: LedgerPostingRecord, balanceAfter: number | null) {
    const lines = [];
    for (const l of p.lines) {
      lines.push({
        account: l.account,
        seller: l.sellerId ? await this.sellerRef(l.sellerId) : null,
        debit: l.debit ? money(l.debit) : null,
        credit: l.credit ? money(l.credit) : null,
      });
    }
    return {
      id: p.id,
      at: this.core.iso(p.at),
      kind: p.kind,
      description: p.description,
      idempotencyKey: p.key,
      lines,
      refs: p.refs,
      order: p.refs.orderId
        ? ((await this.core.options.orders?.adminOrderRef(p.refs.orderId)) ?? null)
        : null,
      balanceAfter: balanceAfter === null ? null : money(balanceAfter),
    } satisfies LedgerPosting;
  }

  async ledgerEntries(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'ledger.view');
    if ('error' in auth) return auth.error;
    if (!this.earnings) return ok({ data: [], nextCursor: null, total: 0 });
    const account = query.get('account') as LedgerAccountKey | undefined;
    const kind = query.get('kind') as LedgerPostingKind | undefined;
    if (account && !LEDGER_ACCOUNTS.some((a) => a.key === account)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown ledger account.');
    }
    if (kind && !LEDGER_KINDS.includes(kind)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown posting kind.');
    }
    const sellerId = query.get('sellerId') || null;
    const orderId = query.get('orderId');
    const payoutId = query.get('payoutId');
    const adjustmentId = query.get('adjustmentId');
    const from = query.get('from') ? Date.parse(query.get('from')!) : null;
    const to = query.get('to') ? Date.parse(query.get('to')!) : null;
    const j = await this.earnings.ledger();
    const def = account ? LEDGER_ACCOUNTS.find((a) => a.key === account)! : null;
    // A running balance only makes sense for one account (and one seller if it is per seller).
    const running = def && (!def.perSeller || sellerId) ? new Map<string, number>() : null;
    const ascending = j.sorted();
    if (running && def) {
      let total = 0;
      for (const p of ascending) {
        let touched = false;
        for (const l of p.lines) {
          if (l.account !== def.key || (sellerId && l.sellerId !== sellerId)) continue;
          total += def.normalSide === 'debit' ? l.debit - l.credit : l.credit - l.debit;
          touched = true;
        }
        if (touched) running.set(p.id, total);
      }
    }
    const rows = ascending
      .filter(
        (p) =>
          (!kind || p.kind === kind) &&
          (!orderId || p.refs.orderId === orderId) &&
          (!payoutId || p.refs.payoutId === payoutId) &&
          (!adjustmentId || p.refs.adjustmentId === adjustmentId) &&
          (from === null || p.at >= from) &&
          (to === null || p.at <= to) &&
          (!account && !sellerId
            ? true
            : p.lines.some(
                (l) =>
                  (!account || l.account === account) && (!sellerId || l.sellerId === sellerId),
              )),
      )
      .reverse();
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    const data = [];
    for (const p of page.data) data.push(await this.postingView(p, running?.get(p.id) ?? null));
    return ok({ ...page, data });
  }

  async ledgerEntry(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'ledger.view');
    if ('error' in auth) return auth.error;
    const j = await this.earnings?.ledger();
    const p = j?.postings.find((x) => x.id === id);
    return p ? ok(await this.postingView(p, null)) : err(404, 'NOT_FOUND', 'No such posting.');
  }

  // ── Adjustments (two-person) ──────────────────────────────────────────────

  private expire() {
    for (const a of this.adjustments.values()) {
      if (a.status === 'pending' && a.expiresAt <= this.core.now()) {
        a.status = 'expired';
        a.version += 1;
      }
    }
  }

  private async adjustmentView(a: AdjustmentRecord, account: Account): Promise<Adjustment> {
    const sellerId = a.debit.sellerId ?? a.credit.sellerId;
    const mayApprove =
      a.status === 'pending' &&
      this.core.can(account.role, 'adjustments.approve') &&
      a.proposedBy.id !== account.id;
    return {
      id: a.id,
      status: a.status,
      debit: a.debit,
      credit: a.credit,
      amount: money(a.amountKobo),
      seller: sellerId ? await this.sellerRef(sellerId) : null,
      sellerNote: a.sellerNote,
      reason: a.reason,
      orderId: a.orderId,
      payoutId: a.payoutId,
      proposedBy: a.proposedBy,
      proposedAt: this.core.iso(a.proposedAt),
      expiresAt: this.core.iso(a.expiresAt),
      decidedBy: a.decidedBy,
      decidedAt: a.decidedAt ? this.core.iso(a.decidedAt) : null,
      decisionReason: a.decisionReason,
      postingId: a.postingId,
      needsSuperAdmin: a.amountKobo > ADJUSTMENT_SUPER_ADMIN_ABOVE_KOBO,
      version: a.version,
      can: {
        approve:
          mayApprove &&
          (a.amountKobo <= ADJUSTMENT_SUPER_ADMIN_ABOVE_KOBO || account.role === 'super_admin'),
        reject: mayApprove,
      },
    };
  }

  async listAdjustments(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.either(authorization, ['adjustments.propose', 'adjustments.approve']);
    if ('error' in auth) return auth.error;
    this.expire();
    const status = query.get('status');
    const rows = [...this.adjustments.values()]
      .filter((a) => !status || a.status === status)
      .sort((a, b) => b.proposedAt - a.proposedAt);
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    const data = [];
    for (const a of page.data) data.push(await this.adjustmentView(a, auth.account));
    return ok({ ...page, data });
  }

  async getAdjustment(authorization: string | undefined, id: string) {
    const auth = this.either(authorization, ['adjustments.propose', 'adjustments.approve']);
    if ('error' in auth) return auth.error;
    this.expire();
    const a = this.adjustments.get(id);
    return a
      ? ok(await this.adjustmentView(a, auth.account))
      : err(404, 'NOT_FOUND', 'We couldn’t find that adjustment.');
  }

  private async isSeller(userId: string) {
    const me = await this.core.options.auth.findUserById(userId);
    // R8: buyers with referral or ambassador pay have a balance to correct too.
    if (me) return this.earnings ? this.earnings.mayBePaid(me) : me.roles.includes('seller');
    if (directoryUsers(this.core.now()).some((u) => u.id === userId && u.store)) return true;
    return !!(await this.earnings?.ledgerSellerIds())?.includes(userId);
  }

  async proposeAdjustment(authorization: string | undefined, body: Record<string, unknown>) {
    const auth = this.core.guard(authorization, 'adjustments.propose');
    if ('error' in auth) return auth.error;
    const bad = (message: string) => err(400, 'ADJUSTMENT_NOT_ALLOWED', message);
    const side = (v: unknown): AdjustmentSide | null => {
      if (!v || typeof v !== 'object') return null;
      const o = v as { account?: unknown; sellerId?: unknown };
      if (typeof o.account !== 'string') return null;
      return {
        account: o.account as LedgerAccountKey,
        sellerId: typeof o.sellerId === 'string' && o.sellerId ? o.sellerId : null,
      };
    };
    const debit = side(body.debit);
    const credit = side(body.credit);
    const amount = body.amountKobo;
    if (!debit || !credit) return err(400, 'VALIDATION_ERROR', 'Choose both accounts.');
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > 1e12) {
      return err(400, 'VALIDATION_ERROR', 'The amount must be a whole number of kobo above 0.');
    }
    const key = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    if (key.length < 8 || key.length > 100) {
      return err(400, 'VALIDATION_ERROR', 'idempotencyKey is required (8–100 characters).');
    }
    const existing = [...this.adjustments.values()].find(
      (a) => a.idempotencyKey === key && a.proposedBy.id === auth.account.id,
    );
    if (existing) return ok(await this.adjustmentView(existing, auth.account), 201);
    const isSellerSide = (s: AdjustmentSide) => s.account === 'seller_available';
    for (const s of [debit, credit]) {
      if (!isSellerSide(s) && !PLATFORM_ADJUSTABLE.includes(s.account)) {
        return bad(
          'That account can’t be adjusted by hand. Use a seller’s available balance or a platform account.',
        );
      }
      if (isSellerSide(s) && !s.sellerId) return bad('Choose the seller.');
      if (!isSellerSide(s) && s.sellerId) return bad('Platform accounts don’t take a seller.');
    }
    if (isSellerSide(debit) && isSellerSide(credit)) {
      return bad(
        'Move money between two sellers as two adjustments, each with a platform account.',
      );
    }
    if (debit.account === credit.account) return bad('Choose two different accounts.');
    const sellerId = debit.sellerId ?? credit.sellerId;
    if (sellerId && !(await this.isSeller(sellerId))) {
      return bad('We couldn’t find that seller.');
    }
    const note = typeof body.sellerNote === 'string' ? body.sellerNote.trim() : '';
    if (sellerId && (note.length < SELLER_NOTE_MIN || note.length > SELLER_NOTE_MAX)) {
      return err(
        400,
        'VALIDATION_ERROR',
        `Write the line the seller will see (${SELLER_NOTE_MIN}–${SELLER_NOTE_MAX} characters).`,
      );
    }
    const reason = this.core.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const now = this.core.now();
    const record: AdjustmentRecord = {
      id: this.core.id('adj'),
      status: 'pending',
      debit,
      credit,
      amountKobo: amount,
      sellerNote: sellerId ? note : null,
      reason: reason.reason,
      orderId: typeof body.orderId === 'string' && body.orderId ? body.orderId : null,
      payoutId: typeof body.payoutId === 'string' && body.payoutId ? body.payoutId : null,
      proposedBy: this.core.actor(auth.account),
      proposedAt: now,
      expiresAt: now + ADJUSTMENT_EXPIRY_DAYS * DAY,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      postingId: null,
      idempotencyKey: key,
      version: 1,
    };
    this.adjustments.set(record.id, record);
    const seller = sellerId ? await this.sellerRef(sellerId) : null;
    this.core.audit(
      auth.account,
      'adjustments.propose',
      {
        type: 'adjustment',
        id: record.id,
        label: `${naira(amount)}${seller ? ` · ${seller.name}` : ''}`,
      },
      null,
      { debit: debit.account, credit: credit.account, amountKobo: amount, sellerId },
      reason.reason,
    );
    return ok(await this.adjustmentView(record, auth.account), 201);
  }

  async decideAdjustment(
    authorization: string | undefined,
    id: string,
    decision: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    if (decision !== 'approve' && decision !== 'reject') {
      return err(404, 'NOT_FOUND', 'Unknown decision.');
    }
    const auth = this.core.guard(authorization, 'adjustments.approve');
    if ('error' in auth) return auth.error;
    this.expire();
    const a = this.adjustments.get(id);
    if (!a) return err(404, 'NOT_FOUND', 'We couldn’t find that adjustment.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    if (a.status === 'expired') {
      return err(
        409,
        'INVALID_STATE',
        `This proposal expired after ${ADJUSTMENT_EXPIRY_DAYS} days. Propose it again if it’s still needed.`,
      );
    }
    if (a.status !== 'pending') {
      return err(409, 'ALREADY_DECIDED', 'This was already decided by another admin.');
    }
    const stale = this.core.checkVersion(body?.expectedVersion, a.version);
    if (stale) return stale;
    if (a.proposedBy.id === auth.account.id) {
      return err(
        403,
        'SELF_APPROVAL_NOT_ALLOWED',
        'Someone other than the person who proposed it has to decide this.',
      );
    }
    if (
      decision === 'approve' &&
      a.amountKobo > ADJUSTMENT_SUPER_ADMIN_ABOVE_KOBO &&
      auth.account.role !== 'super_admin'
    ) {
      return err(
        403,
        'FORBIDDEN_ROLE',
        `Adjustments above ${naira(ADJUSTMENT_SUPER_ADMIN_ABOVE_KOBO)} need a super-admin to approve.`,
      );
    }
    if (decision === 'approve') {
      const posted = await this.earnings?.applyAdjustment({
        id: a.id,
        debit: a.debit,
        credit: a.credit,
        amountKobo: a.amountKobo,
        sellerNote: a.sellerNote,
        reason: a.reason,
      });
      if (!posted) return err(404, 'NOT_FOUND', 'No ledger.');
      if ('error' in posted) {
        return err(posted.error.status, posted.error.code, posted.error.message);
      }
      const j = await this.earnings!.ledger();
      a.postingId = j.postings.find((p) => p.key === posted.postingKey)?.id ?? null;
    }
    a.status = decision === 'approve' ? 'approved' : 'rejected';
    a.decidedBy = this.core.actor(auth.account);
    a.decidedAt = this.core.now();
    a.decisionReason = reason.reason;
    a.version += 1;
    this.core.audit(
      auth.account,
      `adjustments.${decision}`,
      { type: 'adjustment', id: a.id, label: naira(a.amountKobo) },
      { status: 'pending' },
      { status: a.status, postingId: a.postingId },
      reason.reason,
    );
    return ok(await this.adjustmentView(a, auth.account));
  }

  // ── Featured slots on Home ────────────────────────────────────────────────

  private async products(): Promise<Map<string, ProductInfo>> {
    const out = new Map<string, ProductInfo>();
    const products = this.core.options.products;
    if (!products) return out;
    const stores = (await this.core.options.stores?.allStoreRecords()) ?? [];
    const owner = new Map(stores.map((s) => [s.slug, s]));
    const listed = new Set((await products.listedRecords()).map((p) => p.id));
    for (const p of await products.allRecords()) {
      const store = owner.get(p.storeSlug);
      out.set(p.id, {
        id: p.id,
        title: p.title,
        storeName: store?.name ?? p.storeSlug,
        imageUrl: p.coverUrl,
        ownerId: store?.ownerId ?? null,
        listed: listed.has(p.id),
      });
    }
    // R10: collections can sit in feed slots (keyed by their id).
    for (const c of (await this.discovery?.collections()) ?? []) {
      out.set(c.id, {
        id: c.id,
        title: c.title,
        storeName: 'Collection',
        imageUrl: c.coverUrl,
        ownerId: null,
        listed: this.discovery!.collectionStatus(c) === 'live',
        collection: true,
      });
    }
    return out;
  }

  /** The fixtures: the products marked featured, live from two days ago for two weeks. */
  private async slotsNow() {
    if (!this.slots) {
      const now = this.clock();
      const listed = (await this.core.options.products?.listedRecords()) ?? [];
      this.slots = listed
        .filter((p) => p.featured)
        .slice(0, FEATURED_POSITIONS)
        .map((p, i) => ({
          id: `fsl_fx_${i + 1}`,
          position: i + 1,
          productId: p.id,
          startsAt: lagosDayStart(now) - 2 * DAY,
          endsAt: lagosDayStart(now) + 12 * DAY,
          createdBy: { id: 'adm_ola', name: 'Ola Danjuma', role: 'super_admin' as const },
          createdAt: lagosDayStart(now) - 3 * DAY,
          removedBy: null,
          removedReason: null,
          removedAt: null,
          version: 1,
        }));
      // R10 feed slots: a collection at 3, a product at 12 and one scheduled for 24.
      const sales = [...listed]
        .filter((p) => !p.featured && p.contentMode !== 'PHYSICAL')
        .sort((a, b) => b.salesCount - a.salesCount || a.id.localeCompare(b.id));
      const feedFixture = (
        n: number,
        position: number,
        itemKind: 'product' | 'collection',
        id: string | undefined,
        startsAt: number,
        endsAt: number,
      ): SlotRecord[] =>
        id
          ? [
              {
                id: `fsl_fx_feed_${n}`,
                placement: 'feed',
                itemKind,
                position,
                productId: id,
                startsAt,
                endsAt,
                createdBy: { id: 'adm_ola', name: 'Ola Danjuma', role: 'super_admin' as const },
                createdAt: lagosDayStart(now) - 3 * DAY,
                removedBy: null,
                removedReason: null,
                removedAt: null,
                version: 1,
              },
            ]
          : [];
      const day = lagosDayStart(now);
      this.slots.push(
        ...feedFixture(1, 3, 'collection', 'col_fx_school', day - 2 * DAY, day + 12 * DAY),
        ...feedFixture(2, 12, 'product', sales[0]?.id, day - DAY, day + 9 * DAY),
        ...feedFixture(3, 24, 'product', sales[1]?.id, day + 2 * DAY, day + 9 * DAY),
      );
    }
    return this.slots;
  }

  private slotStatus(s: SlotRecord): FeaturedSlot['status'] {
    const now = this.clock();
    if (s.removedAt) return 'removed';
    if (now < s.startsAt) return 'scheduled';
    if (now >= s.endsAt) return 'ended';
    return 'live';
  }

  private hiddenReason(info: ProductInfo | undefined) {
    if (info?.collection && !info.listed) return 'The collection isn’t live.';
    if (!info?.listed) return 'The product isn’t public and live any more.';
    if (info.ownerId && this.core.statusOf(info.ownerId) === 'suspended') {
      return 'The seller is suspended.';
    }
    return null;
  }

  private slotView(s: SlotRecord, info: ProductInfo | undefined, account: Account): FeaturedSlot {
    const status = this.slotStatus(s);
    return {
      id: s.id,
      placement: s.placement ?? 'home_row',
      itemKind: s.itemKind ?? 'product',
      position: s.position,
      product: {
        id: s.productId,
        title: info?.title ?? s.productId,
        storeName: info?.storeName ?? '',
        imageUrl: info?.imageUrl ?? null,
      },
      startsAt: this.core.iso(s.startsAt),
      endsAt: this.core.iso(s.endsAt),
      status,
      hiddenReason: status === 'live' ? this.hiddenReason(info) : null,
      createdBy: s.createdBy,
      createdAt: this.core.iso(s.createdAt),
      removedBy: s.removedBy,
      removedReason: s.removedReason,
      version: s.version,
      can: {
        remove:
          (status === 'live' || status === 'scheduled') &&
          this.core.can(account.role, 'featured.edit'),
      },
    };
  }

  async listFeatured(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'featured.view');
    if ('error' in auth) return auth.error;
    const status = query.get('status');
    const placement = query.get('placement');
    const info = await this.products();
    const order = { live: 0, scheduled: 1, ended: 2, removed: 3 };
    const rows = (await this.slotsNow())
      .filter((s) => !status || this.slotStatus(s) === status)
      .filter((s) => !placement || (s.placement ?? 'home_row') === placement)
      .sort(
        (a, b) =>
          order[this.slotStatus(a)] - order[this.slotStatus(b)] ||
          a.position - b.position ||
          a.startsAt - b.startsAt,
      );
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok({
      ...page,
      data: page.data.map((s) => this.slotView(s, info.get(s.productId), auth.account)),
      positions: FEATURED_POSITIONS,
      feedPositions: [...FEED_FEATURED_POSITIONS],
      maxDays: FEATURED_MAX_DAYS,
    });
  }

  async createFeatured(authorization: string | undefined, body: Record<string, unknown>) {
    const auth = this.core.guard(authorization, 'featured.edit');
    if ('error' in auth) return auth.error;
    const position = body.position;
    const placement = body.placement === 'feed' ? 'feed' : 'home_row';
    if (
      body.placement !== undefined &&
      body.placement !== 'feed' &&
      body.placement !== 'home_row'
    ) {
      return err(400, 'VALIDATION_ERROR', 'Choose Home or the For You feed.');
    }
    if (placement === 'feed') {
      if (!(FEED_FEATURED_POSITIONS as readonly unknown[]).includes(position)) {
        return err(
          400,
          'VALIDATION_ERROR',
          `Choose one of the feed positions: ${FEED_FEATURED_POSITIONS.join(', ')}.`,
        );
      }
    } else if (
      typeof position !== 'number' ||
      !Number.isInteger(position) ||
      position < 1 ||
      position > FEATURED_POSITIONS
    ) {
      return err(400, 'VALIDATION_ERROR', `Choose a position from 1 to ${FEATURED_POSITIONS}.`);
    }
    const startsAt = typeof body.startsAt === 'string' ? Date.parse(body.startsAt) : NaN;
    const endsAt = typeof body.endsAt === 'string' ? Date.parse(body.endsAt) : NaN;
    if (Number.isNaN(startsAt) || Number.isNaN(endsAt)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a start and an end.');
    }
    const now = this.clock();
    if (startsAt < now - 5 * 60_000) {
      return err(400, 'VALIDATION_ERROR', 'The start can’t be in the past.');
    }
    if (endsAt <= startsAt) return err(400, 'VALIDATION_ERROR', 'The end must be after the start.');
    if (endsAt - startsAt > FEATURED_MAX_DAYS * DAY) {
      return err(
        400,
        'VALIDATION_ERROR',
        `A product can be featured for at most ${FEATURED_MAX_DAYS} days at a time.`,
      );
    }
    const collectionId = typeof body.collectionId === 'string' ? body.collectionId : '';
    const itemKind = collectionId ? 'collection' : 'product';
    if (itemKind === 'collection' && placement !== 'feed') {
      return err(400, 'VALIDATION_ERROR', 'Collections can only be featured in the feed.');
    }
    const productId =
      itemKind === 'collection'
        ? collectionId
        : typeof body.productId === 'string'
          ? body.productId
          : '';
    const info = await this.products();
    const product = info.get(productId);
    if (itemKind === 'collection') {
      const c = (await this.discovery?.collections())?.find((x) => x.id === collectionId);
      const status = c ? this.discovery!.collectionStatus(c) : null;
      if (!c || (status !== 'live' && status !== 'scheduled')) {
        return err(400, 'VALIDATION_ERROR', 'Only a live or scheduled collection can be featured.');
      }
    } else if (!product || product.collection || this.hiddenReason(product)) {
      return err(
        400,
        'VALIDATION_ERROR',
        'Only a public, live product from an active seller can be featured.',
      );
    }
    const reason = this.core.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const slots = await this.slotsNow();
    const overlaps = (s: SlotRecord) =>
      !s.removedAt && s.endsAt > now && s.startsAt < endsAt && startsAt < s.endsAt;
    const samePlacement = (s: SlotRecord) => (s.placement ?? 'home_row') === placement;
    const taken = slots.find((s) => samePlacement(s) && s.position === position && overlaps(s));
    if (taken) {
      return err(
        409,
        'INVALID_STATE',
        `Position ${position} is already taken until ${lagosDate(taken.endsAt)}. Pick another position or other dates.`,
      );
    }
    if (slots.some((s) => samePlacement(s) && s.productId === productId && overlaps(s))) {
      return err(409, 'INVALID_STATE', 'This item is already featured here at those dates.');
    }
    const slot: SlotRecord = {
      id: this.core.id('fsl'),
      placement,
      itemKind,
      position: position as number,
      productId,
      startsAt,
      endsAt,
      createdBy: this.core.actor(auth.account),
      createdAt: now,
      removedBy: null,
      removedReason: null,
      removedAt: null,
      version: 1,
    };
    slots.push(slot);
    this.core.audit(
      auth.account,
      'featured.create',
      {
        type: 'featured_slot',
        id: slot.id,
        label: `${product?.title ?? productId} · ${placement === 'feed' ? 'feed' : 'Home'} position ${position}`,
      },
      null,
      {
        placement,
        position,
        itemId: productId,
        startsAt: this.core.iso(startsAt),
        endsAt: this.core.iso(endsAt),
      },
      reason.reason,
    );
    return ok(this.slotView(slot, info.get(productId), auth.account), 201);
  }

  async removeFeatured(
    authorization: string | undefined,
    id: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'featured.edit');
    if ('error' in auth) return auth.error;
    const slot = (await this.slotsNow()).find((s) => s.id === id);
    if (!slot) return err(404, 'NOT_FOUND', 'We couldn’t find that featured slot.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body?.expectedVersion, slot.version);
    if (stale) return stale;
    const status = this.slotStatus(slot);
    if (status !== 'live' && status !== 'scheduled') {
      return err(409, 'INVALID_STATE', 'This slot has already ended or been removed.');
    }
    slot.removedAt = this.clock();
    slot.removedBy = this.core.actor(auth.account);
    slot.removedReason = reason.reason;
    slot.version += 1;
    const info = await this.products();
    this.core.audit(
      auth.account,
      'featured.remove',
      { type: 'featured_slot', id, label: info.get(slot.productId)?.title ?? slot.productId },
      { status },
      { status: 'removed' },
      reason.reason,
    );
    return ok(this.slotView(slot, info.get(slot.productId), auth.account));
  }

  /** For the search mock: the product ids on Home's Featured section now, by position. */
  async homeFeaturedIds() {
    const info = await this.products();
    return (await this.slotsNow())
      .filter(
        (s) =>
          (s.placement ?? 'home_row') === 'home_row' &&
          this.slotStatus(s) === 'live' &&
          !this.hiddenReason(info.get(s.productId)),
      )
      .sort((a, b) => a.position - b.position)
      .map((s) => s.productId);
  }

  /** R10: live feed slots (the discovery mock checks the items again when it merges them). */
  async feedSlots() {
    return (await this.slotsNow())
      .filter((s) => s.placement === 'feed' && this.slotStatus(s) === 'live')
      .sort((a, b) => a.position - b.position)
      .map((s) => ({ position: s.position, kind: s.itemKind ?? 'product', id: s.productId }));
  }

  // ── Platform metrics ──────────────────────────────────────────────────────

  private range(query: Map<string, string>): { from: number; to: number; label: string } | null {
    const now = this.core.now();
    const today = lagosDayStart(now);
    const r = query.get('range');
    if (r === 'today') return { from: today, to: today + DAY, label: 'Today' };
    if (r === '7d') return { from: today - 6 * DAY, to: today + DAY, label: 'Last 7 days' };
    if (r === '30d') return { from: today - 29 * DAY, to: today + DAY, label: 'Last 30 days' };
    if (r === 'custom') {
      const f = query.get('from') ?? '';
      const t = query.get('to') ?? '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
      const from = Date.parse(`${f}T00:00:00+01:00`);
      const to = Date.parse(`${t}T00:00:00+01:00`) + DAY;
      if (Number.isNaN(from) || Number.isNaN(to) || to <= from || to - from > 366 * DAY)
        return null;
      return { from, to, label: `${f} to ${t}` };
    }
    return null;
  }

  async metrics(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<MockResult<PlatformMetrics>> {
    const auth = this.core.guard(authorization, 'metrics.view');
    if ('error' in auth) return auth.error;
    const range = this.range(query);
    if (!range) {
      return err(
        400,
        'VALIDATION_ERROR',
        'Choose today, 7d, 30d, or custom with from and to (at most 366 days).',
      );
    }
    const length = range.to - range.from;
    const prev = { from: range.from - length, to: range.from };
    const postings = this.earnings ? (await this.earnings.ledger()).postings : [];
    const sumIn = (
      w: { from: number; to: number },
      kinds: LedgerPostingKind[],
      pick: (l: LedgerPostingRecord['lines'][number]) => number,
    ) =>
      postings
        .filter((p) => p.at >= w.from && p.at < w.to && kinds.includes(p.kind))
        .reduce((t, p) => t + p.lines.reduce((s, l) => s + pick(l), 0), 0);
    const countIn = (w: { from: number; to: number }, kinds: LedgerPostingKind[]) =>
      postings.filter((p) => p.at >= w.from && p.at < w.to && kinds.includes(p.kind)).length;
    const clearingIn = (l: LedgerPostingRecord['lines'][number]) =>
      l.account === 'payments_clearing' ? l.debit : 0;
    const clearingOut = (l: LedgerPostingRecord['lines'][number]) =>
      l.account === 'payments_clearing' ? l.credit : 0;
    const revenue = (l: LedgerPostingRecord['lines'][number]) =>
      l.account === 'platform_revenue' ? l.credit - l.debit : 0;

    const figures = (w: { from: number; to: number }) => ({
      gmv: sumIn(w, ['sale'], clearingIn),
      revenue: sumIn(w, ['sale', 'refund', 'reversal'], revenue),
      refundsAmount: sumIn(w, ['refund', 'reversal'], clearingOut),
      payoutsPaid: sumIn(w, ['payout_paid'], clearingOut),
      orders: countIn(w, ['sale']),
      refunds: countIn(w, ['refund', 'reversal']),
    });
    const cur = figures(range);
    const before = figures(prev);

    const users = await this.core.options.auth.allUsers();
    const people = [
      ...users.map((u) => ({
        at: Date.parse(u.createdAt),
        seller: u.roles.includes('seller'),
      })),
      ...directoryUsers(this.core.now()).map((u) => ({
        at: Date.parse(u.joinedAt),
        seller: !!u.store,
      })),
    ];
    const joined = (w: { from: number; to: number }, seller: boolean) =>
      people.filter((p) => p.at >= w.from && p.at < w.to && p.seller === seller).length;

    const listed = (await this.core.options.products?.listedRecords()) ?? [];
    const stores = (await this.core.options.stores?.allStoreRecords()) ?? [];
    const ownerOf = new Map(stores.map((s) => [s.slug, s.ownerId]));
    const sellersLive = new Set(
      listed.map((p) => ownerOf.get(p.storeSlug)).filter((x): x is string => !!x),
    ).size;
    const payouts = this.earnings ? await this.earnings.payoutCounts() : null;
    const cases = (await this.core.options.disputes?.adminCases()) ?? [];
    const openDisputes = cases.filter((c) => c.view.open).length;
    const escalated = cases.filter((c) => c.record.status === 'escalated').length;

    const change = (a: number, b: number, upIsGood: boolean | null): PlatformMetric['change'] => {
      if (a === b) return { direction: 'flat', label: 'No change', good: null };
      if (b === 0) return { direction: 'up', label: 'New', good: upIsGood };
      const pct = ((a - b) / Math.abs(b)) * 100;
      const label = `${pct > 0 ? '+' : '−'}${Math.abs(pct) >= 10 ? Math.round(Math.abs(pct)) : Math.abs(pct).toFixed(1)}%`;
      const up = a > b;
      return {
        direction: up ? 'up' : 'down',
        label,
        good: upIsGood === null ? null : up === upIsGood,
      };
    };
    const m = (
      key: string,
      label: string,
      a: number,
      b: number,
      upIsGood: boolean | null,
      help: string,
    ): PlatformMetric => ({
      key,
      label,
      kind: 'money',
      value: money(a),
      display: naira(a),
      previousDisplay: naira(b),
      change: change(a, b, upIsGood),
      help,
      target: null,
    });
    const c = (
      key: string,
      label: string,
      a: number,
      b: number | null,
      upIsGood: boolean | null,
      help: string,
      target: PlatformMetric['target'] = null,
    ): PlatformMetric => ({
      key,
      label,
      kind: 'count',
      value: a,
      display: a.toLocaleString('en-NG'),
      previousDisplay: b === null ? null : b.toLocaleString('en-NG'),
      change: b === null ? null : change(a, b, upIsGood),
      help,
      target,
    });
    const rate = (refunds: number, orders: number) => (orders ? (refunds / orders) * 100 : 0);
    const rateNow = rate(cur.refunds, cur.orders);
    const ratePrev = rate(before.refunds, before.orders);
    const now = this.core.now();
    return ok({
      range: { from: lagosDate(range.from), to: lagosDate(range.to - 1), label: range.label },
      groups: [
        {
          key: 'money',
          title: 'Money (from the ledger)',
          metrics: [
            m('gmv', 'Sales (GMV)', cur.gmv, before.gmv, true, 'What buyers paid, before refunds.'),
            m(
              'platform_revenue',
              'Platform revenue',
              cur.revenue,
              before.revenue,
              true,
              'Nexa’s fees, less fees returned with refunds.',
            ),
            m(
              'refunds_amount',
              'Refunded',
              cur.refundsAmount,
              before.refundsAmount,
              false,
              'Refunds and lost chargebacks.',
            ),
            m(
              'payouts_paid',
              'Paid to sellers',
              cur.payoutsPaid,
              before.payoutsPaid,
              null,
              'Payouts the banks confirmed.',
            ),
          ],
        },
        {
          key: 'orders',
          title: 'Orders and disputes',
          metrics: [
            c('orders', 'Orders', cur.orders, before.orders, true, 'Paid orders (one per sale).'),
            c(
              'refunds',
              'Refunds',
              cur.refunds,
              before.refunds,
              false,
              'Refunds and lost chargebacks.',
            ),
            {
              key: 'refund_rate',
              label: 'Refund rate',
              kind: 'rate',
              value: null,
              display: `${rateNow.toFixed(1)}%`,
              previousDisplay: `${ratePrev.toFixed(1)}%`,
              change:
                rateNow.toFixed(1) === ratePrev.toFixed(1)
                  ? { direction: 'flat', label: 'No change', good: null }
                  : {
                      direction: rateNow > ratePrev ? 'up' : 'down',
                      label: `${rateNow > ratePrev ? '+' : '−'}${Math.abs(rateNow - ratePrev).toFixed(1)} pts`,
                      good: rateNow < ratePrev,
                    },
              help: 'Refunds as a share of orders in the period.',
              target: null,
            },
            c(
              'disputes_open',
              'Open disputes',
              openDisputes,
              null,
              null,
              'Right now, whatever the dates.',
            ),
            c(
              'disputes_escalated',
              'Waiting for Nexa',
              escalated,
              null,
              null,
              'Escalated requests to decide in Disputes, right now.',
            ),
          ],
        },
        {
          key: 'payouts',
          title: 'Payouts now',
          metrics: [
            c('payouts_scheduled', 'Scheduled', payouts?.scheduled ?? 0, null, null, 'Right now.'),
            c(
              'payouts_failing',
              'Failed or retrying',
              (payouts?.failed ?? 0) + (payouts?.retrying ?? 0),
              null,
              null,
              'Right now. See Payouts → Needs attention.',
            ),
            c('payouts_frozen', 'Frozen', payouts?.frozen ?? 0, null, null, 'Right now.'),
          ],
        },
        {
          key: 'people',
          title: 'Buyers and sellers',
          metrics: [
            c(
              'new_buyers',
              'New buyers',
              joined(range, false),
              joined(prev, false),
              true,
              'Accounts that joined and don’t sell.',
            ),
            c(
              'new_sellers',
              'New sellers',
              joined(range, true),
              joined(prev, true),
              true,
              'Accounts that joined and opened a store.',
            ),
            c(
              'sellers_with_live_product',
              'Sellers with a live product',
              sellersLive,
              null,
              null,
              'Right now. Launch checklist #11 asks for 1,000.',
              { value: 1000, label: 'Launch target: 1,000', reached: sellersLive >= 1000 },
            ),
          ],
        },
      ],
      asOf: this.core.iso(now),
    });
  }

  // ── Admin accounts ────────────────────────────────────────────────────────

  private activeSuperAdmins() {
    return this.core.accountsList().filter((a) => a.role === 'super_admin' && a.status === 'active')
      .length;
  }

  private accountView(a: AccountRecord, me: Account): AdminAccount {
    const isYou = a.id === me.id;
    const lastSuper =
      a.role === 'super_admin' && a.status === 'active' && this.activeSuperAdmins() <= 1;
    return {
      id: a.id,
      name: a.name,
      email: a.email,
      role: a.role,
      status: a.status,
      twoStep: a.twoStep,
      lastSignInAt: a.lastSignInAt ? this.core.iso(a.lastSignInAt) : null,
      createdAt: this.core.iso(a.createdAt),
      isYou,
      version: a.version,
      can: {
        changeRole: !isYou && a.status === 'active',
        disable: !isYou && a.status === 'active' && !lastSuper,
        enable: !isYou && a.status === 'disabled',
        resetTwoStep: !isYou && a.status === 'active',
      },
    };
  }

  async listAdminAccounts(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'admin_users.manage');
    if ('error' in auth) return auth.error;
    const rows = [...this.core.accountsList()].sort((a, b) => a.name.localeCompare(b.name));
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok({ ...page, data: page.data.map((a) => this.accountView(a, auth.account)) });
  }

  async createAdminAccount(authorization: string | undefined, body: Record<string, unknown>) {
    const auth = this.core.guard(authorization, 'admin_users.manage');
    if ('error' in auth) return auth.error;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = body.role as AdminRole;
    if (name.length < 2 || name.length > 80) {
      return err(400, 'VALIDATION_ERROR', 'Write their name (2–80 characters).');
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return err(400, 'VALIDATION_ERROR', 'Write a valid email address.');
    }
    if (!ROLES.includes(role)) return err(400, 'VALIDATION_ERROR', 'Choose a role.');
    const reason = this.core.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    if (this.core.accountsList().some((a) => a.email === email)) {
      return err(409, 'INVALID_STATE', 'There is already an admin with this email.');
    }
    const record: AccountRecord = {
      id: this.core.id('adm'),
      name,
      email,
      role,
      status: 'active',
      twoStep: 'reset_pending',
      lastSignInAt: null,
      createdAt: this.core.now(),
      version: 1,
    };
    this.core.accountsList().push(record);
    this.core.audit(
      auth.account,
      'admin_users.create',
      { type: 'admin_user', id: record.id, label: name },
      null,
      { role, email },
      reason.reason,
    );
    return ok(this.accountView(record, auth.account), 201);
  }

  private async changeAccount(
    authorization: string | undefined,
    id: string,
    body: { reason?: unknown; expectedVersion?: unknown },
    apply: (
      a: AccountRecord,
    ) =>
      | { error: MockResult<never> }
      | { action: string; before: object; after: object; endSessions: boolean },
  ) {
    const auth = this.core.guard(authorization, 'admin_users.manage');
    if ('error' in auth) return auth.error;
    const a = this.core.accountsList().find((x) => x.id === id);
    if (!a) return err(404, 'NOT_FOUND', 'We couldn’t find that admin.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body?.expectedVersion, a.version);
    if (stale) return stale;
    if (a.id === auth.account.id) {
      return err(
        403,
        'SELF_CHANGE_NOT_ALLOWED',
        'You can’t change your own admin access. Ask another super-admin.',
      );
    }
    const result = apply(a);
    if ('error' in result) return result.error;
    a.version += 1;
    if (result.endSessions) this.core.endSessionsOf(a.id);
    this.core.audit(
      auth.account,
      result.action,
      { type: 'admin_user', id: a.id, label: a.name },
      result.before as Record<string, unknown>,
      result.after as Record<string, unknown>,
      reason.reason,
    );
    return ok(this.accountView(a, auth.account));
  }

  async changeAdminRole(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ) {
    const role = body.role as AdminRole;
    if (!ROLES.includes(role)) return err(400, 'VALIDATION_ERROR', 'Choose a role.');
    return this.changeAccount(authorization, id, body, (a) => {
      if (a.status !== 'active') {
        return { error: err(409, 'INVALID_STATE', 'Enable this admin first.') };
      }
      if (a.role === role)
        return { error: err(409, 'INVALID_STATE', 'They already have this role.') };
      if (a.role === 'super_admin' && this.activeSuperAdmins() <= 1) {
        return { error: err(409, 'INVALID_STATE', 'Nexa needs at least one active super-admin.') };
      }
      const before = { role: a.role };
      a.role = role;
      return { action: 'admin_users.role', before, after: { role }, endSessions: true };
    });
  }

  async adminAccountAction(
    authorization: string | undefined,
    id: string,
    action: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    if (!['disable', 'enable', 'reset-two-step'].includes(action)) {
      return err(404, 'NOT_FOUND', 'Unknown action.');
    }
    return this.changeAccount(authorization, id, body, (a) => {
      if (action === 'disable') {
        if (a.status !== 'active') return { error: err(409, 'INVALID_STATE', 'Already disabled.') };
        if (a.role === 'super_admin' && this.activeSuperAdmins() <= 1) {
          return {
            error: err(409, 'INVALID_STATE', 'Nexa needs at least one active super-admin.'),
          };
        }
        a.status = 'disabled';
        return {
          action: 'admin_users.disable',
          before: { status: 'active' },
          after: { status: 'disabled' },
          endSessions: true,
        };
      }
      if (action === 'enable') {
        if (a.status !== 'disabled') return { error: err(409, 'INVALID_STATE', 'Already active.') };
        a.status = 'active';
        return {
          action: 'admin_users.enable',
          before: { status: 'disabled' },
          after: { status: 'active' },
          endSessions: false,
        };
      }
      if (a.status !== 'active') {
        return { error: err(409, 'INVALID_STATE', 'Enable this admin first.') };
      }
      const before = { twoStep: a.twoStep };
      a.twoStep = 'reset_pending';
      return {
        action: 'admin_users.reset_two_step',
        before,
        after: { twoStep: 'reset_pending' },
        endSessions: true,
      };
    });
  }
}
