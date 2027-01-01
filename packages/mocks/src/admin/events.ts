import type {
  AdminCheckIn,
  AdminDisputeEvent,
  AdminEarlyPayout,
  AdminEvent,
  AdminEventOrganiser,
  AdminEventReserve,
  AdminEventSummary,
  AdminPermission,
  AuditTargetType,
  EventInput,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import { err, iso, money, naira, ok } from '../earner/shared';
import type { EarlyPayoutRecord } from '../events/part-b';
import {
  emptyEvent,
  EVENT_CATEGORIES,
  EVENT_RULES as RULES,
  EVENT_STATE_LABEL,
  problemsOf,
  PUBLIC_STATES,
  REFUND_POLICIES,
  reviewReasons,
  SELLING_STATES,
  TICKET_STATE_LABEL,
  timeLabel,
  whenLabel,
} from '../events/rules';
import type { EventRecord, MockEventServer } from '../events/server';
import type { Account, MockAdminServer } from './server';

type Auth = string | undefined;
type Query = Map<string, string>;
type Body = Record<string, unknown>;

const notFound = (what: string) => err(404, 'NOT_FOUND', `We couldn’t find that ${what}.`);
const wrongState = (message = 'That isn’t possible any more. Refresh to see what changed.') =>
  err(409, 'INVALID_STATE', message);
const bad = (message: string) => err(400, 'VALIDATION_ERROR', message);
const words = (v: unknown, max = 500) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const SELF = 'Someone other than the person who started it has to decide this.';

const TRUST_LABEL = {
  automatic: 'By the criteria',
  granted: 'Granted by Nexa',
  removed: 'Removed by Nexa',
};
const OUTCOME_LABEL: Record<AdminCheckIn['outcome'], string> = {
  valid: 'Let in',
  already_used: 'Already used',
  revoked: 'Not valid',
  wrong_event: 'Wrong event',
  invalid: 'Not a real ticket',
};

/**
 * Admin: events (R15 Part B, proposed). This part checks the role, the reason and the version and
 * writes the audit log; the events mock holds every rule and moves the money. Nexa's own events
 * and bigger early payouts need two different people. A join link is never shown here.
 */
export class AdminEvents {
  private events: MockEventServer | null = null;

  constructor(private readonly core: MockAdminServer) {}

  attach(events: MockEventServer) {
    this.events = events;
  }
  private get server() {
    if (!this.events) throw new Error('No mock events');
    return this.events;
  }
  private get b() {
    return this.server.partB;
  }
  private get db() {
    return this.server.db;
  }

  private change(auth: Auth, permission: AdminPermission, body: Body, version: number | null) {
    const who = this.core.guard(auth, permission);
    if ('error' in who) return who;
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason;
    const stale = version === null ? null : this.core.checkVersion(body?.expectedVersion, version);
    return stale ? { error: stale } : { account: who.account, reason: reason.reason };
  }
  private log(
    account: Account,
    action: string,
    type: AuditTargetType,
    target: { id: string; label: string },
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
    reason: string,
  ) {
    this.core.audit(account, `events.${action}`, { type, ...target }, before, after, reason);
  }
  /** Everything after the role check needs the module on and its clock up to date. */
  private async ready() {
    await this.server.tick();
    return this.server.on();
  }

  // ── Events ────────────────────────────────────────────────────────────────

  private place(e: EventRecord) {
    return e.kind === 'online'
      ? 'Online'
      : [e.input.venue?.name, e.input.venue?.address, e.input.venue?.city]
          .filter(Boolean)
          .join(', ') || 'No place yet';
  }
  private when(e: EventRecord) {
    return e.input.startsAt && e.input.endsAt
      ? whenLabel(Date.parse(e.input.startsAt), Date.parse(e.input.endsAt))
      : null;
  }
  private waitingFor(e: EventRecord) {
    if (e.state === 'in_review') return 'Review';
    if (e.pendingChange) return e.pendingChange.venue ? 'New place' : 'New title';
    return this.b.needsNexa(e) ? 'No check-ins: pay out?' : null;
  }
  private async summary(e: EventRecord): Promise<AdminEventSummary> {
    return {
      id: e.id,
      title: e.input.title || 'Untitled',
      organiser: (await this.server.organiserOf(e)).name,
      organiserKind: e.organiserKind,
      organiserUserId: e.organiserKind === 'nexa' ? null : e.organiserId,
      state: e.state,
      stateLabel: EVENT_STATE_LABEL[e.state],
      whenLabel: this.when(e),
      placeLabel: this.place(e),
      salesLabel: PUBLIC_STATES.includes(e.state) ? (await this.server.salesOf(e)).label : null,
      waitingFor: this.waitingFor(e),
      createdAt: iso(e.createdAt),
    };
  }
  private async reserve(): Promise<AdminEventReserve> {
    const r = await this.core.options.earnings!.eventReserve();
    return {
      balance: money(r.balanceKobo),
      limit: money(r.limitKobo),
      outstanding: money(r.outstandingKobo),
      owed: money(r.owedKobo),
      version: this.db.reserveVersion,
    };
  }
  async list(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'events.view');
    if ('error' in who) return who.error;
    await this.ready();
    // Somebody's draft isn't Nexa's business until they send it.
    const all = Object.values(this.db.events).filter((e) => e.state !== 'draft');
    const state = query.get('state');
    const q = query.get('q')?.trim().toLowerCase();
    const waiting = query.get('waiting') === 'true';
    const clashes = new Set(
      Object.values(this.db.scans)
        .filter((s) => s.conflict)
        .map((s) => s.eventId),
    );
    const rows = all
      .filter((e) => (!state || e.state === state) && (!waiting || this.waitingFor(e)))
      .filter((e) => query.get('conflicts') !== 'true' || clashes.has(e.id))
      .filter((e) => !q || e.input.title.toLowerCase().includes(q))
      .sort(
        (x, y) =>
          Number(!!this.waitingFor(y)) - Number(!!this.waitingFor(x)) ||
          y.updatedAt - x.updatedAt ||
          x.id.localeCompare(y.id),
      );
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok({
      data: await Promise.all(page.data.map((e) => this.summary(e))),
      nextCursor: page.nextCursor,
      queues: {
        review: all.filter((e) => e.state === 'in_review').length,
        changes: all.filter((e) => e.pendingChange).length,
        early: Object.values(this.db.earlyPayouts).filter((p) => p.state === 'waiting').length,
        conflicts: clashes.size,
        settle: all.filter((e) => this.b.needsNexa(e)).length,
      },
      reserve: await this.reserve(),
    });
  }

  private async view(e: EventRecord, account: Account): Promise<AdminEvent> {
    const { input } = e;
    const can = (p: AdminPermission) => this.core.can(account.role, p);
    const m = await this.server.moneyOf(e.id);
    const { inside, all } = this.b.checkInCounts(e);
    const decide =
      e.state === 'in_review' && can('events.review') && e.createdBy?.id !== account.id;
    const nexa = e.organiserKind === 'nexa';
    const selling = SELLING_STATES.includes(e.state);
    const c = e.pendingChange;
    return {
      id: e.id,
      title: input.title || 'Untitled',
      slug: e.slug,
      kind: e.kind,
      state: e.state,
      stateLabel: EVENT_STATE_LABEL[e.state],
      organiser: (await this.server.organiserOf(e)).name,
      organiserKind: e.organiserKind,
      organiserUserId: nexa ? null : e.organiserId,
      trust: nexa ? null : await this.organiserView(e.organiserId),
      category: EVENT_CATEGORIES.find((x) => x.key === input.categorySlug)?.label ?? '',
      description: input.description,
      whenLabel: this.when(e),
      placeLabel: this.place(e),
      onlineHost:
        e.kind === 'online'
          ? (input.online?.joinUrl?.replace(/^https?:\/\//i, '').split('/')[0] ?? null)
          : null,
      coverUrl: this.server.coverOf(e),
      capacity: input.capacity,
      minimumAge: input.minimumAge,
      refundPolicy: input.refundPolicy ? REFUND_POLICIES[input.refundPolicy].label : null,
      questions: input.questions.map((q) => q.label),
      tiers: input.ticketTypes.map((t) => ({
        name: t.name,
        priceLabel: t.price ? naira(t.price.amountKobo) : 'Free',
        label: `${this.server.counts(e, t.id!).sold} of ${t.quantity ?? 0}`,
      })),
      reviewReasons: reviewReasons(
        input,
        this.server.isFirst(e.organiserKind, e.organiserId),
        false,
      ),
      screeningHits: this.server.options.screeningHits(`${input.title} ${input.description}`),
      reviewNote: e.reviewNote,
      pendingChange: this.server.pendingView(e),
      gross: money(m.grossKobo),
      refunds: money(m.refundsKobo),
      fee: money(m.feeKobo),
      net: money(m.netKobo),
      held: money(m.heldKobo),
      early: money(m.earlyKobo),
      statement: await this.b.statementOf(e),
      checkInLabel: `${inside} of ${all} guests were let in`,
      conflicts: Object.values(this.db.scans).filter((s) => s.eventId === e.id && s.conflict)
        .length,
      openReports: this.b.openCases(e.id).length,
      updates: this.b.updatesOf(e.id),
      can: {
        approve: decide,
        changes: decide && !nexa,
        reject: decide,
        pause: selling && e.state !== 'sales_paused' && can('events.review'),
        resume: e.state === 'sales_paused' && can('events.review'),
        cancel:
          [...SELLING_STATES, 'postponed', 'live', 'ended'].includes(e.state) &&
          can('events.money'),
        approveChange: !!c && can('events.review'),
        rejectChange: !!c && can('events.review'),
        settle: this.b.needsNexa(e) && can('events.money'),
      },
      proposedBy: e.createdBy ?? null,
      version: e.version,
    };
  }
  async get(auth: Auth, id: string): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'events.view');
    if ('error' in who) return who.error;
    await this.ready();
    const e = this.db.events[id];
    return e && e.state !== 'draft' ? ok(await this.view(e, who.account)) : notFound('event');
  }

  async act(auth: Auth, id: string, action: string, body: Body): Promise<MockResult<unknown>> {
    const permission: AdminPermission =
      action === 'cancel' || action === 'settle' ? 'events.money' : 'events.review';
    const allowed = this.core.guard(auth, permission);
    if ('error' in allowed) return allowed.error;
    await this.ready();
    const e = this.db.events[id];
    if (!e || e.state === 'draft') return notFound('event');
    const who = this.change(auth, permission, body, e.version);
    if ('error' in who) return who.error;
    const { account } = who;
    const { can } = await this.view(e, account);
    const key = action.replace(/-(\w)/, (_, c: string) => c.toUpperCase()) as keyof typeof can;
    if (!(key in can)) return notFound('event');
    if (
      ['approve', 'changes', 'reject'].includes(action) &&
      e.state === 'in_review' &&
      e.createdBy?.id === account.id
    )
      return err(403, 'SELF_APPROVAL_NOT_ALLOWED', SELF);
    if (!can[key]) return wrongState();
    const note = words(body.ownerNote);
    if (
      ['changes', 'reject', 'cancel', 'reject-change'].includes(action) &&
      (note?.length ?? 0) < 10
    )
      return bad('Write what people will read (10 characters or more).');
    const before = { state: e.state, title: e.input.title, place: this.place(e) };
    if (action === 'approve' || action === 'changes' || action === 'reject')
      await this.server.devReview(id, action, note);
    else if (action === 'pause' || action === 'resume') await this.server.nexaSales(e, action);
    else if (action === 'cancel') await this.b.cancelEvent(e, note!, 'nexa');
    else if (action === 'settle') {
      e.settleApproved = true;
      this.server.touch(e);
      await this.server.tick();
    } else await this.b.decideChange(e, action === 'approve-change', note);
    this.log(
      account,
      action.replace('-', '_'),
      'event',
      { id, label: e.input.title },
      before,
      {
        state: e.state,
        title: e.input.title,
        place: this.place(e),
        ...(note ? { ownerNote: note } : {}),
      },
      who.reason,
    );
    return ok(await this.view(e, account));
  }

  /** One of Nexa's own. The person who made it can't approve it. */
  async create(auth: Auth, body: Body): Promise<MockResult<unknown>> {
    const who = this.change(auth, 'events.create', body, null);
    if ('error' in who) return who.error;
    if (!(await this.ready())) return wrongState('Turn on the Events flag first.');
    const kind = body.kind === 'online' ? 'online' : 'in_person';
    const draft = this.server.blank('nexa', 'nexa', kind);
    const input: EventInput = this.server.readInput(draft, {
      ...emptyEvent(),
      ...body,
      online: kind === 'online' ? { platform: body.onlinePlatform, joinUrl: body.joinUrl } : null,
      transfersAllowed: true,
    });
    const problem = problemsOf(kind, input, !!words(body.coverUrl), this.server.now())[0];
    if (problem) return bad(problem.message);
    if (!EVENT_CATEGORIES.some((c) => c.key === input.categorySlug))
      return bad('Choose a category from the list.');
    const cover = words(body.coverUrl)!;
    if (!/^https:\/\//i.test(cover)) return bad('Add a cover picture’s full https:// address.');
    Object.assign(draft, {
      input,
      state: 'in_review',
      images: [{ id: this.server.id('evi'), kind: 'cover', url: cover }],
      createdBy: this.core.actor(who.account),
    });
    this.db.events[draft.id] = draft;
    await this.server.persist();
    this.log(
      who.account,
      'create',
      'event',
      { id: draft.id, label: input.title },
      null,
      { state: 'in_review' },
      who.reason,
    );
    return ok(await this.view(draft, who.account), 201);
  }

  async checkIns(auth: Auth, id: string, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'events.view');
    if ('error' in who) return who.error;
    await this.ready();
    const e = this.db.events[id];
    if (!e || e.state === 'draft') return notFound('event');
    const all = Object.values(this.db.scans)
      .filter((s) => s.eventId === id)
      .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
    // Every scan of a ticket that had a conflict, so both sides can be compared.
    const clash = new Set(all.filter((s) => s.conflict).map((s) => s.ticketId));
    const page = this.core.page(
      query.get('conflicts') === 'true' ? all.filter((s) => clash.has(s.ticketId)) : all,
      query,
    );
    if ('error' in page) return page.error;
    const data = await Promise.all(
      page.data.map(async (s): Promise<AdminCheckIn> => {
        const t = this.db.tickets[s.ticketId];
        return {
          id: s.id,
          at: iso(s.at),
          ticketCode: t?.code ?? 'Unknown',
          name: t?.holderName ?? 'Unknown',
          ticketTypeName: t?.typeName ?? '',
          device: s.deviceName,
          by: await this.server.nameOf(s.staffId),
          method: s.method,
          outcome: s.outcome,
          outcomeLabel: OUTCOME_LABEL[s.outcome],
          conflict: s.conflict,
          note: s.note,
        };
      }),
    );
    const { inside, all: guests } = this.b.checkInCounts(e);
    return ok({
      data,
      nextCursor: page.nextCursor,
      label: `${inside} of ${guests} guests were let in`,
      conflicts: all.filter((s) => s.conflict).length,
    });
  }

  // ── Trusted organisers ────────────────────────────────────────────────────

  private async organiserView(userId: string): Promise<AdminEventOrganiser> {
    const trust = this.b.trustOf(userId);
    const mine = Object.values(this.db.events).filter(
      (e) => e.organiserId === userId && e.publishedAt !== null,
    );
    const name = await this.server.nameOf(userId);
    return {
      userId,
      name: name === 'Someone' && mine[0] ? (await this.server.organiserOf(mine[0])).name : name,
      trusted: await this.b.isTrusted(userId),
      mode: trust.mode,
      modeLabel: TRUST_LABEL[trust.mode],
      checks: await this.b.trustChecks(userId),
      eventsLabel: `${mine.length} published ${mine.length === 1 ? 'event' : 'events'}`,
      owed: money(await this.core.options.earnings!.eventDebt(userId)),
      cap: money(RULES.earlyMaximumKobo),
      version: trust.version,
    };
  }
  async organisers(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'events.view');
    if ('error' in who) return who.error;
    await this.ready();
    const ids = new Set(
      Object.values(this.db.events)
        .filter((e) => e.organiserKind !== 'nexa' && e.publishedAt !== null)
        .map((e) => e.organiserId),
    );
    const q = query.get('q')?.trim().toLowerCase();
    const wanted = query.get('trusted');
    const rows = (await Promise.all([...ids].map((id) => this.organiserView(id))))
      .filter((o) => !q || o.name.toLowerCase().includes(q))
      .filter((o) => !wanted || String(o.trusted) === wanted)
      .sort((a, b) => Number(b.trusted) - Number(a.trusted) || a.name.localeCompare(b.name));
    const page = this.core.page(
      rows.map((o) => ({ ...o, id: o.userId })),
      query,
    );
    if ('error' in page) return page.error;
    return ok({
      data: page.data.map(({ id: _id, ...o }) => o),
      nextCursor: page.nextCursor,
    });
  }
  async setTrust(auth: Auth, id: string, action: string, body: Body): Promise<MockResult<unknown>> {
    const allowed = this.core.guard(auth, 'events.money');
    if ('error' in allowed) return allowed.error;
    await this.ready();
    const mode = ({ grant: 'granted', remove: 'removed', automatic: 'automatic' } as const)[
      action as 'grant' | 'remove' | 'automatic'
    ];
    const known = Object.values(this.db.events).some(
      (e) => e.organiserId === id && e.organiserKind !== 'nexa' && e.publishedAt !== null,
    );
    if (!mode || !known) return notFound('organiser');
    const trust = this.b.trustOf(id);
    const who = this.change(auth, 'events.money', body, trust.version);
    if ('error' in who) return who.error;
    if (trust.mode === mode) return wrongState('That’s how it is already.');
    this.db.trust[id] = { mode, version: trust.version + 1 };
    await this.server.persist();
    const view = await this.organiserView(id);
    this.log(
      who.account,
      `trust_${action}`,
      'event_organiser',
      { id, label: view.name },
      { mode: trust.mode },
      { mode },
      who.reason,
    );
    return ok(view);
  }

  // ── Early payouts ─────────────────────────────────────────────────────────

  private async earlyView(p: EarlyPayoutRecord, account: Account): Promise<AdminEarlyPayout> {
    const e = this.db.events[p.eventId]!;
    const may = p.state === 'waiting' && this.core.can(account.role, 'events.money');
    return {
      id: p.id,
      eventId: e.id,
      eventTitle: e.input.title,
      organiser: (await this.server.organiserOf(e)).name,
      amount: money(p.amountKobo),
      net: money((await this.server.moneyOf(e.id)).netKobo),
      state: p.state,
      stateLabel: {
        waiting: p.approvals.length ? 'Needs one more approval' : 'Needs two approvals',
        paid: 'Paid to their balance',
        refused: 'Refused',
      }[p.state],
      approvals: p.approvals,
      approvalsNeeded: p.amountKobo > RULES.earlyTwoAdminKobo ? 2 : 0,
      requestedAt: iso(p.requestedAt),
      canApprove: may && !p.approvals.some((a) => a.id === account.id),
      canRefuse: may,
      version: p.version,
    };
  }
  async earlyPayouts(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'events.view');
    if ('error' in who) return who.error;
    await this.ready();
    const rows = Object.values(this.db.earlyPayouts).sort(
      (a, b) =>
        Number(b.state === 'waiting') - Number(a.state === 'waiting') ||
        b.requestedAt - a.requestedAt,
    );
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok({
      data: await Promise.all(page.data.map((p) => this.earlyView(p, who.account))),
      nextCursor: page.nextCursor,
    });
  }
  async decideEarly(
    auth: Auth,
    id: string,
    action: string,
    body: Body,
  ): Promise<MockResult<unknown>> {
    const allowed = this.core.guard(auth, 'events.money');
    if ('error' in allowed) return allowed.error;
    await this.ready();
    const p = this.db.earlyPayouts[id];
    if (!p || !['approve', 'refuse'].includes(action)) return notFound('early payout');
    const who = this.change(auth, 'events.money', body, p.version);
    if ('error' in who) return who.error;
    if (p.state !== 'waiting') return wrongState();
    const e = this.db.events[p.eventId]!;
    const before = { state: p.state, approvals: p.approvals.length };
    if (action === 'refuse') {
      const note = words(body.ownerNote);
      if ((note?.length ?? 0) < 10) return bad('Write what the organiser will read.');
      Object.assign(p, { state: 'refused', version: p.version + 1 });
      await this.server.persist();
      await this.server.notify({
        event: 'event_early_payout',
        userId: p.organiserId,
        target: { type: 'my_event', id: e.id },
        productTitle: e.input.title,
        detail: `Your early payout wasn’t approved: ${note}`,
      });
    } else {
      if (p.approvals.some((a) => a.id === who.account.id))
        return err(403, 'SELF_APPROVAL_NOT_ALLOWED', 'A second person has to approve this.');
      // Sales, refunds and the reserve may have changed since it was asked for.
      const room = await this.b.earlyRoom(e, p);
      if (p.state !== 'waiting') return wrongState();
      if (room.kobo < p.amountKobo)
        return err(
          409,
          'INSUFFICIENT_BALANCE',
          room.why ??
            `Only ${naira(room.kobo)} can be paid early now. Refuse it and let them ask again.`,
        );
      const actor = this.core.actor(who.account);
      p.approvals = [...p.approvals, actor];
      p.version += 1;
      if (p.approvals.length >= 2) await this.b.payEarly(p);
      await this.server.persist();
    }
    this.log(
      who.account,
      `early_payout_${action}`,
      'early_payout',
      { id, label: e.input.title },
      before,
      { state: p.state, approvals: p.approvals.length, amountKobo: p.amountKobo },
      who.reason,
    );
    return ok(await this.earlyView(p, who.account));
  }
  async setReserve(auth: Auth, body: Body): Promise<MockResult<unknown>> {
    const allowed = this.core.guard(auth, 'events.reserve');
    if ('error' in allowed) return allowed.error;
    await this.ready();
    const who = this.change(auth, 'events.reserve', body, this.db.reserveVersion);
    if ('error' in who) return who.error;
    const next = (body.limit as { amountKobo?: unknown } | undefined)?.amountKobo;
    if (typeof next !== 'number' || !Number.isSafeInteger(next) || next < 0 || next % 100)
      return bad('Enter the reserve in whole naira.');
    if (next > RULES.reserveMaximumKobo)
      return bad(`The reserve can be up to ${naira(RULES.reserveMaximumKobo)}.`);
    const now = await this.core.options.earnings!.eventReserve();
    if (next === now.limitKobo) return bad('That’s the reserve already.');
    if (now.balanceKobo + next - now.limitKobo < now.outstandingKobo)
      return err(
        409,
        'INSUFFICIENT_BALANCE',
        `${naira(now.outstandingKobo)} is paid out early now, so the reserve has to cover it.`,
      );
    await this.core.options.earnings!.setEventReserve(next);
    this.db.reserveVersion += 1;
    await this.server.persist();
    this.log(
      who.account,
      'reserve',
      'event_reserve',
      { id: 'event_reserve', label: 'Reserve for early payouts' },
      { limitKobo: now.limitKobo },
      { limitKobo: next },
      who.reason,
    );
    return ok(await this.reserve());
  }

  /** The F8 console: what happened at the door, for a case about tickets. */
  async forDispute(orderId: string): Promise<AdminDisputeEvent | null> {
    if (!this.events) return null;
    await this.server.ensureLoaded();
    const r = Object.values(this.db.reservations).find((x) => x.orderId === orderId);
    const e = r && this.db.events[r.eventId];
    if (!r || !e) return null;
    const { inside, all } = this.b.checkInCounts(e);
    return {
      eventId: e.id,
      title: e.input.title,
      whenLabel: this.when(e) ?? '',
      stateLabel: EVENT_STATE_LABEL[e.state],
      checkInLabel: `${inside} of ${all} guests were let in`,
      tickets: Object.values(this.db.tickets)
        .filter((t) => t.reservationId === r.id)
        .map((t) => ({
          code: t.code,
          name: t.holderName,
          stateLabel: TICKET_STATE_LABEL[t.state],
          scans: Object.values(this.db.scans)
            .filter((s) => s.ticketId === t.id)
            .sort((a, b) => a.at - b.at)
            .map((s) => `${timeLabel(s.at)} on ${s.deviceName}: ${OUTCOME_LABEL[s.outcome]}`),
        })),
    };
  }
}
