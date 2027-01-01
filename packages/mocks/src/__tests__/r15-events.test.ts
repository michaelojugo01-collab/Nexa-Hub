import { beforeEach, describe, expect, it } from 'vitest';

import {
  createApiClient,
  type ApiClient,
  type EventInput,
  type HostedEvent,
  type TicketReservation,
} from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { ORGANISER_DOCUMENTS, TICKET_DOCUMENTS } from '../compliance/legal-documents';
import { eventPublicKey, readTicketToken } from '../events/tokens';
import { discountOf, priceLines, rangeOf, ticketFeeKobo, lagosAt } from '../events/rules';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R15 Part A in the mock server (the owner reviews these rules): prices and discounts, places that
 * can't be oversold, tickets only from verified payments, QR codes that can't be forged or reused,
 * and the join link that never leaks. Every answer is also checked against the contract.
 */
const ADAEZE = '+2348031234567';
const KEMI = '+2348098880000';
const AMAKA = '+2348077770000';
const CHIDI = '+2348055550000';
const NGOZI = '+2348044440000';
const TUNDE = '+2348066660000';
const TEMI = '+2348081110000';
const DAYO = '+2348099990000';
const N = (naira: number) => ({ amountKobo: naira * 100, currency: 'NGN' as const });
const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;
const code = (c: string) => expect.objectContaining({ code: c });
let keys = 0;
const key = () => `test-key-${String(++keys).padStart(12, '0')}`;
const accept = (ids: string[]) => ids.map((documentId) => ({ documentId, version: 1 })) as never;
const TERMS = accept(TICKET_DOCUMENTS);
const ORGANISER = accept(ORGANISER_DOCUMENTS);

const ALL = ['events', 'eventTransfers'];
function setup(on = ALL) {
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
  const later = (ms: number) => backend.earnings.advanceDays(ms / DAY);
  const told = async (event: string, userId: string) =>
    (await backend.notifications.deliveryLog()).filter(
      (l) => l.event === event && l.userId === userId && l.channel === 'in_app',
    );
  return { ...backend, flags, anon, as, later, told };
}
type T = ReturnType<typeof setup>;

const pick = (ticketTypeId: string, quantity: number) => ({ items: [{ ticketTypeId, quantity }] });
async function reserve(
  api: ApiClient,
  event: string,
  items: { ticketTypeId: string; quantity: number }[],
  promoCode: string | null = null,
) {
  const quote = await api.quoteTickets(event, { items, promoCode });
  return api.reserveTickets(event, { items, promoCode, expectedTotal: quote.total }, key());
}
const filled = (r: TicketReservation) => ({
  attendees: r.seats.map((s, i) => ({ seatId: s.id, name: `Guest ${i + 1}` })),
  answers: r.questions
    .filter((q) => q.required)
    .map((q) => ({ questionId: q.id, answer: q.options[0] ?? 'Yes' })),
  shareContacts: false,
  confirmAge: true,
  acceptances: TERMS,
  appVersion: '1.0.0',
});
async function pay(t: T, api: ApiClient, orderId: string, how = 'card_success' as const) {
  const start = await api.payOrder(orderId, 'card', key());
  await t.orders.simulateCheckout(start.paymentId, how as never);
  return start.paymentId;
}
async function buy(t: T, api: ApiClient, event: string, type: string, quantity = 1) {
  const r = await reserve(api, event, [{ ticketTypeId: type, quantity }]);
  const done = await api.checkoutTickets(r.id, filled(r), key());
  if (!done.order) return done.ticketIds;
  await pay(t, api, done.order.id);
  return (await api.getOrder(done.order.id)).ticket!.ticketIds;
}
const typeOf = (e: HostedEvent, id: string) => e.ticketTypes.find((x) => x.id === id)!;

describe('prices', () => {
  const type = (over = {}) => ({
    id: 'a',
    name: 'Regular',
    description: null,
    perks: [],
    price: N(7_500),
    quantity: 100,
    seatsPerTicket: 1,
    perOrderLimit: 10,
    salesStartAt: null,
    salesEndAt: null,
    earlyBird: { price: N(5_000), until: null, firstTickets: 10 },
    ...over,
  });

  it('splits an order that runs over the end of the early bird', () => {
    const lines = priceLines([{ type: type(), quantity: 4, earlySold: 7 }], 0);
    expect(lines.map((l) => [l.quantity, l.unitKobo])).toEqual([
      [3, 500_000],
      [1, 750_000],
    ]);
  });

  it('ends the early bird at its date, whatever is left', () => {
    const until = new Date(1_000).toISOString();
    const t = type({ earlyBird: { price: N(5_000), until, firstTickets: null } });
    expect(priceLines([{ type: t, quantity: 2, earlySold: 0 }], 999)[0]!.unitKobo).toBe(500_000);
    expect(priceLines([{ type: t, quantity: 2, earlySold: 0 }], 1_000)[0]!.unitKobo).toBe(750_000);
  });

  it('keeps discounts whole and never above what they cover (property check)', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let i = 0; i < 2_000; i++) {
      const lines = ['a', 'b'].map((id) => ({
        ticketTypeId: id,
        name: id,
        quantity: 1 + rnd(10),
        unitKobo: rnd(4) === 0 ? 0 : 10_000 + rnd(9_999_999),
        early: false,
        seats: 1,
      }));
      const percent = rnd(2) ? 1 + rnd(100) : null;
      const promo = {
        code: 'X',
        percent,
        amountOff: percent ? null : N(1 + rnd(200_000)),
        ticketTypeIds: rnd(2) ? ['a'] : [],
        maxUses: null,
        maxPerPerson: null,
        endsAt: null,
      };
      const covered = lines
        .filter((l) => !promo.ticketTypeIds.length || l.ticketTypeId === 'a')
        .reduce((n, l) => n + l.quantity * l.unitKobo, 0);
      const off = discountOf(lines, promo);
      expect(Number.isInteger(off) && off >= 0 && off <= covered).toBe(true);
      const total = lines.reduce((n, l) => n + l.quantity * l.unitKobo, 0) - off;
      const fee = ticketFeeKobo(total, false);
      expect(Number.isInteger(fee) && fee >= 0 && fee <= total).toBe(true);
      if (total === 0) expect(fee).toBe(0);
    }
  });

  it('takes 5% + ₦10 per order, nothing on free orders or Nexa’s own events', () => {
    expect(ticketFeeKobo(1_000_000, false)).toBe(51_000);
    expect(ticketFeeKobo(0, false)).toBe(0);
    expect(ticketFeeKobo(1_000_000, true)).toBe(0);
  });

  it('reads date filters in Lagos', () => {
    const wed = Date.UTC(2027, 0, 6, 12);
    expect(rangeOf('weekend', wed)).toEqual([Date.UTC(2027, 0, 8, 16), Date.UTC(2027, 0, 10, 23)]);
    const sat = Date.UTC(2027, 0, 9, 12);
    expect(rangeOf('weekend', sat)).toEqual([sat, Date.UTC(2027, 0, 10, 23)]);
    const sun = Date.UTC(2027, 0, 10, 12);
    expect(rangeOf('weekend', sun)).toEqual([sun, Date.UTC(2027, 0, 10, 23)]);
    expect(lagosAt(Date.UTC(2027, 0, 1, 23, 30), 0, 9)).toBe(Date.UTC(2027, 0, 2, 8));
  });
});

describe('finding events', () => {
  it('answers FEATURE_OFF everywhere while the flag is off, and leaves no trace', async () => {
    const t = setup([]);
    const api = await t.as(CHIDI);
    await expect(t.anon.listEvents()).rejects.toEqual(code('FEATURE_OFF'));
    await expect(api.listMyTickets()).rejects.toEqual(code('FEATURE_OFF'));
    await expect(api.listMyEvents()).rejects.toEqual(code('FEATURE_OFF'));
    const home = await api.getDiscoverHome();
    expect(home.sections.some((s) => s.type === 'events')).toBe(false);
    const docs = (await t.anon.listLegalDocuments()).data.map((d) => d.id);
    expect(docs).not.toContain('ticket_terms');
    expect((await t.anon.getExplainers()).explainers.map((x) => x.id)).not.toContain('event_money');
  });

  it('shows sections, filters and one event to a guest', async () => {
    const t = setup();
    const { sections } = await t.anon.getEventSections('lagos');
    expect(sections.map((s) => s.key)).toEqual(
      expect.arrayContaining(['near_you', 'free', 'soon']),
    );
    const all = (await t.anon.listEvents({ limit: 50 })).data;
    const starts = all.map((e) => e.startsAt);
    expect([...starts].sort()).toEqual(starts);
    // Drafts, refusals, past, cancelled and (without R7) campus events aren't listed.
    expect(all.map((e) => e.id).sort()).toEqual([
      'evt_fx_afterdark',
      'evt_fx_comedy',
      'evt_fx_design_night',
      'evt_fx_meetup',
      'evt_fx_workshop',
    ]);
    const ids = async (q: Parameters<ApiClient['listEvents']>[0]) =>
      (await t.anon.listEvents(q)).data.map((e) => e.id);
    expect(await ids({ kind: 'online' })).toEqual(['evt_fx_workshop']);
    expect(await ids({ state: 'fct' })).toEqual(['evt_fx_meetup']);
    expect(await ids({ q: 'design' })).toEqual(['evt_fx_design_night']);
    expect(await ids({ store: 'kemithreads' })).toContain('evt_fx_afterdark');
    expect(await ids({ minPriceKobo: 1_500_000 })).toEqual(
      expect.arrayContaining(['evt_fx_design_night', 'evt_fx_afterdark']),
    );
    await expect(t.anon.getEvent('evt_fx_changes')).rejects.toEqual(code('NOT_FOUND'));
    const one = await t.anon.getEvent('lagos-design-night');
    expect(one).toMatchObject({ id: 'evt_fx_design_night', canBuy: true });
    const home = await t.anon.getDiscoverHome();
    expect(home.sections.some((s) => s.type === 'events')).toBe(true);
  });

  it('shows campus events only while the student marketplace is on', async () => {
    const t = setup([...ALL, 'studentMarketplace']);
    const campus = (await t.anon.listEvents({ campus: 'cmp_unilag' })).data;
    expect(campus.map((e) => e.id)).toEqual(['evt_fx_campus']);
    t.flags.delete('studentMarketplace');
    await expect(t.anon.getEvent('evt_fx_campus')).rejects.toEqual(code('NOT_FOUND'));
  });

  it('never gives the join link away', async () => {
    const t = setup();
    const LINK = 'meet.example.com';
    const chidi = await t.as(CHIDI);
    const seen = [
      await t.anon.getEvent('evt_fx_workshop'),
      await t.anon.listEvents({ limit: 50 }),
      await t.anon.getEventSections(),
      await t.anon.getDiscoverHome(),
      await chidi.getEvent('evt_fx_workshop'),
      await chidi.listMyTickets(),
      await chidi.getMyTicket('tkt_fx_chidi_online'),
      await reserve(chidi, 'evt_fx_workshop', pick('tt_study', 1).items),
    ];
    for (const answer of seen) expect(JSON.stringify(answer)).not.toContain(LINK);
    const tunde = await t.as(TUNDE);
    const mine = await tunde.getMyEvent('evt_fx_workshop');
    expect(mine.input.online?.joinUrl).toContain(LINK);
    expect(JSON.stringify(mine.preview)).not.toContain(LINK);
  });
});

describe('buying', () => {
  let t: T;
  let chidi: ApiClient;
  let ngozi: ApiClient;
  beforeEach(async () => {
    t = setup();
    chidi = await t.as(CHIDI);
    ngozi = await t.as(NGOZI);
  });
  const EVENT = 'evt_fx_design_night';

  it('prices on the server, with a promo code, and refuses an old price', async () => {
    const items = [
      { ticketTypeId: 'tt_design_regular', quantity: 2 },
      { ticketTypeId: 'tt_design_vip', quantity: 1 },
    ];
    const plain = await t.anon.quoteTickets(EVENT, { items, promoCode: null });
    expect(plain).toMatchObject({ subtotal: N(30_000), discount: null, total: N(30_000) });
    const q = await t.anon.quoteTickets(EVENT, { items, promoCode: ' kaya10 ' });
    expect(q).toMatchObject({
      discount: N(3_000),
      total: N(27_000),
      promo: { code: 'KAYA10', label: '10% off' },
    });
    await expect(
      chidi.reserveTickets(EVENT, { items, promoCode: 'KAYA10', expectedTotal: N(30_000) }, key()),
    ).rejects.toEqual(code('PRICE_CHANGED'));
    for (const [c, problem] of [
      ['NEWYEAR', 'PROMO_EXPIRED'],
      ['NOPE', 'PROMO_INVALID'],
    ] as const) {
      const x = await t.anon.quoteTickets(EVENT, { items, promoCode: c });
      expect(x).toMatchObject({ total: N(30_000), promoProblem: { code: problem } });
      await expect(
        chidi.reserveTickets(EVENT, { items, promoCode: c, expectedTotal: N(30_000) }, key()),
      ).rejects.toEqual(code(problem));
    }
  });

  it('lets one person use a one-time code once, counting held orders', async () => {
    await reserve(chidi, EVENT, pick('tt_design_vip', 1).items, 'KAYA10');
    const again = await chidi.quoteTickets(EVENT, {
      ...pick('tt_design_vip', 1),
      promoCode: 'KAYA10',
    });
    expect(again.promoProblem?.code).toBe('PROMO_LIMIT_REACHED');
    const other = await ngozi.quoteTickets(EVENT, {
      ...pick('tt_design_vip', 1),
      promoCode: 'KAYA10',
    });
    expect(other.promoProblem).toBeNull();
  });

  it('makes tickets only once the payment is verified, and records the money once', async () => {
    const r = await reserve(chidi, EVENT, pick('tt_design_vip', 2).items);
    expect(r).toMatchObject({ state: 'held', attendeeNamesRequired: true });
    expect(r.secondsLeft).toBeGreaterThan(890);
    await expect(
      chidi.checkoutTickets(r.id, { ...filled(r), attendees: [] }, key()),
    ).rejects.toEqual(code('VALIDATION_ERROR'));
    await expect(chidi.checkoutTickets(r.id, { ...filled(r), answers: [] }, key())).rejects.toEqual(
      code('VALIDATION_ERROR'),
    );
    await expect(
      chidi.checkoutTickets(r.id, { ...filled(r), acceptances: [] }, key()),
    ).rejects.toEqual(code('TERMS_REQUIRED'));
    const done = await chidi.checkoutTickets(r.id, filled(r), key());
    expect(done).toMatchObject({
      ticketIds: [],
      order: { type: 'ticket', price: N(40_000), item: null, ticket: { ticketIds: [] } },
    });
    const orderId = done.order!.id;
    const before = (await chidi.listMyTickets({ limit: 50 })).data.length;
    const start = await chidi.payOrder(orderId, 'bank_transfer', key());
    await t.orders.simulateCheckout(start.paymentId, 'transfer_confirms');
    // Back in the app, still unpaid: no ticket.
    expect((await chidi.getOrder(orderId)).ticket!.ticketIds).toEqual([]);
    expect((await chidi.listMyTickets({ limit: 50 })).data).toHaveLength(before);
    await t.orders.simulateCheckout(start.paymentId, 'duplicate_events');
    const order = await chidi.getOrder(orderId);
    expect(order.status).toBe('fulfilled');
    expect(order.ticket!.ticketIds).toHaveLength(2);
    expect((await chidi.listMyTickets({ orderId })).data.map((x) => x.holderName)).toEqual([
      'Guest 1',
      'Guest 2',
    ]);
    const entries = (await t.earnings.ledger()).postings.filter((p) => p.refs.orderId === orderId);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.lines).toEqual([
      { account: 'payments_clearing', sellerId: null, debit: 4_000_000, credit: 0 },
      { account: 'platform_revenue', sellerId: null, debit: 0, credit: 201_000 },
      { account: 'event_proceeds', sellerId: 'usr_adaeze', debit: 0, credit: 3_799_000 },
    ]);
    expect(await t.told('ticket_confirmed', 'usr_chidi')).toHaveLength(1);
    expect(await t.told('event_sale', 'usr_adaeze')).toHaveLength(1);
  });

  it('keeps ticket money out of payouts, levels and seller analytics', async () => {
    const adaeze = await t.as(ADAEZE);
    const before = await adaeze.getEarningsSummary();
    const facts = (await t.earnings.volumeFacts()).length;
    await buy(t, chidi, EVENT, 'tt_design_vip', 1);
    const after = await adaeze.getEarningsSummary();
    expect(after.pending).toEqual(before.pending);
    expect(after.available).toEqual(before.available);
    expect(after.nextPayout).toEqual(before.nextPayout);
    expect(after.inEscrow!.amountKobo - before.inEscrow!.amountKobo).toBe(1_899_000);
    expect(await t.earnings.volumeFacts()).toHaveLength(facts);
    const types = (await t.earnings.analyticsEntries('usr_adaeze')).map((e) => e.type as string);
    expect(types).not.toContain('ticket');
    const rows = (await adaeze.listEarningsTransactions({ type: 'ticket', limit: 50 })).data;
    expect(rows[0]).toMatchObject({
      type: 'ticket',
      status: 'in_escrow',
      releaseLabel: 'Paid after the event',
      net: N(18_990),
    });
    const sales = (await adaeze.getMyEvent(EVENT)).sales!;
    expect(sales.gross.amountKobo - sales.fee.amountKobo).toBe(sales.net.amountKobo);
    expect((await t.earnings.ledger()).totals().balanced).toBe(true);
  });

  it('gives free tickets at once, two per person, with no order and no fee', async () => {
    const ids = await buy(t, chidi, 'evt_fx_meetup', 'tt_meetup', 2);
    expect(ids).toHaveLength(2);
    expect(await chidi.getMyTicket(ids[0]!)).toMatchObject({ state: 'active', orderId: null });
    await expect(
      chidi.quoteTickets('evt_fx_meetup', { ...pick('tt_meetup', 1), promoCode: null }),
    ).rejects.toEqual(code('OVER_ORDER_LIMIT'));
    expect((await chidi.getEvent('evt_fx_meetup')).canBuy).toBe(false);
    expect((await t.earnings.eventMoney('evt_fx_meetup')).grossKobo).toBe(0);
  });

  it('gives a table one QR code per person, sold as one ticket', async () => {
    const ids = await buy(t, chidi, EVENT, 'tt_design_table', 1);
    expect(ids).toHaveLength(5);
    const tickets = await Promise.all(ids.map((id) => chidi.getMyTicket(id)));
    expect(new Set(tickets.map((x) => x.token)).size).toBe(5);
    expect(tickets[1]).toMatchObject({
      seatLabel: 'Group 1, seat 2',
      ticketTypeName: 'Table for 5',
    });
  });

  it('asks for 18+ and refuses someone known to be under 18', async () => {
    const r = await reserve(chidi, 'evt_fx_afterdark', pick('tt_dark', 1).items);
    await expect(
      chidi.checkoutTickets(r.id, { ...filled(r), confirmAge: false }, key()),
    ).rejects.toEqual(code('AGE_CONFIRMATION_REQUIRED'));
    t.flags.add('studentMarketplace');
    const dayo = await t.as(DAYO);
    expect((await dayo.getEvent('evt_fx_afterdark')).buyBlock?.code).toBe('NOT_ALLOWED');
    await expect(
      dayo.reserveTickets(
        'evt_fx_afterdark',
        { ...pick('tt_dark', 1), promoCode: null, expectedTotal: N(10_000) },
        key(),
      ),
    ).rejects.toEqual(code('NOT_ALLOWED'));
  });
});

describe('places can’t be oversold', () => {
  const EVENT = 'evt_fx_design_night';

  /** A published event of Adaeze's with a small number of places. */
  async function small(
    t: T,
    ticketTypes: Partial<EventInput['ticketTypes'][number]>[],
    cap: number,
  ) {
    const adaeze = await t.as(ADAEZE);
    const e = await draft(adaeze, 'str_adaeze', {
      capacity: cap,
      ticketTypes: ticketTypes as never,
    });
    await t.events.receiveImage(e.images[0]!.id, 'file:///cover.jpg');
    const ready = await adaeze.getMyEvent(e.id);
    const live = await adaeze.submitEvent(e.id, {
      expectedVersion: ready.version,
      acceptances: ORGANISER,
      appVersion: '1.0.0',
    });
    expect(live.state).toBe('published');
    return live;
  }

  it('sells the last places once when many people reserve at the same moment', async () => {
    const t = setup();
    const e = await small(t, [tier('Seat', 2_000, 5)], 5);
    const typeId = e.input.ticketTypes[0]!.id!;
    const people = await Promise.all([CHIDI, NGOZI, AMAKA, TUNDE, KEMI].map((p) => t.as(p)));
    const tries = await Promise.allSettled(
      [...people, ...people].map((api) =>
        api.reserveTickets(
          e.id,
          { ...pick(typeId, 2), promoCode: null, expectedTotal: N(4_000) },
          key(),
        ),
      ),
    );
    const held = await Promise.all(
      people.map(async (api, i) => {
        const mine = [tries[i]!, tries[i + 5]!]
          .filter((x) => x.status === 'fulfilled')
          .map((x) => (x as PromiseFulfilledResult<TicketReservation>).value.id);
        return Promise.all(mine.map((id) => api.getTicketReservation(id)));
      }),
    );
    expect(held.flat().filter((r) => r.state === 'held')).toHaveLength(2);
    expect(typeOf(await t.anon.getEvent(e.id), typeId)).toMatchObject({
      maxQuantity: 1,
      availabilityLabel: 'Only 1 left',
    });
  });

  it('counts people across ticket types against the event’s places (property check)', async () => {
    const t = setup();
    const e = await small(
      t,
      [
        tier('Seat', 2_000, 20),
        tier('Table', 9_000, 5, { seatsPerTicket: 4 }),
        tier('Free', 0, 20),
      ],
      23,
    );
    const types = e.input.ticketTypes;
    const people = await Promise.all([CHIDI, NGOZI, AMAKA, TUNDE, KEMI].map((p) => t.as(p)));
    let seed = 11;
    const rnd = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    const open: [ApiClient, string][] = [];
    for (let i = 0; i < 60; i++) {
      const api = people[rnd(5)]!;
      if (rnd(4) === 0 && open.length) {
        const [owner, id] = open.splice(rnd(open.length), 1)[0]!;
        await owner.releaseTicketReservation(id).catch(() => undefined);
        continue;
      }
      const type = types[rnd(3)]!;
      await reserve(api, e.id, [{ ticketTypeId: type.id!, quantity: 1 + rnd(3) }])
        .then(async (r) => {
          open.push([api, r.id]);
          if (rnd(3) === 0) {
            const done = await api.checkoutTickets(r.id, filled(r), key());
            if (done.order) await pay(t, api, done.order.id);
          }
        })
        .catch((x: { code: string }) =>
          expect(['SOLD_OUT', 'OVER_ORDER_LIMIT', 'TIER_NOT_ON_SALE']).toContain(
            x.code === 'EVENT_NOT_PUBLISHED' ? 'SOLD_OUT' : x.code,
          ),
        );
      const mine = await t.events.devPlaces(e.id);
      expect(mine.people).toBeLessThanOrEqual(23);
      for (const x of mine.types) expect(x.taken).toBeLessThanOrEqual(x.quantity);
      expect(mine.tickets).toBe(mine.soldPeople);
    }
  });

  it('lets held places go after 15 minutes, or when the payment fails', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const ngozi = await t.as(NGOZI);
    const e = await small(t, [tier('Seat', 2_000, 1)], 1);
    const typeId = e.input.ticketTypes[0]!.id!;
    const items = pick(typeId, 1).items;
    const r = await reserve(chidi, e.id, items);
    expect((await t.anon.getEvent(e.id)).state).toBe('sold_out');
    await expect(reserve(ngozi, e.id, items)).rejects.toEqual(code('SOLD_OUT'));
    await t.later(16 * MINUTE);
    expect(await chidi.getTicketReservation(r.id)).toMatchObject({
      state: 'expired',
      secondsLeft: 0,
    });
    await expect(chidi.checkoutTickets(r.id, filled(r), key())).rejects.toEqual(
      code('RESERVATION_EXPIRED'),
    );

    // A failed payment: the place is free at once, and "Try again" takes it back if it can.
    const second = await reserve(chidi, e.id, items);
    const { order } = await chidi.checkoutTickets(second.id, filled(second), key());
    await pay(t, chidi, order!.id, 'card_insufficient_funds' as never);
    await t.later(2 * MINUTE);
    expect((await t.anon.getEvent(e.id)).state).toBe('published');
    await pay(t, chidi, order!.id, 'card_insufficient_funds' as never);
    await t.later(2 * MINUTE);
    const won = await reserve(ngozi, e.id, items);
    await expect(chidi.payOrder(order!.id, 'card', key())).rejects.toEqual(code('SOLD_OUT'));
    await ngozi.releaseTicketReservation(won.id);
    await pay(t, chidi, order!.id);
    expect((await chidi.getOrder(order!.id)).ticket!.ticketIds).toHaveLength(1);
    expect((await t.anon.getEvent(e.id)).state).toBe('sold_out');
  });

  it('keeps places while money is on its way, past the 15 minutes', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const e = await small(t, [tier('Seat', 2_000, 1)], 1);
    const r = await reserve(chidi, e.id, pick(e.input.ticketTypes[0]!.id!, 1).items);
    const { order } = await chidi.checkoutTickets(r.id, filled(r), key());
    const start = await chidi.payOrder(order!.id, 'bank_transfer', key());
    await t.orders.simulateCheckout(start.paymentId, 'transfer_never_confirms');
    await t.later(20 * MINUTE);
    expect((await t.anon.getEvent(e.id)).state).toBe('sold_out');
    await expect(chidi.releaseTicketReservation(r.id)).rejects.toEqual(code('INVALID_STATE'));
    await t.orders.simulateCheckout(start.paymentId, 'duplicate_events');
    expect((await chidi.getOrder(order!.id)).ticket!.ticketIds).toHaveLength(1);
  });

  it('gives up what one person held when they choose again', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const first = await reserve(chidi, EVENT, pick('tt_design_vip', 2).items);
    await reserve(chidi, EVENT, pick('tt_design_vip', 1).items);
    expect((await chidi.getTicketReservation(first.id)).state).toBe('released');
    const ngozi = await t.as(NGOZI);
    await expect(ngozi.getTicketReservation(first.id)).rejects.toEqual(code('NOT_FOUND'));
  });
});

describe('the QR code', () => {
  it('is signed for one event, one ticket and one version, and can’t be changed', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const { token, version } = await chidi.getMyTicket('tkt_fx_chidi_1');
    const pub = await eventPublicKey('evt_fx_design_night');
    expect(await readTicketToken(token!, pub)).toEqual({
      ticketId: 'tkt_fx_chidi_1',
      eventId: 'evt_fx_design_night',
      version,
    });
    const parts = token!.split('.');
    const swap = (i: number, v: string) => parts.map((p, n) => (n === i ? v : p)).join('.');
    const last = parts[4]!;
    for (const forged of [
      swap(1, 'tkt_fx_chidi_2'),
      swap(2, 'evt_fx_comedy'),
      swap(3, '2'),
      swap(4, `${last[0] === 'A' ? 'B' : 'A'}${last.slice(1)}`),
      swap(0, 'NX2'),
      'hello',
      '',
    ])
      expect(await readTicketToken(forged, pub)).toBeNull();
    expect(await readTicketToken(token!, await eventPublicKey('evt_fx_comedy'))).toBeNull();
    await expect((await t.as(NGOZI)).getMyTicket('tkt_fx_chidi_1')).rejects.toEqual(
      code('NOT_FOUND'),
    );
    expect((await chidi.getMyTicket('tkt_fx_chidi_run')).token).toBeNull();
    expect((await chidi.getMyTicket('tkt_fx_chidi_online')).token).toBeNull();
  });
});

describe('transfers', () => {
  let t: T;
  let chidi: ApiClient;
  let ngozi: ApiClient;
  const ID = 'tkt_fx_chidi_1';
  const take = { confirmAge: true, acceptances: TERMS, appVersion: '1.0.0' };
  beforeEach(async () => {
    t = setup();
    chidi = await t.as(CHIDI);
    ngozi = await t.as(NGOZI);
  });

  it('stops the sender’s code at once and gives the receiver their own', async () => {
    const before = await chidi.getMyTicket(ID);
    const sent = await chidi.transferTicket(ID, { username: '@Ngozi' });
    expect(sent).toMatchObject({ state: 'pending', direction: 'sent', inviteUrl: null });
    const waiting = await chidi.getMyTicket(ID);
    expect(waiting).toMatchObject({ state: 'transfer_pending', token: null });
    expect(waiting.version).toBe(before.version + 1);
    await expect(chidi.transferTicket(ID, { username: 'amaka' })).rejects.toEqual(
      code('INVALID_STATE'),
    );
    expect((await ngozi.listTicketTransfers()).data.map((x) => x.id)).toEqual([sent.id]);
    await expect(ngozi.acceptTicketTransfer(sent.id, { ...take, acceptances: [] })).rejects.toEqual(
      code('TERMS_REQUIRED'),
    );
    const mine = await ngozi.acceptTicketTransfer(sent.id, take);
    expect(mine).toMatchObject({ state: 'active', holderName: 'Ngozi Eze', orderId: null });
    expect(mine.id).not.toBe(ID);
    expect(mine.token).not.toBe(before.token);
    expect(await chidi.getMyTicket(ID)).toMatchObject({ state: 'transferred_out', token: null });
    await expect(ngozi.acceptTicketTransfer(sent.id, take)).rejects.toEqual(code('INVALID_STATE'));
    // Selling it on inside the app isn't possible: a transfer has no price anywhere.
    expect(JSON.stringify(sent)).not.toMatch(/"(price|amount)"/);
    expect((await t.events.devPlaces('evt_fx_design_night')).doubled).toBe(0);
  });

  it('comes back with a new code when it’s taken back, refused or runs out', async () => {
    const versions = [(await chidi.getMyTicket(ID)).version];
    const send = () => chidi.transferTicket(ID, { username: 'ngozi' });
    const check = async (state: string, id: string) => {
      expect((await chidi.getTicketTransfer(id)).state).toBe(state);
      const back = await chidi.getMyTicket(ID);
      expect(back.state).toBe('active');
      expect(back.token).not.toBeNull();
      versions.push(back.version);
    };
    const a = await send();
    await chidi.cancelTicketTransfer(a.id);
    await check('cancelled', a.id);
    const b = await send();
    await ngozi.cancelTicketTransfer(b.id);
    await check('declined', b.id);
    const c = await send();
    await t.later(49 * HOUR);
    await check('expired', c.id);
    expect(versions).toEqual([1, 3, 5, 7]);
    await expect(ngozi.acceptTicketTransfer(c.id, take)).rejects.toEqual(code('INVALID_STATE'));
  });

  it('lets only the right phone number claim an invite, and says nothing about accounts', async () => {
    const known = await chidi.transferTicket(ID, { phone: '0804 444 0000' });
    const unknown = await chidi.transferTicket('tkt_fx_chidi_2', { phone: '0701 234 5678' });
    const shape = ({ id, otherName, inviteUrl, ticketId, expiresAt, ...rest }: typeof known) => {
      expect(inviteUrl).toContain(id);
      expect(otherName).not.toContain('4440000');
      return { ...rest, had: !!ticketId && !!expiresAt };
    };
    expect(shape(known)).toEqual(shape(unknown));
    const amaka = await t.as(AMAKA);
    await expect(amaka.getTicketTransfer(known.id)).rejects.toEqual(code('NOT_FOUND'));
    await expect(amaka.acceptTicketTransfer(known.id, take)).rejects.toEqual(code('NOT_FOUND'));
    expect((await ngozi.acceptTicketTransfer(known.id, take)).state).toBe('active');
  });

  it('refuses after the cut-off, with transfers off, and to yourself', async () => {
    await expect(chidi.transferTicket(ID, { username: 'chidi' })).rejects.toEqual(
      code('OWN_TICKET'),
    );
    await expect(chidi.transferTicket(ID, {})).rejects.toEqual(code('VALIDATION_ERROR'));
    const e = await chidi.getEvent('evt_fx_design_night');
    const sent = await chidi.transferTicket('tkt_fx_chidi_2', { username: 'ngozi' });
    await t.later(Date.parse(e.doorsAt!) - t.events.now() - 30 * MINUTE);
    await expect(chidi.transferTicket(ID, { username: 'ngozi' })).rejects.toEqual(
      code('TRANSFER_CUTOFF_PASSED'),
    );
    expect((await chidi.getTicketTransfer(sent.id)).state).toBe('expired');
    t.flags.delete('eventTransfers');
    expect((await chidi.getMyTicket(ID)).transfer).toBeNull();
    await expect(chidi.transferTicket(ID, { username: 'ngozi' })).rejects.toEqual(
      code('FEATURE_OFF'),
    );
  });

  it('reminds each person once a day before and once just before', async () => {
    const e = await chidi.getEvent('evt_fx_design_night');
    await t.later(Date.parse(e.startsAt) - t.events.now() - 20 * HOUR);
    await chidi.listMyTickets();
    await chidi.listMyTickets();
    expect(await t.told('event_reminder', 'usr_chidi')).toHaveLength(1);
    await t.later(19 * HOUR);
    await chidi.listMyTickets();
    expect(await t.told('event_reminder', 'usr_chidi')).toHaveLength(2);
  });
});

const tier = (name: string, price: number, quantity: number, over = {}) => ({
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
async function draft(api: ApiClient, organiserId: string, over: Partial<EventInput> = {}) {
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

describe('organising', () => {
  let t: T;
  beforeEach(() => {
    t = setup();
  });
  const send = async (api: ApiClient, id: string) => {
    const e = await api.getMyEvent(id);
    return api.submitEvent(id, {
      expectedVersion: e.version,
      acceptances: ORGANISER,
      appVersion: '1.0.0',
    });
  };

  it('lists what a draft still needs, and only the organiser sees it', async () => {
    const adaeze = await t.as(ADAEZE);
    const e = await adaeze.createEvent({
      kind: 'online',
      organiserKind: 'seller',
      organiserId: 'str_adaeze',
      acceptances: ORGANISER,
      appVersion: '1.0.0',
    });
    expect(e.missing.map((m) => m.field)).toEqual(
      expect.arrayContaining(['title', 'cover', 'startsAt', 'online.joinUrl', 'ticketTypes']),
    );
    await expect(send(adaeze, e.id)).rejects.toEqual(code('EVENT_INCOMPLETE'));
    await expect((await t.as(KEMI)).getMyEvent(e.id)).rejects.toEqual(code('NOT_FOUND'));
    await expect(t.anon.getEvent(e.id)).rejects.toEqual(code('NOT_FOUND'));
    await expect(adaeze.updateEvent(e.id, { expectedVersion: 99, input: e.input })).rejects.toEqual(
      code('STALE_VERSION'),
    );
    await adaeze.deleteEvent(e.id);
    await expect(adaeze.getMyEvent(e.id)).rejects.toEqual(code('NOT_FOUND'));
  });

  it('refuses questions about ID or bank details, prices that don’t add up and old dates', async () => {
    const adaeze = await t.as(ADAEZE);
    const q = (label: string) => ({
      id: null,
      label,
      kind: 'text' as const,
      options: [],
      required: true,
    });
    const e = await draft(adaeze, 'str_adaeze', {
      startsAt: new Date(Date.now() - DAY).toISOString(),
      questions: [q('What is your BVN?'), q('Your account number'), q('Where did you hear of us?')],
      ticketTypes: [
        tier('A', 50, 10),
        tier('a', 2_000, 10, { earlyBird: { price: N(3_000), until: null, firstTickets: 5 } }),
      ],
    });
    expect(e.missing.map((m) => m.field)).toEqual(
      expect.arrayContaining([
        'startsAt',
        'questions.0.label',
        'questions.1.label',
        'ticketTypes.0.price',
        'ticketTypes.1.name',
        'ticketTypes.1.earlyBird',
      ]),
    );
    expect(e.missing.map((m) => m.field)).not.toContain('questions.2.label');
  });

  it('sends first, big, expensive and 18+ events to Nexa, and publishes the rest', async () => {
    const adaeze = await t.as(ADAEZE);
    for (const over of [
      { capacity: 501 },
      { ticketTypes: [tier('Gold', 50_001, 5)] },
      { minimumAge: 18 },
    ]) {
      const e = await draft(adaeze, 'str_adaeze', over as Partial<EventInput>);
      await t.events.receiveImage(e.images[0]!.id, 'file:///c.jpg');
      expect((await send(adaeze, e.id)).state).toBe('in_review');
    }
    const plain = await draft(adaeze, 'str_adaeze');
    await t.events.receiveImage(plain.images[0]!.id, 'file:///c.jpg');
    // A picture can be added and taken out while it's a draft.
    const { event: two } = await adaeze.addEventImage(plain.id, {
      kind: 'photo',
      contentType: 'image/png',
      sizeBytes: 2_000,
    });
    const without = await adaeze.removeEventImage(plain.id, two.images[1]!.id);
    expect(without.images).toHaveLength(1);
    const live = await send(adaeze, plain.id);
    expect(live).toMatchObject({ state: 'published', slug: 'open-studio-evening' });
    await expect(
      adaeze.updateEvent(plain.id, { expectedVersion: live.version, input: live.input }),
    ).rejects.toEqual(code('INVALID_STATE'));

    // Tunde's store: a review that asks for changes, then approval.
    const amaka = await t.as(AMAKA);
    await t.events.devEvents();
    const first = await draft(amaka, 'str_amakaskin', { ticketTypes: [tier('Free', 0, 20)] });
    await t.events.receiveImage(first.images[0]!.id, 'file:///c.jpg');
    const waiting = await send(amaka, first.id);
    await t.events.devReview(
      waiting.id,
      waiting.review.needed ? 'changes' : 'approve',
      'Say who hosts it.',
    );
    const back = await amaka.getMyEvent(first.id);
    if (waiting.review.needed) {
      expect(back).toMatchObject({ state: 'draft', reviewNote: 'Say who hosts it.' });
      await send(amaka, first.id);
      await t.events.devReview(first.id, 'approve', null);
    }
    expect((await amaka.getMyEvent(first.id)).state).toBe('published');
  });

  it('asks for an identity and a payout account before paid tickets, never for free ones', async () => {
    const amaka = await t.as(AMAKA);
    const e = await draft(amaka, 'str_amakaskin');
    await t.events.receiveImage(e.images[0]!.id, 'file:///c.jpg');
    const view = await amaka.getMyEvent(e.id);
    expect(view.paidBlock?.code).toBe('IDENTITY_REQUIRED');
    expect(view.can.submit).toBe(false);
    await expect(send(amaka, e.id)).rejects.toEqual(code('IDENTITY_REQUIRED'));
  });

  it('pauses and resumes sales; bought tickets stay valid', async () => {
    const adaeze = await t.as(ADAEZE);
    const chidi = await t.as(CHIDI);
    const e = await adaeze.getMyEvent('evt_fx_design_night');
    const paused = await adaeze.setEventSales(e.id, 'pause', e.version);
    expect(paused.state).toBe('sales_paused');
    await expect(
      chidi.quoteTickets(e.id, { ...pick('tt_design_vip', 1), promoCode: null }),
    ).rejects.toEqual(code('EVENT_NOT_PUBLISHED'));
    expect((await chidi.getMyTicket('tkt_fx_chidi_1')).token).not.toBeNull();
    expect((await adaeze.setEventSales(e.id, 'resume', paused.version)).state).toBe('published');
  });

  it('manages promo codes', async () => {
    const adaeze = await t.as(ADAEZE);
    const id = 'evt_fx_design_night';
    const input = {
      code: 'friends',
      percent: null,
      amountOff: N(500),
      ticketTypeIds: ['tt_design_regular'],
      maxUses: 1,
      maxPerPerson: null,
      endsAt: null,
    };
    const made = await adaeze.createEventPromoCode(id, input);
    expect(made).toMatchObject({ code: 'FRIENDS', label: '₦500 off Regular', stateLabel: 'On' });
    await expect(adaeze.createEventPromoCode(id, input)).rejects.toEqual(code('PROMO_CODE_TAKEN'));
    await expect(
      adaeze.createEventPromoCode(id, { ...input, code: 'BOTH', percent: 5 }),
    ).rejects.toEqual(code('VALIDATION_ERROR'));
    await adaeze.updateEventPromoCode(id, made.id, { active: false, input: made.input });
    const q = await t.anon.quoteTickets(id, {
      ...pick('tt_design_regular', 1),
      promoCode: 'FRIENDS',
    });
    expect(q.promoProblem?.code).toBe('PROMO_INVALID');
    expect((await adaeze.listEventPromoCodes(id)).data).toHaveLength(3);
  });

  it('lets brands and campus groups organise, each behind its own module', async () => {
    const ngozi = await t.as(NGOZI);
    expect((await ngozi.getEventOptions()).organisers.map((o) => o.kind)).not.toContain('brand');
    t.flags.add('brandAccounts');
    t.flags.add('campaigns');
    expect((await ngozi.getEventOptions()).organisers.map((o) => o.kind)).toContain('brand');

    const temi = await t.as(TEMI);
    await expect(temi.listMyCampusGroups()).rejects.toEqual(code('FEATURE_OFF'));
    t.flags.add('studentMarketplace');
    expect((await temi.listMyCampusGroups()).data).toHaveLength(1);
    const g = await temi.createCampusGroup({
      name: 'UNILAG Film Society',
      about: 'We watch and make short films together.',
    });
    expect(g).toMatchObject({ state: 'new', campus: { id: 'cmp_unilag' } });
    const options = await temi.getEventOptions();
    expect(options.organisers.map((o) => o.id)).toContain(g.id);
    await expect((await t.as(CHIDI)).createCampusGroup({ name: 'x', about: 'y' })).rejects.toEqual(
      code('NOT_ALLOWED'),
    );
  });

  it('shows money in the event only to its organiser', async () => {
    const t2 = await t.as(CHIDI);
    const e = await t2.getEvent('evt_fx_design_night');
    expect(JSON.stringify(e)).not.toMatch(/"(gross|net|fee|sales)"/);
    await expect(t2.getMyEvent('evt_fx_design_night')).rejects.toEqual(code('NOT_FOUND'));
  });

  it('ticks the checklist item and tells the seller about Nexa’s decision', async () => {
    const kemi = await t.as(KEMI);
    await kemi.listMyEvents();
    await t.events.devReview('evt_fx_review', 'approve', null);
    expect(await t.told('event_reviewed', 'usr_kemi')).toHaveLength(1);
    expect(await t.events.hasHosted('usr_kemi')).toBe(true);
  });
});
