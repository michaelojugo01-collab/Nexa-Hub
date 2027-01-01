import type {
  AdminActor,
  CampusGroup,
  CampusGroupPage,
  CampusRef,
  EventBlock,
  EventInput,
  EventKind,
  EventOptions,
  EventOrganiser,
  EventOrganiserKind,
  EventOrganiserOption,
  EventQuestion,
  EventSections,
  EventState,
  EventTicket,
  EventTicketState,
  EventTicketSummary,
  EventTicketTransfer,
  EventTicketType,
  EventImageCreated,
  HomeEventSection,
  HostedEvent,
  HostedEventSummary,
  LegalDocumentId,
  LegalDocumentSummary,
  Me,
  MyEvent,
  MyEventSummary,
  PromoCode,
  PromoCodeInput,
  PromoCodePage,
  TicketAvailability,
  TicketCheckoutResult,
  TicketQuote,
  TicketReservation,
  TicketReservationState,
  TicketTransfer,
  TicketTransferState,
  SitemapEntry,
} from '@nexa/api-contract';
import { site, siteUrl } from '@nexa/config/site';

import { maskPhone, type MockAuthServer, type MockResult } from '../auth/server';
import type { MockCampaignServer } from '../campaigns/server';
import type { MockCampusServer } from '../campus/server';
import { ORGANISER_DOCUMENTS, TICKET_DOCUMENTS } from '../compliance/legal-documents';
import type { MockComplianceServer } from '../compliance/server';
import { err, iso, money, naira, ok } from '../earner/shared';
import type { MockEarningsServer } from '../earnings/server';
import { featureOff } from '../feature-off';
import { mockLog as logger } from '../log';
import type { PublishedEvent } from '../notifications/server';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';
import { DELIVERY_AREAS } from '../products/physical';
import { MOCK_UPLOAD_ORIGIN, type MockStoreServer } from '../stores/server';
import { eventFixtures } from './fixtures';
import {
  DAY,
  dayLabel,
  discountOf,
  earlyBirdCount,
  emptyEvent,
  EVENT_CATEGORIES,
  EVENT_RULES as RULES,
  EVENT_STATE_LABEL,
  HOUR,
  MINUTE,
  momentLabel,
  priceLines,
  problemsOf,
  promoLabel,
  PUBLIC_STATES,
  rangeOf,
  REFUND_POLICIES,
  reviewReasons,
  SELLING_STATES,
  TICKET_STATE_LABEL,
  ticketFeeKobo,
  timeLabel,
  TRANSFER_STATE_LABEL,
  WHEN_OPTIONS,
  whenLabel,
  type PricedLine,
  type TicketTypeRecord,
} from './rules';
import { EventDev } from './dev';
import {
  EventPartB,
  type EarlyPayoutRecord,
  type ReviewRecord,
  type ScanRecord,
  type StaffRecord,
  type TrustRecord,
  type UpdateRecord,
} from './part-b';
import { signTicket } from './tokens';

/**
 * R15 (all PROPOSED): events from draft to ended, tickets, reservations, promo codes and transfers.
 * What happens after that is in `part-b.ts`. Diagrams and rules: docs/r15-spec.md.
 *
 * Rules kept here and nowhere else:
 * - a place is taken the moment it is reserved. Counting what is left and writing the reservation
 *   happen in ONE synchronous step (`hold`), so two buyers can never take the last place. The
 *   real server does the same under a lock on the event's row;
 * - a ticket exists only once the orders mock VERIFIED the payment (never the redirect), or at
 *   once when there was nothing to pay;
 * - every price, discount, total and fee is worked out here, once, when the places are held;
 * - anything that changes who may use a ticket raises its version, which kills the old QR;
 * - the join link of an online event is never in an event, a share link or a ticket.
 */
export type EventRecord = {
  id: string;
  slug: string;
  kind: EventKind;
  organiserKind: EventOrganiserKind;
  /** The person in charge: who receives the money. 'nexa' for Nexa's own. */
  organiserId: string;
  groupId: string | null;
  state: EventState;
  input: EventInput;
  images: { id: string; kind: 'cover' | 'photo'; url: string | null }[];
  version: number;
  createdAt: number;
  updatedAt: number;
  reviewNote: string | null;
  publishedAt: number | null;
  /** Dev settings "Sell out": tickets taken off sale, per ticket type. */
  heldBack: Record<string, number>;
  /** Ticket types whose "sold out" message was sent. */
  soldOutTold: string[];
  // ── Part B (optional, so events saved before it still load) ──
  /** E13: a new title or place waiting for Nexa. */
  pendingChange?: { title: string | null; venue: EventInput['venue']; at: number } | null;
  postponedAt?: number | null;
  /** E7, E8: everyone may have their money back until then, whatever the policy. */
  refundWindow?: { until: number; why: 'date' | 'venue' } | null;
  cancelledAt?: number;
  cancelledBy?: 'organiser' | 'nexa' | 'server';
  joinTold?: boolean;
  earlyTold?: boolean;
  summaryTold?: boolean;
  /** E4: Nexa looked at a paid event with no check-ins. */
  settleApproved?: boolean;
  /** Nexa's own events: who made it (somebody else approves it). */
  createdBy?: AdminActor;
  views?: number;
};
type SeatRecord = { id: string; ticketTypeId: string; typeName: string; label: string | null };
export type ReservationRecord = {
  id: string;
  eventId: string;
  userId: string;
  state: TicketReservationState;
  createdAt: number;
  expiresAt: number;
  lines: PricedLine[];
  discountKobo: number;
  totalKobo: number;
  promoId: string | null;
  seats: SeatRecord[];
  names: Record<string, string>;
  answers: Record<string, string>;
  shareContacts: boolean;
  ageConfirmed: boolean;
  orderId: string | null;
  /** "Try again" took the places back: the sweep leaves them alone until the payment starts. */
  graceUntil: number;
  attribution?: unknown;
  // ── Part B ──
  /** The money went back (or the free places did): the places count as free again. */
  refundedAt?: number;
  /** The order its money is recorded under in Earnings (fixtures have no F6 order). */
  paidRef?: string | null;
  /** An open report or bank dispute (F8): it freezes the event's settlement. */
  openCase?: { id: string; kind: 'request' | 'chargeback' } | null;
  /** The event was cancelled while the bank had the payment: refund if the bank gives it back. */
  refundDue?: boolean;
  /** When a problem was decided against the organiser (E1). */
  upheldAt?: number;
  sourceLabel?: string;
};
export type TicketRecord = {
  id: string;
  code: string;
  eventId: string;
  reservationId: string;
  orderId: string | null;
  ticketTypeId: string;
  typeName: string;
  seatLabel: string | null;
  holderId: string;
  holderName: string;
  state: EventTicketState;
  version: number;
  createdAt: number;
  checkedInAt: number | null;
  /** The ticket this one came from, when it was transferred. */
  fromTicketId: string | null;
  reminded: ('day' | 'soon')[];
};
export type TransferRecord = {
  id: string;
  ticketId: string;
  eventId: string;
  fromUserId: string;
  /** One of the two: a Nexa user, or a phone number that claims the link. */
  toUserId: string | null;
  toPhone: string | null;
  state: TicketTransferState;
  createdAt: number;
  expiresAt: number;
  newTicketId: string | null;
  receiverId: string | null;
};
export type PromoRecord = {
  id: string;
  eventId: string;
  input: PromoCodeInput;
  active: boolean;
  createdAt: number;
};
export type CampusGroupRecord = {
  id: string;
  name: string;
  about: string;
  campusId: string;
  userId: string;
  state: CampusGroup['state'];
};
type Db = {
  events: Record<string, EventRecord>;
  reservations: Record<string, ReservationRecord>;
  tickets: Record<string, TicketRecord>;
  transfers: Record<string, TransferRecord>;
  promos: Record<string, PromoRecord>;
  groups: Record<string, CampusGroupRecord>;
  updates: Record<string, UpdateRecord>;
  staff: Record<string, StaffRecord>;
  scans: Record<string, ScanRecord>;
  reviews: Record<string, ReviewRecord>;
  earlyPayouts: Record<string, EarlyPayoutRecord>;
  /** By user id. Absent = by the criteria. */
  trust: Record<string, TrustRecord>;
  reserveVersion: number;
  seeded: boolean;
  earlySeeded?: boolean;
  seq: number;
};
type Options = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  orders: MockOrderServer;
  earnings: MockEarningsServer;
  compliance: MockComplianceServer;
  campus: MockCampusServer;
  campaigns: MockCampaignServer;
  persistence: MockPersistence;
  flagOn: (flag: string) => boolean;
  /** F12's prohibited category list, and its screening words. */
  prohibitedCategory: (slug: string) => string | null;
  screeningHits: (text: string) => string[];
  suspended: (userId: string) => boolean;
  /** F8: the event was cancelled and refunded, so this open request is answered. */
  closeCase: (disputeId: string) => Promise<void>;
};
type Body = Record<string, unknown>;

const HOLDING: TicketReservationState[] = ['held', 'paying', 'used'];
const off = () => featureOff('Events aren’t available yet.');
const noEvent = () => err(404, 'NOT_FOUND', 'We couldn’t find that event.');
const noTicket = () => err(404, 'NOT_FOUND', 'We couldn’t find that ticket.');
const noTransfer = () =>
  err(404, 'NOT_FOUND', 'This ticket isn’t for this account, or the link isn’t right.');
const bad = (message: string) => err(400, 'VALIDATION_ERROR', message);
const invalid = (message = 'That isn’t possible any more. Refresh to see what changed.') =>
  err(409, 'INVALID_STATE', message);
const stale = () =>
  err(409, 'STALE_VERSION', 'This changed since you opened it. Refresh and try again.');
const withDetails = (status: number, code: string, message: string, details: unknown) =>
  ({ status, body: { code, message, details } }) as unknown as MockResult<never>;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const orNull = (v: unknown, max: number) => text(v, max) || null;
const whole = (v: unknown, max = 1_000_000) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= max ? v : null;
const koboOf = (v: unknown) => {
  const n = (v as { amountKobo?: unknown } | null | undefined)?.amountKobo;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n <= 1_000_000_000 ? n : null;
};
const dateOf = (v: unknown) => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? null : iso(t);
};
const listOf = (v: unknown, max: number) =>
  (Array.isArray(v) ? v : []).slice(0, max) as Record<string, unknown>[];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const CANCEL_NOTE =
  'The road around Ikoyi is closed for repairs that morning, so we can’t run safely. Sorry!';
const CODE_LETTERS = 'ACDEFGHJKLMNPQRTUVWXY34679';
const randomCode = (n: number) =>
  Array.from(
    { length: n },
    () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)],
  ).join('');

export class MockEventServer {
  /** Part B: refunds, moving and cancelling, the door, early payouts, settlement, reviews. */
  readonly partB: EventPartB = new EventPartB(this);
  /** Dev settings and the demo scanner. */
  readonly dev = new EventDev(this);
  db: Db = this.fresh();
  private loaded: Promise<void> | null = null;
  notify: (e: PublishedEvent) => Promise<void> = async () => undefined;

  constructor(readonly options: Options) {
    options.auth.onReset(async () => {
      this.db = this.fresh();
      this.loaded = Promise.resolve();
      await options.persistence.clear();
    });
    options.compliance.setEventsOn(() => this.on());
    options.orders.setTicketPolicy({
      stillPayable: (reservationId, orderId) => this.stillPayable(reservationId, orderId),
      ticketIds: async (orderId) => {
        await this.ensureLoaded();
        return this.ticketsOfOrder(orderId).map((t) => t.id);
      },
    });
    options.orders.onFulfilled(async (o) => {
      if (o.type === 'ticket' && o.ticket) await this.onPaid(o.ticket.reservationId, o.id);
    });
  }

  private fresh(): Db {
    return {
      events: {},
      reservations: {},
      tickets: {},
      transfers: {},
      promos: {},
      groups: {},
      updates: {},
      staff: {},
      scans: {},
      reviews: {},
      earlyPayouts: {},
      trust: {},
      reserveVersion: 1,
      seeded: false,
      seq: 1,
    };
  }
  setNotifier(notify: (e: PublishedEvent) => Promise<void>) {
    this.notify = notify;
  }
  on() {
    return this.options.flagOn('events');
  }
  private transfersOn() {
    return this.on() && this.options.flagOn('eventTransfers');
  }
  now() {
    return this.options.earnings.now();
  }
  ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...this.fresh(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = this.fresh();
      });
    return this.loaded;
  }
  async persist() {
    await this.options.persistence.save(JSON.stringify(this.db)).catch(() => undefined);
  }
  id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36).padStart(4, '0')}${randomCode(6).toLowerCase()}`;
  }

  // ── Seeds ─────────────────────────────────────────────────────────────────

  private seeding: Promise<void> | null = null;
  private seed() {
    if (this.db.seeded) return Promise.resolve();
    this.seeding ??= this.seedOnce().finally(() => {
      this.seeding = null;
    });
    return this.seeding;
  }
  private async seedOnce() {
    const db = this.db;
    const now = this.now();
    const { events, sales, promos, groups, scans, updates, reviews, staff, trusted } =
      eventFixtures(now);
    for (const e of events) db.events[e.id] = e;
    for (const p of promos) db.promos[p.id] = p;
    for (const g of groups) db.groups[g.id] = g;
    const paid: Parameters<MockEarningsServer['recordTicketSales']>[0] = [];
    sales.forEach((s, i) => {
      const e = db.events[s.eventId]!;
      const at = now - s.agoDays * DAY;
      const type = this.typeOf(e, s.ticketTypeId)!;
      const lines = priceLines(
        [{ type, quantity: s.quantity, earlySold: this.counts(e, type.id).early }],
        at,
      );
      const totalKobo = lines.reduce((n, l) => n + l.unitKobo * l.quantity, 0);
      const r: ReservationRecord = {
        id: `rsv_fx_${i}`,
        eventId: e.id,
        userId: s.buyerId,
        state: 'used',
        createdAt: at,
        expiresAt: at,
        lines,
        discountKobo: 0,
        totalKobo,
        promoId: null,
        seats: this.seatsOf(lines, `rsv_fx_${i}`),
        names: {},
        answers: {},
        shareContacts: false,
        ageConfirmed: true,
        orderId: null,
        graceUntil: 0,
      };
      r.seats.forEach((seat) => (r.names[seat.id] = s.name));
      db.reservations[r.id] = r;
      this.makeTickets(r, s.name, at, s.ticketIds);
      if (totalKobo > 0)
        paid.push({
          orderId: `ord_fx_evt_${i}`,
          eventId: e.id,
          organiserId: e.organiserId,
          grossKobo: totalKobo,
          feeKobo: ticketFeeKobo(totalKobo, e.organiserKind === 'nexa'),
          title: e.input.title,
          buyerId: s.buyerId,
          at,
        });
      r.paidRef = totalKobo > 0 ? `ord_fx_evt_${i}` : null;
      r.sourceLabel = s.source;
      r.shareContacts = s.contacts ?? false;
      r.answers = s.answers ?? {};
    });
    for (const s of scans) {
      const t = s.ticketId
        ? db.tickets[s.ticketId]
        : Object.values(db.tickets).filter((x) => x.eventId === s.eventId && x.state === 'active')[
            s.nth ?? 0
          ];
      if (!t) continue;
      t.state = 'checked_in';
      t.checkedInAt = s.at;
      const scan = {
        eventId: t.eventId,
        ticketId: t.id,
        method: 'qr' as const,
        staffId: db.events[t.eventId]!.organiserId,
        letIn: true,
      };
      db.scans[`scn_fx_${t.id}`] = {
        ...scan,
        id: `scn_fx_${t.id}`,
        outcome: 'valid',
        at: s.at,
        deviceId: `fx_${s.device}`,
        deviceName: s.device,
        conflict: false,
        note: null,
      };
      if (s.again)
        db.scans[`scn_fx_${t.id}_2`] = {
          ...scan,
          id: `scn_fx_${t.id}_2`,
          outcome: 'already_used',
          at: s.again.at,
          deviceId: `fx_${s.again.device}`,
          deviceName: s.again.device,
          conflict: true,
          note: 'it was already used',
        };
    }
    for (const u of updates) db.updates[u.id] = u;
    for (const r of reviews) db.reviews[r.id] = r;
    for (const s of staff) db.staff[s.id] = s;
    for (const id of trusted) db.trust[id] = { mode: 'granted', version: 2 };
    const sent = db.tickets.tkt_fx_tunde_2;
    if (sent) {
      sent.state = 'transfer_pending';
      sent.version += 1;
      db.transfers.tto_fx_to_chidi = {
        id: 'tto_fx_to_chidi',
        ticketId: sent.id,
        eventId: sent.eventId,
        fromUserId: 'usr_tunde',
        toUserId: 'usr_chidi',
        toPhone: null,
        state: 'pending',
        createdAt: now - 2 * HOUR,
        expiresAt: now + 46 * HOUR,
        newTicketId: null,
        receiverId: null,
      };
    }
    db.seeded = true;
    await this.options.earnings.recordTicketSales(paid);
    await this.options.earnings.setEventReserve(RULES.reserveKobo, now - 60 * DAY);
    // What already happened goes through the same steps as anything new (settled events, the
    // cancelled one and its refunds), but nobody is told about it again.
    const { notify } = this;
    this.notify = async () => {};
    const run = db.events.evt_fx_cancelled;
    if (run) {
      run.state = 'published';
      await this.partB.cancelEvent(run, CANCEL_NOTE, 'organiser');
    }
    await this.partB.tick(now);
    await this.remind(now);
    this.notify = notify;
    await this.persist();
  }

  /** The sample early payout that waits for two people, once the flag is on (now or later). */
  private async seedEarly() {
    const { db } = this;
    const big = db.events.evt_fx_summit;
    if (db.earlySeeded || this.seeding || !db.seeded || !this.options.flagOn('eventEarlyPayouts'))
      return;
    db.earlySeeded = true;
    const room = big ? await this.partB.earlyRoom(big) : null;
    if (big && room?.kobo)
      db.earlyPayouts.epo_fx_1 = {
        id: 'epo_fx_1',
        eventId: big.id,
        organiserId: big.organiserId,
        amountKobo: room.kobo,
        state: 'waiting',
        approvals: [],
        requestedAt: this.now() - 5 * HOUR,
        version: 1,
      };
    await this.persist();
  }

  // ── Places (everything here is synchronous on purpose) ────────────────────

  typeOf(e: EventRecord, id: string) {
    return e.input.ticketTypes.find((t) => t.id === id) as TicketTypeRecord | undefined;
  }
  private holds(eventId: string) {
    return Object.values(this.db.reservations).filter(
      (r) => r.eventId === eventId && HOLDING.includes(r.state) && !r.refundedAt,
    );
  }
  /** Tickets of this type held or sold, and how many of them at the early price. */
  counts(e: EventRecord, typeId: string) {
    let taken = e.heldBack[typeId] ?? 0;
    let early = 0;
    let sold = taken;
    for (const r of this.holds(e.id))
      for (const l of r.lines) {
        if (l.ticketTypeId !== typeId) continue;
        taken += l.quantity;
        if (l.early) early += l.quantity;
        if (r.state === 'used') sold += l.quantity;
      }
    return { taken, early, sold };
  }
  private peopleTaken(e: EventRecord) {
    return e.input.ticketTypes.reduce(
      (n, t) => n + this.counts(e, t.id!).taken * t.seatsPerTicket,
      0,
    );
  }
  /** Tickets of this type that can still be taken, by its own number and the event's places. */
  private left(e: EventRecord, t: TicketTypeRecord) {
    const own = (t.quantity ?? 0) - this.counts(e, t.id).taken;
    const room = Math.floor(((e.input.capacity ?? 0) - this.peopleTaken(e)) / t.seatsPerTicket);
    return Math.max(0, Math.min(own, room));
  }
  private availabilityOf(e: EventRecord, t: TicketTypeRecord): TicketAvailability {
    const now = this.now();
    if (e.state === 'sales_paused') return 'paused';
    if (!['published', 'sold_out'].includes(e.state)) return 'ended';
    if (t.salesStartAt && Date.parse(t.salesStartAt) > now) return 'not_started';
    if (Date.parse(t.salesEndAt ?? e.input.startsAt!) <= now) return 'ended';
    const left = this.left(e, t);
    if (left === 0) return 'sold_out';
    return left <= Math.max(5, Math.floor((t.quantity ?? 0) / 10)) ? 'few_left' : 'on_sale';
  }
  /** published ↔ sold_out. Call after places change. */
  settlePlaces(e: EventRecord) {
    if (!['published', 'sold_out'].includes(e.state)) return;
    const full = e.input.ticketTypes.every((t) => this.left(e, t as TicketTypeRecord) === 0);
    e.state = full ? 'sold_out' : 'published';
  }
  private freeTaken(eventId: string, userId: string) {
    return this.holds(eventId)
      .filter((r) => r.userId === userId)
      .flatMap((r) => r.lines)
      .filter((l) => l.unitKobo === 0)
      .reduce((n, l) => n + l.quantity, 0);
  }
  /** The most this person can choose of one ticket type in one order. */
  private mostOf(e: EventRecord, t: TicketTypeRecord, userId: string | null) {
    if (!['on_sale', 'few_left'].includes(this.availabilityOf(e, t))) return 0;
    const free = t.price
      ? Infinity
      : RULES.freePerPerson - (userId ? this.freeTaken(e.id, userId) : 0);
    return Math.max(0, Math.min(t.perOrderLimit, RULES.ticketsPerOrder, this.left(e, t), free));
  }

  private readSelection(body: Body) {
    const items = new Map<string, number>();
    for (const i of listOf(body.items, 20)) {
      const quantity = whole(i.quantity, RULES.ticketsPerOrder);
      if (typeof i.ticketTypeId !== 'string' || !quantity) return null;
      items.set(i.ticketTypeId, (items.get(i.ticketTypeId) ?? 0) + quantity);
    }
    return items.size ? items : null;
  }

  /** Prices a choice as things stand now, or says why it can't be had. Nothing is written. */
  private price(
    e: EventRecord,
    items: Map<string, number>,
    promoCode: unknown,
    userId: string | null,
  ): { no: MockResult<never> } | { no?: undefined; quote: TicketQuote; draft: PriceDraft } {
    const no = (r: MockResult<never>) => ({ no: r });
    const closed = this.buyBlock(e);
    if (closed) return no(err(409, closed.code, closed.message));
    const chosen: Parameters<typeof priceLines>[0] = [];
    let people = 0;
    let tickets = 0;
    for (const [id, quantity] of items) {
      const type = this.typeOf(e, id);
      if (!type) return no(bad('That ticket isn’t part of this event.'));
      const state = this.availabilityOf(e, type);
      if (state === 'sold_out')
        return no(err(409, 'SOLD_OUT', `${type.name} has just sold out. Choose another ticket.`));
      if (!['on_sale', 'few_left'].includes(state))
        return no(err(409, 'TIER_NOT_ON_SALE', `${type.name} isn’t on sale right now.`));
      const left = this.left(e, type);
      if (quantity > left)
        return no(
          err(409, 'SOLD_OUT', `Only ${left} of ${type.name} ${left === 1 ? 'is' : 'are'} left.`),
        );
      const most = this.mostOf(e, type, userId);
      if (quantity > most)
        return no(
          err(
            409,
            'OVER_ORDER_LIMIT',
            type.price
              ? `You can buy up to ${type.perOrderLimit} of ${type.name} at once.`
              : `Each person can take ${plural(RULES.freePerPerson, 'free ticket')} for this event.`,
          ),
        );
      people += quantity * type.seatsPerTicket;
      tickets += quantity;
      chosen.push({ type, quantity, earlySold: this.counts(e, id).early });
    }
    if (tickets > RULES.ticketsPerOrder)
      return no(
        err(409, 'OVER_ORDER_LIMIT', `One order can hold ${RULES.ticketsPerOrder} tickets.`),
      );
    if (people > (e.input.capacity ?? 0) - this.peopleTaken(e))
      return no(err(409, 'SOLD_OUT', 'There aren’t enough places left for all of these.'));

    const lines = priceLines(chosen, this.now());
    const subtotal = lines.reduce((n, l) => n + l.unitKobo * l.quantity, 0);
    const code = text(promoCode, 20).toUpperCase();
    const found = code ? this.promoFor(e, code, lines, userId) : null;
    const promo = found && 'promo' in found ? found.promo : null;
    const discount = promo ? discountOf(lines, promo.input) : 0;
    const total = subtotal - discount;
    return {
      draft: { lines, discountKobo: discount, totalKobo: total, promoId: promo?.id ?? null },
      quote: this.quoteView(
        e,
        { lines, discountKobo: discount, totalKobo: total, promoId: promo?.id ?? null },
        found && 'problem' in found ? found.problem : null,
      ),
    };
  }
  private promoFor(
    e: EventRecord,
    code: string,
    lines: PricedLine[],
    userId: string | null,
  ): { promo: PromoRecord } | { problem: EventBlock } {
    const no = (c: string, message: string) => ({ problem: { code: c, message } });
    const p = Object.values(this.db.promos).find(
      (x) => x.eventId === e.id && x.active && x.input.code === code,
    );
    if (!p) return no('PROMO_INVALID', 'That code doesn’t work for this event.');
    if (p.input.endsAt && Date.parse(p.input.endsAt) <= this.now())
      return no('PROMO_EXPIRED', 'That code has expired.');
    const uses = this.holds(e.id).filter((r) => r.promoId === p.id);
    if (p.input.maxUses !== null && uses.length >= p.input.maxUses)
      return no('PROMO_LIMIT_REACHED', 'That code has been used up.');
    if (
      userId &&
      p.input.maxPerPerson !== null &&
      uses.filter((r) => r.userId === userId).length >= p.input.maxPerPerson
    )
      return no('PROMO_LIMIT_REACHED', 'You’ve already used that code.');
    if (discountOf(lines, p.input) === 0)
      return no('PROMO_INVALID', 'That code doesn’t work for the tickets you chose.');
    return { promo: p };
  }
  private quoteView(e: EventRecord, d: PriceDraft, promoProblem: EventBlock | null): TicketQuote {
    const promo = d.promoId ? this.db.promos[d.promoId] : undefined;
    return {
      lines: d.lines.map((l) => ({
        ticketTypeId: l.ticketTypeId,
        name: l.name,
        quantity: l.quantity,
        unitPrice: l.unitKobo ? money(l.unitKobo) : null,
        total: money(l.unitKobo * l.quantity),
        note: l.early ? 'Early bird price' : null,
      })),
      subtotal: money(d.lines.reduce((n, l) => n + l.unitKobo * l.quantity, 0)),
      discount: d.discountKobo ? money(d.discountKobo) : null,
      promo: promo
        ? {
            code: promo.input.code,
            label: promoLabel(promo.input, (id) => this.typeOf(e, id)?.name ?? null),
          }
        : null,
      promoProblem,
      total: money(d.totalKobo),
      totalLabel: d.totalKobo ? naira(d.totalKobo) : 'Free',
      free: d.totalKobo === 0,
      people: d.lines.reduce((n, l) => n + l.quantity * l.seats, 0),
    };
  }
  private seatsOf(lines: PricedLine[], id: string): SeatRecord[] {
    const out: SeatRecord[] = [];
    const nth: Record<string, number> = {};
    for (const l of lines)
      for (let q = 0; q < l.quantity; q++) {
        nth[l.ticketTypeId] = (nth[l.ticketTypeId] ?? 0) + 1;
        for (let s = 1; s <= l.seats; s++)
          out.push({
            id: `${id}_s${out.length + 1}`,
            ticketTypeId: l.ticketTypeId,
            typeName: l.name,
            label: l.seats > 1 ? `Group ${nth[l.ticketTypeId]}, seat ${s}` : null,
          });
      }
    return out;
  }

  // ── The clock ─────────────────────────────────────────────────────────────

  private ticking: Promise<void> | null = null;
  /** One at a time: a second call while it runs waits for the same one. */
  async tick() {
    if (!this.on()) return;
    await this.ensureLoaded();
    await this.seed();
    await this.seedEarly();
    this.ticking ??= this.tickOnce().finally(() => {
      this.ticking = null;
    });
    await this.ticking;
  }
  private async tickOnce() {
    const now = this.now();
    let changed = false;
    for (const r of Object.values(this.db.reservations)) {
      if (r.state === 'held' && r.expiresAt <= now) {
        r.state = 'expired';
        changed = true;
      }
      if (r.state !== 'paying') continue;
      const payment = await this.options.orders.paymentState(r.orderId!);
      // Re-read after the wait: paying may have started again meanwhile.
      if ((r.state as string) !== 'paying' || r.graceUntil > now) continue;
      if (payment === 'none' && r.expiresAt <= now) r.state = 'expired';
      else if (payment === 'ended') r.state = r.expiresAt <= now ? 'expired' : 'released';
      else continue;
      changed = true;
    }
    for (const e of Object.values(this.db.events)) {
      const before = e.state;
      const start = e.input.startsAt ? Date.parse(e.input.startsAt) : Infinity;
      const end = e.input.endsAt ? Date.parse(e.input.endsAt) : Infinity;
      if (SELLING_STATES.includes(e.state) && start <= now) e.state = 'live';
      if (e.state === 'live' && end <= now) e.state = 'ended';
      this.settlePlaces(e);
      if (e.state !== before) changed = true;
    }
    for (const t of Object.values(this.db.transfers)) {
      if (t.state !== 'pending') continue;
      const e = this.db.events[t.eventId]!;
      if (t.expiresAt > now && this.cutoffOf(e) > now) continue;
      this.endTransfer(t, 'expired');
      changed = true;
      await this.tellTransfer(
        t.fromUserId,
        t,
        'Nobody accepted it in time. Your ticket is yours again, with a new code.',
      );
    }
    if (await this.remind(now)) changed = true;
    if (await this.partB.tick(now)) changed = true;
    if (changed) await this.persist();
  }
  /** 24 hours and 2 hours before, once per person and event. */
  private async remind(now: number) {
    const told = new Set<string>();
    let changed = false;
    for (const t of Object.values(this.db.tickets)) {
      if (t.state !== 'active') continue;
      const e = this.db.events[t.eventId]!;
      if (!SELLING_STATES.includes(e.state)) continue;
      const left = Date.parse(e.input.startsAt!) - now;
      const due = left <= 2 * HOUR ? 'soon' : left <= DAY ? 'day' : null;
      if (!due || t.reminded.includes(due)) continue;
      t.reminded = due === 'soon' ? ['day', 'soon'] : ['day'];
      changed = true;
      const key = `${t.holderId}:${e.id}`;
      // Bought inside the window: the confirmation already said when it starts.
      if (told.has(key) || now - t.createdAt < HOUR) continue;
      told.add(key);
      await this.notify({
        event: 'event_reminder',
        userId: t.holderId,
        target: { type: 'ticket', id: t.id },
        productTitle: e.input.title,
        detail:
          due === 'soon'
            ? `It starts at ${timeLabel(Date.parse(e.input.startsAt!))}. Open your ticket before you leave.`
            : `It starts on ${momentLabel(Date.parse(e.input.startsAt!))}.`,
      });
    }
    return changed;
  }

  // ── People ────────────────────────────────────────────────────────────────

  async user(authorization: string | undefined) {
    if (!this.on()) return { error: off() };
    await this.tick();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    return error ? { error } : { user };
  }
  /** Signed in or not (public pages). */
  async viewer(authorization: string | undefined) {
    if (!this.on()) return { error: off() };
    await this.tick();
    if (!authorization) return { user: null };
    const { user, error } = await this.options.auth.resolveUser(authorization);
    return error ? { error } : { user };
  }
  private docsFor(userId: string | null, ids: LegalDocumentId[]) {
    return this.options.compliance.missingOf(userId, ids);
  }
  /** Records what was sent; TERMS_REQUIRED (with the documents) when something is missing. */
  private async acceptTerms(
    authorization: string | undefined,
    userId: string,
    body: Body,
    which: LegalDocumentId[],
  ): Promise<MockResult<never> | null> {
    const needed: LegalDocumentSummary[] = await this.docsFor(userId, which);
    if (!needed.length) return null;
    const refused = await this.options.compliance.recordAcceptances(
      userId,
      body.acceptances,
      body.appVersion,
      this.options.auth.deviceOf(authorization),
      needed.map((d) => d.id) as LegalDocumentId[],
    );
    return refused
      ? withDetails(
          409,
          'TERMS_REQUIRED',
          `Read and accept the ${needed.map((d) => d.title).join(' and ')} first.`,
          { documents: needed },
        )
      : null;
  }

  private campusRef(id: string | null): CampusRef | null {
    const c = this.options.campus.campus(id);
    return c ? { id: c.id, shortName: c.shortName } : null;
  }
  private campusOf(e: EventRecord) {
    return e.groupId ? this.campusRef(this.db.groups[e.groupId]?.campusId ?? null) : null;
  }
  /** E17: campus groups' events exist only while the student marketplace is on. */
  private isPublic(e: EventRecord) {
    return (
      PUBLIC_STATES.includes(e.state) &&
      (e.organiserKind !== 'campus_group' || this.options.flagOn('studentMarketplace')) &&
      !this.options.suspended(e.organiserId)
    );
  }
  publicEvent(idOrSlug: string) {
    const e =
      this.db.events[idOrSlug] ?? Object.values(this.db.events).find((x) => x.slug === idOrSlug);
    return e && this.isPublic(e) ? e : null;
  }

  async organiserOf(
    e: Pick<EventRecord, 'organiserKind' | 'organiserId' | 'groupId'>,
  ): Promise<EventOrganiser> {
    const past = Object.values(this.db.events).filter(
      (x) =>
        x.organiserKind === e.organiserKind &&
        x.organiserId === e.organiserId &&
        ['ended', 'settled'].includes(x.state),
    ).length;
    const base = {
      kind: e.organiserKind,
      storeSlug: null,
      avatarUrl: null,
      verified: true,
      eventsLine: past ? plural(past, 'past event') : null,
      ratingLabel: this.partB.ratingLabel(e),
    };
    if (e.organiserKind === 'nexa') return { ...base, name: site.name, badges: ['By Nexa'] };
    if (e.organiserKind === 'brand') {
      const brand = await this.options.campaigns.brandRecord(e.organiserId);
      return { ...base, name: brand?.name ?? 'Brand', badges: ['Brand'] };
    }
    if (e.organiserKind === 'campus_group') {
      const g = e.groupId ? this.db.groups[e.groupId] : undefined;
      return {
        ...base,
        name: g?.name ?? 'Campus group',
        verified: g?.state === 'approved',
        badges: [this.campusRef(g?.campusId ?? null)?.shortName ?? 'Campus'],
      };
    }
    const store = await this.options.stores.findStoreRecordByOwner(e.organiserId);
    const student = this.options.campus.badgeOfUser(e.organiserId);
    return {
      ...base,
      name: store?.name ?? 'Seller',
      avatarUrl: store?.avatarUrl ?? null,
      storeSlug: store?.slug ?? null,
      verified: !!store?.verified,
      badges: student ? [student.label] : [],
    };
  }

  // ── What people see ───────────────────────────────────────────────────────

  private buyBlock(e: EventRecord): EventBlock | null {
    const no = (code: string, message: string) => ({ code, message });
    switch (e.state) {
      case 'published':
        return null;
      case 'sold_out':
        return no('SOLD_OUT', 'Every ticket is taken. If one comes back, it shows here.');
      case 'cancelled':
        return no('EVENT_CANCELLED', 'This event was cancelled.');
      case 'sales_paused':
        return no('EVENT_NOT_PUBLISHED', 'The organiser has paused sales. Check back soon.');
      case 'postponed':
        return no('EVENT_NOT_PUBLISHED', 'This event is being moved to a new date.');
      case 'live':
        return no('EVENT_NOT_PUBLISHED', 'This event has started.');
      default:
        return no('EVENT_NOT_PUBLISHED', 'Tickets for this event aren’t on sale.');
    }
  }
  private priceFrom(e: EventRecord) {
    const now = this.now();
    const prices = e.input.ticketTypes.map((t) =>
      earlyBirdCount(t, 1, this.counts(e, t.id!).early, now)
        ? t.earlyBird!.price.amountKobo
        : (t.price?.amountKobo ?? 0),
    );
    const paid = prices.filter((p) => p > 0);
    return {
      prices,
      lowest: paid.length ? Math.min(...paid) : null,
      free: prices.some((p) => p === 0),
      many: new Set(prices).size > 1,
    };
  }
  private async summary(e: EventRecord): Promise<HostedEventSummary> {
    const { input } = e;
    const start = Date.parse(input.startsAt!);
    const p = this.priceFrom(e);
    const states = input.ticketTypes.map((t) => this.availabilityOf(e, t as TicketTypeRecord));
    const availability: TicketAvailability =
      (['on_sale', 'few_left', 'not_started', 'paused', 'sold_out'] as const).find((s) =>
        states.includes(s),
      ) ?? 'ended';
    const v = input.venue;
    return {
      id: e.id,
      slug: e.slug,
      kind: e.kind,
      title: input.title,
      category:
        EVENT_CATEGORIES.find((c) => c.key === input.categorySlug) ?? EVENT_CATEGORIES.at(-1)!,
      coverUrl: this.coverOf(e),
      startsAt: input.startsAt!,
      endsAt: input.endsAt!,
      whenLabel: whenLabel(start, Date.parse(input.endsAt!)),
      place:
        e.kind === 'online'
          ? { label: 'Online', city: null, stateSlug: null }
          : {
              label: [v?.name, v?.city].filter(Boolean).join(', '),
              city: v?.city ?? null,
              stateSlug: v?.stateSlug ?? null,
            },
      organiser: await this.organiserOf(e),
      priceLabel:
        p.lowest === null
          ? 'Free'
          : p.free
            ? `Free, or from ${naira(p.lowest)}`
            : p.many
              ? `From ${naira(p.lowest)}`
              : naira(p.lowest),
      priceFrom: p.lowest === null ? null : money(p.lowest),
      state: e.state,
      stateLabel: e.state === 'published' ? null : EVENT_STATE_LABEL[e.state],
      availability,
      availabilityLabel: availability === 'few_left' ? 'Few left' : null,
      minimumAge: input.minimumAge,
      campus: this.campusOf(e),
    };
  }
  coverOf(e: EventRecord) {
    return e.images.find((i) => i.kind === 'cover')?.url ?? null;
  }
  private ticketTypeView(e: EventRecord, t: TicketTypeRecord, userId: string | null) {
    const counts = this.counts(e, t.id);
    const early = earlyBirdCount(t, 1, counts.early, this.now()) > 0;
    const now = early ? t.earlyBird!.price : t.price;
    const availability = this.availabilityOf(e, t);
    const left = this.left(e, t);
    const ends = t.earlyBird?.until ? `until ${dayLabel(Date.parse(t.earlyBird.until))}` : null;
    const first = t.earlyBird?.firstTickets ? `first ${t.earlyBird.firstTickets} tickets` : null;
    const view: EventTicketType = {
      id: t.id,
      name: t.name,
      description: t.description,
      perks: t.perks,
      price: now,
      priceLabel: now ? naira(now.amountKobo) : 'Free',
      regularPrice: early ? t.price : null,
      earlyBirdLabel: early ? `Early bird, ${[ends, first].filter(Boolean).join(' or ')}` : null,
      seats: t.seatsPerTicket,
      seatsLabel: t.seatsPerTicket > 1 ? `For ${t.seatsPerTicket} people` : null,
      availability,
      availabilityLabel:
        availability === 'few_left'
          ? `Only ${left} left`
          : availability === 'sold_out'
            ? 'Sold out'
            : availability === 'not_started'
              ? `On sale from ${momentLabel(Date.parse(t.salesStartAt!))}`
              : availability === 'paused'
                ? 'Sales paused'
                : availability === 'ended'
                  ? 'Sales ended'
                  : null,
      maxQuantity: this.mostOf(e, t, userId),
    };
    return view;
  }
  private venueView(e: EventRecord): HostedEvent['venue'] {
    const v = e.input.venue;
    if (e.kind === 'online' || !v) return null;
    const stateName = DELIVERY_AREAS.find((a) => a.slug === v.stateSlug)?.name ?? '';
    const q = encodeURIComponent([v.name, v.address, v.city, stateName, 'Nigeria'].join(', '));
    return {
      ...v,
      stateName,
      fullAddress: [v.address, v.landmark, v.city, stateName.startsWith(v.city) ? null : stateName]
        .filter(Boolean)
        .join(', '),
      mapUrl: `https://www.google.com/maps/search/?api=1&query=${q}`,
    };
  }
  private shareUrl(e: EventRecord) {
    return `${siteUrl}/events/${e.slug}`;
  }
  private calendarOf(e: EventRecord): HostedEvent['calendar'] {
    const stamp = (s: string) => s.replace(/[-:]/g, '').replace(/\.\d+/, '');
    const v = e.input.venue;
    const where = e.kind === 'online' ? 'Online' : [v?.name, v?.address, v?.city].join(', ');
    const [from, to] = [stamp(e.input.startsAt!), stamp(e.input.endsAt!)];
    const safe = (s: string) => s.replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n');
    const q = (o: Record<string, string>) =>
      Object.entries(o)
        .map(([k, x]) => `${k}=${encodeURIComponent(x)}`)
        .join('&');
    return {
      googleUrl: `https://calendar.google.com/calendar/render?${q({
        action: 'TEMPLATE',
        text: e.input.title,
        dates: `${from}/${to}`,
        location: where,
        details: this.shareUrl(e),
      })}`,
      ics: [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        `PRODID:-//${site.name}//Events//EN`,
        'BEGIN:VEVENT',
        `UID:${e.id}@${site.domain}`,
        `DTSTAMP:${stamp(iso(this.now()))}`,
        `DTSTART:${from}`,
        `DTEND:${to}`,
        `SUMMARY:${safe(e.input.title)}`,
        `LOCATION:${safe(where)}`,
        `URL:${this.shareUrl(e)}`,
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    };
  }
  cutoffOf(e: EventRecord) {
    const start = Date.parse(e.input.startsAt!);
    return e.kind === 'online'
      ? start - RULES.joinMinutes * MINUTE
      : Date.parse(e.input.doorsAt ?? e.input.startsAt!) - RULES.transferCutoffMinutes * MINUTE;
  }
  joinNote(e: EventRecord) {
    return `The link opens in your ticket at ${timeLabel(Date.parse(e.input.startsAt!) - RULES.joinMinutes * MINUTE)}, ${RULES.joinMinutes} minutes before the start.`;
  }
  private ageNote(e: EventRecord) {
    return e.input.minimumAge
      ? `For people who are ${e.input.minimumAge} or older. Bring an ID: it’s checked at the door.`
      : null;
  }
  questionsOf(e: EventRecord): EventQuestion[] {
    return e.input.questions.map((q, i) => ({ ...q, id: q.id ?? `q_${i + 1}` }));
  }
  private async detail(e: EventRecord, userId: string | null): Promise<HostedEvent> {
    const { input } = e;
    const policy = input.refundPolicy ?? 'no_refunds';
    const types = input.ticketTypes.map((t) =>
      this.ticketTypeView(e, t as TicketTypeRecord, userId),
    );
    let block = this.buyBlock(e);
    if (!block && types.every((t) => t.maxQuantity === 0))
      block = types.some((t) => ['on_sale', 'few_left'].includes(t.availability))
        ? { code: 'OVER_ORDER_LIMIT', message: 'You have all the tickets one person can take.' }
        : { code: 'TIER_NOT_ON_SALE', message: 'No tickets are on sale right now.' };
    if (!block && input.minimumAge && userId && (await this.options.earnings.isMinor(userId)))
      block = { code: 'NOT_ALLOWED', message: 'This event is for people who are 18 or older.' };
    return {
      ...(await this.summary(e)),
      description: input.description,
      gallery: e.images.filter((i) => i.kind === 'photo' && i.url).map((i) => i.url!),
      lineup: input.lineup,
      doorsAt: input.doorsAt,
      doorsLabel: input.doorsAt ? `Doors open at ${timeLabel(Date.parse(input.doorsAt))}` : null,
      venue: this.venueView(e),
      online:
        e.kind === 'online'
          ? { platform: input.online?.platform ?? '', note: this.joinNote(e) }
          : null,
      ticketTypes: types,
      refundPolicy: { key: policy, ...REFUND_POLICIES[policy] },
      transferRule: this.transfersOn()
        ? {
            allowed: input.transfersAllowed,
            label: input.transfersAllowed
              ? 'You can send a ticket to someone else, free.'
              : 'Tickets for this event can’t be sent to someone else.',
          }
        : null,
      questions: this.questionsOf(e),
      attendeeNamesRequired: input.attendeeNamesRequired,
      ageNote: this.ageNote(e),
      documents: await this.docsFor(userId, TICKET_DOCUMENTS),
      canBuy: !block,
      buyBlock: block,
      notice:
        e.state === 'cancelled'
          ? {
              tone: 'warning',
              title: 'This event was cancelled',
              message: 'Everyone who paid gets all their money back.',
            }
          : e.state === 'postponed'
            ? {
                tone: 'info',
                title: 'This event is being moved',
                message: 'Tickets stay valid. The new date will show here.',
              }
            : e.refundWindow?.why === 'date' && SELLING_STATES.includes(e.state)
              ? {
                  tone: 'info',
                  title: 'New date',
                  message: `It’s now on ${momentLabel(Date.parse(input.startsAt!))}. Tickets bought before still work.`,
                }
              : null,
      myTickets: userId
        ? Object.values(this.db.tickets).filter(
            (t) => t.eventId === e.id && t.holderId === userId && t.state === 'active',
          ).length
        : 0,
      isOrganiser: userId === e.organiserId,
      shareUrl: this.shareUrl(e),
      calendar: this.calendarOf(e),
    };
  }

  // ── Discovery ─────────────────────────────────────────────────────────────

  async eventOptions(authorization: string | undefined): Promise<MockResult<EventOptions>> {
    const { user, error } = await this.viewer(authorization);
    if (error) return error;
    const organisers = user ? await this.organisersFor(user) : [];
    return ok({
      categories: EVENT_CATEGORIES,
      states: DELIVERY_AREAS.map((a) => ({ key: a.slug, label: a.name, description: null })),
      refundPolicies: (Object.keys(REFUND_POLICIES) as (keyof typeof REFUND_POLICIES)[]).map(
        (key) => ({ key, ...REFUND_POLICIES[key] }),
      ),
      when: WHEN_OPTIONS,
      organisers,
      canCreate: organisers.length > 0,
      createBlock:
        user && !organisers.length
          ? { code: 'NOT_ALLOWED', message: 'Open a store first, then you can host events.' }
          : null,
      documents: await this.docsFor(user?.id ?? null, ORGANISER_DOCUMENTS),
      limits: {
        ticketTypes: RULES.maximumTicketTypes,
        perOrder: RULES.ticketsPerOrder,
        questions: RULES.maximumQuestions,
        gallery: RULES.maximumGallery,
        lineup: RULES.maximumLineup,
        minimumPrice: money(RULES.minimumPriceKobo),
        reservationMinutes: RULES.reservationMinutes,
      },
      feeLabel: 'Nexa’s fee is 5% + ₦10 per order, from your side. Buyers pay the price you set.',
      freeFeeLabel: 'Free tickets have no fee.',
      transfersAvailable: this.transfersOn(),
      campusGroups:
        !!user &&
        this.options.flagOn('studentMarketplace') &&
        this.options.campus.isVerified(user.id),
      reviewRule: 'Nexa looks at your first event, and at big, expensive or 18+ ones.',
      questionRule: `Ask up to ${RULES.maximumQuestions} questions. Never ask for ID numbers, bank details or passwords.`,
      onlineRule: `Ticket holders see the link ${RULES.joinMinutes} minutes before the start. Nobody else ever does.`,
      transferRule: this.transfersOn()
        ? `Free transfers, until ${RULES.transferCutoffMinutes / 60} hour before doors open.`
        : null,
    });
  }

  /** On sale or sold out, soonest first. */
  private upcoming() {
    return Object.values(this.db.events)
      .filter((e) => ['published', 'sold_out'].includes(e.state) && this.isPublic(e))
      .sort((a, b) => a.input.startsAt!.localeCompare(b.input.startsAt!));
  }
  private matches(e: EventRecord, f: EventFilters) {
    const start = Date.parse(e.input.startsAt!);
    const range = f.when ? rangeOf(f.when, this.now()) : null;
    const { prices } = this.priceFrom(e);
    const words = `${e.input.title} ${e.input.description} ${e.input.venue?.name ?? ''} ${e.input.venue?.city ?? ''}`;
    return (
      (!f.q || words.toLowerCase().includes(f.q.toLowerCase())) &&
      (!f.state || e.input.venue?.stateSlug === f.state) &&
      (!f.category || e.input.categorySlug === f.category) &&
      (!range || (start >= range[0] && start < range[1])) &&
      (!f.kind || e.kind === f.kind) &&
      (!f.free || prices.includes(0)) &&
      (f.min === undefined || prices.some((p) => p >= f.min!)) &&
      (f.max === undefined || prices.some((p) => p <= f.max!)) &&
      (!f.campus || this.campusOf(e)?.id === f.campus)
    );
  }
  async listEvents(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<MockResult<HostedEventSummary[]>> {
    const { error } = await this.viewer(authorization);
    if (error) return error;
    const count = (k: string) => {
      const v = query.get(k);
      return v && /^\d+$/.test(v) ? Number(v) : undefined;
    };
    const when = query.get('when');
    const kind = query.get('kind');
    if (when && !rangeOf(when, this.now())) return bad('Unknown date filter.');
    if (kind && !['in_person', 'online'].includes(kind)) return bad('Unknown kind of event.');
    const store = query.get('store');
    const owner = store ? this.options.stores.ownerOfSlug(store) : null;
    const filters: EventFilters = {
      q: query.get('q')?.trim(),
      state: query.get('state'),
      category: query.get('category'),
      when,
      kind,
      free: query.get('free') === 'true',
      min: count('minPriceKobo'),
      max: count('maxPriceKobo'),
      campus: query.get('campus'),
    };
    const found = this.upcoming().filter(
      (e) =>
        this.matches(e, filters) &&
        (!store || (!!owner && e.organiserKind === 'seller' && e.organiserId === owner)),
    );
    return ok(await Promise.all(found.map((e) => this.summary(e))));
  }
  async sections(
    authorization: string | undefined,
    state: string | undefined,
  ): Promise<MockResult<EventSections>> {
    const { user, error } = await this.viewer(authorization);
    if (error) return error;
    const area = DELIVERY_AREAS.find((a) => a.slug === (state ?? 'lagos'));
    if (!area) return bad('Choose a state from the list.');
    const campus =
      user && this.options.flagOn('studentMarketplace')
        ? this.campusRef(this.options.campus.viewerCampus(user.id))
        : null;
    const defs: [string, string, EventSections['sections'][number]['filters']][] = [
      ...(campus
        ? [
            ['campus', `At ${campus.shortName}`, { campus: campus.id }] as [
              string,
              string,
              { campus: string },
            ],
          ]
        : []),
      ['weekend', 'This weekend', { when: 'weekend' }],
      ['near_you', `In ${area.name}`, { state: area.slug }],
      ['free', 'Free', { free: true }],
      ['online', 'Online', { kind: 'online' }],
      ['soon', 'Coming up', {}],
    ];
    const sections = await Promise.all(
      defs.map(async ([key, title, filters]) => ({
        key,
        title,
        filters,
        items: await Promise.all(
          this.upcoming()
            .filter((e) => this.matches(e, filters as EventFilters))
            .slice(0, 8)
            .map((e) => this.summary(e)),
        ),
      })),
    );
    return ok({
      state: { key: area.slug, label: area.name, description: null },
      sections: sections.filter((s) => s.items.length),
    });
  }
  /** Home's "Events coming up" (null while off or empty). */
  async homeSection(): Promise<HomeEventSection | null> {
    if (!this.on()) return null;
    await this.tick();
    const items = await Promise.all(
      this.upcoming()
        .slice(0, 8)
        .map((e) => this.summary(e)),
    );
    return items.length
      ? { id: 'sec_events', type: 'events', title: 'Events coming up', items }
      : null;
  }
  /** Public pages for events people can still go to; none while events are off. */
  async sitemapEntries(): Promise<SitemapEntry[]> {
    if (!this.options.flagOn('events')) return [];
    await this.tick();
    return Object.values(this.db.events)
      .filter((e) => this.isPublic(e) && (SELLING_STATES.includes(e.state) || e.state === 'live'))
      .map((e) => ({
        type: 'event',
        path: `/events/${e.slug}`,
        updatedAt: new Date(e.updatedAt).toISOString(),
      }));
  }

  async getEvent(authorization: string | undefined, id: string): Promise<MockResult<HostedEvent>> {
    const { user, error } = await this.viewer(authorization);
    if (error) return error;
    const e = this.publicEvent(id);
    if (!e) return noEvent();
    if (user?.id !== e.organiserId) e.views = (e.views ?? 0) + 1;
    return ok(await this.detail(e, user?.id ?? null));
  }

  // ── Buying ────────────────────────────────────────────────────────────────

  async quote(authorization: string | undefined, id: string, body: Body) {
    const { user, error } = await this.viewer(authorization);
    if (error) return error;
    const e = this.publicEvent(id);
    if (!e) return noEvent();
    const items = this.readSelection(body);
    if (!items) return bad('Choose at least one ticket.');
    const p = this.price(e, items, body.promoCode, user?.id ?? null);
    return p.no ?? ok(p.quote);
  }

  async reserve(
    authorization: string | undefined,
    id: string,
    body: Body,
  ): Promise<MockResult<TicketReservation>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const e = this.publicEvent(id);
    if (!e) return noEvent();
    const items = this.readSelection(body);
    if (!items) return bad('Choose at least one ticket.');
    if (e.input.minimumAge && (await this.options.earnings.isMinor(user.id)))
      return err(403, 'NOT_ALLOWED', 'This event is for people who are 18 or older.');
    // Choosing again gives up what this person held before, unless money is on its way for it.
    const mine = Object.values(this.db.reservations).filter(
      (r) => r.eventId === e.id && r.userId === user.id && ['held', 'paying'].includes(r.state),
    );
    const idle: ReservationRecord[] = [];
    for (const r of mine) {
      const p = r.orderId ? await this.options.orders.paymentState(r.orderId) : 'none';
      if (p === 'none' || p === 'ended') idle.push(r);
    }
    const r = this.hold(e, user, items, body, idle);
    if ('no' in r) return r.no;
    await this.persist();
    return ok(await this.reservationView(r), 201);
  }
  /** The one step that takes places: counts, prices and writes with nothing in between. */
  private hold(
    e: EventRecord,
    user: Pick<Me, 'id'>,
    items: Map<string, number>,
    body: Body,
    giveUp: ReservationRecord[],
  ): ReservationRecord | { no: MockResult<never> } {
    const before = giveUp.map((r) => r.state);
    giveUp.forEach((r) => (r.state = 'released'));
    const keep = (no: MockResult<never>) => {
      giveUp.forEach((r, i) => (r.state = before[i]!));
      return { no };
    };
    const p = this.price(e, items, body.promoCode, user.id);
    if (p.no) return keep(p.no);
    if (p.quote.promoProblem)
      return keep(err(409, p.quote.promoProblem.code, p.quote.promoProblem.message));
    const expected = (body.expectedTotal as { amountKobo?: unknown } | undefined)?.amountKobo;
    if (expected !== p.draft.totalKobo)
      return keep(
        withDetails(
          409,
          'PRICE_CHANGED',
          `The total is now ${p.quote.totalLabel}. Check it and try again.`,
          { quote: p.quote },
        ),
      );
    const now = this.now();
    const id = this.id('rsv');
    const r: ReservationRecord = {
      id,
      eventId: e.id,
      userId: user.id,
      state: 'held',
      createdAt: now,
      expiresAt: now + RULES.reservationMinutes * MINUTE,
      ...p.draft,
      seats: this.seatsOf(p.draft.lines, id),
      names: {},
      answers: {},
      shareContacts: false,
      ageConfirmed: false,
      orderId: null,
      graceUntil: 0,
      attribution: body.attribution,
    };
    this.db.reservations[id] = r;
    this.settlePlaces(e);
    return r;
  }
  private async reservationView(r: ReservationRecord): Promise<TicketReservation> {
    const e = this.db.events[r.eventId]!;
    const policy = e.input.refundPolicy!;
    return {
      id: r.id,
      event: await this.summary(e),
      state: r.state,
      expiresAt: iso(r.expiresAt),
      secondsLeft:
        r.state === 'held' || r.state === 'paying'
          ? Math.max(0, Math.round((r.expiresAt - this.now()) / 1000))
          : 0,
      quote: this.quoteView(e, r, null),
      seats: r.seats.map((s, i) => ({
        id: s.id,
        ticketTypeName: s.typeName,
        label: s.label ? `${s.typeName} · ${s.label}` : `${s.typeName} · Ticket ${i + 1}`,
      })),
      attendeeNamesRequired: e.input.attendeeNamesRequired,
      questions: this.questionsOf(e),
      refundPolicy: { key: policy, ...REFUND_POLICIES[policy] },
      ageNote: this.ageNote(e),
      contactNote: `If you tick this, ${(await this.organiserOf(e)).name} can see your phone number and email, only for this event. Without it they see names and answers.`,
      documents: await this.docsFor(r.userId, TICKET_DOCUMENTS),
      orderId: r.orderId,
    };
  }
  private async myReservation(authorization: string | undefined, id: string) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    const r = this.db.reservations[id];
    return r?.userId === user.id
      ? { user, r }
      : { error: err(404, 'NOT_FOUND', 'We couldn’t find those tickets.') };
  }
  async getReservation(authorization: string | undefined, id: string) {
    const { r, error } = await this.myReservation(authorization, id);
    return error ?? ok(await this.reservationView(r));
  }
  async release(authorization: string | undefined, id: string) {
    const { r, error } = await this.myReservation(authorization, id);
    if (error) return error;
    if (r.state === 'used') return invalid('These tickets are already yours.');
    if (r.state === 'paying') {
      const p = await this.options.orders.paymentState(r.orderId!);
      if (p === 'in_flight' || p === 'paid')
        return invalid('A payment is on its way, so your tickets stay held.');
    }
    if (r.state === 'held' || r.state === 'paying') {
      r.state = 'released';
      this.settlePlaces(this.db.events[r.eventId]!);
      await this.persist();
    }
    return ok(await this.reservationView(r));
  }

  async checkout(
    authorization: string | undefined,
    id: string,
    body: Body,
  ): Promise<MockResult<TicketCheckoutResult>> {
    const { user, r, error } = await this.myReservation(authorization, id);
    if (error) return error;
    const e = this.db.events[r.eventId]!;
    const gone = () =>
      err(
        409,
        'RESERVATION_EXPIRED',
        'Your tickets were released because time ran out. Choose them again.',
      );
    if (e.state === 'cancelled') return err(409, 'EVENT_CANCELLED', 'This event was cancelled.');
    if (r.state === 'used') return invalid('These tickets are already yours.');
    if (!['held', 'paying'].includes(r.state)) return gone();
    if (e.input.minimumAge) {
      if (await this.options.earnings.isMinor(user.id))
        return err(403, 'NOT_ALLOWED', 'This event is for people who are 18 or older.');
      if (body.confirmAge !== true)
        return err(
          409,
          'AGE_CONFIRMATION_REQUIRED',
          `Confirm that everyone is ${e.input.minimumAge} or older.`,
        );
    }
    const names: Record<string, string> = {};
    for (const a of listOf(body.attendees, 200)) {
      const seat = r.seats.find((s) => s.id === a.seatId);
      if (!seat) return bad('One of the names isn’t for these tickets.');
      if (text(a.name, 80)) names[seat.id] = text(a.name, 80);
    }
    if (e.input.attendeeNamesRequired && r.seats.some((s) => (names[s.id] ?? '').length < 2))
      return bad('Add a name for every ticket.');
    const answers: Record<string, string> = {};
    const sent = listOf(body.answers, 20);
    for (const q of this.questionsOf(e)) {
      const answer = text(sent.find((a) => a.questionId === q.id)?.answer, 300);
      if (!answer && q.required) return bad(`Answer “${q.label}”.`);
      if (answer && q.kind === 'choice' && !q.options.includes(answer))
        return bad(`Choose one of the answers to “${q.label}”.`);
      if (answer) answers[q.id] = answer;
    }
    const terms = await this.acceptTerms(authorization, user.id, body, TICKET_DOCUMENTS);
    if (terms) return terms;
    if (!['held', 'paying'].includes(r.state)) return gone();
    Object.assign(r, { names, answers });
    r.shareContacts = body.shareContacts === true;
    r.ageConfirmed = body.confirmAge === true;

    if (r.totalKobo === 0) {
      // Nothing to pay: the tickets exist now. Synchronous, so a double tap can't make two sets.
      r.state = 'used';
      const tickets = this.makeTickets(r, user.displayName || 'Guest', this.now());
      await this.persist();
      await this.confirm(r, tickets);
      return ok({ order: null, ticketIds: tickets.map((t) => t.id) }, 201);
    }
    r.state = 'paying';
    const organiser = await this.organiserOf(e);
    const quote = this.quoteView(e, r, null);
    const order = await this.options.orders.createTicketOrder({
      userId: user.id,
      storeSlug: organiser.storeSlug ?? '',
      // One order per reservation, whatever the key: going back and on again reuses it.
      key: `reservation-${r.id}`,
      priceKobo: r.totalKobo,
      feeKobo: ticketFeeKobo(r.totalKobo, e.organiserKind === 'nexa'),
      attribution: r.attribution,
      ticket: {
        eventId: e.id,
        eventSlug: e.slug,
        eventTitle: e.input.title,
        whenLabel: whenLabel(Date.parse(e.input.startsAt!), Date.parse(e.input.endsAt!)),
        coverUrl: this.coverOf(e),
        organiserName: organiser.name,
        reservationId: r.id,
        lines: quote.lines,
        discount: quote.discount,
        promo: quote.promo,
        refundPolicy: {
          key: e.input.refundPolicy!,
          ...REFUND_POLICIES[e.input.refundPolicy!],
        },
      },
    });
    r.orderId = order.id;
    await this.persist();
    return ok({ order, ticketIds: [] }, 201);
  }

  /** F6 asks before every payment attempt. Places let go by a failed payment are taken again. */
  private async stillPayable(
    reservationId: string,
    orderId: string,
  ): Promise<MockResult<never> | null> {
    await this.tick();
    const r = this.db.reservations[reservationId];
    const e = r && this.db.events[r.eventId];
    const gone = err(
      409,
      'RESERVATION_EXPIRED',
      'Your tickets were released because time ran out. Choose them again.',
    );
    if (!this.on() || !r || !e || r.orderId !== orderId) return gone;
    if (e.state === 'cancelled') return err(409, 'EVENT_CANCELLED', 'This event was cancelled.');
    const now = this.now();
    if (r.state === 'paying') {
      r.graceUntil = now + MINUTE;
      return null;
    }
    if (r.state !== 'released' || r.expiresAt <= now) return gone;
    // Synchronous from here: count, then take.
    const fits =
      r.lines.every((l) => {
        const t = this.typeOf(e, l.ticketTypeId);
        const wanted = r.lines
          .filter((x) => x.ticketTypeId === l.ticketTypeId)
          .reduce((n, x) => n + x.quantity, 0);
        return !!t && this.left(e, t) >= wanted;
      }) && r.seats.length <= (e.input.capacity ?? 0) - this.peopleTaken(e);
    if (!fits || !['published', 'sold_out'].includes(e.state))
      return err(409, 'SOLD_OUT', 'Someone else took these tickets after your payment failed.');
    r.state = 'paying';
    r.graceUntil = now + MINUTE;
    this.settlePlaces(e);
    await this.persist();
    return null;
  }

  /** The orders mock verified the payment. Once per order. */
  private async onPaid(reservationId: string, orderId: string) {
    await this.ensureLoaded();
    const r = this.db.reservations[reservationId];
    const e = r && this.db.events[r.eventId];
    if (!r || !e || r.orderId !== orderId || r.state === 'used') return;
    // Too late: the places were let go (can't happen while payments in flight keep theirs), or
    // the event was cancelled meanwhile. The money is recorded and goes straight back.
    const late = r.state !== 'paying';
    const gone = late || e.state === 'cancelled';
    if (late) logger.warn(`[events] paid after the places were let go: ${orderId} (refunded)`);
    r.state = 'used';
    r.paidRef = orderId;
    if (late) r.refundedAt = this.now();
    const buyer = await this.options.auth.findUserById(r.userId);
    const tickets = late ? [] : this.makeTickets(r, buyer?.displayName || 'Guest', this.now());
    await this.persist();
    await this.options.earnings.recordTicketSales([
      {
        orderId,
        eventId: e.id,
        organiserId: e.organiserId,
        grossKobo: r.totalKobo,
        feeKobo: ticketFeeKobo(r.totalKobo, e.organiserKind === 'nexa'),
        title: e.input.title,
        buyerId: r.userId,
      },
    ]);
    if (gone) {
      r.refundedAt = undefined;
      await this.partB.refundLate(r);
      await this.options.earnings.closeEvent(e.id, e.organiserId, e.input.title);
      return;
    }
    await this.confirm(r, tickets);
  }
  private makeTickets(r: ReservationRecord, buyerName: string, at: number, ids?: string[]) {
    return r.seats.map((s, i) => {
      const t: TicketRecord = {
        id: ids?.[i] ?? this.id('tkt'),
        code: randomCode(8).replace(/(.{4})/, '$1-'),
        eventId: r.eventId,
        reservationId: r.id,
        orderId: r.orderId,
        ticketTypeId: s.ticketTypeId,
        typeName: s.typeName,
        seatLabel: s.label,
        holderId: r.userId,
        holderName: r.names[s.id] ?? buyerName,
        state: 'active',
        version: 1,
        createdAt: at,
        checkedInAt: null,
        fromTicketId: null,
        reminded: [],
      };
      this.db.tickets[t.id] = t;
      return t;
    });
  }
  private async confirm(r: ReservationRecord, tickets: TicketRecord[]) {
    const e = this.db.events[r.eventId]!;
    this.settlePlaces(e);
    await this.notify({
      event: 'ticket_confirmed',
      userId: r.userId,
      target: { type: 'ticket', id: tickets[0]!.id },
      productTitle: e.input.title,
      detail: `${dayLabel(Date.parse(e.input.startsAt!))}. Your ${tickets.length === 1 ? 'ticket is' : `${tickets.length} tickets are`} in Library, under Tickets.`,
    });
    if (e.organiserKind === 'nexa') return;
    const buyer = await this.options.auth.findUserById(r.userId);
    const target = { type: 'my_event' as const, id: e.id };
    await this.notify({
      event: 'event_sale',
      userId: e.organiserId,
      target,
      productTitle: e.input.title,
      detail: `${buyer?.displayName?.split(' ')[0] || 'Someone'} ${r.totalKobo ? 'bought' : 'booked'} ${plural(tickets.length, 'ticket')}`,
    });
    for (const t of e.input.ticketTypes as TicketTypeRecord[]) {
      if (e.soldOutTold.includes(t.id) || this.counts(e, t.id).sold < (t.quantity ?? 0)) continue;
      e.soldOutTold.push(t.id);
      await this.notify({
        event: 'event_sold_out',
        userId: e.organiserId,
        target,
        productTitle: e.input.title,
        detail: `${t.name} is sold out.`,
      });
    }
    await this.persist();
  }

  // ── My tickets ────────────────────────────────────────────────────────────

  private ticketsOfOrder(orderId: string) {
    return Object.values(this.db.tickets).filter(
      (t) => t.orderId === orderId && t.fromTicketId === null,
    );
  }
  private async ticketSummary(t: TicketRecord): Promise<EventTicketSummary> {
    return {
      id: t.id,
      state: t.state,
      stateLabel: TICKET_STATE_LABEL[t.state],
      event: await this.summary(this.db.events[t.eventId]!),
      ticketTypeName: t.typeName,
      seatLabel: t.seatLabel,
      holderName: t.holderName,
    };
  }
  async listTickets(authorization: string | undefined, query: Map<string, string>) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const group = query.get('group');
    if (group && !['upcoming', 'past'].includes(group)) return bad('Unknown group.');
    const orderId = query.get('orderId');
    const upcoming = (t: TicketRecord) =>
      ['active', 'transfer_pending', 'checked_in'].includes(t.state) &&
      !['ended', 'settled', 'cancelled'].includes(this.db.events[t.eventId]!.state);
    const mine = Object.values(this.db.tickets)
      .filter((t) => t.holderId === user.id && (!orderId || t.orderId === orderId))
      .filter((t) => !group || upcoming(t) === (group === 'upcoming'))
      .sort((a, b) => {
        const [x, y] = [a, b].map((t) => this.db.events[t.eventId]!.input.startsAt!);
        return (
          (group === 'past' ? y!.localeCompare(x!) : x!.localeCompare(y!)) ||
          a.createdAt - b.createdAt
        );
      });
    return ok(await Promise.all(mine.map((t) => this.ticketSummary(t))));
  }
  private transferOf(t: TicketRecord) {
    return Object.values(this.db.transfers).find(
      (x) => x.ticketId === t.id && x.state === 'pending',
    );
  }
  /** Why this ticket can't be sent now, or null. */
  private transferBlock(t: TicketRecord): EventBlock | null {
    const e = this.db.events[t.eventId]!;
    const no = (code: string, message: string) => ({ code, message });
    if (e.state === 'cancelled') return no('EVENT_CANCELLED', 'This event was cancelled.');
    if (t.state === 'checked_in')
      return no('TICKET_ALREADY_USED', 'This ticket has been used, so it can’t be sent.');
    if (!['active', 'transfer_pending'].includes(t.state))
      return no('TICKET_REVOKED', 'This ticket isn’t valid any more.');
    if (!e.input.transfersAllowed)
      return no('TRANSFER_DISABLED', 'Tickets for this event can’t be sent to someone else.');
    if (this.cutoffOf(e) <= this.now())
      return no('TRANSFER_CUTOFF_PASSED', 'It’s too close to the start to send this ticket.');
    return null;
  }
  async ticketView(t: TicketRecord): Promise<EventTicket> {
    const e = this.db.events[t.eventId]!;
    const start = Date.parse(e.input.startsAt!);
    const policy = e.input.refundPolicy!;
    let transfer: EventTicketTransfer | null = null;
    if (this.transfersOn()) {
      const no = this.transferBlock(t);
      const pending = this.transferOf(t);
      transfer = {
        allowed: !no && !pending,
        label:
          no?.message ?? `You can send it to someone else until ${momentLabel(this.cutoffOf(e))}.`,
        pending: pending ? await this.transferView(pending, t.holderId) : null,
      };
    }
    const lines: Record<EventTicketState, string> = {
      active:
        e.kind === 'online' ? 'You’re booked in.' : 'Show this code at the door. One entry only.',
      transfer_pending:
        'The code stopped working when you sent it. You get a new one if it comes back.',
      transferred_out: 'Someone else has this ticket now.',
      checked_in: t.checkedInAt ? `Used on ${momentLabel(t.checkedInAt)}.` : 'Used.',
      refunded: 'Your money is on its way back.',
      cancelled: 'The event was cancelled. If you paid, you get all your money back.',
      revoked: 'This ticket was stopped. Contact us if you think that’s wrong.',
    };
    return {
      ...(await this.ticketSummary(t)),
      code: t.code,
      token:
        t.state === 'active' && e.kind === 'in_person'
          ? await signTicket({ id: t.id, eventId: e.id, version: t.version })
          : null,
      version: t.version,
      statusLine:
        t.state === 'active' && ['ended', 'settled'].includes(e.state)
          ? 'This event is over.'
          : lines[t.state],
      doorsLabel: e.input.doorsAt
        ? `Doors open at ${timeLabel(Date.parse(e.input.doorsAt))}`
        : null,
      venue: this.venueView(e),
      join:
        e.kind === 'online'
          ? {
              open: this.partB.joinOpen(e) && ['active', 'checked_in'].includes(t.state),
              opensAt: iso(start - RULES.joinMinutes * MINUTE),
              label: this.partB.joinOpen(e)
                ? 'It’s open now. The link is only for you.'
                : this.joinNote(e),
            }
          : null,
      checkIdNote: this.ageNote(e),
      refundPolicy: { key: policy, ...REFUND_POLICIES[policy] },
      transfer,
      orderId: t.orderId && t.fromTicketId === null ? t.orderId : null,
      checkedInAt: t.checkedInAt ? iso(t.checkedInAt) : null,
      keepUntil: iso(Date.parse(e.input.endsAt!) + RULES.keepTicketHours * HOUR),
      calendar: this.calendarOf(e),
      ...(await this.partB.ticketExtras(t)),
    };
  }
  async myTicket(authorization: string | undefined, id: string) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    const t = this.db.tickets[id];
    return t?.holderId === user.id ? { user, t } : { error: noTicket() };
  }
  async getTicket(authorization: string | undefined, id: string) {
    const { t, error } = await this.myTicket(authorization, id);
    return error ?? ok(await this.ticketView(t));
  }

  // ── Transfers ─────────────────────────────────────────────────────────────

  /** The ticket comes back to its holder with a new version, so the old QR stays dead. */
  private endTransfer(t: TransferRecord, state: 'cancelled' | 'declined' | 'expired') {
    t.state = state;
    const ticket = this.db.tickets[t.ticketId]!;
    if (ticket.state !== 'transfer_pending') return;
    ticket.version += 1;
    ticket.state = this.db.events[t.eventId]!.state === 'cancelled' ? 'cancelled' : 'active';
  }
  private async tellTransfer(userId: string, t: TransferRecord, detail: string) {
    await this.notify({
      event: 'ticket_transfer',
      userId,
      target: { type: 'ticket_transfer', id: t.id },
      productTitle: this.db.events[t.eventId]!.input.title,
      detail,
    });
  }
  async nameOf(userId: string) {
    const u = await this.options.auth.findUserById(userId);
    return u?.displayName || u?.username || 'Someone';
  }
  private async transferView(t: TransferRecord, viewerId: string): Promise<TicketTransfer> {
    const ticket = this.db.tickets[t.ticketId]!;
    const e = this.db.events[t.eventId]!;
    const sent = t.fromUserId === viewerId;
    const pending = t.state === 'pending';
    const until = momentLabel(Math.min(t.expiresAt, this.cutoffOf(e)));
    const other = sent
      ? t.toUserId
        ? await this.nameOf(t.toUserId)
        : maskPhone(t.toPhone!)
      : await this.nameOf(t.fromUserId);
    const message = sent
      ? {
          pending: t.toPhone
            ? `Share the link with them. Only that phone number can take the ticket, until ${until}.`
            : `They have until ${until} to accept. Your code doesn’t work while you wait.`,
          accepted: 'They have the ticket now, with their own code.',
          cancelled: 'You took it back. Your ticket has a new code.',
          declined: 'They said no. Your ticket is yours again, with a new code.',
          expired: 'Nobody accepted it in time. Your ticket has a new code.',
        }[t.state]
      : {
          pending: `Accept it by ${until}. You get your own code. It’s free.`,
          accepted: 'The ticket is yours.',
          cancelled: 'They took the ticket back.',
          declined: 'You turned this ticket down.',
          expired: 'This ticket wasn’t accepted in time.',
        }[t.state];
    return {
      id: t.id,
      state: t.state,
      stateLabel: TRANSFER_STATE_LABEL[t.state],
      direction: sent ? 'sent' : 'received',
      ticketId: sent ? t.ticketId : t.newTicketId,
      event: await this.summary(e),
      ticketTypeName: ticket.typeName,
      seatLabel: ticket.seatLabel,
      otherName: other,
      message,
      expiresAt: iso(Math.min(t.expiresAt, this.cutoffOf(e))),
      inviteUrl: sent && pending && t.toPhone ? `${siteUrl}/ticket-transfers/${t.id}` : null,
      ageNote: sent ? null : this.ageNote(e),
      documents: sent ? [] : await this.docsFor(viewerId, TICKET_DOCUMENTS),
      can: { accept: !sent && pending, cancel: pending },
    };
  }
  /** A username or a phone number. Never says whether a number has an account (E10). */
  async personFrom(
    body: Body,
  ): Promise<{ no: MockResult<never> } | { userId: string | null; phone: string | null }> {
    const username = text(body.username, 40).replace(/^@/, '').toLowerCase();
    const digits = text(body.phone, 30).replace(/[\s()-]/g, '');
    if (!!username === !!digits) return { no: bad('Enter a username or a phone number.') };
    if (username) {
      const to = await this.options.auth.findUserByUsername(username);
      return to
        ? { userId: to.id, phone: null }
        : { no: bad('We couldn’t find that username. Check the spelling.') };
    }
    const m = /^(?:\+?234|0)([789][01]\d{8})$/.exec(digits);
    return m
      ? { userId: null, phone: `+234${m[1]}` }
      : { no: bad('Enter a Nigerian phone number, like 0803 123 4567.') };
  }
  async startTransfer(
    authorization: string | undefined,
    id: string,
    body: Body,
  ): Promise<MockResult<TicketTransfer>> {
    const { user, t, error } = await this.myTicket(authorization, id);
    if (error) return error;
    if (!this.transfersOn()) return featureOff('Ticket transfers aren’t available yet.');
    const who = await this.personFrom(body);
    if ('no' in who) return who.no;
    const { userId: toUserId, phone: toPhone } = who;
    if (toUserId === user.id || (toPhone && toPhone === user.phone))
      return err(409, 'OWN_TICKET', 'This is already your ticket.');
    // Synchronous from here, so two taps can't send one ticket twice.
    const no = this.transferBlock(t);
    if (no) return err(409, no.code, no.message);
    if (t.state !== 'active') return invalid('You’ve already sent this ticket.');
    const now = this.now();
    t.state = 'transfer_pending';
    t.version += 1;
    // The id is also the code in an invite link, so it can't be guessed.
    const transfer: TransferRecord = {
      id: `tto_${randomCode(20).toLowerCase()}`,
      ticketId: t.id,
      eventId: t.eventId,
      fromUserId: user.id,
      toUserId,
      toPhone,
      state: 'pending',
      createdAt: now,
      expiresAt: now + RULES.transferHours * HOUR,
      newTicketId: null,
      receiverId: null,
    };
    this.db.transfers[transfer.id] = transfer;
    await this.persist();
    if (toUserId)
      await this.tellTransfer(
        toUserId,
        transfer,
        `${await this.nameOf(user.id)} is sending you a ticket.`,
      );
    return ok(await this.transferView(transfer, user.id), 201);
  }
  private isFor(t: TransferRecord, user: Pick<Me, 'id' | 'phone'>) {
    if (t.receiverId) return t.receiverId === user.id;
    return t.toUserId ? t.toUserId === user.id : !!user.phone && t.toPhone === user.phone;
  }
  private async seenTransfer(authorization: string | undefined, id: string) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    if (!this.transfersOn()) return { error: featureOff('Ticket transfers aren’t available yet.') };
    const t = this.db.transfers[id];
    // E10: the same answer for a wrong code and for somebody else's ticket.
    return t && (t.fromUserId === user.id || this.isFor(t, user))
      ? { user, t }
      : { error: noTransfer() };
  }
  async listTransfers(authorization: string | undefined) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (!this.transfersOn()) return featureOff('Ticket transfers aren’t available yet.');
    const mine = Object.values(this.db.transfers)
      .filter((t) => t.state === 'pending' && (t.fromUserId === user.id || this.isFor(t, user)))
      .sort((a, b) => b.createdAt - a.createdAt);
    return ok(await Promise.all(mine.map((t) => this.transferView(t, user.id))));
  }
  async getTransfer(authorization: string | undefined, id: string) {
    const { user, t, error } = await this.seenTransfer(authorization, id);
    return error ?? ok(await this.transferView(t, user.id));
  }
  async acceptTransfer(
    authorization: string | undefined,
    id: string,
    body: Body,
  ): Promise<MockResult<EventTicket>> {
    const { user, t, error } = await this.seenTransfer(authorization, id);
    if (error) return error;
    if (t.fromUserId === user.id) return err(403, 'NOT_ALLOWED', 'You sent this ticket.');
    const e = this.db.events[t.eventId]!;
    const closed = () => {
      if (e.state === 'cancelled') return err(409, 'EVENT_CANCELLED', 'This event was cancelled.');
      if (t.state !== 'pending') return invalid('This ticket isn’t waiting for you any more.');
      if (this.cutoffOf(e) <= this.now())
        return err(
          409,
          'TRANSFER_CUTOFF_PASSED',
          'It’s too close to the start to take this ticket.',
        );
      return null;
    };
    const no = closed();
    if (no) return no;
    if (e.input.minimumAge) {
      if (await this.options.earnings.isMinor(user.id))
        return err(403, 'NOT_ALLOWED', 'This event is for people who are 18 or older.');
      if (body.confirmAge !== true)
        return err(
          409,
          'AGE_CONFIRMATION_REQUIRED',
          `Confirm that you are ${e.input.minimumAge} or older.`,
        );
    }
    const terms = await this.acceptTerms(authorization, user.id, body, TICKET_DOCUMENTS);
    if (terms) return terms;
    const late = closed();
    if (late) return late;
    const fresh = this.moveTicket(this.db.tickets[t.ticketId]!, user);
    Object.assign(t, { state: 'accepted', newTicketId: fresh.id, receiverId: user.id });
    await this.persist();
    await this.tellTransfer(t.fromUserId, t, `${fresh.holderName} accepted your ticket.`);
    return ok(await this.ticketView(fresh));
  }
  /** Synchronous: one ticket out (its code stops), one in for the new holder. */
  moveTicket(
    old: TicketRecord,
    to: { id: string; displayName?: string | null; username?: string | null },
  ) {
    old.state = 'transferred_out';
    old.version += 1;
    const fresh: TicketRecord = {
      ...old,
      id: this.id('tkt'),
      code: randomCode(8).replace(/(.{4})/, '$1-'),
      holderId: to.id,
      holderName: to.displayName || to.username || 'Guest',
      state: 'active',
      version: 1,
      createdAt: this.now(),
      fromTicketId: old.id,
      reminded: [],
    };
    this.db.tickets[fresh.id] = fresh;
    return fresh;
  }
  async cancelTransfer(authorization: string | undefined, id: string) {
    const { user, t, error } = await this.seenTransfer(authorization, id);
    if (error) return error;
    const sender = t.fromUserId === user.id;
    if (t.state !== 'pending') return invalid('This ticket has already moved on.');
    this.endTransfer(t, sender ? 'cancelled' : 'declined');
    if (!sender) t.receiverId = user.id;
    await this.persist();
    if (!sender)
      await this.tellTransfer(
        t.fromUserId,
        t,
        'They said no. Your ticket is yours again, with a new code.',
      );
    return ok(await this.transferView(t, user.id));
  }

  // ── Organisers ────────────────────────────────────────────────────────────

  /** E15, E16: paid tickets need a verified adult with somewhere to be paid. */
  async paidBlock(kind: EventOrganiserKind, userId: string): Promise<EventBlock | null> {
    if (kind === 'nexa') return null;
    if (await this.options.earnings.isMinor(userId))
      return {
        code: 'NOT_ALLOWED',
        message: 'You’re under 18, so you can host free events for now.',
      };
    const verified = (await this.options.compliance.tierOf(userId)) >= 1;
    const account = (await this.options.earnings.setupFacts(userId)).hasAccount;
    // E3: no new paid events while money from a cancelled one is owed.
    if (await this.options.earnings.eventDebt(userId))
      return {
        code: 'NOT_ALLOWED',
        message: 'You owe Nexa money from a cancelled event. Free events are fine until it’s paid.',
      };
    if (verified && account) return null;
    return {
      code: 'IDENTITY_REQUIRED',
      message: !verified
        ? 'Verify your identity before you sell paid tickets. Free events are fine now.'
        : 'Add a payout account before you sell paid tickets. Free events are fine now.',
    };
  }
  private async organisersFor(user: Me): Promise<EventOrganiserOption[]> {
    const out: EventOrganiserOption[] = [];
    const add = async (
      kind: EventOrganiserKind,
      id: string,
      name: string,
      avatarUrl: string | null,
    ) =>
      out.push({
        kind,
        id,
        name,
        avatarUrl,
        paidBlock: await this.paidBlock(kind, user.id),
        reviewNote: this.isFirst(kind, user.id) ? 'Nexa looks at your first event.' : null,
      });
    const store = user.roles.includes('seller')
      ? await this.options.stores.findStoreRecordByOwner(user.id)
      : undefined;
    if (store) await add('seller', store.id, store.name, store.avatarUrl ?? null);
    if (this.options.flagOn('brandAccounts')) {
      const brand = await this.options.campaigns.brandRecord(user.id);
      if (brand?.state === 'approved') await add('brand', user.id, brand.name, null);
    }
    if (this.options.flagOn('studentMarketplace') && this.options.campus.isVerified(user.id))
      for (const g of Object.values(this.db.groups))
        if (g.userId === user.id && g.state !== 'rejected')
          await add('campus_group', g.id, g.name, null);
    return out;
  }
  isFirst(kind: EventOrganiserKind, organiserId: string) {
    return !Object.values(this.db.events).some(
      (e) => e.organiserKind === kind && e.organiserId === organiserId && e.publishedAt !== null,
    );
  }
  /** The optional checklist item "Host your first event". */
  async hasHosted(userId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.events).some(
      (e) => e.organiserId === userId && e.publishedAt !== null,
    );
  }

  async mine(authorization: string | undefined, id: string, version?: unknown) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    const e = this.db.events[id];
    if (!e || e.organiserId !== user.id) return { error: noEvent() };
    if (version !== undefined && version !== e.version) return { error: stale() };
    return { user, e };
  }
  touch(e: EventRecord) {
    e.version += 1;
    e.updatedAt = this.now();
  }
  async myView(e: EventRecord): Promise<MyEvent> {
    const { input, state } = e;
    const draft = state === 'draft';
    const missing = draft ? problemsOf(e.kind, input, !!this.coverOf(e), this.now()) : [];
    const reasons = reviewReasons(
      input,
      this.isFirst(e.organiserKind, e.organiserId),
      this.options.screeningHits(`${input.title} ${input.description}`).length > 0,
    );
    const paidBlock = await this.paidBlock(e.organiserKind, e.organiserId);
    const paid = input.ticketTypes.some((t) => t.price);
    const ready = !!input.startsAt && !!input.endsAt && !!input.title.trim();
    const stateLine: Partial<Record<EventState, string>> = {
      draft: e.reviewNote ? 'Nexa asked for a few changes.' : 'Only you can see it.',
      in_review: 'Nexa is looking at it. We’ll tell you as soon as it’s decided.',
      rejected: 'Nexa didn’t approve this event.',
      published: 'People can get tickets now.',
      sales_paused: 'Nobody can get new tickets. Tickets people have stay valid.',
      sold_out: 'Every ticket is taken.',
      live: 'It’s on right now.',
      ended: 'It’s over. Thanks for hosting.',
      settled: 'It’s over and the money is settled.',
      cancelled: 'This event was cancelled and every guest refunded.',
      postponed: 'Waiting for a new date.',
    };
    return {
      id: e.id,
      slug: e.slug,
      kind: e.kind,
      organiser: await this.organiserOf(e),
      state,
      stateLabel: draft && e.reviewNote ? 'Changes asked' : EVENT_STATE_LABEL[state],
      stateLine: stateLine[state] ?? '',
      version: e.version,
      input,
      images: e.images,
      missing,
      review: { needed: reasons.length > 0, reasons },
      reviewNote: e.reviewNote,
      preview: ready ? await this.detail(e, null) : null,
      sales: PUBLIC_STATES.includes(state) ? await this.salesOf(e) : null,
      campus: this.campusOf(e),
      can: {
        edit: draft,
        submit: draft && !missing.length && !(paid && paidBlock),
        pause: state === 'published' || state === 'sold_out',
        resume: state === 'sales_paused',
        delete: draft,
        promoCodes: paid && ['draft', 'in_review', ...SELLING_STATES].includes(state),
        changeDetails: [...SELLING_STATES, 'postponed'].includes(state),
        postpone: SELLING_STATES.includes(state),
        setNewDate: state === 'postponed',
        cancel: [...SELLING_STATES, 'postponed'].includes(state),
        sendUpdate: [...SELLING_STATES, 'postponed', 'live', 'ended'].includes(state),
        checkIn: e.kind === 'in_person' && [...SELLING_STATES, 'live'].includes(state),
        staff: this.partB.canStaff(e),
        attendees: PUBLIC_STATES.includes(state),
        money: PUBLIC_STATES.includes(state),
      },
      pendingChange: this.pendingView(e),
      detailsNote: [...SELLING_STATES, 'postponed'].includes(state)
        ? 'Guests are told when you save. A new name or place goes to Nexa first, and a new place lets guests ask for their money back.'
        : null,
      paidBlock: paid ? paidBlock : null,
      documents: await this.docsFor(e.organiserId, ORGANISER_DOCUMENTS),
    };
  }
  pendingView(e: EventRecord): MyEvent['pendingChange'] {
    const c = e.pendingChange;
    return c
      ? {
          title: c.title,
          venueLabel: c.venue ? [c.venue.name, c.venue.address, c.venue.city].join(', ') : null,
          label: 'Nexa is checking this change. Guests still see the old one.',
        }
      : null;
  }
  moneyOf(eventId: string) {
    return this.options.earnings.eventMoney(eventId);
  }
  async salesOf(e: EventRecord): Promise<NonNullable<MyEvent['sales']>> {
    const types = e.input.ticketTypes as TicketTypeRecord[];
    const share = (n: number, of: number) => (of ? Math.min(100, Math.round((n / of) * 100)) : 0);
    const people = types.reduce((n, t) => n + this.counts(e, t.id).sold * t.seatsPerTicket, 0);
    const capacity = e.input.capacity ?? 0;
    const m = await this.options.earnings.eventMoney(e.id);
    return {
      label: `${people} of ${capacity} places`,
      percent: share(people, capacity),
      tiers: types.map((t) => {
        const { sold } = this.counts(e, t.id);
        return {
          ticketTypeId: t.id,
          name: t.name,
          label: `${sold} of ${t.quantity ?? 0}`,
          percent: share(sold, t.quantity ?? 0),
        };
      }),
      gross: money(m.grossKobo),
      fee: money(m.feeKobo),
      net: money(m.netKobo),
      heldNote: 'We keep this safe until the event is over. Then it goes to your Earnings.',
    };
  }
  async listMine(authorization: string | undefined): Promise<MockResult<MyEventSummary[]>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const mine = Object.values(this.db.events)
      .filter((e) => e.organiserId === user.id)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return ok(
      await Promise.all(
        mine.map(async (e) => ({
          id: e.id,
          title: e.input.title || 'Untitled event',
          kind: e.kind,
          coverUrl: this.coverOf(e),
          organiser: await this.organiserOf(e),
          state: e.state,
          stateLabel:
            e.state === 'draft' && e.reviewNote ? 'Changes asked' : EVENT_STATE_LABEL[e.state],
          whenLabel:
            e.input.startsAt && e.input.endsAt
              ? whenLabel(Date.parse(e.input.startsAt), Date.parse(e.input.endsAt))
              : null,
          salesLabel: PUBLIC_STATES.includes(e.state) ? (await this.salesOf(e)).label : null,
        })),
      ),
    );
  }
  async createEvent(authorization: string | undefined, body: Body): Promise<MockResult<MyEvent>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (body.kind !== 'in_person' && body.kind !== 'online')
      return bad('Choose in person or online.');
    const as = (await this.organisersFor(user)).find(
      (o) => o.kind === body.organiserKind && o.id === body.organiserId,
    );
    if (!as) return err(403, 'NOT_ALLOWED', 'You can’t organise an event as this account.');
    const terms = await this.acceptTerms(authorization, user.id, body, ORGANISER_DOCUMENTS);
    if (terms) return terms;
    const e = this.blank(as.kind, user.id, body.kind, as.kind === 'campus_group' ? as.id : null);
    this.db.events[e.id] = e;
    await this.persist();
    return ok(await this.myView(e), 201);
  }
  /** An empty draft, not saved yet. */
  blank(
    organiserKind: EventOrganiserKind,
    organiserId: string,
    kind: EventKind,
    groupId: string | null = null,
  ): EventRecord {
    const now = this.now();
    const id = this.id('evt');
    return {
      id,
      slug: id.replaceAll('_', '-'),
      kind,
      organiserKind,
      organiserId,
      groupId,
      state: 'draft',
      input: emptyEvent(),
      images: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
      reviewNote: null,
      publishedAt: null,
      heldBack: {},
      soldOutTold: [],
    };
  }
  async getMine(authorization: string | undefined, id: string) {
    const { e, error } = await this.mine(authorization, id);
    return error ?? ok(await this.myView(e));
  }
  /** Cleans what was sent. Ids of ticket types and questions are the server's. */
  readInput(e: EventRecord, raw: unknown): EventInput {
    const b = (raw ?? {}) as Body;
    const v = b.venue as Body | null | undefined;
    const o = b.online as Body | null | undefined;
    const known = new Set(e.input.ticketTypes.map((t) => t.id));
    const asked = new Set(e.input.questions.map((q) => q.id));
    const strings = (x: unknown, n: number, max: number) =>
      (Array.isArray(x) ? x : [])
        .map((s) => text(s, max))
        .filter(Boolean)
        .slice(0, n);
    return {
      title: text(b.title, 80),
      categorySlug: orNull(b.categorySlug, 40),
      description: text(b.description, 3000),
      lineup: listOf(b.lineup, RULES.maximumLineup)
        .map((p) => ({ name: text(p.name, 60), role: orNull(p.role, 60) }))
        .filter((p) => p.name),
      startsAt: dateOf(b.startsAt),
      endsAt: dateOf(b.endsAt),
      doorsAt: dateOf(b.doorsAt),
      venue:
        e.kind === 'in_person' && v
          ? {
              name: text(v.name, 100),
              address: text(v.address, 200),
              landmark: orNull(v.landmark, 120),
              city: text(v.city, 60),
              stateSlug: DELIVERY_AREAS.some((a) => a.slug === v.stateSlug)
                ? String(v.stateSlug)
                : '',
            }
          : null,
      online:
        e.kind === 'online' && o
          ? { platform: text(o.platform, 40), joinUrl: orNull(o.joinUrl, 500) }
          : null,
      capacity: whole(b.capacity, 100_000),
      ticketTypes: listOf(b.ticketTypes, RULES.maximumTicketTypes).map((t) => {
        const price = koboOf(t.price);
        const early = t.earlyBird as Body | null | undefined;
        const earlyPrice = koboOf(early?.price);
        return {
          id: known.has(t.id as string) ? (t.id as string) : this.id('tt'),
          name: text(t.name, 40),
          description: orNull(t.description, 200),
          perks: strings(t.perks, 8, 60),
          price: price ? money(price) : null,
          quantity: whole(t.quantity, 100_000),
          seatsPerTicket: whole(t.seatsPerTicket, 20) ?? 1,
          perOrderLimit: whole(t.perOrderLimit, RULES.ticketsPerOrder) ?? RULES.ticketsPerOrder,
          salesStartAt: dateOf(t.salesStartAt),
          salesEndAt: dateOf(t.salesEndAt),
          earlyBird:
            early && earlyPrice
              ? {
                  price: money(earlyPrice),
                  until: dateOf(early.until),
                  firstTickets: whole(early.firstTickets, 100_000),
                }
              : null,
        };
      }),
      refundPolicy:
        typeof b.refundPolicy === 'string' && b.refundPolicy in REFUND_POLICIES
          ? (b.refundPolicy as EventInput['refundPolicy'])
          : null,
      transfersAllowed: b.transfersAllowed !== false,
      attendeeNamesRequired: b.attendeeNamesRequired === true,
      questions: listOf(b.questions, RULES.maximumQuestions).map((q) => ({
        id: asked.has(q.id as string) ? (q.id as string) : this.id('q'),
        label: text(q.label, 120),
        kind: q.kind === 'choice' ? ('choice' as const) : ('text' as const),
        options: q.kind === 'choice' ? strings(q.options, 8, 60) : [],
        required: q.required === true,
      })),
      minimumAge: b.minimumAge === 18 ? 18 : null,
    };
  }
  async updateEvent(authorization: string | undefined, id: string, body: Body) {
    const { e, error } = await this.mine(authorization, id, body.expectedVersion);
    if (error) return error;
    if (e.state !== 'draft')
      return invalid('This event can’t be changed here any more. Only drafts can.');
    const input = this.readInput(e, body.input);
    if (input.categorySlug && !EVENT_CATEGORIES.some((c) => c.key === input.categorySlug)) {
      const banned = this.options.prohibitedCategory(input.categorySlug);
      return banned
        ? err(400, 'PROHIBITED_CATEGORY', `Events can’t promote this: ${banned}.`)
        : bad('Choose a category from the list.');
    }
    e.input = input;
    this.touch(e);
    await this.persist();
    return ok(await this.myView(e));
  }
  async deleteEvent(authorization: string | undefined, id: string): Promise<MockResult<null>> {
    const { e, error } = await this.mine(authorization, id);
    if (error) return error;
    if (e.state !== 'draft') return invalid('Only a draft can be deleted.');
    delete this.db.events[id];
    for (const p of Object.values(this.db.promos))
      if (p.eventId === id) delete this.db.promos[p.id];
    await this.persist();
    return ok(null, 204);
  }
  async addImage(
    authorization: string | undefined,
    id: string,
    body: Body,
  ): Promise<MockResult<EventImageCreated>> {
    const { e, error } = await this.mine(authorization, id);
    if (error) return error;
    if (e.state !== 'draft') return invalid('Pictures can only be changed in a draft.');
    const contentType = String(body.contentType ?? '');
    const size = whole(body.sizeBytes, Number.MAX_SAFE_INTEGER);
    const kind = body.kind === 'cover' ? 'cover' : body.kind === 'photo' ? 'photo' : null;
    if (!kind || !['image/jpeg', 'image/png', 'image/webp'].includes(contentType))
      return bad('Add a JPG, PNG or WebP picture.');
    if (!size || size > RULES.maximumImageBytes) return bad('Pictures can be up to 10 MB.');
    if (kind === 'cover') e.images = e.images.filter((i) => i.kind !== 'cover');
    else if (e.images.filter((i) => i.kind === 'photo').length >= RULES.maximumGallery)
      return bad(`Add up to ${RULES.maximumGallery} photos.`);
    const image = { id: this.id('evi'), kind, url: null } as const;
    e.images = [...e.images, image];
    this.touch(e);
    await this.persist();
    return ok(
      {
        event: await this.myView(e),
        upload: {
          uploadId: image.id,
          uploadUrl: `${MOCK_UPLOAD_ORIGIN}/events/${image.id}?signature=mock`,
          method: 'PUT' as const,
          headers: { 'Content-Type': contentType },
          expiresAt: iso(this.now() + 15 * MINUTE),
          maxBytes: RULES.maximumImageBytes,
        },
      },
      201,
    );
  }
  /** The mock storage received the PUT (the app's simulated upload calls this). */
  async receiveImage(imageId: string, uri: string) {
    await this.ensureLoaded();
    for (const e of Object.values(this.db.events)) {
      const image = e.images.find((i) => i.id === imageId);
      if (!image) continue;
      e.images = e.images.map((i) => (i.id === imageId ? { ...i, url: uri } : i));
      this.touch(e);
      await this.persist();
      return true;
    }
    return false;
  }
  async removeImage(authorization: string | undefined, id: string, imageId: string) {
    const { e, error } = await this.mine(authorization, id);
    if (error) return error;
    if (e.state !== 'draft') return invalid('Pictures can only be changed in a draft.');
    e.images = e.images.filter((i) => i.id !== imageId);
    this.touch(e);
    await this.persist();
    return ok(await this.myView(e));
  }
  async submitEvent(authorization: string | undefined, id: string, body: Body) {
    const { user, e, error } = await this.mine(authorization, id, body.expectedVersion);
    if (error) return error;
    if (e.state !== 'draft') return invalid();
    const missing = problemsOf(e.kind, e.input, !!this.coverOf(e), this.now());
    if (missing.length)
      return withDetails(409, 'EVENT_INCOMPLETE', missing[0]!.message, { missing });
    if (e.input.ticketTypes.some((t) => t.price)) {
      const no = await this.paidBlock(e.organiserKind, e.organiserId);
      if (no) return err(no.code === 'NOT_ALLOWED' ? 403 : 409, no.code, no.message);
    }
    const terms = await this.acceptTerms(authorization, user.id, body, ORGANISER_DOCUMENTS);
    if (terms) return terms;
    const { review } = await this.myView(e);
    e.reviewNote = null;
    this.touch(e);
    if (review.needed) e.state = 'in_review';
    else this.publish(e);
    await this.persist();
    return ok(await this.myView(e));
  }
  private publish(e: EventRecord) {
    const words = e.input.title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50);
    const taken = (s: string) =>
      Object.values(this.db.events).some((x) => x.id !== e.id && x.slug === s);
    e.slug = words && !taken(words) ? words : `${words || 'event'}-${e.id.slice(-6)}`;
    e.state = 'published';
    e.publishedAt ??= this.now();
    const group = e.groupId ? this.db.groups[e.groupId] : undefined;
    if (group) group.state = 'approved';
    this.settlePlaces(e);
  }
  async setSales(
    authorization: string | undefined,
    id: string,
    action: 'pause' | 'resume',
    body: Body,
  ) {
    const { e, error } = await this.mine(authorization, id, body.expectedVersion);
    if (error) return error;
    const from: EventState[] = action === 'pause' ? ['published', 'sold_out'] : ['sales_paused'];
    if (!from.includes(e.state)) return invalid();
    await this.nexaSales(e, action);
    return ok(await this.myView(e));
  }
  /** Pause or start selling again (the organiser, or Nexa from the panel). */
  async nexaSales(e: EventRecord, action: 'pause' | 'resume') {
    e.state = action === 'pause' ? 'sales_paused' : 'published';
    this.settlePlaces(e);
    this.touch(e);
    await this.persist();
  }

  // ── Promo codes ───────────────────────────────────────────────────────────

  private promoView(p: PromoRecord): PromoCode {
    const e = this.db.events[p.eventId]!;
    const used = this.holds(e.id).filter((r) => r.promoId === p.id && r.state === 'used').length;
    const over = !!p.input.endsAt && Date.parse(p.input.endsAt) <= this.now();
    const out = p.input.maxUses !== null && used >= p.input.maxUses;
    return {
      id: p.id,
      code: p.input.code,
      active: p.active,
      label: promoLabel(p.input, (id) => this.typeOf(e, id)?.name ?? null),
      usedLabel:
        p.input.maxUses === null
          ? `Used ${plural(used, 'time')}`
          : `Used ${used} of ${p.input.maxUses} times`,
      usable: p.active && !over && !out,
      stateLabel: !p.active ? 'Off' : over ? 'Expired' : out ? 'Used up' : 'On',
      input: p.input,
    };
  }
  async listPromos(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<PromoCodePage>> {
    const { e, error } = await this.mine(authorization, id);
    if (error) return error;
    const data = Object.values(this.db.promos)
      .filter((p) => p.eventId === e.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((p) => this.promoView(p));
    return ok({ data, nextCursor: null });
  }
  private readPromo(e: EventRecord, raw: unknown, self: string | null) {
    const b = (raw ?? {}) as Body;
    const code = text(b.code, 20).toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(code)) return bad('Use 3 to 20 letters and numbers.');
    const percent = whole(b.percent, 100);
    const amount = koboOf(b.amountOff);
    if (!!percent === !!amount) return bad('Choose a percentage or an amount.');
    const ids = (Array.isArray(b.ticketTypeIds) ? b.ticketTypeIds : []) as string[];
    if (ids.some((x) => !this.typeOf(e, x)?.price)) return bad('Choose from the paid tickets.');
    if (
      Object.values(this.db.promos).some(
        (p) => p.eventId === e.id && p.id !== self && p.input.code === code,
      )
    )
      return err(409, 'PROMO_CODE_TAKEN', 'You already have a code with that name.');
    return {
      code,
      percent,
      amountOff: amount ? money(amount) : null,
      ticketTypeIds: ids,
      maxUses: whole(b.maxUses),
      maxPerPerson: whole(b.maxPerPerson),
      endsAt: dateOf(b.endsAt),
    } satisfies PromoCodeInput;
  }
  async savePromo(
    authorization: string | undefined,
    id: string,
    codeId: string | null,
    body: Body,
  ): Promise<MockResult<PromoCode>> {
    const { e, error } = await this.mine(authorization, id);
    if (error) return error;
    const old = codeId ? this.db.promos[codeId] : undefined;
    if (codeId && old?.eventId !== e.id)
      return err(404, 'NOT_FOUND', 'We couldn’t find that code.');
    if (!['draft', 'in_review', ...SELLING_STATES].includes(e.state))
      return invalid('Codes can’t be changed any more.');
    const input = this.readPromo(e, codeId ? body.input : body, codeId);
    if ('status' in input) return input as MockResult<never>;
    const p: PromoRecord = {
      id: old?.id ?? this.id('pro'),
      eventId: e.id,
      input,
      active: old ? body.active !== false : true,
      createdAt: old?.createdAt ?? this.now(),
    };
    this.db.promos[p.id] = p;
    await this.persist();
    return ok(this.promoView(p), old ? 200 : 201);
  }

  // ── Campus groups (R7) ────────────────────────────────────────────────────

  private groupView(g: CampusGroupRecord): CampusGroup {
    return {
      id: g.id,
      name: g.name,
      about: g.about,
      campus: this.campusRef(g.campusId)!,
      state: g.state,
      stateLabel: {
        new: 'Checked with your first event',
        approved: 'Approved',
        rejected: 'Not approved',
      }[g.state],
    };
  }
  private async student(authorization: string | undefined) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    return this.options.flagOn('studentMarketplace') ? { user } : { error: off() };
  }
  async listGroups(authorization: string | undefined): Promise<MockResult<CampusGroupPage>> {
    const { user, error } = await this.student(authorization);
    if (error) return error;
    const mine = Object.values(this.db.groups).filter((g) => g.userId === user.id);
    return ok({ data: mine.map((g) => this.groupView(g)), nextCursor: null });
  }
  async createGroup(
    authorization: string | undefined,
    body: Body,
  ): Promise<MockResult<CampusGroup>> {
    const { user, error } = await this.student(authorization);
    if (error) return error;
    const { campus } = this.options;
    const campusId = campus.campusOfUser(user.id);
    if (!campus.isVerified(user.id) || !campusId)
      return err(403, 'NOT_ALLOWED', 'Verify that you’re a student first.');
    const name = text(body.name, 60);
    const about = text(body.about, 300);
    if (name.length < 3) return bad('Write the group’s name.');
    if (about.length < 10) return bad('Say what the group does, in a sentence.');
    if (Object.values(this.db.groups).some((g) => g.userId === user.id && g.name === name))
      return invalid('You’ve already added this group.');
    const g: CampusGroupRecord = {
      id: this.id('cgr'),
      name,
      about,
      campusId,
      userId: user.id,
      state: 'new',
    };
    this.db.groups[g.id] = g;
    await this.persist();
    return ok(this.groupView(g), 201);
  }

  // ── Nexa decides (the panel, or Dev settings) ─────────────────────────────

  async devEvents() {
    if (!this.on()) return [];
    await this.tick();
    return Object.values(this.db.events)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((e) => ({ id: e.id, title: e.input.title || 'Untitled', state: e.state }));
  }
  async devReview(id: string, decision: 'approve' | 'changes' | 'reject', note: string | null) {
    await this.ensureLoaded();
    const e = this.db.events[id];
    if (e?.state !== 'in_review') return false;
    if (decision === 'approve') this.publish(e);
    else e.state = decision === 'changes' ? 'draft' : 'rejected';
    e.reviewNote =
      decision === 'approve'
        ? null
        : note ||
          (decision === 'changes' ? 'Please add more detail.' : 'We can’t host this event.');
    this.touch(e);
    await this.persist();
    if (e.organiserKind === 'nexa') return true;
    await this.notify({
      event: 'event_reviewed',
      userId: e.organiserId,
      target: { type: 'my_event', id: e.id },
      productTitle: e.input.title,
      detail:
        decision === 'approve'
          ? 'Approved. People can get tickets now.'
          : decision === 'changes'
            ? 'Nexa asked for a few changes.'
            : 'It wasn’t approved. Tap to see why.',
    });
    return true;
  }
  /** Tests: places as counted here, and the tickets that exist for them. */
  async devPlaces(id: string) {
    await this.tick();
    const e = this.db.events[id]!;
    const types = (e.input.ticketTypes as TicketTypeRecord[]).map((t) => ({
      ...this.counts(e, t.id),
      quantity: t.quantity ?? 0,
      seats: t.seatsPerTicket,
    }));
    const usable = Object.values(this.db.tickets).filter(
      (t) => t.eventId === id && ['active', 'transfer_pending', 'checked_in'].includes(t.state),
    );
    const roots = usable.map((t) => t.fromTicketId ?? t.id);
    return {
      people: this.peopleTaken(e),
      types,
      soldPeople: types.reduce((n, t) => n + t.sold * t.seats, 0),
      tickets: usable.length,
      /** One place with two tickets that both work: must always be 0. */
      doubled: roots.length - new Set(roots).size,
    };
  }
  /** Takes every free place of an event off sale, or puts them back. */
  async devSellOut(id: string, soldOut: boolean) {
    await this.ensureLoaded();
    const e = this.db.events[id];
    if (!e) return false;
    if (!soldOut) e.heldBack = {};
    else
      for (const t of e.input.ticketTypes as TicketTypeRecord[])
        e.heldBack[t.id] = (e.heldBack[t.id] ?? 0) + this.left(e, t);
    this.settlePlaces(e);
    await this.persist();
    return true;
  }
}

type PriceDraft = {
  lines: PricedLine[];
  discountKobo: number;
  totalKobo: number;
  promoId: string | null;
};
type EventFilters = {
  q?: string;
  state?: string;
  category?: string;
  when?: string;
  kind?: string;
  free?: boolean;
  min?: number;
  max?: number;
  campus?: string;
};
