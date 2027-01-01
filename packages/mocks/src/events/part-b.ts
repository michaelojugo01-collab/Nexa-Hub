import type {
  AdminActor,
  DoorAlert,
  DoorEvent,
  DoorEventPage,
  DoorPack,
  DoorPackTicket,
  DoorScanResult,
  DoorStatus,
  DoorSyncResult,
  EventAttendee,
  EventAttendeeExport,
  EventEarlyPayout,
  EventGuestUpdate,
  EventMoney,
  EventMoneyRow,
  EventReview,
  EventStaffMember,
  EventStaffPage,
  EventStatement,
  EventTicket,
  MyEvent,
  TicketJoin,
} from '@nexa/api-contract';

import { maskPhone, type MockResult } from '../auth/server';
import { err, iso, money, naira, ok } from '../earner/shared';
import { featureOff } from '../feature-off';
import {
  DAY,
  dayLabel,
  EVENT_RULES as RULES,
  HOUR,
  MINUTE,
  momentLabel,
  SELLING_STATES,
  TICKET_STATE_LABEL,
  timeLabel,
  whenLabel,
  type TicketTypeRecord,
} from './rules';
import type { EventRecord, MockEventServer, ReservationRecord, TicketRecord } from './server';
import { eventPublicKey, readTicketToken, ticketEventOf } from './tokens';

/**
 * R15 Part B (all PROPOSED): refunds, cancelling, moving, guest messages, door staff, offline
 * check-in, early payouts, settlement and event reviews. Rules E1–E22: docs/r15-spec.md.
 *
 * Rules kept here and nowhere else:
 * - a refund is the whole order, in full, once (E6). A cancelled event refunds every order, with
 *   Nexa's fee, whatever its policy (E5);
 * - the earliest scan of a ticket wins, whenever it arrives; the other one is flagged;
 * - the join link leaves this server in ONE answer: `join`, for the holder, near the start;
 * - money paid out early never makes a buyer wait: what the organiser can't cover comes from
 *   Nexa's reserve and is owed by the organiser (E3).
 */
export type UpdateRecord = {
  id: string;
  eventId: string;
  kind: EventGuestUpdate['kind'];
  title: string;
  message: string;
  at: number;
};
export type StaffRecord = {
  id: string;
  eventId: string;
  userId: string | null;
  phone: string | null;
  addedAt: number;
};
export type ScanRecord = {
  id: string;
  eventId: string;
  ticketId: string;
  method: 'qr' | 'manual';
  outcome: DoorScanResult['outcome'];
  /** By the server's clock. */
  at: number;
  deviceId: string;
  deviceName: string;
  staffId: string;
  /** The phone opened the door for this scan. */
  letIn: boolean;
  /** Somebody was let in who shouldn't have been, or one ticket let two in. */
  conflict: boolean;
  note: string | null;
};
export type ReviewRecord = {
  id: string;
  eventId: string;
  ticketId: string;
  userId: string;
  rating: number;
  comment: string | null;
  at: number;
};
export type EarlyPayoutRecord = {
  id: string;
  eventId: string;
  organiserId: string;
  amountKobo: number;
  state: 'waiting' | 'paid' | 'refused';
  approvals: AdminActor[];
  requestedAt: number;
  version: number;
};
export type TrustRecord = { mode: 'automatic' | 'granted' | 'removed'; version: number };

type Auth = string | undefined;
type Body = Record<string, unknown>;
const bad = (message: string) => err(400, 'VALIDATION_ERROR', message);
const noEvent = () => err(404, 'NOT_FOUND', 'We couldn’t find that event.');
const invalid = (message = 'That isn’t possible any more. Refresh to see what changed.') =>
  err(409, 'INVALID_STATE', message);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const GUEST: TicketRecord['state'][] = ['active', 'transfer_pending', 'checked_in'];
const OVER: EventRecord['state'][] = ['ended', 'settled'];
const LINK = /https?:\/\/|www\./i;

export class EventPartB {
  constructor(private readonly core: MockEventServer) {}

  private get db() {
    return this.core.db;
  }
  private get money() {
    return this.core.options.earnings;
  }
  private now() {
    return this.core.now();
  }
  private start(e: EventRecord) {
    return Date.parse(e.input.startsAt!);
  }
  private end(e: EventRecord) {
    return Date.parse(e.input.endsAt!);
  }
  private doors(e: EventRecord) {
    return Date.parse(e.input.doorsAt ?? e.input.startsAt!);
  }
  ticketsOf(eventId: string) {
    return Object.values(this.db.tickets).filter((t) => t.eventId === eventId);
  }
  /** People with a place: what the door and the attendee list count. */
  guestsOf(eventId: string) {
    return this.ticketsOf(eventId).filter((t) => GUEST.includes(t.state));
  }
  private ordersOf(eventId: string) {
    return Object.values(this.db.reservations).filter(
      (r) => r.eventId === eventId && r.state === 'used' && !r.refundedAt,
    );
  }
  private lineage(r: ReservationRecord) {
    return Object.values(this.db.tickets).filter((t) => t.reservationId === r.id);
  }
  /** An open report or bank dispute on any order of this event (E4: it freezes the money). */
  openCases(eventId: string) {
    return Object.values(this.db.reservations).filter((r) => r.eventId === eventId && r.openCase);
  }

  // ── Refunds ───────────────────────────────────────────────────────────────

  /** Until when the policy, or a new date or place, gives the money back. Null = it doesn't. */
  refundUntil(e: EventRecord): number | 'open' | null {
    if (e.state === 'postponed') return 'open';
    const window = e.refundWindow?.until ?? 0;
    const policy = e.input.refundPolicy;
    const byPolicy =
      policy === 'until_7_days'
        ? this.start(e) - 7 * DAY
        : policy === 'until_24_hours'
          ? this.start(e) - DAY
          : 0;
    return Math.max(window, byPolicy) || null;
  }
  /** Why this ticket's order can't be refunded now, or the order. */
  private refundCheck(t: TicketRecord): { no: string; code: string } | { r: ReservationRecord } {
    const e = this.db.events[t.eventId]!;
    const r = this.db.reservations[t.reservationId]!;
    const no = (code: string, message: string) => ({ code, no: message });
    if (e.state === 'cancelled')
      return no('EVENT_CANCELLED', 'The event was cancelled, so everyone gets their money back.');
    if (r.refundedAt) return no('INVALID_STATE', 'This order was refunded.');
    if (r.totalKobo === 0)
      return no('REFUND_NOT_ALLOWED_BY_POLICY', 'This ticket was free, so there’s no refund.');
    if (t.fromTicketId || t.holderId !== r.userId)
      return no(
        'REFUND_NOT_ALLOWED_BY_POLICY',
        'Only the person who bought this ticket can ask for the money back.',
      );
    const all = this.lineage(r);
    if (all.some((x) => x.state === 'checked_in'))
      return no('TICKET_ALREADY_USED', 'A ticket in this order was used, so it can’t be refunded.');
    if (all.some((x) => x.state === 'transferred_out' || x.state === 'transfer_pending'))
      return no(
        'REFUND_NOT_ALLOWED_BY_POLICY',
        'A ticket in this order was sent to someone else, so the order can’t be refunded.',
      );
    if (r.openCase || all.some((x) => x.state !== 'active'))
      return no('TICKET_REVOKED', 'This order is being looked at, so it can’t be refunded here.');
    const until = this.refundUntil(e);
    if (![...SELLING_STATES, 'postponed'].includes(e.state) || until === null)
      return no(
        'REFUND_NOT_ALLOWED_BY_POLICY',
        e.input.refundPolicy === 'no_refunds'
          ? 'The organiser doesn’t refund tickets. If the event is cancelled, you get all your money back.'
          : 'Refunds for this event have closed.',
      );
    if (until !== 'open' && until <= this.now())
      return no('REFUND_NOT_ALLOWED_BY_POLICY', `Refunds closed on ${momentLabel(until)}.`);
    return { r };
  }
  private async destination(r: ReservationRecord) {
    const facts = r.orderId ? await this.core.options.orders.refundFacts(r.orderId) : null;
    return facts?.method && facts.method !== 'card'
      ? 'your bank account'
      : 'the card you paid with';
  }
  async refundView(t: TicketRecord): Promise<EventTicket['refund']> {
    const check = this.refundCheck(t);
    const r = this.db.reservations[t.reservationId]!;
    const mine = r.userId === t.holderId && !t.fromTicketId;
    if ('no' in check)
      return {
        allowed: false,
        label: check.no,
        amount: mine && r.totalKobo ? money(r.totalKobo) : null,
        ticketsLabel: null,
        destination: null,
      };
    const until = this.refundUntil(this.db.events[t.eventId]!);
    const n = this.lineage(r).length;
    return {
      allowed: true,
      label:
        until === 'open'
          ? 'You can get your money back while the event waits for its new date.'
          : `You can get your money back until ${momentLabel(until!)}.`,
      amount: money(r.totalKobo),
      ticketsLabel:
        n > 1 ? `All ${n} tickets in this order are refunded together and stop working.` : null,
      destination: await this.destination(r),
    };
  }
  async refund(auth: Auth, id: string): Promise<MockResult<EventTicket>> {
    const { t, error } = await this.core.myTicket(auth, id);
    if (error) return error;
    // Trying again after the answer got lost: the order is refunded, so say so again.
    if (t.state === 'refunded' && !t.fromTicketId) return ok(await this.core.ticketView(t));
    const check = this.refundCheck(t);
    if ('no' in check) return err(409, check.code, check.no);
    await this.giveBack(check.r, 'refunded');
    const e = this.db.events[t.eventId]!;
    await this.core.notify({
      event: 'ticket_refunded',
      userId: check.r.userId,
      target: { type: 'ticket', id: t.id },
      productTitle: e.input.title,
      detail: `Your money is on its way back to ${await this.destination(check.r)}.`,
    });
    return ok(await this.core.ticketView(t));
  }
  /**
   * The one place an order's money goes back. The tickets stop and the places are free before
   * anything waits, so a second call finds nothing left to do.
   */
  private async giveBack(
    r: ReservationRecord,
    state: 'refunded' | 'cancelled' | 'revoked',
    entry: 'refund' | 'reversal' = 'refund',
  ) {
    if (r.refundedAt) return false;
    r.refundedAt = this.now();
    for (const x of Object.values(this.db.transfers))
      if (x.state === 'pending' && this.db.tickets[x.ticketId]?.reservationId === r.id)
        x.state = 'cancelled';
    for (const t of this.lineage(r))
      if (t.state !== 'transferred_out') {
        t.state = state;
        t.version += 1;
      }
    this.core.settlePlaces(this.db.events[r.eventId]!);
    await this.core.persist();
    if (r.orderId) await this.core.options.orders.setDisputeState(r.orderId, 'refunded');
    if (r.paidRef) await this.money.recordRefund(r.paidRef, entry);
    return true;
  }
  /** A payment that landed after its places were let go, or after the event was cancelled. */
  async refundLate(r: ReservationRecord) {
    await this.giveBack(r, 'cancelled');
    const e = this.db.events[r.eventId]!;
    const t = this.lineage(r)[0];
    await this.core.notify({
      event: 'ticket_refunded',
      userId: r.userId,
      target: t ? { type: 'ticket', id: t.id } : { type: 'event', id: e.id },
      productTitle: e.input.title,
      detail: `Your payment arrived too late, so it’s on its way back to ${await this.destination(r)}.`,
    });
  }

  // ── Cancel, move, change ──────────────────────────────────────────────────

  /** Everyone refunded in full, whatever the policy, then what was paid out early is settled. */
  async cancelEvent(e: EventRecord, message: string, by: 'organiser' | 'nexa' | 'server') {
    if (e.state === 'cancelled' || e.state === 'settled') return false;
    e.state = 'cancelled';
    Object.assign(e, { cancelledAt: this.now(), cancelledBy: by, pendingChange: null });
    this.core.touch(e);
    for (const r of Object.values(this.db.reservations))
      if (r.eventId === e.id && r.state === 'held') r.state = 'released';
    for (const p of Object.values(this.db.earlyPayouts))
      if (p.eventId === e.id && p.state === 'waiting')
        Object.assign(p, { state: 'refused', version: p.version + 1 });
    this.addUpdate(e, 'cancelled', 'Event cancelled', message);
    const orders = this.ordersOf(e.id);
    const holders = new Map<string, TicketRecord>();
    for (const t of this.guestsOf(e.id)) holders.set(t.holderId, holders.get(t.holderId) ?? t);
    const paid = new Set<string>();
    for (const r of orders) {
      const inBank = r.openCase?.kind === 'chargeback';
      if (r.totalKobo) paid.add(r.userId);
      // The bank already has this payment: it decides, and we refund only if it sides with us.
      if (inBank) r.refundDue = true;
      else await this.giveBack(r, 'cancelled');
      if (r.openCase && !inBank) {
        await this.core.options.closeCase(r.openCase.id);
        r.openCase = null;
      }
    }
    await this.core.persist();
    for (const r of orders) {
      const t = this.lineage(r)[0];
      if (t && !holders.has(r.userId)) holders.set(r.userId, t);
    }
    for (const [userId, t] of holders)
      await this.core.notify({
        event: 'event_cancelled',
        userId,
        target: { type: 'ticket', id: t.id },
        productTitle: e.input.title,
        detail: paid.has(userId)
          ? 'It was cancelled. All your money is on its way back.'
          : 'It was cancelled. Your ticket doesn’t work any more.',
      });
    const closed = await this.money.closeEvent(e.id, e.organiserId, e.input.title);
    if (e.organiserKind !== 'nexa' && by !== 'organiser')
      await this.core.notify({
        event: 'event_cancelled',
        userId: e.organiserId,
        target: { type: 'my_event', id: e.id },
        productTitle: e.input.title,
        detail:
          by === 'nexa'
            ? 'Nexa cancelled this event. Every guest is refunded in full.'
            : 'It had no new date for 30 days, so it was cancelled and every guest is refunded.',
      });
    return closed;
  }
  async cancel(auth: Auth, id: string, body: Body): Promise<MockResult<MyEvent>> {
    const mine = await this.core.mine(auth, id);
    if (mine.error) return mine.error;
    const { e } = mine;
    // The same tap again: it is cancelled, which is what was asked.
    if (e.state === 'cancelled') return ok(await this.core.myView(e));
    if (body.expectedVersion !== e.version)
      return err(409, 'STALE_VERSION', 'This changed since you opened it. Refresh and try again.');
    if (![...SELLING_STATES, 'postponed'].includes(e.state))
      return invalid(
        e.state === 'live'
          ? 'It has started, so only Nexa can cancel it. Contact us.'
          : 'This event can’t be cancelled any more.',
      );
    const message = text(body.message, 500);
    if (message.length < 10) return bad('Tell your guests why, in a sentence.');
    const no = this.checkWords(e, message);
    if (no) return no;
    await this.cancelEvent(e, message, 'organiser');
    return ok(await this.core.myView(e));
  }
  async postpone(auth: Auth, id: string, body: Body): Promise<MockResult<MyEvent>> {
    const { e, error } = await this.core.mine(auth, id, body.expectedVersion ?? null);
    if (error) return error;
    if (![...SELLING_STATES, 'postponed'].includes(e.state))
      return invalid('This event can’t be moved any more.');
    const at = (v: unknown) => {
      const t = typeof v === 'string' ? Date.parse(v) : NaN;
      return Number.isNaN(t) ? null : t;
    };
    const [start, end, doors] = [at(body.startsAt), at(body.endsAt), at(body.doorsAt)];
    const message = text(body.message, 500);
    const words = message ? this.checkWords(e, message) : null;
    if (words) return words;
    const now = this.now();
    if (!start) {
      if (e.state === 'postponed') return bad('Choose the new date.');
      e.state = 'postponed';
      e.postponedAt = now;
    } else {
      if (start < now + RULES.postponeNoticeHours * HOUR)
        return bad(`The new date has to be at least ${RULES.postponeNoticeHours} hours from now.`);
      if (!end || end <= start) return bad('The end has to be after the start.');
      if (end - start > RULES.maximumDays * DAY)
        return bad(`An event can last up to ${RULES.maximumDays} days.`);
      if (doors && doors > start) return bad('Doors can’t open after the start.');
      if (e.state !== 'postponed' && start === this.start(e) && end === this.end(e))
        return bad('That is the date it already has.');
      const moved = start - this.start(e);
      e.input = {
        ...e.input,
        startsAt: iso(start),
        endsAt: iso(end),
        doorsAt: doors ? iso(doors) : null,
        // Sales that were to stop before the old date stop as long before the new one.
        ticketTypes: e.input.ticketTypes.map((t) => ({
          ...t,
          salesEndAt: t.salesEndAt ? iso(Date.parse(t.salesEndAt) + moved) : null,
        })),
      };
      e.state = 'published';
      e.postponedAt = null;
      e.refundWindow = { until: this.windowFor(e), why: 'date' };
      for (const t of this.ticketsOf(e.id)) t.reminded = [];
      e.joinTold = false;
      this.core.settlePlaces(e);
    }
    await this.moved(e, start, message);
    return ok(await this.core.myView(e));
  }
  /** Writes the message and tells every guest, after the date went away or a new one came. */
  async moved(e: EventRecord, start: number | null, message: string) {
    this.core.touch(e);
    const title = start ? `New date: ${momentLabel(start)}` : 'The date is changing';
    const standard = start
      ? 'Your ticket works for the new date. If you can’t make it, you can get your money back for a few days.'
      : 'Your ticket stays valid and we’ll tell you the new date. You can also get your money back.';
    this.addUpdate(e, 'postponed', title, [message, standard].filter(Boolean).join('\n\n'));
    await this.core.persist();
    await this.tellGuests(
      e,
      'event_postponed',
      start
        ? `It moved to ${momentLabel(start)}. Your ticket still works, or get your money back.`
        : 'It’s moving to a new date. Your ticket stays valid, or get your money back.',
    );
  }
  /** E7, E8: 7 days, or 24 hours before the start if that is sooner (never already over). */
  private windowFor(e: EventRecord) {
    const last = this.start(e) - DAY;
    const until = Math.min(this.now() + RULES.changeRefundDays * DAY, last);
    return until > this.now() ? until : this.start(e);
  }
  async changeDetails(auth: Auth, id: string, body: Body): Promise<MockResult<MyEvent>> {
    const { e, error } = await this.core.mine(auth, id, body.expectedVersion ?? null);
    if (error) return error;
    if (![...SELLING_STATES, 'postponed'].includes(e.state))
      return invalid('This event can’t be changed any more.');
    // Cleaned the same way as a draft; only the fields that were sent are used.
    const next = this.core.readInput(e, {
      ...e.input,
      ...body,
      online: { platform: e.input.online?.platform, joinUrl: body.joinUrl },
    });
    const sent = (k: string) => body[k] !== undefined;
    const changed: string[] = [];
    const input = { ...e.input };
    if (sent('description') && next.description !== input.description) {
      if (next.description.length < 20)
        return bad('Say what people can expect, in a few sentences.');
      const no = this.checkWords(e, next.description);
      if (no) return no;
      input.description = next.description;
      changed.push('the description');
    }
    if (sent('lineup') && JSON.stringify(next.lineup) !== JSON.stringify(input.lineup)) {
      input.lineup = next.lineup;
      changed.push('who’s on');
    }
    if (sent('doorsAt') && next.doorsAt !== input.doorsAt) {
      if (next.doorsAt && Date.parse(next.doorsAt) > this.start(e))
        return bad('Doors can’t open after the start.');
      input.doorsAt = next.doorsAt;
      changed.push('when doors open');
    }
    if (e.kind === 'online' && sent('joinUrl') && next.online?.joinUrl !== input.online?.joinUrl) {
      if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(next.online?.joinUrl ?? ''))
        return bad('Add the full link that starts with https://');
      input.online = next.online;
      changed.push('the online link (it opens in your ticket)');
    }
    const title = sent('title') && next.title !== input.title ? next.title : null;
    if (title !== null && title.length < 4) return bad('Give your event a name.');
    const venue =
      e.kind === 'in_person' &&
      sent('venue') &&
      JSON.stringify(next.venue) !== JSON.stringify(input.venue)
        ? next.venue
        : null;
    if (venue && (!venue.name || !venue.address || !venue.city || !venue.stateSlug))
      return bad('Add the name, address, city and state of the new place.');
    if (!changed.length && !title && !venue) return bad('Nothing has changed yet.');
    e.input = input;
    if (title || venue) e.pendingChange = { title, venue, at: this.now() };
    this.core.touch(e);
    if (changed.length) {
      const list =
        changed.length > 1
          ? `${changed.slice(0, -1).join(', ')} and ${changed.at(-1)}`
          : changed[0]!;
      const message = `The organiser changed ${list}.`;
      this.addUpdate(e, 'change', 'Event details changed', message);
      await this.core.persist();
      await this.tellGuests(e, 'event_updated', message);
    }
    await this.core.persist();
    return ok(await this.core.myView(e));
  }
  /** Nexa said yes or no to a new title or place. */
  async decideChange(e: EventRecord, approve: boolean, note: string | null) {
    const c = e.pendingChange;
    if (!c) return false;
    e.pendingChange = null;
    this.core.touch(e);
    if (approve) {
      const before = e.input.title;
      if (c.title) e.input = { ...e.input, title: c.title };
      if (c.venue) {
        e.input = { ...e.input, venue: c.venue };
        e.refundWindow = { until: this.windowFor(e), why: 'venue' };
      }
      const message = [
        c.title ? `“${before}” is now called “${c.title}”.` : null,
        c.venue
          ? `The new place is ${c.venue.name}, ${c.venue.address}, ${c.venue.city}. If that doesn’t work for you, you can get your money back for a few days.`
          : null,
      ]
        .filter(Boolean)
        .join(' ');
      this.addUpdate(e, 'change', c.venue ? 'New place' : 'New name', message);
      await this.core.persist();
      await this.tellGuests(
        e,
        'event_updated',
        c.venue
          ? `New place: ${c.venue.name}, ${c.venue.city}. Check it before you go.`
          : `It has a new name: ${c.title}.`,
      );
    }
    await this.core.persist();
    await this.core.notify({
      event: 'event_reviewed',
      userId: e.organiserId,
      target: { type: 'my_event', id: e.id },
      productTitle: e.input.title,
      detail: approve
        ? 'Your change was approved. Guests can see it now.'
        : `Your change wasn’t approved${note ? `: ${note}` : '.'}`,
    });
    return true;
  }

  // ── Messages to guests ────────────────────────────────────────────────────

  private addUpdate(e: EventRecord, kind: UpdateRecord['kind'], title: string, message: string) {
    const u: UpdateRecord = {
      id: this.core.id('upd'),
      eventId: e.id,
      kind,
      title,
      message,
      at: this.now(),
    };
    this.db.updates[u.id] = u;
    return u;
  }
  updatesOf(eventId: string): EventGuestUpdate[] {
    return Object.values(this.db.updates)
      .filter((u) => u.eventId === eventId)
      .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
      .map(({ id, kind, title, message, at }) => ({ id, kind, title, message, at: iso(at) }));
  }
  private async tellGuests(
    e: EventRecord,
    event: 'event_updated' | 'event_postponed' | 'event_join_ready',
    detail: string,
  ) {
    const told = new Set<string>();
    for (const t of this.guestsOf(e.id)) {
      if (told.has(t.holderId)) continue;
      told.add(t.holderId);
      await this.core.notify({
        event,
        userId: t.holderId,
        target: { type: 'ticket', id: t.id },
        productTitle: e.input.title,
        detail,
      });
    }
  }
  /** The screening words, and never the join link. */
  private checkWords(e: EventRecord, words: string): MockResult<never> | null {
    const host = e.input.online?.joinUrl?.replace(/^https?:\/\//i, '').split('/')[0];
    if (e.kind === 'online' && ((host && words.toLowerCase().includes(host)) || LINK.test(words)))
      return bad('Leave links out. Guests open the event from their ticket when it’s time.');
    const hit = this.core.options.screeningHits(words)[0];
    return hit
      ? err(400, 'PROHIBITED_CATEGORY', 'Something in your text isn’t allowed on Nexa. Change it.')
      : null;
  }
  async guestUpdates(auth: Auth, id: string): Promise<MockResult<EventGuestUpdate[]>> {
    const { user, error } = await this.core.user(auth);
    if (error) return error;
    const e = this.db.events[id];
    const holder = this.ticketsOf(id).some(
      (t) => t.holderId === user.id && t.state !== 'transferred_out',
    );
    return e && (holder || e.organiserId === user.id) ? ok(this.updatesOf(id)) : noEvent();
  }
  async myUpdates(auth: Auth, id: string): Promise<MockResult<EventGuestUpdate[]>> {
    const { e, error } = await this.core.mine(auth, id);
    return error ?? ok(this.updatesOf(e.id));
  }
  async sendUpdate(auth: Auth, id: string, body: Body): Promise<MockResult<EventGuestUpdate>> {
    const { e, error } = await this.core.mine(auth, id);
    if (error) return error;
    if (!this.canWrite(e)) return invalid('You can’t write to guests of this event now.');
    const message = text(body.message, 501);
    if (message.length < 2) return bad('Write your message.');
    if (message.length > 500) return bad('Keep it under 500 characters.');
    const no = this.checkWords(e, message);
    if (no) return no;
    const today = Object.values(this.db.updates).filter(
      (u) => u.eventId === e.id && u.kind === 'message' && u.at > this.now() - DAY,
    );
    if (today.length >= RULES.messagesPerDay)
      return err(
        429,
        'TOO_MANY_REQUESTS',
        `You’ve sent ${RULES.messagesPerDay} messages today. Try again tomorrow.`,
      );
    const u = this.addUpdate(e, 'message', 'Message from the organiser', message);
    await this.core.persist();
    await this.tellGuests(e, 'event_updated', 'The organiser sent a message to guests.');
    return ok(
      this.updatesOf(e.id).find((x) => x.id === u.id)!,
      201,
    );
  }
  private canWrite(e: EventRecord) {
    return (
      [...SELLING_STATES, 'postponed', 'live'].includes(e.state) ||
      (e.state === 'ended' && this.now() < this.end(e) + 7 * DAY)
    );
  }

  // ── Online ────────────────────────────────────────────────────────────────

  async join(auth: Auth, id: string): Promise<MockResult<TicketJoin>> {
    const { t, error } = await this.core.myTicket(auth, id);
    if (error) return error;
    const e = this.db.events[t.eventId]!;
    if (e.kind !== 'online') return invalid('This event is in person.');
    if (e.state === 'cancelled') return err(409, 'EVENT_CANCELLED', 'This event was cancelled.');
    if (!['active', 'checked_in'].includes(t.state))
      return err(409, 'TICKET_REVOKED', 'This ticket isn’t valid any more.');
    if (!this.joinOpen(e))
      return err(
        409,
        'JOIN_NOT_OPEN',
        this.now() > this.end(e)
          ? 'This event is over.'
          : e.state === 'postponed'
            ? 'This event is being moved to a new date.'
            : this.core.joinNote(e),
      );
    if (t.state === 'active') {
      t.state = 'checked_in';
      t.checkedInAt = this.now();
      await this.core.persist();
    }
    return ok({
      platform: e.input.online?.platform ?? '',
      joinUrl: e.input.online!.joinUrl!,
      label: `Only for you. It opens in ${e.input.online?.platform ?? 'your browser'}.`,
    });
  }
  joinOpen(e: EventRecord) {
    return (
      e.kind === 'online' &&
      [...SELLING_STATES, 'live'].includes(e.state) &&
      this.now() >= this.start(e) - RULES.joinMinutes * MINUTE &&
      this.now() <= this.end(e)
    );
  }

  // ── Reviews (E21) ─────────────────────────────────────────────────────────

  private reviewView(r: ReviewRecord, name: string): EventReview {
    return {
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      authorName: name.split(' ')[0]!,
      eventTitle: this.db.events[r.eventId]!.input.title,
      at: iso(r.at),
    };
  }
  reviewState(t: TicketRecord): EventTicket['review'] {
    const e = this.db.events[t.eventId]!;
    const r = Object.values(this.db.reviews).find((x) => x.ticketId === t.id);
    const open =
      t.state === 'checked_in' &&
      OVER.includes(e.state) &&
      this.now() < this.end(e) + RULES.reviewDays * DAY;
    return {
      allowed: open,
      label: open
        ? r
          ? `You can change it until ${dayLabel(this.end(e) + RULES.reviewDays * DAY)}.`
          : 'Your review helps other people choose.'
        : null,
      mine: r ? this.reviewView(r, t.holderName) : null,
    };
  }
  async review(auth: Auth, id: string, body: Body): Promise<MockResult<EventReview>> {
    const { user, t, error } = await this.core.myTicket(auth, id);
    if (error) return error;
    if (!this.reviewState(t).allowed)
      return err(
        403,
        'NOT_ALLOWED',
        'Reviews are for guests who were checked in, for 14 days after the event.',
      );
    const rating = body.rating;
    if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5)
      return bad('Choose 1 to 5 stars.');
    const comment = text(body.comment, 500) || null;
    // One per person and event, however many tickets they hold.
    const old = Object.values(this.db.reviews).find(
      (x) => x.eventId === t.eventId && x.userId === user.id,
    );
    const r: ReviewRecord = {
      id: old?.id ?? this.core.id('erv'),
      eventId: t.eventId,
      ticketId: t.id,
      userId: user.id,
      rating,
      comment,
      at: this.now(),
    };
    this.db.reviews[r.id] = r;
    await this.core.persist();
    return ok(this.reviewView(r, t.holderName));
  }
  private reviewsFor(e: Pick<EventRecord, 'organiserKind' | 'organiserId'>) {
    return Object.values(this.db.reviews)
      .filter((r) => {
        const x = this.db.events[r.eventId];
        return x?.organiserKind === e.organiserKind && x.organiserId === e.organiserId;
      })
      .sort((a, b) => b.at - a.at);
  }
  ratingLabel(e: Pick<EventRecord, 'organiserKind' | 'organiserId'>) {
    const all = this.reviewsFor(e);
    if (!all.length) return null;
    const mean = all.reduce((n, r) => n + r.rating, 0) / all.length;
    return `${mean.toFixed(1)} from ${plural(all.length, 'guest')}`;
  }
  async reviews(auth: Auth, id: string) {
    const { error } = await this.core.viewer(auth);
    if (error) return { error };
    const e = this.core.publicEvent(id);
    if (!e) return { error: noEvent() };
    const rows = this.reviewsFor(e).map((r) =>
      this.reviewView(r, this.db.tickets[r.ticketId]?.holderName ?? 'Guest'),
    );
    return { rows, ratingLabel: this.ratingLabel(e) };
  }

  // ── What a ticket says ────────────────────────────────────────────────────

  async ticketExtras(
    t: TicketRecord,
  ): Promise<Pick<EventTicket, 'notice' | 'refund' | 'updates' | 'review' | 'problem'>> {
    const e = this.db.events[t.eventId]!;
    const r = this.db.reservations[t.reservationId]!;
    const refund = await this.refundView(t);
    const updates = t.state === 'transferred_out' ? [] : this.updatesOf(e.id);
    const buyer = r.userId === t.holderId && !t.fromTicketId;
    let notice: EventTicket['notice'] = null;
    if (e.state === 'cancelled')
      notice = {
        tone: 'warning',
        title: 'This event was cancelled',
        message: !buyer
          ? 'The person who bought this ticket gets the money back.'
          : !r.totalKobo
            ? 'Your ticket was free, so there’s nothing to pay back.'
            : r.refundDue
              ? 'Your bank is already looking at this payment, so they’ll settle it with you.'
              : `${naira(r.totalKobo)} is on its way back to ${await this.destination(r)}. Banks can take up to 10 working days.`,
      };
    else if (e.state === 'postponed' && GUEST.includes(t.state))
      notice = {
        tone: 'info',
        title: 'This event is being moved',
        message: refund.allowed
          ? 'Keep your ticket for the new date, or get your money back.'
          : 'Your ticket stays valid. We’ll tell you the new date.',
      };
    else if (e.refundWindow && GUEST.includes(t.state) && SELLING_STATES.includes(e.state))
      notice = {
        tone: 'info',
        title: e.refundWindow.why === 'date' ? 'New date' : 'New place',
        message:
          refund.allowed && this.now() < e.refundWindow.until
            ? `Your ticket still works. If you can’t make it, get your money back by ${momentLabel(e.refundWindow.until)}.`
            : 'Your ticket still works.',
      };
    const problem = this.problemCheck(r);
    return {
      notice,
      refund,
      updates: { count: updates.length, latest: updates[0] ?? null },
      review: this.reviewState(t),
      problem: buyer
        ? {
            allowed: !problem.no && !r.openCase,
            label: r.openCase
              ? 'You’ve reported a problem. We’re looking at it.'
              : problem.no
                ? null
                : `Something went wrong? Tell us until ${momentLabel(problem.deadline)}.`,
            orderId: r.orderId,
            disputeId: r.openCase?.id ?? null,
          }
        : { allowed: false, label: null, orderId: null, disputeId: null },
    };
  }

  // ── Problems and bank disputes (F8 asks here) ─────────────────────────────

  private problemCheck(r: ReservationRecord) {
    const e = this.db.events[r.eventId]!;
    const deadline = this.end(e) + RULES.holdHours * HOUR;
    const no = (code: string, message: string) => ({
      deadline,
      no: { code, message, disputeId: null },
    });
    if (!r.orderId || !r.totalKobo || r.refundedAt)
      return no('ORDER_NOT_ELIGIBLE', 'There’s nothing to refund on this order.');
    if (e.state === 'settled' || this.now() >= deadline)
      return no(
        'REFUND_WINDOW_CLOSED',
        `Problems can be reported until ${RULES.holdHours} hours after the event.`,
      );
    if (this.now() < this.start(e) || ![...SELLING_STATES, 'live', 'ended'].includes(e.state))
      return no(
        'ORDER_NOT_ELIGIBLE',
        'Before the event, refunds follow its policy. Open your ticket to see it.',
      );
    return { deadline, no: null };
  }
  private byOrder(orderId: string) {
    return Object.values(this.db.reservations).find((r) => r.orderId === orderId);
  }
  async caseFacts(orderId: string) {
    await this.core.ensureLoaded();
    const r = this.byOrder(orderId);
    const e = r && this.db.events[r.eventId];
    return e ? { sellerId: e.organiserId, nexa: e.organiserKind === 'nexa' } : null;
  }
  async caseCheck(orderId: string) {
    await this.core.tick();
    const r = this.byOrder(orderId);
    if (!r) return null;
    const c = this.problemCheck(r);
    return { deadline: iso(c.deadline), no: c.no };
  }
  async caseOpened(orderId: string, id: string, kind: 'request' | 'chargeback') {
    const r = this.byOrder(orderId);
    if (!r) return;
    r.openCase = { id, kind };
    if (kind === 'chargeback' && !r.refundedAt)
      for (const t of this.lineage(r))
        if (['active', 'transfer_pending'].includes(t.state)) {
          t.state = 'revoked';
          t.version += 1;
        }
    await this.core.options.orders.setDisputeState(orderId, 'disputed');
    await this.core.persist();
  }
  /** No refund: withdrawn, decided for the organiser, or the bank sided with them. */
  async caseClosed(orderId: string) {
    const r = this.byOrder(orderId);
    if (!r) return;
    const bank = r.openCase?.kind === 'chargeback';
    r.openCase = null;
    await this.core.options.orders.setDisputeState(orderId, 'restore');
    if (r.refundDue) {
      r.refundDue = false;
      await this.giveBack(r, 'cancelled');
    } else if (bank)
      for (const t of this.lineage(r))
        if (t.state === 'revoked') {
          t.state = 'active';
          t.version += 1;
        }
    await this.finishCase(r);
  }
  /** The event was cancelled meanwhile: this order's held money has its answer now too. */
  private async finishCase(r: ReservationRecord) {
    await this.core.persist();
    const e = this.db.events[r.eventId]!;
    if (e.state === 'cancelled') await this.money.closeEvent(e.id, e.organiserId, e.input.title);
  }
  async caseRefunded(orderId: string, entry: 'refund' | 'reversal', decidedByNexa: boolean) {
    const r = this.byOrder(orderId);
    if (!r) return;
    r.openCase = null;
    r.refundDue = false;
    if (decidedByNexa || entry === 'reversal') r.upheldAt = this.now();
    await this.giveBack(r, entry === 'reversal' ? 'revoked' : 'refunded', entry);
    await this.finishCase(r);
  }

  // ── Door staff ────────────────────────────────────────────────────────────

  private isStaff(s: StaffRecord, user: { id: string; phone?: string | null }) {
    return s.userId ? s.userId === user.id : !!user.phone && s.phone === user.phone;
  }
  private async staffView(s: StaffRecord): Promise<EventStaffMember> {
    const u = s.userId ? await this.core.options.auth.findUserById(s.userId) : undefined;
    return {
      id: s.id,
      name: u?.displayName || u?.username || (s.phone ? maskPhone(s.phone) : 'Helper'),
      username: u?.username ?? null,
      waiting: !s.userId,
      label: s.userId
        ? 'Can check tickets for this event only'
        : 'Ready once they sign in with this number',
      addedAt: iso(s.addedAt),
    };
  }
  async listStaff(auth: Auth, id: string): Promise<MockResult<EventStaffPage>> {
    const { e, error } = await this.core.mine(auth, id);
    if (error) return error;
    const rows = Object.values(this.db.staff)
      .filter((s) => s.eventId === e.id)
      .sort((a, b) => a.addedAt - b.addedAt);
    return ok({ data: await Promise.all(rows.map((s) => this.staffView(s))), nextCursor: null });
  }
  async addStaff(auth: Auth, id: string, body: Body): Promise<MockResult<EventStaffMember>> {
    const { user, e, error } = await this.core.mine(auth, id);
    if (error) return error;
    if (!this.canStaff(e)) return invalid('Helpers can’t be added to this event now.');
    const who = await this.core.personFrom(body);
    if ('no' in who) return who.no;
    if (who.userId === user.id || (who.phone && who.phone === user.phone))
      return err(409, 'OWN_STAFF', 'You can already check tickets for your own event.');
    const same = Object.values(this.db.staff).find(
      (s) =>
        s.eventId === e.id &&
        (who.userId ? s.userId === who.userId : !!who.phone && s.phone === who.phone),
    );
    if (same) return ok(await this.staffView(same), 201);
    const s: StaffRecord = {
      id: this.core.id('stf'),
      eventId: e.id,
      userId: who.userId,
      phone: who.phone,
      addedAt: this.now(),
    };
    this.db.staff[s.id] = s;
    await this.core.persist();
    if (s.userId)
      await this.core.notify({
        event: 'event_staff',
        userId: s.userId,
        target: { type: 'event_door', id: e.id },
        productTitle: e.input.title,
        detail: `You can check tickets on ${dayLabel(this.start(e))}. Download the guest list before you go.`,
      });
    return ok(await this.staffView(s), 201);
  }
  async removeStaff(auth: Auth, id: string, staffId: string): Promise<MockResult<null>> {
    const { e, error } = await this.core.mine(auth, id);
    if (error) return error;
    if (this.db.staff[staffId]?.eventId !== e.id)
      return err(404, 'NOT_FOUND', 'We couldn’t find that helper.');
    delete this.db.staff[staffId];
    await this.core.persist();
    return ok(null, 204);
  }
  canStaff(e: EventRecord) {
    return e.kind === 'in_person' && [...SELLING_STATES, 'postponed', 'live'].includes(e.state);
  }

  // ── The door ──────────────────────────────────────────────────────────────

  opensAt(e: EventRecord) {
    return this.doors(e) - RULES.doorHoursBefore * HOUR;
  }
  /** When phones must delete the guest list. Scans can be sent until then. */
  private deleteAt(e: EventRecord) {
    return this.end(e) + RULES.packHoursAfter * HOUR;
  }
  private doorOpen(e: EventRecord) {
    return (
      e.kind === 'in_person' &&
      [...SELLING_STATES, 'live', 'ended'].includes(e.state) &&
      this.now() >= this.opensAt(e) &&
      this.now() < this.deleteAt(e)
    );
  }
  private doorEvent(e: EventRecord, userId: string): DoorEvent {
    const mine = e.organiserId === userId;
    const open = this.doorOpen(e);
    return {
      id: e.id,
      title: e.input.title,
      coverUrl: this.core.coverOf(e),
      whenLabel: whenLabel(this.start(e), this.end(e)),
      placeLabel: [e.input.venue?.name, e.input.venue?.city].filter(Boolean).join(', '),
      role: mine ? 'organiser' : 'staff',
      roleLabel: mine ? 'Your event' : 'You check tickets',
      open,
      label: open
        ? 'Check-in is open.'
        : e.state === 'cancelled'
          ? 'This event was cancelled.'
          : e.state === 'postponed'
            ? 'Waiting for a new date.'
            : this.now() >= this.deleteAt(e)
              ? 'Check-in is over.'
              : `Check-in opens ${momentLabel(this.opensAt(e))}. Download the guest list before then.`,
    };
  }
  /** The event and the person at the door, or NOT_DOOR_STAFF (the phone then deletes its list). */
  private async door(auth: Auth, id: string) {
    const { user, error } = await this.core.user(auth);
    if (error) return { error };
    const e = this.db.events[id];
    const s = Object.values(this.db.staff).find((x) => x.eventId === id && this.isStaff(x, user));
    if (!e || e.kind !== 'in_person' || (e.organiserId !== user.id && !s))
      return { error: err(403, 'NOT_DOOR_STAFF', 'You don’t check tickets for this event.') };
    if (s && !s.userId) s.userId = user.id;
    return { user, e };
  }
  async doorEvents(auth: Auth): Promise<MockResult<DoorEventPage['data']>> {
    const { user, error } = await this.core.user(auth);
    if (error) return error;
    const mine = Object.values(this.db.events)
      .filter(
        (e) =>
          e.kind === 'in_person' &&
          [...SELLING_STATES, 'postponed', 'live', 'ended'].includes(e.state) &&
          this.now() < this.deleteAt(e) &&
          (e.organiserId === user.id ||
            Object.values(this.db.staff).some((s) => s.eventId === e.id && this.isStaff(s, user))),
      )
      .sort((a, b) => this.start(a) - this.start(b));
    return ok(mine.map((e) => this.doorEvent(e, user.id)));
  }
  private scansOf(eventId: string) {
    return Object.values(this.db.scans)
      .filter((s) => s.eventId === eventId)
      .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  }
  private alertsOf(eventId: string): DoorAlert[] {
    const scans = this.scansOf(eventId);
    return scans
      .filter((s) => s.conflict)
      .reverse()
      .map((s) => {
        const t = this.db.tickets[s.ticketId];
        const first = scans.find((x) => x.ticketId === s.ticketId && x.outcome === 'valid');
        return {
          id: s.id,
          name: t?.holderName ?? 'Unknown ticket',
          code: t?.code ?? '',
          ticketTypeName: t?.typeName ?? '',
          message: first
            ? `Let in at ${timeLabel(first.at)} on ${first.deviceName}, and again at ${timeLabel(s.at)} on ${s.deviceName}.`
            : `Let in at ${timeLabel(s.at)} on ${s.deviceName}, but ${s.note ?? 'the ticket wasn’t valid'}.`,
          at: iso(s.at),
        };
      });
  }
  checkInCounts(e: EventRecord) {
    const guests = this.guestsOf(e.id);
    const inside = guests.filter((t) => t.state === 'checked_in').length;
    return { inside, all: guests.length, label: `${inside} of ${guests.length} in` };
  }
  private statusView(e: EventRecord, userId: string): DoorStatus {
    const share = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
    const { inside, all, label } = this.checkInCounts(e);
    const guests = this.guestsOf(e.id);
    const devices = new Set(this.scansOf(e.id).map((s) => s.deviceId)).size;
    return {
      event: this.doorEvent(e, userId),
      checkedInLabel: label,
      percent: share(inside, all),
      tiers: (e.input.ticketTypes as TicketTypeRecord[])
        .map((type) => {
          const of = guests.filter((t) => t.ticketTypeId === type.id);
          const into = of.filter((t) => t.state === 'checked_in').length;
          return {
            name: type.name,
            label: `${into} of ${of.length}`,
            percent: share(into, of.length),
            any: of.length > 0,
          };
        })
        .filter((t) => t.any)
        .map(({ name, label: l, percent }) => ({ name, label: l, percent })),
      alerts: this.alertsOf(e.id),
      devicesLabel: devices ? `${plural(devices, 'phone')} checking in` : null,
      serverTime: iso(this.now()),
    };
  }
  async doorStatus(auth: Auth, id: string): Promise<MockResult<DoorStatus>> {
    const d = await this.door(auth, id);
    return d.error ?? ok(this.statusView(d.e, d.user.id));
  }
  private stoppedNote(t: TicketRecord) {
    return (
      {
        transfer_pending: 'it’s being sent to someone else',
        transferred_out: 'it was sent to someone else',
        refunded: 'it was refunded',
        cancelled: 'the event was cancelled',
        revoked: 'it was stopped',
      } as Partial<Record<TicketRecord['state'], string>>
    )[t.state];
  }
  private async packView(e: EventRecord): Promise<DoorPack> {
    const cutoff = this.core.cutoffOf(e);
    return {
      eventId: e.id,
      title: e.input.title,
      publicKey: await eventPublicKey(e.id),
      issuedAt: iso(this.now()),
      deleteAt: iso(this.deleteAt(e)),
      syncAgainAfter: this.now() < cutoff ? iso(cutoff) : null,
      checkIdNote: e.input.minimumAge
        ? `Check ID: guests must be ${e.input.minimumAge} or older.`
        : null,
      tickets: this.ticketsOf(e.id).map((t): DoorPackTicket => {
        const first = this.scansOf(e.id).find((s) => s.ticketId === t.id && s.outcome === 'valid');
        return {
          id: t.id,
          code: t.code,
          version: t.version,
          name: t.holderName,
          tier: t.typeName,
          seat: t.seatLabel,
          state: t.state === 'active' ? 'valid' : t.state === 'checked_in' ? 'used' : 'stopped',
          usedLabel: t.checkedInAt
            ? `${timeLabel(t.checkedInAt)}${first ? ` on ${first.deviceName}` : ''}`
            : null,
          note: this.stoppedNote(t) ?? null,
        };
      }),
    };
  }
  async pack(auth: Auth, id: string): Promise<MockResult<DoorPack>> {
    const d = await this.door(auth, id);
    if (d.error) return d.error;
    return this.packOk(d.e)
      ? ok(await this.packView(d.e))
      : invalid('There’s no guest list for this event now.');
  }
  private packOk(e: EventRecord) {
    return [...SELLING_STATES, 'live', 'ended'].includes(e.state) && this.now() < this.deleteAt(e);
  }
  async sync(auth: Auth, id: string, body: Body): Promise<MockResult<DoorSyncResult>> {
    const d = await this.door(auth, id);
    if (d.error) return d.error;
    const { e, user } = d;
    const deviceId = text(body.deviceId, 64);
    const deviceName = text(body.deviceName, 40) || 'A phone';
    const sentAt = typeof body.sentAt === 'string' ? Date.parse(body.sentAt) : NaN;
    const sent = Array.isArray(body.scans) ? (body.scans as Body[]) : null;
    if (!deviceId || Number.isNaN(sentAt) || !sent || sent.length > RULES.scansPerSync)
      return bad('We couldn’t read these scans. Try again.');
    if (e.state === 'cancelled' || !this.packOk(e))
      return invalid('There’s no guest list for this event now.');
    if (sent.length && !this.doorOpen(e)) return invalid(this.doorEvent(e, user.id).label);
    // A phone's clock can be wrong: what counts is how long before "now" each scan happened.
    const now = this.now();
    const scans = sent
      .map((s) => ({
        id: text(s.scanId, 64),
        ticketId: text(s.ticketId, 64),
        version: typeof s.version === 'number' ? s.version : null,
        token: text(s.token, 400) || null,
        method: s.method === 'manual' ? ('manual' as const) : ('qr' as const),
        letIn: s.letIn === true,
        at: Math.min(now, now - (sentAt - Date.parse(String(s.at)))),
      }))
      .sort((a, b) => a.at - b.at);
    if (scans.some((s) => !s.id || !s.ticketId || Number.isNaN(s.at)))
      return bad('We couldn’t read these scans. Try again.');
    const real = new Map<string, Awaited<ReturnType<typeof readTicketToken>>>();
    const key = await eventPublicKey(e.id);
    for (const s of scans) if (s.token) real.set(s.id, await readTicketToken(s.token, key));
    const results: DoorScanResult[] = [];
    let flagged = 0;
    // Synchronous from here: two phones syncing at once can't both win.
    for (const s of scans) {
      const before = this.db.scans[s.id];
      if (!before) {
        const signed = s.token ? real.get(s.id)! : null;
        if (this.judge(e, s, signed, { deviceId, deviceName, staffId: user.id })) flagged += 1;
      } else if (s.letIn && !before.letIn && before.outcome !== 'valid') {
        // Our first answer got lost on the way, so the phone decided alone and let them in.
        Object.assign(before, { letIn: true, conflict: true });
        flagged += 1;
      }
      results.push(this.resultView(this.db.scans[s.id]!));
    }
    await this.core.persist();
    await this.tellConflicts(e, flagged);
    return ok({
      results,
      pack: body.wantPack === true ? await this.packView(e) : null,
      status: this.statusView(e, user.id),
    });
  }
  async tellConflicts(e: EventRecord, flagged: number) {
    if (!flagged || e.organiserKind === 'nexa') return;
    await this.core.notify({
      event: 'event_scan_conflict',
      userId: e.organiserId,
      target: { type: 'event_door', id: e.id },
      productTitle: e.input.title,
      detail:
        flagged === 1
          ? 'One ticket may have let two people in. Tap to see it.'
          : `${flagged} tickets may have let two people in. Tap to see them.`,
    });
  }
  /**
   * One scan against the ticket as it is now. The earliest scan of a ticket is the one that
   * counts. True when somebody got in who shouldn't have.
   */
  judge(
    e: EventRecord,
    s: {
      id: string;
      ticketId: string;
      version: number | null;
      token: string | null;
      method: 'qr' | 'manual';
      letIn: boolean;
      at: number;
    },
    signed: { ticketId: string; version: number } | null,
    by: { deviceId: string; deviceName: string; staffId: string },
  ): boolean {
    const t = this.db.tickets[s.ticketId];
    const record: ScanRecord = {
      id: s.id,
      eventId: e.id,
      ticketId: s.ticketId,
      method: s.method,
      outcome: 'invalid',
      at: s.at,
      ...by,
      letIn: s.letIn,
      conflict: false,
      note: null,
    };
    this.db.scans[s.id] = record;
    const refuse = (outcome: ScanRecord['outcome'], note: string) => {
      // Refused online: nobody went in. Let in offline: the organiser should know.
      Object.assign(record, { outcome, note, conflict: s.letIn });
      return s.letIn;
    };
    if (s.method === 'qr' && (!s.token || !signed || signed.ticketId !== s.ticketId)) {
      const other = s.token ? ticketEventOf(s.token) : null;
      return other && other !== e.id && this.db.events[other]
        ? refuse('wrong_event', 'it’s for another event')
        : refuse('invalid', 'the code isn’t from Nexa');
    }
    if (!t) return refuse('invalid', 'we don’t know this ticket');
    if (t.eventId !== e.id) return refuse('wrong_event', 'it’s for another event');
    const version = signed?.version ?? s.version;
    if (version !== null && version !== t.version)
      return refuse('revoked', this.stoppedNote(t) ?? 'the code is an old one');
    if (t.state === 'active') {
      Object.assign(t, { state: 'checked_in', checkedInAt: s.at });
      Object.assign(record, { outcome: 'valid', letIn: true });
      return false;
    }
    if (t.state !== 'checked_in') return refuse('revoked', this.stoppedNote(t) ?? 'it was stopped');
    const first = this.scansOf(e.id).find((x) => x.ticketId === t.id && x.outcome === 'valid');
    if (!first || first.at <= s.at) return refuse('already_used', 'it was already used');
    // This scan happened first and only reached us later: it wins, the other one is flagged.
    Object.assign(first, { outcome: 'already_used', conflict: true, note: 'it was already used' });
    Object.assign(record, { outcome: 'valid', letIn: true, conflict: false });
    t.checkedInAt = s.at;
    return true;
  }
  private resultView(s: ScanRecord): DoorScanResult {
    const t = this.db.tickets[s.ticketId];
    // A copied or made-up code never tells who the real guest is.
    const same = t && t.eventId === s.eventId && s.outcome !== 'invalid';
    const first = this.scansOf(s.eventId).find(
      (x) => x.ticketId === s.ticketId && x.outcome === 'valid',
    );
    const words: Record<DoorScanResult['outcome'], [string, string]> = {
      valid: ['Valid', 'Let them in.'],
      already_used: [
        'Already checked in',
        first ? `At ${timeLabel(first.at)} on ${first.deviceName}.` : 'This ticket was used.',
      ],
      revoked: ['Not valid any more', `Don’t let them in: ${s.note ?? 'it was stopped'}.`],
      wrong_event: ['Wrong event', 'This ticket is for another event.'],
      invalid: ['Not a real ticket', 'This code isn’t from Nexa.'],
    };
    return {
      scanId: s.id,
      ticketId: s.ticketId,
      outcome: s.outcome,
      title: words[s.outcome][0],
      message: words[s.outcome][1],
      name: same ? t.holderName : null,
      tier: same ? t.typeName : null,
      seat: same ? t.seatLabel : null,
    };
  }

  // ── Attendees ─────────────────────────────────────────────────────────────

  private async attendee(e: EventRecord, t: TicketRecord): Promise<EventAttendee> {
    const r = this.db.reservations[t.reservationId]!;
    // E20: only what this guest agreed to, and the yes doesn't move with a transfer.
    const may = r.shareContacts && !t.fromTicketId && t.holderId === r.userId;
    const u = may ? await this.core.options.auth.findUserById(t.holderId) : undefined;
    return {
      ticketId: t.id,
      name: t.holderName,
      code: t.code,
      ticketTypeName: t.typeName,
      seatLabel: t.seatLabel,
      state: t.state,
      stateLabel: TICKET_STATE_LABEL[t.state],
      checkedInLabel: t.checkedInAt ? `In at ${timeLabel(t.checkedInAt)}` : null,
      answers:
        t.fromTicketId || this.now() > this.end(e) + RULES.answerDays * DAY
          ? []
          : this.core
              .questionsOf(e)
              .filter((q) => r.answers[q.id])
              .map((q) => ({ question: q.label, answer: r.answers[q.id]! })),
      phone: u?.phone ?? null,
      email: u?.email ?? null,
    };
  }
  async attendees(auth: Auth, id: string, query: Map<string, string>) {
    const { e, error } = await this.core.mine(auth, id);
    if (error) return { error };
    const q = query.get('q')?.trim().toLowerCase();
    const status = query.get('status') ?? 'all';
    if (!['all', 'in', 'out'].includes(status)) return { error: bad('Unknown filter.') };
    const rows = this.guestsOf(e.id)
      .filter((t) => status === 'all' || (t.state === 'checked_in') === (status === 'in'))
      .filter((t) => !q || `${t.holderName} ${t.code}`.toLowerCase().includes(q))
      .sort((a, b) => a.holderName.localeCompare(b.holderName) || a.id.localeCompare(b.id));
    const { inside, all } = this.checkInCounts(e);
    return {
      rows: await Promise.all(rows.map((t) => this.attendee(e, t))),
      countLabel: `${inside} of ${all} checked in`,
      contactNote: 'You see a phone number or email only when a guest agreed to share it.',
    };
  }
  async exportAttendees(auth: Auth, id: string): Promise<MockResult<EventAttendeeExport>> {
    const all = await this.attendees(auth, id, new Map());
    if (all.error) return all.error;
    const e = this.db.events[id]!;
    const questions = this.core.questionsOf(e).map((q) => q.label);
    // A cell that starts like a formula would run in a spreadsheet: a quote mark stops it.
    const cell = (v: string | null) => {
      const s = v ?? '';
      return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
    };
    const head = ['Name', 'Ticket', 'Seat', 'Code', 'Status', ...questions, 'Phone', 'Email'];
    const lines = all.rows.map((a) => [
      a.name,
      a.ticketTypeName,
      a.seatLabel,
      a.code,
      a.stateLabel,
      ...questions.map((q) => a.answers.find((x) => x.question === q)?.answer ?? null),
      a.phone,
      a.email,
    ]);
    return ok({
      fileName: `${e.slug}-guests.csv`,
      csv: [head, ...lines].map((row) => row.map(cell).join(',')).join('\r\n'),
      note: 'Phone numbers and emails are only there for guests who agreed. Keep the file private.',
    });
  }

  // ── Money ─────────────────────────────────────────────────────────────────

  /** E1, in words, each with whether it is met. */
  async trustChecks(userId: string) {
    const { compliance, earnings, stores } = this.core.options;
    const account = await earnings.payoutAccountSince(userId);
    const mine = Object.values(this.db.events).filter(
      (e) => e.organiserId === userId && e.organiserKind !== 'nexa',
    );
    const year = this.now() - 365 * DAY;
    const verified = !!(await stores.findStoreRecordByOwner(userId))?.verified;
    const needed = verified ? 1 : RULES.trustedPastEvents;
    const past = mine.filter(
      (e) =>
        e.state === 'settled' &&
        Object.values(this.db.reservations).some((r) => r.eventId === e.id && r.totalKobo > 0),
    ).length;
    return [
      { label: 'Identity verified (Tier 1)', met: (await compliance.tierOf(userId)) >= 1 },
      { label: '18 or older', met: !(await earnings.isMinor(userId)) },
      {
        label: 'Payout account added at least 7 days ago',
        met: account !== null && account <= this.now() - 7 * DAY,
      },
      { label: 'Nothing owed to Nexa', met: (await earnings.eventDebt(userId)) === 0 },
      {
        label: 'No cancelled event and no problem decided against them in 12 months',
        met: !mine.some(
          (e) =>
            (e.cancelledAt ?? 0) > year ||
            Object.values(this.db.reservations).some(
              (r) => r.eventId === e.id && (r.upheldAt ?? 0) > year,
            ),
        ),
      },
      { label: `${plural(needed, 'paid event')} hosted and settled`, met: past >= needed },
    ];
  }
  trustOf(userId: string): TrustRecord {
    return this.db.trust[userId] ?? { mode: 'automatic', version: 1 };
  }
  async isTrusted(userId: string) {
    const { mode } = this.trustOf(userId);
    if (mode === 'removed') return false;
    const checks = await this.trustChecks(userId);
    // Nexa can skip the track record, never identity, age, account or debt.
    const must = mode === 'granted' ? checks.slice(0, 4) : checks;
    return must.every((c) => c.met);
  }
  private earlyOf(eventId: string, state: EarlyPayoutRecord['state']) {
    return Object.values(this.db.earlyPayouts)
      .filter((p) => p.eventId === eventId && p.state === state)
      .reduce((n, p) => n + p.amountKobo, 0);
  }
  /** What can be paid early now (E2), or why nothing can. `skip`: the request being approved. */
  async earlyRoom(e: EventRecord, skip?: EarlyPayoutRecord) {
    const no = (why: string) => ({ kobo: 0, why });
    if (e.organiserKind === 'nexa') return no('Nexa’s own events aren’t paid out.');
    if (!(await this.isTrusted(e.organiserId)))
      return no('Early payouts are for organisers with a track record on Nexa.');
    if (!SELLING_STATES.includes(e.state))
      return no(
        e.state === 'postponed'
          ? 'Early payouts stop while the event waits for a new date.'
          : 'Early payouts are only possible before the event.',
      );
    const opens = this.start(e) - RULES.earlyFromDays * DAY;
    if (this.now() < opens) return no(`You can ask from ${dayLabel(opens)}.`);
    if (this.now() > this.start(e) - RULES.earlyUntilHours * HOUR)
      return no('It’s too close to the event. The rest is paid after it.');
    if (this.openCases(e.id).length) return no('There’s an open problem with this event.');
    const m = await this.money.eventMoney(e.id);
    const used =
      this.earlyOf(e.id, 'paid') +
      this.earlyOf(e.id, 'waiting') -
      (skip?.state === 'waiting' ? skip.amountKobo : 0);
    const cap = Math.min(
      Math.floor((m.netKobo * RULES.earlyPercent) / 100),
      RULES.earlyMaximumKobo,
    );
    const reserve = await this.money.eventReserve();
    const waiting = Object.values(this.db.earlyPayouts)
      .filter((p) => p.state === 'waiting' && p.id !== skip?.id)
      .reduce((n, p) => n + p.amountKobo, 0);
    const room = Math.min(cap - used, reserve.balanceKobo - reserve.outstandingKobo - waiting);
    // Whole naira, and never so little that it isn't worth a payout line.
    const kobo = Math.floor(room / 100) * 100;
    return kobo >= RULES.earlyMinimumKobo
      ? { kobo, why: null }
      : no(
          this.earlyOf(e.id, 'waiting') > 0
            ? 'Nexa is checking your request. We’ll tell you when it’s decided.'
            : used > 0
              ? 'You’ve taken everything that can be paid early for now.'
              : 'There isn’t enough to pay out early yet.',
        );
  }
  private async earlyView(e: EventRecord): Promise<EventEarlyPayout | null> {
    if (!this.core.options.flagOn('eventEarlyPayouts') || e.organiserKind === 'nexa') return null;
    const room = await this.earlyRoom(e);
    const [paid, waiting] = [this.earlyOf(e.id, 'paid'), this.earlyOf(e.id, 'waiting')];
    return {
      available: money(room.kobo),
      canRequest: room.kobo > 0,
      label: room.why ?? 'You can have this before the event.',
      rules: [
        `Up to ${RULES.earlyPercent}% of what you’ve sold, and ${naira(RULES.earlyMaximumKobo)} at most.`,
        `From ${RULES.earlyFromDays} days until ${RULES.earlyUntilHours} hours before the start.`,
        `Above ${naira(RULES.earlyTwoAdminKobo)} Nexa checks it first.`,
        'If the event is cancelled, you pay it back from your other earnings.',
      ],
      taken: paid ? money(paid) : null,
      waiting: waiting ? money(waiting) : null,
    };
  }
  async requestEarly(auth: Auth, id: string, body: Body): Promise<MockResult<EventMoney>> {
    const { e, error } = await this.core.mine(auth, id);
    if (error) return error;
    if (!this.core.options.flagOn('eventEarlyPayouts'))
      return featureOff('Early payouts aren’t available yet.');
    const room = await this.earlyRoom(e);
    if (!room.kobo) return err(409, 'EARLY_PAYOUT_NOT_ALLOWED', room.why!);
    const expected = (body.expectedAmount as { amountKobo?: unknown } | undefined)?.amountKobo;
    if (expected !== room.kobo)
      return err(409, 'PRICE_CHANGED', `It’s now ${naira(room.kobo)}. Check it and try again.`);
    // Written before anything waits, so a second tap finds no room left.
    const p: EarlyPayoutRecord = {
      id: this.core.id('epo'),
      eventId: e.id,
      organiserId: e.organiserId,
      amountKobo: room.kobo,
      state: 'waiting',
      approvals: [],
      requestedAt: this.now(),
      version: 1,
    };
    this.db.earlyPayouts[p.id] = p;
    await this.core.persist();
    if (p.amountKobo <= RULES.earlyTwoAdminKobo) await this.payEarly(p);
    return ok(await this.moneyView(e), 201);
  }
  async payEarly(p: EarlyPayoutRecord) {
    const e = this.db.events[p.eventId]!;
    p.state = 'paid';
    p.version += 1;
    await this.core.persist();
    await this.money.addEarlyPayout({
      id: p.id,
      eventId: e.id,
      organiserId: p.organiserId,
      amountKobo: p.amountKobo,
      title: e.input.title,
    });
    await this.core.notify({
      event: 'event_early_payout',
      userId: p.organiserId,
      target: { type: 'my_event', id: e.id },
      productTitle: e.input.title,
      detail: 'Your early payout was approved. It joins your next weekly payout.',
    });
  }
  private statement(e: EventRecord, m: Awaited<ReturnType<MockEventServer['moneyOf']>>) {
    const over = this.end(e) + RULES.holdHours * HOUR;
    const row = (key: string, label: string, kobo: number, note: string | null = null) => ({
      key,
      label,
      value: naira(kobo),
      note,
    });
    const settled = e.state === 'settled' || e.state === 'cancelled';
    const state: EventStatement['state'] = settled
      ? 'settled'
      : this.openCases(e.id).length
        ? 'frozen'
        : e.state === 'ended' && this.now() >= over
          ? 'checking'
          : 'waiting';
    const label = {
      settled:
        e.state === 'cancelled'
          ? 'The event was cancelled, so every guest was refunded.'
          : 'Settled. The rest is in your Earnings and goes out with the weekly payout.',
      frozen: 'A guest or a bank reported a problem. Your money waits until that’s decided.',
      checking: 'Nobody was checked in, so Nexa looks at this event before paying it out.',
      waiting: `Paid out ${RULES.holdHours} hours after the event, if nobody reports a problem.`,
    }[state];
    return {
      state,
      label,
      releasesAt: state === 'waiting' ? iso(over) : null,
      rows: [
        row('sales', 'Ticket sales', m.grossKobo),
        row('refunds', 'Refunded to guests', -m.refundsKobo),
        row('fee', 'Nexa’s fee', -m.feeKobo),
        ...(m.earlyKobo ? [row('early', 'Already paid early', -m.earlyKobo)] : []),
        ...(m.coveredKobo ? [row('covered', 'Covered by Nexa', m.coveredKobo)] : []),
      ],
      paid: money(Math.max(0, m.netKobo - m.earlyKobo)),
    } satisfies EventStatement;
  }
  async statementOf(e: EventRecord) {
    return this.statement(e, await this.core.moneyOf(e.id));
  }
  async moneyView(e: EventRecord): Promise<EventMoney> {
    const m = await this.core.moneyOf(e.id);
    const sales = await this.core.salesOf(e);
    const used = Object.values(this.db.reservations).filter(
      (r) => r.eventId === e.id && r.state === 'used' && !r.refundedAt,
    );
    const sources = new Map<string, number>();
    for (const r of used) {
      const a = r.orderId ? await this.core.options.orders.attributionOf(r.orderId) : null;
      const label = a?.label ?? r.sourceLabel ?? 'Nexa';
      sources.set(label, (sources.get(label) ?? 0) + 1);
    }
    const owed = e.organiserKind === 'nexa' ? 0 : await this.money.eventDebt(e.organiserId);
    const rows: EventMoneyRow[] = [
      { key: 'places', label: 'Places taken', value: sales.label, note: null },
      { key: 'gross', label: 'Ticket sales', value: naira(m.grossKobo), note: null },
      ...(m.refundsKobo
        ? [{ key: 'refunds', label: 'Refunds', value: naira(-m.refundsKobo), note: null }]
        : []),
      { key: 'fee', label: 'Nexa’s fee', value: naira(-m.feeKobo), note: '5% + ₦10 per order' },
      { key: 'net', label: 'Your share', value: naira(m.netKobo), note: null },
    ];
    return {
      gross: money(m.grossKobo),
      refunds: money(m.refundsKobo),
      fee: money(m.feeKobo),
      net: money(m.netKobo),
      held: money(m.heldKobo),
      rows,
      tiers: sales.tiers,
      promos: Object.values(this.db.promos)
        .filter((p) => p.eventId === e.id)
        .map((p) => {
          const mine = used.filter((r) => r.promoId === p.id);
          return {
            key: p.id,
            label: p.input.code,
            value: plural(mine.length, 'order'),
            note: mine.length
              ? `${naira(mine.reduce((n, r) => n + r.discountKobo, 0))} taken off`
              : null,
          };
        }),
      sources: [...sources]
        .sort((a, b) => b[1] - a[1])
        .map(([label, n]) => ({
          key: label.toLowerCase().replace(/\W+/g, '-'),
          label,
          value: plural(n, 'order'),
          note: null,
        })),
      viewsLabel: plural(e.views ?? 0, 'view'),
      early: await this.earlyView(e),
      statement: this.statement(e, m),
      cancelEffect: [
        m.netKobo || m.grossKobo
          ? `Every guest gets all their money back: ${naira(m.grossKobo - m.refundsKobo)} in total. Nexa gives its fee back too.`
          : 'Every ticket stops working. Nobody has paid, so there’s nothing to refund.',
        ...(m.earlyKobo
          ? [
              `You were paid ${naira(m.earlyKobo)} early. We take it back from your other earnings. What they don’t cover, you owe Nexa.`,
            ]
          : []),
        'Guests are told at once. This can’t be undone.',
      ],
      owedLabel: owed
        ? `You owe Nexa ${naira(owed)} from a cancelled event. We take it from your next earnings.`
        : null,
    };
  }
  async getMoney(auth: Auth, id: string): Promise<MockResult<EventMoney>> {
    const { e, error } = await this.core.mine(auth, id);
    return error ?? ok(await this.moneyView(e));
  }

  // ── The clock ─────────────────────────────────────────────────────────────

  async tick(now: number) {
    let changed = false;
    for (const e of Object.values(this.db.events)) {
      const guests = () => this.guestsOf(e.id);
      if (e.state === 'postponed') {
        e.postponedAt ??= now;
        if (now >= e.postponedAt + RULES.postponeDays * DAY) {
          await this.cancelEvent(
            e,
            'The event had no new date for 30 days, so it was cancelled.',
            'server',
          );
          changed = true;
        }
        continue;
      }
      if (this.joinOpen(e) && !e.joinTold) {
        e.joinTold = true;
        changed = true;
        await this.tellGuests(
          e,
          'event_join_ready',
          `The link is open in your ticket. It starts at ${timeLabel(this.start(e))}.`,
        );
      }
      if (
        !e.earlyTold &&
        SELLING_STATES.includes(e.state) &&
        now >= this.start(e) - RULES.earlyFromDays * DAY &&
        this.core.options.flagOn('eventEarlyPayouts') &&
        (await this.earlyRoom(e)).kobo > 0
      ) {
        e.earlyTold = true;
        changed = true;
        await this.core.notify({
          event: 'event_early_payout',
          userId: e.organiserId,
          target: { type: 'my_event', id: e.id },
          productTitle: e.input.title,
          detail: 'You can have part of your ticket money before the event.',
        });
      }
      if (e.state !== 'ended') continue;
      if (!e.summaryTold) {
        e.summaryTold = true;
        changed = true;
        if (e.kind === 'in_person' && guests().length && e.organiserKind !== 'nexa') {
          const { inside, all } = this.checkInCounts(e);
          await this.core.notify({
            event: 'event_check_in_summary',
            userId: e.organiserId,
            target: { type: 'my_event', id: e.id },
            productTitle: e.input.title,
            detail: `${inside} of ${plural(all, 'guest')} checked in. Thanks for hosting.`,
          });
        }
      }
      if (now < this.end(e) + RULES.holdHours * HOUR || this.openCases(e.id).length) continue;
      const paid = this.ordersOf(e.id).some((r) => r.totalKobo > 0);
      if (this.needsNexa(e)) continue;
      e.state = 'settled';
      changed = true;
      await this.core.persist();
      await this.money.closeEvent(e.id, e.organiserId, e.input.title);
      if (paid && e.organiserKind !== 'nexa')
        await this.core.notify({
          event: 'event_settled',
          userId: e.organiserId,
          target: { type: 'my_event', id: e.id },
          productTitle: e.input.title,
          detail: 'The money is in your Earnings and goes out with your next weekly payout.',
        });
    }
    for (const userId of await this.money.eventDebtors()) await this.money.recoverEventDebt(userId);
    return changed;
  }
  /** E4: a paid event in person where nobody was checked in waits for Nexa. */
  needsNexa(e: EventRecord) {
    return (
      e.state === 'ended' &&
      e.kind === 'in_person' &&
      !e.settleApproved &&
      this.now() >= this.end(e) + RULES.holdHours * HOUR &&
      this.ordersOf(e.id).some((r) => r.totalKobo > 0) &&
      !this.ticketsOf(e.id).some((t) => t.state === 'checked_in')
    );
  }
}
