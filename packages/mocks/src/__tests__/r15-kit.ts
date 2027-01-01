import { expect } from 'vitest';

import {
  createAdminClient,
  createApiClient,
  type AdminClient,
  type ApiClient,
  type EventInput,
  type HostedEvent,
  type TicketReservation,
} from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { ORGANISER_DOCUMENTS, TICKET_DOCUMENTS } from '../compliance/legal-documents';
import { MOCK_OTP_CODE } from '../fixtures';

/** What the R15 tests share: signing in, buying tickets and making an event. */
export const ADAEZE = '+2348031234567';
export const KEMI = '+2348098880000';
export const AMAKA = '+2348077770000';
export const CHIDI = '+2348055550000';
export const NGOZI = '+2348044440000';
export const TUNDE = '+2348066660000';
export const TEMI = '+2348081110000';
export const DAYO = '+2348099990000';
export const N = (naira: number) => ({ amountKobo: naira * 100, currency: 'NGN' as const });
export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const MINUTE = 60_000;
export const code = (c: string) => expect.objectContaining({ code: c });
let keys = 0;
export const key = () => `test-key-${String(++keys).padStart(12, '0')}`;
export const accept = (ids: string[]) =>
  ids.map((documentId) => ({ documentId, version: 1 })) as never;
export const TERMS = accept(TICKET_DOCUMENTS);
export const ORGANISER = accept(ORGANISER_DOCUMENTS);

export const ALL = ['events', 'eventTransfers'];
export const PART_B = [...ALL, 'eventEarlyPayouts'];
export function setup(on = ALL) {
  const flags = new Set(on);
  const backend = createMockBackend({
    flagOn: (f) => flags.has(f),
    orders: { transferConfirmMs: () => 60_000 },
  });
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function as(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: phone });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  async function admin(
    who: 'support' | 'moderator' | 'femi' | 'ife' | 'ola',
  ): Promise<AdminClient> {
    const email = {
      support: 'bisi@nexahub.ng',
      moderator: 'kemi@nexahub.ng',
      femi: 'femi@nexahub.ng',
      ife: 'ifeoma@nexahub.ng',
      ola: 'ola@nexahub.ng',
    }[who];
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await client.signIn({ email, password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return client;
  }
  const later = (ms: number) => backend.earnings.advanceDays(ms / DAY);
  const told = async (event: string, userId: string) =>
    (await backend.notifications.deliveryLog()).filter(
      (l) => l.event === event && l.userId === userId && l.channel === 'in_app',
    );
  return { ...backend, flags, fetch, anon, as, adminAs: admin, later, told };
}
export type T = ReturnType<typeof setup>;

export const pick = (ticketTypeId: string, quantity: number) => ({
  items: [{ ticketTypeId, quantity }],
});
export async function reserve(
  api: ApiClient,
  event: string,
  items: { ticketTypeId: string; quantity: number }[],
  promoCode: string | null = null,
) {
  const quote = await api.quoteTickets(event, { items, promoCode });
  return api.reserveTickets(event, { items, promoCode, expectedTotal: quote.total }, key());
}
export const filled = (r: TicketReservation) => ({
  attendees: r.seats.map((s, i) => ({ seatId: s.id, name: `Guest ${i + 1}` })),
  answers: r.questions
    .filter((q) => q.required)
    .map((q) => ({ questionId: q.id, answer: q.options[0] ?? 'Yes' })),
  shareContacts: false,
  confirmAge: true,
  acceptances: TERMS,
  appVersion: '1.0.0',
});
export async function pay(t: T, api: ApiClient, orderId: string, how = 'card_success' as const) {
  const start = await api.payOrder(orderId, 'card', key());
  await t.orders.simulateCheckout(start.paymentId, how as never);
  return start.paymentId;
}
export async function buy(t: T, api: ApiClient, event: string, type: string, quantity = 1) {
  const r = await reserve(api, event, [{ ticketTypeId: type, quantity }]);
  const done = await api.checkoutTickets(r.id, filled(r), key());
  if (!done.order) return done.ticketIds;
  await pay(t, api, done.order.id);
  return (await api.getOrder(done.order.id)).ticket!.ticketIds;
}
export const typeOf = (e: HostedEvent, id: string) => e.ticketTypes.find((x) => x.id === id)!;

export const tier = (name: string, price: number, quantity: number, over = {}) => ({
  id: null,
  name,
  description: null,
  perks: [],
  price: price ? N(price) : null,
  quantity,
  seatsPerTicket: 1,
  perOrderLimit: 10,
  salesStartAt: null,
  salesEndAt: null,
  earlyBird: null,
  ...over,
});
export async function draft(api: ApiClient, organiserId: string, over: Partial<EventInput> = {}) {
  const e = await api.createEvent({
    kind: 'in_person',
    organiserKind: 'seller',
    organiserId,
    acceptances: ORGANISER,
    appVersion: '1.0.0',
  });
  const start = Date.now() + 10 * DAY;
  const input: EventInput = {
    title: 'Open Studio Evening',
    categorySlug: 'arts',
    description: 'Come and see how the prints are made, and try one yourself.',
    lineup: [],
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + 3 * HOUR).toISOString(),
    doorsAt: null,
    venue: {
      name: 'The Studio',
      address: '1 Allen Avenue',
      landmark: null,
      city: 'Ikeja',
      stateSlug: 'lagos',
    },
    online: null,
    capacity: 50,
    ticketTypes: [tier('Entry', 2_000, 50)],
    refundPolicy: 'until_7_days',
    transfersAllowed: true,
    attendeeNamesRequired: false,
    questions: [],
    minimumAge: null,
    ...over,
  };
  const saved = await api.updateEvent(e.id, { expectedVersion: e.version, input });
  const { event } = await api.addEventImage(saved.id, {
    kind: 'cover',
    contentType: 'image/jpeg',
    sizeBytes: 1_000,
  });
  return event;
}
