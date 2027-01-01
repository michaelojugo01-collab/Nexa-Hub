import type {
  EventInput,
  EventRefundPolicyKey,
  EventStep,
  EventTicketTypeInput,
  Money,
  MyEvent,
} from '@nexa/api-contract';
import { koboToNairaInput, parseNairaToKobo } from '@nexa/ui';

/** What is typed in the event editor, as text. It becomes a request only when a step is saved. */
export type TicketDraft = {
  /** Only for React: new tickets have no id yet. */
  key: string;
  id: string | null;
  name: string;
  free: boolean;
  price: string;
  quantity: string;
  seats: string;
  perOrder: string;
  description: string;
  perks: string;
  early: boolean;
  earlyPrice: string;
  earlyUntil: string | null;
  earlyFirst: string;
  window: boolean;
  salesStartAt: string | null;
  salesEndAt: string | null;
};
export type QuestionDraft = {
  key: string;
  id: string | null;
  label: string;
  kind: 'text' | 'choice';
  options: string;
  required: boolean;
};
export type EventDraft = {
  title: string;
  categorySlug: string | null;
  description: string;
  lineup: string;
  startsAt: string | null;
  endsAt: string | null;
  doorsAt: string | null;
  venueName: string;
  address: string;
  landmark: string;
  city: string;
  stateSlug: string;
  platform: string;
  joinUrl: string;
  capacity: string;
  tickets: TicketDraft[];
  refundPolicy: EventRefundPolicyKey | null;
  transfersAllowed: boolean;
  names: boolean;
  questions: QuestionDraft[];
  adults: boolean;
};

const amount = (m: Money | null | undefined) => (m ? koboToNairaInput(m.amountKobo) : '');
export const money = (text: string): Money | null => {
  const amountKobo = parseNairaToKobo(text);
  return amountKobo === null ? null : { amountKobo, currency: 'NGN' };
};
export const whole = (text: string) => {
  const digits = text.replace(/,/g, '').trim();
  return /^\d+$/.test(digits) ? Number(digits) : null;
};
const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
const number = (n: number | null) => (n === null ? '' : String(n));

let made = 0;
const newKey = () => `new-${(made += 1)}`;

function ticketDraft(t: EventTicketTypeInput): TicketDraft {
  return {
    key: t.id ?? newKey(),
    id: t.id,
    name: t.name,
    free: t.price === null,
    price: amount(t.price),
    quantity: number(t.quantity),
    seats: String(t.seatsPerTicket),
    perOrder: String(t.perOrderLimit),
    description: t.description ?? '',
    perks: t.perks.join('\n'),
    early: !!t.earlyBird,
    earlyPrice: amount(t.earlyBird?.price),
    earlyUntil: t.earlyBird?.until ?? null,
    earlyFirst: number(t.earlyBird?.firstTickets ?? null),
    window: !!(t.salesStartAt || t.salesEndAt),
    salesStartAt: t.salesStartAt,
    salesEndAt: t.salesEndAt,
  };
}

/** A new ticket starts with the server's "most in one order". */
export const newTicket = (perOrder: number): TicketDraft => ({
  key: newKey(),
  id: null,
  name: '',
  free: false,
  price: '',
  quantity: '',
  seats: '1',
  perOrder: String(perOrder),
  description: '',
  perks: '',
  early: false,
  earlyPrice: '',
  earlyUntil: null,
  earlyFirst: '',
  window: false,
  salesStartAt: null,
  salesEndAt: null,
});
export const newQuestion = (): QuestionDraft => ({
  key: newKey(),
  id: null,
  label: '',
  kind: 'text',
  options: '',
  required: false,
});

export function draftOf({ input: i }: MyEvent): EventDraft {
  return {
    title: i.title,
    categorySlug: i.categorySlug,
    description: i.description,
    lineup: i.lineup.map((p) => (p.role ? `${p.name} - ${p.role}` : p.name)).join('\n'),
    startsAt: i.startsAt,
    endsAt: i.endsAt,
    doorsAt: i.doorsAt,
    venueName: i.venue?.name ?? '',
    address: i.venue?.address ?? '',
    landmark: i.venue?.landmark ?? '',
    city: i.venue?.city ?? '',
    stateSlug: i.venue?.stateSlug ?? '',
    platform: i.online?.platform ?? '',
    joinUrl: i.online?.joinUrl ?? '',
    capacity: number(i.capacity),
    tickets: i.ticketTypes.map(ticketDraft),
    refundPolicy: i.refundPolicy,
    transfersAllowed: i.transfersAllowed,
    names: i.attendeeNamesRequired,
    questions: i.questions.map((q) => ({
      key: q.id ?? newKey(),
      id: q.id,
      label: q.label,
      kind: q.kind,
      options: q.options.join('\n'),
      required: q.required,
    })),
    adults: i.minimumAge !== null,
  };
}

/** The server gives new tickets and questions their ids: keep them, and what is typed. */
export function withIds(d: EventDraft, { input: i }: MyEvent): EventDraft {
  return {
    ...d,
    tickets: d.tickets.map((t, n) => ({ ...t, id: i.ticketTypes[n]?.id ?? t.id })),
    questions: d.questions.map((q, n) => ({ ...q, id: i.questions[n]?.id ?? q.id })),
  };
}

export function inputOf(d: EventDraft, online: boolean): EventInput {
  return {
    title: d.title.trim(),
    categorySlug: d.categorySlug,
    description: d.description.trim(),
    lineup: lines(d.lineup).map((l) => {
      const [name = '', ...role] = l.split(/\s[-–—]\s/);
      return { name: name.trim(), role: role.join(' - ').trim() || null };
    }),
    startsAt: d.startsAt,
    endsAt: d.endsAt,
    doorsAt: d.doorsAt,
    venue: online
      ? null
      : {
          name: d.venueName.trim(),
          address: d.address.trim(),
          landmark: d.landmark.trim() || null,
          city: d.city.trim(),
          stateSlug: d.stateSlug,
        },
    online: online ? { platform: d.platform.trim(), joinUrl: d.joinUrl.trim() || null } : null,
    capacity: whole(d.capacity),
    ticketTypes: d.tickets.map((t) => {
      const early = t.early && !t.free ? money(t.earlyPrice) : null;
      return {
        id: t.id,
        name: t.name.trim(),
        description: t.description.trim() || null,
        perks: lines(t.perks),
        price: t.free ? null : (money(t.price) ?? { amountKobo: 0, currency: 'NGN' as const }),
        quantity: whole(t.quantity),
        seatsPerTicket: whole(t.seats) ?? 1,
        perOrderLimit: whole(t.perOrder) ?? 1,
        salesStartAt: t.window ? t.salesStartAt : null,
        salesEndAt: t.window ? t.salesEndAt : null,
        earlyBird: early
          ? { price: early, until: t.earlyUntil, firstTickets: whole(t.earlyFirst) }
          : null,
      };
    }),
    refundPolicy: d.refundPolicy,
    transfersAllowed: d.transfersAllowed,
    attendeeNamesRequired: d.names,
    questions: d.questions.map((q) => ({
      id: q.id,
      label: q.label.trim(),
      kind: q.kind,
      options: q.kind === 'choice' ? lines(q.options) : [],
      required: q.required,
    })),
    minimumAge: d.adults ? 18 : null,
  };
}

/** Step numbers in the editor (1 is the kind, on its own screen). */
export const STEP_OF: Record<EventStep, number> = {
  details: 2,
  place: 3,
  tickets: 4,
  policies: 5,
  questions: 6,
};
