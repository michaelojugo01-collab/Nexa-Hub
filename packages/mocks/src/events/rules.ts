import type {
  EventChoice,
  EventInput,
  EventKind,
  EventProblem,
  EventRefundPolicyKey,
  EventState,
  EventTicketState,
  EventTicketTypeInput,
  PromoCodeInput,
  TicketTransferState,
} from '@nexa/api-contract';

import { naira } from '../earner/shared';
import { platformFeeKobo } from '../orders/fees';

/**
 * R15 rules (docs/r15-spec.md, E1–E22). SERVER SIDE ONLY: the app never sees these numbers except
 * in sentences and amounts the server sends. Every number is a DEFAULT, NOT FINAL.
 */
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** Lagos is UTC+1 all year. */
const LAGOS = HOUR;

export const EVENT_RULES = {
  reservationMinutes: 15,
  /** E18 */
  maximumTicketTypes: 10,
  ticketsPerOrder: 10,
  freePerPerson: 2,
  minimumPriceKobo: 10_000,
  /** E20 */
  maximumQuestions: 5,
  maximumGallery: 6,
  maximumLineup: 20,
  maximumImageBytes: 10 * 1024 * 1024,
  /** E13 */
  reviewPlaces: 500,
  reviewPriceKobo: 5_000_000,
  /** E9 */
  transferHours: 48,
  transferCutoffMinutes: 60,
  /** E19 */
  joinMinutes: 30,
  maximumDays: 30,
  noticeMinutes: 60,
  keepTicketHours: 24,
  // ── Part B ──
  /** E4: the hold, and the time to report a problem. */
  holdHours: 48,
  /** E7 */
  postponeDays: 30,
  postponeNoticeHours: 48,
  changeRefundDays: 7,
  messagesPerDay: 3,
  /** E21 */
  reviewDays: 14,
  /** E20 */
  answerDays: 90,
  /** The door. */
  doorHoursBefore: 6,
  packHoursAfter: 24,
  scansPerSync: 200,
  /** E1, E2 */
  trustedPastEvents: 3,
  earlyPercent: 30,
  earlyMaximumKobo: 50_000_000,
  earlyMinimumKobo: 100_000,
  earlyTwoAdminKobo: 20_000_000,
  earlyFromDays: 14,
  earlyUntilHours: 24,
  /** E3 */
  reserveKobo: 200_000_000,
  reserveMaximumKobo: 2_000_000_000,
} as const;

export const EVENT_CATEGORIES: EventChoice[] = [
  { key: 'music', label: 'Music and concerts', description: null },
  { key: 'comedy', label: 'Comedy and theatre', description: null },
  { key: 'nightlife', label: 'Parties and nightlife', description: null },
  { key: 'workshops', label: 'Workshops and classes', description: null },
  { key: 'tech', label: 'Tech', description: null },
  { key: 'business', label: 'Business and networking', description: null },
  { key: 'arts', label: 'Art, fashion and film', description: null },
  { key: 'faith', label: 'Faith', description: null },
  { key: 'sports', label: 'Sports and fitness', description: null },
  { key: 'food', label: 'Food and markets', description: null },
  { key: 'campus-life', label: 'Campus life', description: null },
  { key: 'community', label: 'Community and charity', description: null },
];

export const WHEN_OPTIONS: EventChoice[] = [
  { key: 'today', label: 'Today', description: null },
  { key: 'weekend', label: 'This weekend', description: null },
  { key: 'week', label: 'Next 7 days', description: null },
  { key: 'month', label: 'Next 30 days', description: null },
];

const CANCELLED_ALWAYS = 'If the event is cancelled, you always get all your money back.';
export const REFUND_POLICIES: Record<EventRefundPolicyKey, { label: string; description: string }> =
  {
    no_refunds: {
      label: 'No refunds',
      description: `The organiser doesn’t refund tickets. ${CANCELLED_ALWAYS}`,
    },
    until_7_days: {
      label: 'Refunds until 7 days before',
      description: `You can get your money back until 7 days before the start. ${CANCELLED_ALWAYS}`,
    },
    until_24_hours: {
      label: 'Refunds until 24 hours before',
      description: `You can get your money back until 24 hours before the start. ${CANCELLED_ALWAYS}`,
    },
  };

export const EVENT_STATE_LABEL: Record<EventState, string> = {
  draft: 'Draft',
  in_review: 'In review',
  rejected: 'Not approved',
  published: 'On sale',
  sales_paused: 'Sales paused',
  sold_out: 'Sold out',
  postponed: 'Postponed',
  cancelled: 'Cancelled',
  live: 'Happening now',
  ended: 'Ended',
  settled: 'Settled',
};
export const TICKET_STATE_LABEL: Record<EventTicketState, string> = {
  active: 'Ready',
  transfer_pending: 'Waiting to be accepted',
  transferred_out: 'Sent to someone else',
  checked_in: 'Checked in',
  refunded: 'Refunded',
  cancelled: 'Event cancelled',
  revoked: 'Not valid',
};
export const TRANSFER_STATE_LABEL: Record<TicketTransferState, string> = {
  pending: 'Waiting',
  accepted: 'Accepted',
  cancelled: 'Taken back',
  declined: 'Turned down',
  expired: 'Ran out of time',
};

/** What everyone can open. Drafts, reviews and refusals are the organiser's only. */
export const PUBLIC_STATES: EventState[] = [
  'published',
  'sales_paused',
  'sold_out',
  'postponed',
  'cancelled',
  'live',
  'ended',
  'settled',
];
/** Before the start, after publishing. */
export const SELLING_STATES: EventState[] = ['published', 'sales_paused', 'sold_out'];

// ── Dates, in Lagos ─────────────────────────────────────────────────────────

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const lagos = (ms: number) => new Date(ms + LAGOS);

export function dayLabel(ms: number) {
  const d = lagos(ms);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
/** "6 pm", "6:30 pm". */
export function timeLabel(ms: number) {
  const d = lagos(ms);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}
export const momentLabel = (ms: number) => `${dayLabel(ms)}, ${timeLabel(ms)}`;
/** "Sat 23 Jan, 6 pm to 10 pm", or both days when it ends on another one. */
export function whenLabel(startsAt: number, endsAt: number) {
  const sameNight = endsAt - startsAt < 12 * HOUR || dayLabel(startsAt) === dayLabel(endsAt);
  return `${momentLabel(startsAt)} to ${sameNight ? timeLabel(endsAt) : momentLabel(endsAt)}`;
}
export const startOfLagosDay = (ms: number) => Math.floor((ms + LAGOS) / DAY) * DAY - LAGOS;
/** `days` from today at this Lagos time (fixtures). */
export const lagosAt = (now: number, days: number, hour: number, minute = 0) =>
  startOfLagosDay(now) + days * DAY + hour * HOUR + minute * MINUTE;

/** The stretch a date filter means, or null for a filter this server doesn't know. */
export function rangeOf(when: string, now: number): [number, number] | null {
  const today = startOfLagosDay(now);
  if (when === 'today') return [now, today + DAY];
  if (when === 'week') return [now, today + 7 * DAY];
  if (when === 'month') return [now, today + 30 * DAY];
  if (when !== 'weekend') return null;
  // Friday 5 pm to the end of Sunday; on a weekend day, what is left of it.
  const weekday = lagos(now).getUTCDay();
  const sunday = today + ((7 - weekday) % 7) * DAY;
  const friday = sunday - 2 * DAY + 17 * HOUR;
  return [Math.max(now, friday), sunday + DAY];
}

// ── Prices ──────────────────────────────────────────────────────────────────

export type TicketTypeRecord = EventTicketTypeInput & { id: string };

/** How many of this order's tickets still get the early bird price. */
export function earlyBirdCount(
  t: EventTicketTypeInput,
  quantity: number,
  earlySold: number,
  now: number,
) {
  const e = t.earlyBird;
  if (!e || !t.price) return 0;
  if (e.until && Date.parse(e.until) <= now) return 0;
  return e.firstTickets === null
    ? quantity
    : Math.min(quantity, Math.max(0, e.firstTickets - earlySold));
}

export type PricedLine = {
  ticketTypeId: string;
  name: string;
  quantity: number;
  unitKobo: number;
  early: boolean;
  seats: number;
};

/** One line per price: the early bird ones first when they run out inside an order. */
export function priceLines(
  chosen: { type: TicketTypeRecord; quantity: number; earlySold: number }[],
  now: number,
): PricedLine[] {
  return chosen.flatMap(({ type, quantity, earlySold }) => {
    const early = earlyBirdCount(type, quantity, earlySold, now);
    const line = (n: number, unitKobo: number, isEarly: boolean): PricedLine => ({
      ticketTypeId: type.id,
      name: type.name,
      quantity: n,
      unitKobo,
      early: isEarly,
      seats: type.seatsPerTicket,
    });
    return [
      ...(early > 0 ? [line(early, type.earlyBird!.price.amountKobo, true)] : []),
      ...(quantity > early ? [line(quantity - early, type.price?.amountKobo ?? 0, false)] : []),
    ];
  });
}

/** Whole kobo, never more than the tickets it covers. */
export function discountOf(lines: PricedLine[], promo: PromoCodeInput) {
  const covered = lines
    .filter((l) => !promo.ticketTypeIds.length || promo.ticketTypeIds.includes(l.ticketTypeId))
    .reduce((n, l) => n + l.quantity * l.unitKobo, 0);
  const off =
    promo.percent !== null
      ? Math.round((covered * promo.percent) / 100)
      : (promo.amountOff?.amountKobo ?? 0);
  return Math.min(covered, off);
}

/** The organiser's side, on what the order comes to. Nothing on free orders or Nexa's own. */
export const ticketFeeKobo = (totalKobo: number, nexaEvent: boolean) =>
  nexaEvent ? 0 : Math.min(totalKobo, platformFeeKobo(totalKobo));

export const promoLabel = (p: PromoCodeInput, names: (id: string) => string | null) => {
  const off = p.percent !== null ? `${p.percent}%` : naira(p.amountOff?.amountKobo ?? 0);
  const on = p.ticketTypeIds.map(names).filter(Boolean);
  return on.length ? `${off} off ${on.join(' and ')}` : `${off} off`;
};

// ── A draft: what is missing ────────────────────────────────────────────────

export const emptyEvent = (): EventInput => ({
  title: '',
  categorySlug: null,
  description: '',
  lineup: [],
  startsAt: null,
  endsAt: null,
  doorsAt: null,
  venue: null,
  online: null,
  capacity: null,
  ticketTypes: [],
  refundPolicy: null,
  transfersAllowed: true,
  attendeeNamesRequired: false,
  questions: [],
  minimumAge: null,
});

/** E20: nobody may ask for these. */
const PRIVATE_QUESTION =
  /\b(bvn|nin|national id|passport|id (card|number)|driver'?s licen[cs]e|account number|bank (account|details)|card (number|pin)|cvv|pin|password|otp)\b/i;
export const asksPrivately = (label: string) => PRIVATE_QUESTION.test(label.replace(/’/g, "'"));

export function problemsOf(
  kind: EventKind,
  input: EventInput,
  hasCover: boolean,
  now: number,
): EventProblem[] {
  const out: EventProblem[] = [];
  const add = (step: EventProblem['step'], field: string, message: string) =>
    out.push({ step, field, message });
  if (input.title.trim().length < 4) add('details', 'title', 'Give your event a name.');
  if (!input.categorySlug) add('details', 'categorySlug', 'Choose a category.');
  if (input.description.trim().length < 20)
    add('details', 'description', 'Say what people can expect, in a few sentences.');
  if (!hasCover) add('details', 'cover', 'Add a cover picture.');

  const start = input.startsAt ? Date.parse(input.startsAt) : null;
  const end = input.endsAt ? Date.parse(input.endsAt) : null;
  if (!start) add('place', 'startsAt', 'Choose when it starts.');
  else if (start < now + EVENT_RULES.noticeMinutes * MINUTE)
    add('place', 'startsAt', 'The start has to be at least an hour from now.');
  if (!end) add('place', 'endsAt', 'Choose when it ends.');
  else if (start && end <= start) add('place', 'endsAt', 'The end has to be after the start.');
  else if (start && end - start > EVENT_RULES.maximumDays * DAY)
    add('place', 'endsAt', `An event can last up to ${EVENT_RULES.maximumDays} days.`);
  if (start && input.doorsAt && Date.parse(input.doorsAt) > start)
    add('place', 'doorsAt', 'Doors can’t open after the start.');
  if (kind === 'in_person') {
    const v = input.venue;
    if (!v?.name.trim()) add('place', 'venue.name', 'Add the name of the place.');
    if (!v?.address.trim()) add('place', 'venue.address', 'Add the address.');
    if (!v?.city.trim()) add('place', 'venue.city', 'Add the city or town.');
    if (!v?.stateSlug) add('place', 'venue.stateSlug', 'Choose the state.');
  } else {
    if (!input.online?.platform.trim())
      add('place', 'online.platform', 'Say where it happens, like Zoom or Google Meet.');
    if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(input.online?.joinUrl ?? ''))
      add('place', 'online.joinUrl', 'Add the full link that starts with https://');
  }
  if (!input.capacity || input.capacity < 1)
    add('place', 'capacity', 'Say how many people can come.');

  if (!input.ticketTypes.length) add('tickets', 'ticketTypes', 'Add at least one ticket.');
  const names = new Set<string>();
  input.ticketTypes.forEach((t, i) => {
    const at = (f: string) => `ticketTypes.${i}.${f}`;
    const name = t.name.trim().toLowerCase();
    if (!name) add('tickets', at('name'), 'Name this ticket.');
    else if (names.has(name)) add('tickets', at('name'), 'Two tickets have the same name.');
    names.add(name);
    if (!t.quantity || t.quantity < 1)
      add('tickets', at('quantity'), 'Say how many of this ticket there are.');
    else if (input.capacity && t.quantity * t.seatsPerTicket > input.capacity)
      add('tickets', at('quantity'), 'That’s more people than can come.');
    if (t.price && t.price.amountKobo < EVENT_RULES.minimumPriceKobo)
      add(
        'tickets',
        at('price'),
        `The smallest price is ${naira(EVENT_RULES.minimumPriceKobo)}. Or make it free.`,
      );
    if (t.earlyBird) {
      const e = t.earlyBird;
      if (!t.price || e.price.amountKobo >= t.price.amountKobo)
        add('tickets', at('earlyBird'), 'The early price has to be lower than the full price.');
      else if (e.price.amountKobo < EVENT_RULES.minimumPriceKobo)
        add(
          'tickets',
          at('earlyBird'),
          `The smallest price is ${naira(EVENT_RULES.minimumPriceKobo)}.`,
        );
      else if (!e.until && !e.firstTickets)
        add('tickets', at('earlyBird'), 'Say when the early price ends, or for how many tickets.');
    }
    const from = t.salesStartAt ? Date.parse(t.salesStartAt) : null;
    const to = t.salesEndAt ? Date.parse(t.salesEndAt) : null;
    if (from && to && to <= from) add('tickets', at('salesEndAt'), 'Sales end before they start.');
    if (start && from && from >= start)
      add('tickets', at('salesStartAt'), 'Sales have to start before the event.');
  });

  if (!input.refundPolicy) add('policies', 'refundPolicy', 'Choose a refund policy.');
  input.questions.forEach((q, i) => {
    if (!q.label.trim()) add('questions', `questions.${i}.label`, 'Write the question.');
    else if (asksPrivately(q.label))
      add('questions', `questions.${i}.label`, 'Don’t ask for ID, bank details or passwords.');
    if (q.kind === 'choice' && q.options.filter((o) => o.trim()).length < 2)
      add('questions', `questions.${i}.options`, 'Add at least two choices.');
  });
  return out;
}

/** E13: why Nexa looks at it first. Empty = it can be published at once. */
export function reviewReasons(input: EventInput, firstEvent: boolean, flaggedWords: boolean) {
  const out: string[] = [];
  if (firstEvent) out.push('It’s your first event on Nexa.');
  if ((input.capacity ?? 0) > EVENT_RULES.reviewPlaces) out.push('It’s a big event.');
  if (input.ticketTypes.some((t) => (t.price?.amountKobo ?? 0) > EVENT_RULES.reviewPriceKobo))
    out.push(`A ticket costs more than ${naira(EVENT_RULES.reviewPriceKobo)}.`);
  if (input.minimumAge) out.push('It’s for people who are 18 or older.');
  if (flaggedWords) out.push('We check some topics before they go live.');
  return out;
}
