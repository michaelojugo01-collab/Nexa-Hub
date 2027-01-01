import {
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_FILES,
  DECLINE_REASON_MIN,
  DISPUTE_NOTE_MAX,
  isAllowedImageType,
  REFUND_DETAILS_MAX,
  type Dispute,
  type DisputeKind,
  type DisputeStatus,
  type Evidence,
  type EvidencePage,
  type Order,
  type RefundEligibility,
  type RefundReason,
  type TimelineActor,
  type TimelineEvent,
  type TimelineEventType,
  type UploadTicket,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockEarningsServer } from '../earnings/server';
import { disputeFixtures, refundOrderFixtures } from '../fixtures/refunds';
import type { MockLibraryServer } from '../library/server';
import { mockLog as logger } from '../log';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';
import { MOCK_UPLOAD_ORIGIN, type MockStoreServer } from '../stores/server';

/**
 * Fake refunds and disputes backend (F8). A PRETEND SERVER: the real one refunds through the
 * payment provider and reverses the ledger. Here, as there, the server decides everything:
 * eligibility, the amount (always the full price), outcomes and the effect on earnings.
 *
 * A completed refund does four things together, once: the order becomes `refunded` (with
 * timeline events), the buyer's entitlement is revoked, the seller gets one negative earnings
 * entry, and a notification is recorded for both (the F9 hook).
 *
 * The rules below are defaults, NOT FINAL (docs/decisions.md).
 */

/** Decision #5 (default): digital refunds within 7 days of payment. */
export const REFUND_WINDOW_DAYS = 7;
/** Proposed (F8): "substantially used" = more than 30% read/watched/listened. */
export const SUBSTANTIAL_USE_SHARE = 0.3;
/** Proposed (F8): the seller has 48 hours to answer, then it goes to Nexa. */
export const SELLER_RESPONSE_HOURS = 48;
/** Proposed (F8): after a decline the buyer has 7 days to ask Nexa. */
export const ESCALATION_WINDOW_DAYS = 7;
/** Proposed (F8): a failed provider refund is retried after an hour. */
export const REFUND_RETRY_MINUTES = 60;

/** R9: the reasons a service order takes (in the order to show them). */
const SERVICE_REASONS: RefundReason[] = [
  'not_as_described',
  'poor_quality',
  'not_delivered',
  'other',
];

/**
 * R9: what the services mock does when a case on a service order changes. The money of a
 * service sits in escrow, so a case pauses its timer, and the outcome refunds or releases it.
 */
export type ServiceCases = {
  /** May the buyer report a problem now? Null = yes. `deadline`: until when. */
  check(orderId: string): Promise<{
    deadline: string | null;
    no: { code: string; message: string; disputeId: string | null } | null;
  }>;
  opened(orderId: string, disputeId: string, kind: DisputeKind): Promise<void>;
  /** The request ended with no refund: the money goes to the seller. */
  released(orderId: string, how: 'nexa' | 'not_escalated'): Promise<void>;
  /** The buyer withdrew it, or the seller won the bank dispute: carry on where it was. */
  resumed(orderId: string, why: 'withdrawn' | 'chargeback_won'): Promise<void>;
  refunded(orderId: string, entry: 'refund' | 'reversal'): Promise<void>;
};

/**
 * R15: what the events mock does when a case on a ticket order changes. Before the event its own
 * policy decides; from the start until 48 hours after the end, a problem is reported here (E4).
 */
export type TicketCases = {
  /** Who the buyer paid. Nexa's own events go straight to Nexa. */
  facts(orderId: string): Promise<{ sellerId: string; nexa: boolean } | null>;
  check(orderId: string): Promise<{
    deadline: string;
    no: { code: string; message: string } | null;
  } | null>;
  opened(orderId: string, disputeId: string, kind: DisputeKind): Promise<void>;
  /** No refund: withdrawn, decided for the organiser, not escalated, or the bank agreed. */
  closed(orderId: string): Promise<void>;
  /** Stops the tickets and gives the money back, once. */
  refunded(orderId: string, entry: 'refund' | 'reversal', decidedByNexa: boolean): Promise<void>;
};

/**
 * SERVER ONLY. Buyers over the refund abuse limit. The real server works this out from each
 * buyer's refund rate; the threshold is never sent to the app, not even in messages.
 */
const OVER_ABUSE_LIMIT = new Set(['usr_ngozi']);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const REASONS: RefundReason[] = [
  'cant_open',
  'not_as_described',
  'no_access',
  'charged_twice',
  'other',
];
const TICKET_REASONS: RefundReason[] = [
  'event_didnt_happen',
  'wrong_venue',
  'refused_at_door',
  'not_as_described',
  'other',
];
const reasonsFor = (type: string) =>
  type === 'service' ? SERVICE_REASONS : type === 'ticket' ? TICKET_REASONS : REASONS;
/** Reasons the "used" rule doesn't apply to (you can't use what you never got). */
const USE_EXEMPT: RefundReason[] = ['no_access', 'charged_twice'];
export const FINAL_DISPUTE_STATUSES: DisputeStatus[] = [
  'refunded',
  'decided_no_refund',
  'closed',
  'cancelled',
];
export const DISPUTE_GROUPS: Record<'open' | 'escalated' | 'closed', DisputeStatus[]> = {
  open: [
    'requested',
    'seller_approved',
    'seller_declined',
    'decided_refund',
    'refunding',
    'refund_failed',
  ],
  escalated: ['escalated', 'chargeback_open'],
  closed: FINAL_DISPUTE_STATUSES,
};

type EventRecord = {
  id: string;
  at: number;
  actor: TimelineActor;
  type: TimelineEventType;
  note: string | null;
  evidenceIds: string[];
};

type EvidenceRecord = {
  id: string;
  ownerId: string;
  contentType: string;
  sizeBytes: number;
  /** Where the mock storage "received" it (the local file in the app), or null. */
  uri: string | null;
  disputeId: string | null;
  actor: TimelineActor | null;
  addedAt: number | null;
};

type RefundRecord = {
  status: 'processing' | 'succeeded' | 'failed';
  attempts: number;
  failureMessage: string | null;
  completedAt: number | null;
  retryAt: number | null;
};

type DisputeRecord = {
  id: string;
  orderId: string;
  buyerId: string;
  sellerId: string;
  buyerFirstName: string | null;
  kind: DisputeKind;
  status: DisputeStatus;
  reason: RefundReason | null;
  details: string | null;
  createdAt: number;
  respondBy: number | null;
  escalateUntil: number | null;
  closedAt: number | null;
  declineReason: string | null;
  decisionNote: string | null;
  refund: RefundRecord | null;
  /** Chargebacks: whether the sale was held (false if it was already paid out). */
  held: boolean;
  events: EventRecord[];
};

export type DisputeNotification = {
  userId: string;
  disputeId: string;
  type:
    | 'refund_requested'
    | 'seller_declined'
    | 'escalated'
    | 'refunded'
    | 'refund_failed'
    | 'decided_no_refund'
    | 'chargeback_opened'
    | 'chargeback_closed'
    | 'closed';
  at: string;
};

type Db = {
  disputes: Record<string, DisputeRecord>;
  evidence: Record<string, EvidenceRecord>;
  /** `${userId}:${key}` → dispute id */
  keys: Record<string, string>;
  notifications: DisputeNotification[];
  /** Dev: the next provider refund fails. */
  refundFailsNext: boolean;
  seq: number;
};

export type MockDisputeServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  orders: MockOrderServer;
  library: MockLibraryServer;
  /** Also the clock: Dev "Advance time" (F7) moves deadlines and windows too. */
  earnings: MockEarningsServer;
  persistence: MockPersistence;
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
/** "12 Nov" in Lagos time (UTC+1). */
const dayMonth = (ms: number) => {
  const d = new Date(ms + HOUR);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
const clock = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export class MockDisputeServer {
  private db: Db;
  private loaded: Promise<void> | null = null;

  constructor(private readonly options: MockDisputeServerOptions) {
    this.db = this.fresh();
    options.auth.onReset(() => this.reset());
    options.orders.setCaseProvider((orderId) => this.caseForOrder(orderId));
  }

  private serviceCases: ServiceCases | null = null;

  /** R9: the services mock follows its orders' cases (escrow, timers, stages). */
  setServiceCases(cases: ServiceCases) {
    this.serviceCases = cases;
  }

  private ticketCases: TicketCases | null = null;
  setTicketCases(cases: TicketCases) {
    this.ticketCases = cases;
  }
  private async isTicket(orderId: string) {
    return (await this.options.orders.refundFacts(orderId))?.type === 'ticket';
  }
  /** R15: the event was cancelled and everyone refunded, so this request has its answer. */
  async settledByCancel(id: string) {
    await this.ensureLoaded();
    const d = this.db.disputes[id];
    if (!d || FINAL_DISPUTE_STATUSES.includes(d.status)) return;
    d.status = 'refunded';
    d.closedAt = this.now();
    d.respondBy = null;
    d.escalateUntil = null;
    d.refund = {
      status: 'succeeded',
      attempts: 1,
      failureMessage: null,
      completedAt: this.now(),
      retryAt: null,
    };
    this.event(d, 'system', 'refunded', 'The event was cancelled, so every guest was refunded.');
    await this.persist();
  }

  private async isService(orderId: string) {
    return (await this.options.orders.refundFacts(orderId))?.type === 'service';
  }

  private now() {
    return this.options.earnings.now();
  }

  // ── Fixtures and storage ──────────────────────────────────────────────────

  private fresh(): Db {
    const now = this.now();
    const disputes: Record<string, DisputeRecord> = {};
    for (const f of disputeFixtures) {
      const order = refundOrderFixtures.find((o) => o.orderId === f.orderId)!;
      const createdAt = now - f.createdAgoMs;
      const declined = f.events.find((e) => e.type === 'seller_declined');
      disputes[f.id] = {
        id: f.id,
        orderId: f.orderId,
        buyerId: order.userId,
        sellerId: order.sellerId,
        buyerFirstName: order.buyerFirstName,
        kind: f.kind,
        status: f.status,
        reason: f.reason,
        details: f.details,
        createdAt,
        respondBy: f.kind === 'request' ? createdAt + SELLER_RESPONSE_HOURS * HOUR : null,
        escalateUntil: declined ? now - declined.agoMs + ESCALATION_WINDOW_DAYS * DAY : null,
        closedAt: f.closedAgoMs ? now - f.closedAgoMs : null,
        declineReason: f.declineReason ?? null,
        decisionNote: null,
        refund:
          f.status === 'refunded'
            ? {
                status: 'succeeded',
                attempts: 1,
                failureMessage: null,
                completedAt: now - (f.closedAgoMs ?? 0),
                retryAt: null,
              }
            : null,
        held: f.kind === 'chargeback',
        events: f.events.map((e, i) => ({
          id: `ev_${f.id}_${i + 1}`,
          at: now - e.agoMs,
          actor: e.actor,
          type: e.type,
          note: e.note ?? null,
          evidenceIds: [],
        })),
      };
    }
    return {
      disputes,
      evidence: {},
      keys: {},
      notifications: [],
      refundFailsNext: false,
      seq: 1,
    };
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...this.fresh(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = this.fresh();
      })
      // Always, even when saved state couldn't be read (e.g. web): orders match their cases.
      .then(() => this.syncFixtureOrders())
      .catch(() => logger.warn('Mock disputes could not sync fixture orders'));
    return this.loaded;
  }

  /** The fixture cases already put their orders in the right Part 5 state. */
  private async syncFixtureOrders() {
    for (const d of Object.values(this.db.disputes)) {
      if (d.status === 'escalated' || d.status === 'chargeback_open') {
        await this.options.orders.setDisputeState(d.orderId, 'disputed');
      } else if (d.status === 'refunded') {
        await this.options.orders.setDisputeState(d.orderId, 'refunded');
      }
    }
  }

  private async persist() {
    await Promise.all(this.pending.splice(0)).catch(() => logger.warn('A notification failed'));
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock disputes could not be saved'));
  }

  async reset() {
    this.db = this.fresh();
    this.loaded = null;
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  private iso(ms: number) {
    return new Date(ms).toISOString();
  }

  // ── Timeline ──────────────────────────────────────────────────────────────

  private event(
    d: DisputeRecord,
    actor: TimelineActor,
    type: TimelineEventType,
    note: string | null = null,
    evidenceIds: string[] = [],
  ) {
    d.events.push({ id: this.id('ev'), at: this.now(), actor, type, note, evidenceIds });
  }

  private notify(userId: string, disputeId: string, type: DisputeNotification['type']) {
    const n = { userId, disputeId, type, at: this.iso(this.now()) };
    this.db.notifications.push(n);
    for (const listener of this.listeners) this.pending.push(Promise.resolve(listener(n)));
  }

  private listeners: ((n: DisputeNotification) => Promise<void> | void)[] = [];
  /** Notification deliveries still running; awaited before every save. */
  private pending: Promise<void>[] = [];

  /** F9 hook: the notification worker subscribes here. */
  onNotify(listener: (n: DisputeNotification) => Promise<void> | void) {
    this.listeners.push(listener);
  }

  // ── The clock: deadlines, auto-escalation, refund retries ─────────────────

  private async advance() {
    await this.ensureLoaded();
    const now = this.now();
    let changed = false;
    for (const d of Object.values(this.db.disputes)) {
      if (d.status === 'requested' && d.respondBy !== null && now > d.respondBy) {
        d.status = 'escalated';
        this.event(
          d,
          'system',
          'auto_escalated',
          `The seller didn’t answer within ${SELLER_RESPONSE_HOURS} hours, so Nexa will decide.`,
        );
        await this.options.orders.setDisputeState(d.orderId, 'disputed');
        this.notify(d.buyerId, d.id, 'escalated');
        this.notify(d.sellerId, d.id, 'escalated');
        changed = true;
      } else if (
        d.status === 'seller_declined' &&
        d.escalateUntil !== null &&
        now > d.escalateUntil
      ) {
        d.status = 'closed';
        d.closedAt = now;
        this.event(d, 'system', 'closed', 'Not sent to Nexa within 7 days. No refund.');
        if (await this.isService(d.orderId)) {
          await this.serviceCases?.released(d.orderId, 'not_escalated');
        } else if (await this.isTicket(d.orderId)) await this.ticketCases?.closed(d.orderId);
        this.notify(d.buyerId, d.id, 'closed');
        changed = true;
      } else if (d.status === 'refund_failed' && d.refund?.retryAt && now >= d.refund.retryAt) {
        await this.attemptRefund(d, true);
        changed = true;
      }
    }
    if (changed) await this.persist();
  }

  /** R9: deadlines run when Earnings is read too (a case that ends releases escrow). */
  async tick() {
    await this.advance();
  }

  // ── Eligibility (the server's rules) ──────────────────────────────────────

  /** R1: a bundle counts as used when any of its items is substantially used. */
  private async usageOfAny(ids: string[]) {
    let first: Awaited<ReturnType<MockDisputeServer['usage']>> = null;
    for (const id of ids) {
      const u = await this.usage(id);
      if (u?.used) return u;
      first ??= u;
    }
    return first;
  }

  private async usage(entitlementId: string | null) {
    if (!entitlementId) return null;
    const u = await this.options.library.usageOf(entitlementId);
    if (!u) return null;
    const p = u.progress;
    let share = 0;
    let line: string;
    if (p?.page && p.pageCount) {
      share = p.page / p.pageCount;
      line = `Read ${p.page} of ${p.pageCount} pages`;
    } else if (p?.positionSec !== null && p?.positionSec !== undefined && p.durationSec) {
      share = p.positionSec / p.durationSec;
      line = `${u.kind === 'audio' ? 'Listened to' : 'Watched'} ${clock(p.positionSec)} of ${clock(p.durationSec)}`;
    } else if (u.kind === 'link') {
      share = u.opened ? 1 : 0;
      line = u.opened ? 'Link opened' : 'Link not opened';
    } else {
      line = u.opened ? 'Opened in the app' : 'Not opened';
    }
    const downloaded = u.downloadsUsed > 0;
    const summary = `${line} · ${
      downloaded
        ? `downloaded ${u.downloadsUsed === 1 ? 'once' : `${u.downloadsUsed} times`}`
        : 'not downloaded'
    }`;
    return { used: downloaded || share > SUBSTANTIAL_USE_SHARE, summary, line };
  }

  private latestFor(orderId: string) {
    return Object.values(this.db.disputes)
      .filter((d) => d.orderId === orderId)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
  }

  private async check(
    buyerId: string,
    facts: NonNullable<Awaited<ReturnType<MockOrderServer['refundFacts']>>>,
    reason: RefundReason | undefined,
  ): Promise<RefundEligibility> {
    const paidAt = facts.paidAt ? Date.parse(facts.paidAt) : null;
    const deadline = paidAt !== null ? paidAt + REFUND_WINDOW_DAYS * DAY : null;
    const base = {
      deadline: deadline !== null ? this.iso(deadline) : null,
      orderedAt: facts.paidAt ?? this.iso(this.now()),
      disputeId: null,
    };
    const no = (code: string, message: string, disputeId: string | null = null) => ({
      ...base,
      allowed: false,
      code,
      message,
      disputeId,
    });
    const existing = this.latestFor(facts.id);
    if (existing?.kind === 'chargeback') {
      return no(
        'ORDER_NOT_ELIGIBLE',
        'Your bank is already disputing this payment, so it can’t be refunded here too.',
      );
    }
    if (existing && existing.status !== 'cancelled' && facts.type !== 'service') {
      return no(
        'REFUND_ALREADY_REQUESTED',
        'You already asked for a refund on this order.',
        existing.id,
      );
    }
    if (facts.status === 'refunded') {
      return no('ORDER_NOT_ELIGIBLE', 'This order was already refunded.');
    }
    if (facts.type === 'tip') {
      // R1 (proposed, pending): tips aren't refundable by request; a duplicate charge goes to
      // support, who can refund it from the admin panel.
      return no(
        'ORDER_NOT_ELIGIBLE',
        'Tips can’t be refunded in the app. If you were charged twice, get help and our team will sort it out.',
      );
    }
    if (facts.type === 'campaign') {
      // R14: unused budget comes back when the campaign settles, not through a refund request.
      return no(
        'ORDER_NOT_ELIGIBLE',
        'Campaign budgets aren’t refunded here. What isn’t used comes back when the campaign ends.',
      );
    }
    if (facts.type === 'ticket') {
      // R15: the event's own refund policy decides until it starts; then a problem can be reported.
      const answer = await this.ticketCases?.check(facts.id);
      const ticket = {
        deadline: answer?.deadline ?? null,
        reasons: [...TICKET_REASONS],
        note: 'The organiser isn’t paid until this is settled.',
      };
      if (!answer || answer.no || OVER_ABUSE_LIMIT.has(buyerId))
        return {
          ...no(
            answer?.no?.code ?? (answer ? 'REFUND_NOT_ALLOWED' : 'ORDER_NOT_ELIGIBLE'),
            answer?.no?.message ??
              (answer
                ? 'We can’t take this request in the app. Get help and our team will look at it.'
                : 'Tickets follow the event’s refund policy. Open your ticket to see it.'),
          ),
          ...ticket,
        };
      return { ...base, ...ticket, allowed: true, code: null, message: null };
    }
    if (facts.type === 'service') {
      // R9-D8: only after delivery, until the automatic approval, once per delivery.
      const answer = await this.serviceCases?.check(facts.id);
      const service = {
        deadline: answer?.deadline ?? null,
        reasons: [...SERVICE_REASONS],
        note: 'The money stays held by Nexa until this is settled.',
      };
      if (!answer || answer.no) {
        return {
          ...no(
            answer?.no?.code ?? 'ORDER_NOT_ELIGIBLE',
            answer?.no?.message ?? 'You can’t report a problem on this order now.',
            answer?.no?.disputeId ?? null,
          ),
          ...service,
        };
      }
      if (OVER_ABUSE_LIMIT.has(buyerId)) {
        return {
          ...no(
            'REFUND_NOT_ALLOWED',
            'We can’t take this request in the app. Get help and our team will look at it.',
          ),
          ...service,
        };
      }
      return { ...base, ...service, allowed: true, code: null, message: null };
    }
    if (!['paid', 'fulfilled', 'completed'].includes(facts.status) || paidAt === null) {
      return no('ORDER_NOT_ELIGIBLE', 'This order isn’t paid, so there’s nothing to refund.');
    }
    if (OVER_ABUSE_LIMIT.has(buyerId)) {
      // Neutral on purpose: no numbers, no rates, no "too many".
      return no(
        'REFUND_NOT_ALLOWED',
        'We can’t take a refund request for this order in the app. Get help and our team will look at it.',
      );
    }
    if (this.now() > deadline!) {
      return no(
        'REFUND_WINDOW_CLOSED',
        `Refunds can be requested within ${REFUND_WINDOW_DAYS} days; this order was on ${dayMonth(paidAt)}.`,
      );
    }
    if (reason && !USE_EXEMPT.includes(reason)) {
      const u = await this.usageOfAny(facts.entitlementIds);
      if (u?.used) {
        return no(
          'CONTENT_SUBSTANTIALLY_USED',
          `Most of this was already used (${u.summary.toLowerCase()}), so it can’t be refunded. If something is wrong with the content, report it.`,
        );
      }
    }
    return { ...base, allowed: true, code: null, message: null };
  }

  /** GET /v1/orders/{id}/refund-eligibility (proposed) */
  async eligibility(
    authorization: string | undefined,
    orderId: string,
    reason: string | undefined,
  ): Promise<MockResult<RefundEligibility>> {
    await this.advance();
    const { user, facts, error } = await this.options.orders.ownOrder(authorization, orderId);
    if (error) return error;
    if (reason && !reasonsFor(facts.type).includes(reason as RefundReason)) {
      return err(400, 'VALIDATION_ERROR', 'Choose what went wrong.');
    }
    return ok(await this.check(user.id, facts, reason as RefundReason | undefined));
  }

  // ── Evidence ──────────────────────────────────────────────────────────────

  /** POST /v1/evidence/uploads (proposed) */
  async requestEvidenceUpload(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<UploadTicket>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    const contentType = typeof body.contentType === 'string' ? body.contentType : '';
    const sizeBytes = typeof body.sizeBytes === 'number' ? body.sizeBytes : NaN;
    if (!isAllowedImageType(contentType)) {
      return err(
        400,
        'EVIDENCE_TYPE_NOT_ALLOWED',
        'Add a photo or screenshot (JPEG, PNG or WebP).',
      );
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      return err(400, 'VALIDATION_ERROR', 'Send the file size.');
    }
    if (sizeBytes > EVIDENCE_MAX_BYTES) {
      return err(400, 'EVIDENCE_TOO_LARGE', 'Each photo can be up to 10 MB.');
    }
    const id = this.id('evd');
    this.db.evidence[id] = {
      id,
      ownerId: user.id,
      contentType,
      sizeBytes,
      uri: null,
      disputeId: null,
      actor: null,
      addedAt: null,
    };
    await this.persist();
    return ok(
      {
        uploadId: id,
        uploadUrl: `${MOCK_UPLOAD_ORIGIN}/evidence/${id}?signature=mock`,
        method: 'PUT' as const,
        headers: { 'Content-Type': contentType },
        expiresAt: this.iso(this.now() + 15 * 60_000),
        maxBytes: EVIDENCE_MAX_BYTES,
      },
      201,
    );
  }

  /** The mock storage received the PUT (the app's simulated upload calls this). */
  async receiveEvidence(id: string, uri: string) {
    await this.ensureLoaded();
    const e = this.db.evidence[id];
    if (!e) return false;
    e.uri = uri;
    await this.persist();
    return true;
  }

  /** Checks evidence ids before attaching: the caller's, uploaded, unused, within limits. */
  private claimable(
    userId: string,
    ids: unknown,
    d: DisputeRecord | null,
    actor: TimelineActor,
  ): MockResult<never> | string[] {
    if (ids === undefined) return [];
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string')) {
      return err(400, 'VALIDATION_ERROR', 'evidenceIds must be a list of upload ids.');
    }
    const unique = [...new Set(ids as string[])];
    const already = d
      ? Object.values(this.db.evidence).filter((e) => e.disputeId === d.id && e.actor === actor)
          .length
      : 0;
    if (already + unique.length > EVIDENCE_MAX_FILES) {
      return err(400, 'EVIDENCE_LIMIT_REACHED', `You can add up to ${EVIDENCE_MAX_FILES} photos.`);
    }
    for (const id of unique) {
      const e = this.db.evidence[id];
      if (!e || e.ownerId !== userId || e.disputeId) {
        return err(400, 'VALIDATION_ERROR', 'One of the photos can’t be used. Add it again.');
      }
      if (!e.uri) {
        return err(400, 'VALIDATION_ERROR', 'One of the photos didn’t finish uploading.');
      }
    }
    return unique;
  }

  private attach(d: DisputeRecord, ids: string[], actor: TimelineActor) {
    for (const id of ids) {
      const e = this.db.evidence[id]!;
      e.disputeId = d.id;
      e.actor = actor;
      e.addedAt = this.now();
    }
  }

  /**
   * R5 Part B: return photos reuse F8's evidence uploads. Claims finished, unused uploads of
   * this user for `holder` (a return id), all or nothing. Returns the ids or the error.
   */
  async claimEvidenceFor(
    userId: string,
    ids: unknown,
    holder: string,
    limits: { min: number; max: number },
  ): Promise<MockResult<never> | string[]> {
    await this.ensureLoaded();
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string')) {
      return err(400, 'VALIDATION_ERROR', 'photoUploadIds must be a list of upload ids.');
    }
    const unique = [...new Set(ids as string[])];
    if (unique.length < limits.min || unique.length > limits.max) {
      return err(
        400,
        'VALIDATION_ERROR',
        `Add ${limits.min === limits.max ? limits.min : `${limits.min} to ${limits.max}`} photos.`,
      );
    }
    for (const id of unique) {
      const e = this.db.evidence[id];
      if (!e || e.ownerId !== userId || e.disputeId) {
        return err(400, 'VALIDATION_ERROR', 'One of the photos can’t be used. Add it again.');
      }
      if (!e.uri) {
        return err(400, 'VALIDATION_ERROR', 'One of the photos didn’t finish uploading.');
      }
    }
    for (const id of unique) {
      const e = this.db.evidence[id]!;
      e.disputeId = holder;
      e.actor = 'buyer';
      e.addedAt = this.now();
    }
    await this.persist();
    return unique;
  }

  /** R5 Part B: the photos a return holds (signed, short-lived URLs). */
  async evidenceOf(ids: string[]): Promise<Evidence[]> {
    await this.ensureLoaded();
    return ids.flatMap((id) => {
      const e = this.db.evidence[id];
      return e ? [this.evidenceView(e)] : [];
    });
  }

  private evidenceView(e: EvidenceRecord): Evidence {
    return {
      id: e.id,
      url: e.uri ?? `${MOCK_UPLOAD_ORIGIN}/evidence/${e.id}`,
      contentType: e.contentType,
      sizeBytes: e.sizeBytes,
      addedBy: e.actor ?? 'buyer',
      addedAt: this.iso(e.addedAt ?? this.now()),
    };
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  private timeline(d: DisputeRecord, role: 'buyer' | 'seller'): TimelineEvent[] {
    return d.events
      .filter((e) => role === 'seller' || e.type !== 'earnings_adjusted')
      .map((e) => ({
        id: e.id,
        at: this.iso(e.at),
        actor: e.actor,
        type: e.type,
        note: e.note,
        evidence: e.evidenceIds
          .map((id) => this.db.evidence[id])
          .filter((x): x is EvidenceRecord => !!x)
          .map((x) => this.evidenceView(x)),
      }));
  }

  private async view(d: DisputeRecord, role: 'buyer' | 'seller'): Promise<Dispute> {
    const facts = (await this.options.orders.refundFacts(d.orderId))!;
    const now = this.now();
    const open = !FINAL_DISPUTE_STATUSES.includes(d.status);
    const net = naira(facts.sellerNetKobo);
    let earningsEffect: Dispute['earningsEffect'] = null;
    let usage: Dispute['usage'] = null;
    if (role === 'seller') {
      const escrow =
        facts.type === 'service' && (await this.options.earnings.escrowOf(d.orderId))?.inEscrow;
      const message = escrow
        ? `${net} stays in escrow until this is settled. It goes back to the buyer if they’re refunded.`
        : facts.type === 'service' && d.status === 'refunded' && d.kind === 'request'
          ? `${net} went back from escrow. Nothing was taken from your available money.`
          : facts.type === 'service' && !open && d.status !== 'refunded'
            ? `${net} was released to your earnings.`
            : d.status === 'refunded'
              ? `${net} was removed from your earnings.`
              : d.kind === 'chargeback' && open
                ? d.held
                  ? `${net} is on hold while the bank decides.`
                  : `${net} will be removed from your earnings if the bank sides with the buyer.`
                : open
                  ? `${net} will be removed from your earnings if the buyer is refunded.`
                  : 'Nothing was removed from your earnings.';
      earningsEffect = { amount: money(facts.sellerNetKobo), message };
      const u = await this.usage(facts.entitlementId);
      usage = u ? { summary: u.summary } : null;
    }
    const method = facts.method ?? 'card';
    return {
      id: d.id,
      orderId: d.orderId,
      orderType: facts.type,
      kind: d.kind,
      status: d.status,
      open,
      viewerRole: role,
      reason: d.reason,
      details: d.details,
      item: facts.displayItem,
      price: money(facts.priceKobo),
      orderedAt: facts.paidAt ?? this.iso(d.createdAt),
      buyerFirstName: d.buyerFirstName,
      respondBy: d.status === 'requested' && d.respondBy ? this.iso(d.respondBy) : null,
      escalateUntil:
        d.status === 'seller_declined' && d.escalateUntil ? this.iso(d.escalateUntil) : null,
      canRespond:
        role === 'seller' &&
        d.kind === 'request' &&
        d.status === 'requested' &&
        d.respondBy !== null &&
        now <= d.respondBy,
      canEscalate:
        role === 'buyer' &&
        d.status === 'seller_declined' &&
        d.escalateUntil !== null &&
        now <= d.escalateUntil,
      canCancel:
        role === 'buyer' &&
        d.kind === 'request' &&
        ['requested', 'seller_declined', 'escalated'].includes(d.status),
      canAddNote:
        (d.kind === 'request' &&
          ['requested', 'seller_declined', 'escalated'].includes(d.status)) ||
        (d.kind === 'chargeback' && role === 'seller' && d.status === 'chargeback_open'),
      declineReason: d.declineReason,
      decisionNote: d.decisionNote,
      refund: d.refund
        ? {
            amount: money(facts.priceKobo),
            method,
            destination: method === 'card' ? 'the card you paid with' : 'your bank account',
            status: d.refund.status,
            timingNote:
              d.refund.status === 'succeeded'
                ? method === 'card'
                  ? 'Banks usually take 5 to 10 working days to show it on your card.'
                  : 'It usually reaches your bank account within 1 to 3 working days.'
                : null,
            failureMessage: d.refund.failureMessage,
            completedAt: d.refund.completedAt ? this.iso(d.refund.completedAt) : null,
          }
        : null,
      earningsEffect,
      usage,
      evidence: Object.values(this.db.evidence)
        .filter((e) => e.disputeId === d.id)
        .sort((a, b) => (a.addedAt ?? 0) - (b.addedAt ?? 0))
        .map((e) => this.evidenceView(e)),
      timeline: this.timeline(d, role),
      createdAt: this.iso(d.createdAt),
      closedAt: d.closedAt ? this.iso(d.closedAt) : null,
    };
  }

  /** The order view's timeline and dispute (the order belongs to the buyer). */
  private async caseForOrder(
    orderId: string,
  ): Promise<{ events: Order['timeline']; ref: Order['dispute'] } | null> {
    await this.advance();
    const all = Object.values(this.db.disputes)
      .filter((d) => d.orderId === orderId)
      .sort((a, b) => a.createdAt - b.createdAt);
    if (!all.length) return null;
    const latest = all.at(-1)!;
    return {
      events: all.flatMap((d) => this.timeline(d, 'buyer')),
      ref: {
        id: latest.id,
        kind: latest.kind,
        status: latest.status,
        open: !FINAL_DISPUTE_STATUSES.includes(latest.status),
      },
    };
  }

  /** The dispute and the viewer's side of it, or 404 (also for people with no part in it). */
  private async access(authorization: string | undefined, id: string) {
    await this.advance();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    const d = this.db.disputes[id];
    if (!d || (d.buyerId !== user.id && d.sellerId !== user.id)) {
      return { error: err(404, 'NOT_FOUND', 'We couldn’t find that request.') };
    }
    const role: 'buyer' | 'seller' = d.sellerId === user.id ? 'seller' : 'buyer';
    return { d, user, role };
  }

  // ── Endpoints ─────────────────────────────────────────────────────────────

  /** POST /v1/orders/{id}/refund-request */
  async createRequest(
    authorization: string | undefined,
    orderId: string,
    body: Record<string, unknown>,
    idempotencyKey: string | undefined,
  ): Promise<MockResult<Dispute>> {
    await this.advance();
    const { user, facts, error } = await this.options.orders.ownOrder(authorization, orderId);
    if (error) return error;
    if (idempotencyKey) {
      const again = this.db.keys[`${user.id}:${idempotencyKey}`];
      if (again) return ok(await this.view(this.db.disputes[again]!, 'buyer'), 200);
    }
    const reason = body.reason as RefundReason;
    if (!reasonsFor(facts.type).includes(reason)) {
      return err(400, 'VALIDATION_ERROR', 'Choose what went wrong.');
    }
    const details = typeof body.details === 'string' ? body.details.trim() : '';
    if (details.length > REFUND_DETAILS_MAX) {
      return err(
        400,
        'VALIDATION_ERROR',
        `Keep the details under ${REFUND_DETAILS_MAX} characters.`,
      );
    }
    const answer = await this.check(user.id, facts, reason);
    if (!answer.allowed) {
      return err(
        409,
        answer.code!,
        answer.message!,
        answer.disputeId ? { disputeId: answer.disputeId } : undefined,
      );
    }
    const evidenceIds = this.claimable(user.id, body.evidenceIds, null, 'buyer');
    if (!Array.isArray(evidenceIds)) return evidenceIds;
    const product = facts.displayItem;
    const allStores = await this.options.stores.allStoreRecords();
    const event = facts.type === 'ticket' ? await this.ticketCases?.facts(orderId) : null;
    const sellerId =
      event?.sellerId ?? allStores.find((s) => s.slug === product.store.slug)?.ownerId ?? '';
    const now = this.now();
    const d: DisputeRecord = {
      id: this.id('dsp'),
      orderId,
      buyerId: user.id,
      sellerId,
      buyerFirstName: user.displayName?.split(' ')[0] ?? null,
      kind: 'request',
      status: 'requested',
      reason,
      details: details || null,
      createdAt: now,
      respondBy: now + SELLER_RESPONSE_HOURS * HOUR,
      escalateUntil: null,
      closedAt: null,
      declineReason: null,
      decisionNote: null,
      refund: null,
      held: false,
      events: [],
    };
    this.db.disputes[d.id] = d;
    this.attach(d, evidenceIds, 'buyer');
    this.event(d, 'buyer', 'refund_requested', details || null, evidenceIds);
    if (idempotencyKey) this.db.keys[`${user.id}:${idempotencyKey}`] = d.id;
    // R9: the 72-hour timer stops and the money stays in escrow while the case is open.
    if (facts.type === 'service') await this.serviceCases?.opened(orderId, d.id, 'request');
    if (facts.type === 'ticket') await this.ticketCases?.opened(orderId, d.id, 'request');
    if (event?.nexa) {
      // Nexa's own event: there is no seller to ask first.
      d.status = 'escalated';
      d.respondBy = null;
      this.event(d, 'system', 'escalated', 'Nexa runs this event, so our team looks at it now.');
    } else this.notify(sellerId, d.id, 'refund_requested');
    await this.persist();
    return ok(await this.view(d, 'buyer'), 201);
  }

  /** GET /v1/disputes (proposed). Unpaginated here; the route paginates. */
  async list(
    authorization: string | undefined,
    role: string | undefined,
    status: string | undefined,
  ): Promise<MockResult<{ data: Dispute[]; needsAttention: number }>> {
    await this.advance();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (role !== 'buyer' && role !== 'seller') {
      return err(400, 'VALIDATION_ERROR', 'role must be buyer or seller.');
    }
    if (status && !(status in DISPUTE_GROUPS)) {
      return err(400, 'VALIDATION_ERROR', 'status must be open, escalated or closed.');
    }
    // R15: a brand or a campus group has no store, but guests can report their event.
    if (
      role === 'seller' &&
      !user.roles.includes('seller') &&
      !Object.values(this.db.disputes).some((d) => d.sellerId === user.id)
    ) {
      return err(403, 'NOT_SELLER', 'Start selling to see requests on your orders.');
    }
    const mine = Object.values(this.db.disputes)
      .filter((d) => (role === 'buyer' ? d.buyerId : d.sellerId) === user.id)
      .sort((a, b) => b.createdAt - a.createdAt);
    const views = await Promise.all(mine.map((d) => this.view(d, role)));
    const needsAttention =
      role === 'seller'
        ? views.filter((v) => v.canRespond || v.status === 'chargeback_open').length
        : 0;
    return ok({
      data: views.filter(
        (v) => !status || DISPUTE_GROUPS[status as keyof typeof DISPUTE_GROUPS].includes(v.status),
      ),
      needsAttention,
    });
  }

  /** GET /v1/disputes/{id} (proposed) */
  async get(authorization: string | undefined, id: string): Promise<MockResult<Dispute>> {
    const { d, role, error } = await this.access(authorization, id);
    if (error) return error;
    return ok(await this.view(d, role));
  }

  /** GET /v1/disputes/{id}/evidence */
  async listEvidence(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<EvidencePage>> {
    const { d, error } = await this.access(authorization, id);
    if (error) return error;
    const data = Object.values(this.db.evidence)
      .filter((e) => e.disputeId === d.id)
      .sort((a, b) => (a.addedAt ?? 0) - (b.addedAt ?? 0))
      .map((e) => this.evidenceView(e));
    return ok({ data, nextCursor: null });
  }

  private notOpen() {
    return err(409, 'DISPUTE_NOT_OPEN', 'This request is already closed.');
  }

  /** POST /v1/disputes/{id}/evidence and /notes */
  async addNote(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
    evidenceOnly: boolean,
  ): Promise<MockResult<Dispute>> {
    const { d, user, role, error } = await this.access(authorization, id);
    if (error) return error;
    if (!(await this.view(d, role)).canAddNote) return this.notOpen();
    const note = !evidenceOnly && typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > DISPUTE_NOTE_MAX) {
      return err(400, 'VALIDATION_ERROR', `Keep the note under ${DISPUTE_NOTE_MAX} characters.`);
    }
    const evidenceIds = this.claimable(user.id, body.evidenceIds, d, role);
    if (!Array.isArray(evidenceIds)) return evidenceIds;
    if (!note && !evidenceIds.length) {
      return err(400, 'VALIDATION_ERROR', evidenceOnly ? 'Add a photo.' : 'Write a note.');
    }
    this.attach(d, evidenceIds, role);
    this.event(d, role, note ? 'note_added' : 'evidence_added', note || null, evidenceIds);
    await this.persist();
    return ok(await this.view(d, role), 201);
  }

  /** POST /v1/disputes/{id}/respond (proposed) */
  async respond(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<Dispute>> {
    const { d, user, role, error } = await this.access(authorization, id);
    if (error) return error;
    if (role !== 'seller') return err(403, 'NOT_SELLER', 'Only the seller can answer this.');
    if (d.kind !== 'request') return this.notOpen();
    if (d.status !== 'requested') {
      return d.events.some((e) => e.type === 'auto_escalated')
        ? err(
            409,
            'RESPONSE_DEADLINE_PASSED',
            `The ${SELLER_RESPONSE_HOURS} hours to answer have passed, so Nexa will decide. You can still add a note or evidence.`,
          )
        : this.notOpen();
    }
    const decision = body.decision;
    if (decision !== 'approve' && decision !== 'decline') {
      return err(400, 'VALIDATION_ERROR', 'Approve or decline.');
    }
    if (decision === 'approve') {
      this.event(d, 'seller', 'seller_approved');
      d.status = 'seller_approved';
      await this.startRefund(d);
    } else {
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (reason.length < DECLINE_REASON_MIN || reason.length > DISPUTE_NOTE_MAX) {
        return err(
          400,
          'VALIDATION_ERROR',
          `Tell the buyer why, in ${DECLINE_REASON_MIN} to ${DISPUTE_NOTE_MAX} characters.`,
        );
      }
      const evidenceIds = this.claimable(user.id, body.evidenceIds, d, 'seller');
      if (!Array.isArray(evidenceIds)) return evidenceIds;
      this.attach(d, evidenceIds, 'seller');
      d.status = 'seller_declined';
      d.declineReason = reason;
      d.escalateUntil = this.now() + ESCALATION_WINDOW_DAYS * DAY;
      this.event(d, 'seller', 'seller_declined', reason, evidenceIds);
      this.notify(d.buyerId, d.id, 'seller_declined');
    }
    await this.persist();
    return ok(await this.view(d, role));
  }

  /** POST /v1/disputes/{id}/escalate (proposed) */
  async escalate(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<Dispute>> {
    const { d, role, error } = await this.access(authorization, id);
    if (error) return error;
    if (!(await this.view(d, role)).canEscalate) return this.notOpen();
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, DISPUTE_NOTE_MAX) : '';
    d.status = 'escalated';
    d.escalateUntil = null;
    this.event(d, 'buyer', 'escalated', note || null);
    await this.options.orders.setDisputeState(d.orderId, 'disputed');
    this.notify(d.sellerId, d.id, 'escalated');
    await this.persist();
    return ok(await this.view(d, role));
  }

  /** POST /v1/disputes/{id}/cancel (proposed) */
  async cancel(authorization: string | undefined, id: string): Promise<MockResult<Dispute>> {
    const { d, role, error } = await this.access(authorization, id);
    if (error) return error;
    if (!(await this.view(d, role)).canCancel) return this.notOpen();
    d.status = 'cancelled';
    d.closedAt = this.now();
    this.event(d, 'buyer', 'cancelled');
    if (await this.isService(d.orderId)) {
      await this.serviceCases?.resumed(d.orderId, 'withdrawn');
    } else if (await this.isTicket(d.orderId)) {
      await this.ticketCases?.closed(d.orderId);
    } else {
      await this.options.orders.setDisputeState(d.orderId, 'restore');
    }
    this.notify(d.sellerId, d.id, 'closed');
    await this.persist();
    return ok(await this.view(d, role));
  }

  // ── Refunds (the provider, the library and earnings, together) ────────────

  private async startRefund(d: DisputeRecord) {
    d.status = 'refunding';
    d.refund = {
      status: 'processing',
      attempts: 0,
      failureMessage: null,
      completedAt: null,
      retryAt: null,
    };
    this.event(d, 'system', 'refund_started');
    await this.attemptRefund(d, false);
  }

  private async attemptRefund(d: DisputeRecord, retry: boolean) {
    const refund = d.refund!;
    if (retry) this.event(d, 'system', 'refund_retried');
    refund.attempts += 1;
    if (this.db.refundFailsNext) {
      this.db.refundFailsNext = false;
      d.status = 'refund_failed';
      refund.status = 'failed';
      refund.failureMessage =
        'The payment provider couldn’t send the refund. We’re trying again automatically.';
      refund.retryAt = this.now() + REFUND_RETRY_MINUTES * 60_000;
      this.event(d, 'system', 'refund_failed', refund.failureMessage);
      this.notify(d.buyerId, d.id, 'refund_failed');
      return;
    }
    await this.complete(d, 'refund');
  }

  /** Order refunded + access revoked + one negative earnings entry + notifications. Once. */
  private async complete(d: DisputeRecord, entry: 'refund' | 'reversal') {
    const facts = (await this.options.orders.refundFacts(d.orderId))!;
    if (d.refund) {
      d.refund.status = 'succeeded';
      d.refund.failureMessage = null;
      d.refund.retryAt = null;
      d.refund.completedAt = this.now();
    }
    d.status = 'refunded';
    d.closedAt = this.now();
    const ticket = facts.type === 'ticket';
    const service = facts.type === 'service';
    if (service) {
      // R9: out of escrow (or reversed after release), and the order's own record of it.
      await this.serviceCases?.refunded(d.orderId, entry);
    } else if (ticket) {
      await this.ticketCases?.refunded(
        d.orderId,
        entry,
        d.events.some((e) => e.type === 'admin_decided_refund'),
      );
    } else {
      await this.options.orders.setDisputeState(d.orderId, 'refunded');
    }
    // Every entitlement the order granted (a bundle: every item it added) is revoked.
    for (const id of facts.entitlementIds) await this.options.library.setState(id, 'revoked');
    if (!service && !ticket) await this.options.earnings.recordRefund(d.orderId, entry);
    if (entry === 'refund') this.event(d, 'system', 'refunded');
    if (!service && !ticket) this.event(d, 'system', 'access_removed');
    this.event(d, 'system', 'earnings_adjusted');
    this.notify(d.buyerId, d.id, 'refunded');
    this.notify(d.sellerId, d.id, 'refunded');
  }

  // ── Dev settings tools (the admin panel doesn't exist yet) ────────────────

  /** Dev: cases still open, for the Dev settings admin buttons. */
  async openCases() {
    await this.advance();
    const rows = Object.values(this.db.disputes)
      .filter((d) => !FINAL_DISPUTE_STATUSES.includes(d.status))
      .sort((a, b) => b.createdAt - a.createdAt);
    return Promise.all(
      rows.map(async (d) => ({
        id: d.id,
        kind: d.kind,
        status: d.status,
        title: (await this.options.orders.refundFacts(d.orderId))?.title ?? d.orderId,
      })),
    );
  }

  /** Dev: "Admin decides" (Nexa has final authority). */
  async adminDecide(id: string, outcome: 'refund' | 'no_refund', note: string) {
    await this.advance();
    const d = this.db.disputes[id];
    if (!d || d.kind !== 'request' || FINAL_DISPUTE_STATUSES.includes(d.status)) return false;
    if (['seller_approved', 'decided_refund', 'refunding', 'refund_failed'].includes(d.status)) {
      return false;
    }
    d.decisionNote = note.trim() || null;
    if (outcome === 'refund') {
      this.event(d, 'admin', 'admin_decided_refund', d.decisionNote);
      d.status = 'decided_refund';
      await this.startRefund(d);
    } else {
      this.event(d, 'admin', 'admin_decided_no_refund', d.decisionNote);
      d.status = 'decided_no_refund';
      d.closedAt = this.now();
      if (await this.isService(d.orderId)) await this.serviceCases?.released(d.orderId, 'nexa');
      else if (await this.isTicket(d.orderId)) await this.ticketCases?.closed(d.orderId);
      else await this.options.orders.setDisputeState(d.orderId, 'restore');
      this.notify(d.buyerId, d.id, 'decided_no_refund');
      this.notify(d.sellerId, d.id, 'decided_no_refund');
    }
    await this.persist();
    return true;
  }

  /** Dev: "Simulate chargeback" on an order (default: the newest paid order with no case). */
  async simulateChargeback(orderId?: string) {
    await this.advance();
    const candidates = orderId ? [orderId] : await this.options.orders.latestPaidOrderIds();
    const target = candidates.find((id) => {
      const latest = this.latestFor(id);
      return !latest || FINAL_DISPUTE_STATUSES.includes(latest.status);
    });
    if (!target) return null;
    const facts = (await this.options.orders.refundFacts(target))!;
    const allStores = await this.options.stores.allStoreRecords();
    const buyer = await this.options.auth.findUserById(facts.userId);
    const d: DisputeRecord = {
      id: this.id('dsp'),
      orderId: target,
      buyerId: facts.userId,
      sellerId:
        (facts.type === 'ticket' ? (await this.ticketCases?.facts(target))?.sellerId : null) ??
        allStores.find((s) => s.slug === facts.displayItem.store.slug)?.ownerId ??
        '',
      buyerFirstName: buyer?.displayName?.split(' ')[0] ?? null,
      kind: 'chargeback',
      status: 'chargeback_open',
      reason: null,
      details: null,
      createdAt: this.now(),
      respondBy: null,
      escalateUntil: null,
      closedAt: null,
      declineReason: null,
      decisionNote: null,
      refund: null,
      held: await this.options.earnings.holdSale(target),
      events: [],
    };
    this.db.disputes[d.id] = d;
    this.event(
      d,
      'system',
      'chargeback_opened',
      'The buyer’s bank opened a dispute about this payment.',
    );
    if (facts.type === 'service') await this.serviceCases?.opened(target, d.id, 'chargeback');
    else if (facts.type === 'ticket') await this.ticketCases?.opened(target, d.id, 'chargeback');
    else await this.options.orders.setDisputeState(target, 'disputed');
    this.notify(d.sellerId, d.id, 'chargeback_opened');
    await this.persist();
    return d.id;
  }

  /** Dev: the bank (or Nexa, for the provider) settles the chargeback. */
  async resolveChargeback(id: string, outcome: 'won' | 'lost') {
    await this.advance();
    const d = this.db.disputes[id];
    if (!d || d.kind !== 'chargeback' || d.status !== 'chargeback_open') return false;
    if (outcome === 'won') {
      d.status = 'closed';
      d.closedAt = this.now();
      this.event(
        d,
        'admin',
        'chargeback_won',
        'The bank sided with the seller. Nothing was removed.',
      );
      await this.options.earnings.releaseHold(d.orderId);
      if (await this.isService(d.orderId)) {
        await this.serviceCases?.resumed(d.orderId, 'chargeback_won');
      } else if (await this.isTicket(d.orderId)) {
        await this.ticketCases?.closed(d.orderId);
      } else {
        await this.options.orders.setDisputeState(d.orderId, 'restore');
      }
      this.notify(d.sellerId, d.id, 'chargeback_closed');
    } else {
      this.event(
        d,
        'admin',
        'chargeback_lost',
        'The bank sided with the buyer and took the payment back.',
      );
      await this.complete(d, 'reversal');
    }
    await this.persist();
    return true;
  }

  /** Dev: "Refund failed at provider": the next refund attempt fails (then it is retried). */
  async setRefundFailsNext(fails: boolean) {
    await this.ensureLoaded();
    this.db.refundFailsNext = fails;
    await this.persist();
  }

  async refundFailsNext() {
    await this.ensureLoaded();
    return this.db.refundFailsNext;
  }

  /** Dev: retry a failed refund now instead of waiting for the automatic retry. */
  async retryRefund(id: string) {
    await this.advance();
    const d = this.db.disputes[id];
    if (!d || d.status !== 'refund_failed') return false;
    await this.attemptRefund(d, true);
    await this.persist();
    return true;
  }

  // ── Tests ─────────────────────────────────────────────────────────────────

  async notificationsOf(userId: string) {
    await this.ensureLoaded();
    return this.db.notifications.filter((n) => n.userId === userId);
  }

  async record(id: string) {
    await this.ensureLoaded();
    return this.db.disputes[id];
  }

  async allDisputes() {
    await this.ensureLoaded();
    return Object.values(this.db.disputes);
  }

  // ── Admin console (F12 Part B) ────────────────────────────────────────────

  /** Whether Nexa can still decide this request (same rule as adminDecide). */
  /** The admin console decides only cases the buyer escalated (or that escalated on their own). */
  private decidable(d: DisputeRecord) {
    return d.kind === 'request' && d.status === 'escalated';
  }

  /**
   * Every case as the admin console needs it: the seller's view (it has usage), plus who,
   * whether the seller answered in time, the version (changes with every event).
   */
  async adminCases() {
    await this.advance();
    const rows = [];
    for (const d of Object.values(this.db.disputes)) {
      const facts = await this.options.orders.refundFacts(d.orderId);
      if (!facts) continue;
      const view = await this.view(d, 'seller');
      const last = d.events[d.events.length - 1];
      rows.push({
        record: d,
        view,
        storeName: facts.displayItem.store.name,
        sellerOverdue: view.open && d.events.some((e) => e.type === 'auto_escalated'),
        lastEventAt: this.iso(last?.at ?? d.createdAt),
        version: d.events.length,
        decidable: this.decidable(d),
      });
    }
    return rows;
  }

  /** R9 admin: the open case on an order, and whether Nexa may settle it now. */
  async openCaseOf(orderId: string) {
    await this.advance();
    const d = Object.values(this.db.disputes)
      .filter((x) => x.orderId === orderId && !FINAL_DISPUTE_STATUSES.includes(x.status))
      .at(-1);
    if (!d) return null;
    const settling = ['seller_approved', 'decided_refund', 'refunding', 'refund_failed'];
    return { id: d.id, decidable: d.kind === 'request' && !settling.includes(d.status) };
  }

  /** Admin: a note on the timeline buyer and seller see. */
  async adminTimelineNote(id: string, note: string) {
    await this.advance();
    const d = this.db.disputes[id];
    if (!d) return false;
    this.event(d, 'admin', 'note_added', note);
    await this.persist();
    return true;
  }
}
