import { beforeEach, describe, expect, it } from 'vitest';

import type { ApiClient, EventTicket } from '@nexa/api-contract';

import {
  ADAEZE,
  buy,
  CHIDI,
  code,
  DAY,
  draft,
  filled,
  HOUR,
  KEMI,
  key,
  N,
  NGOZI,
  ORGANISER,
  PART_B,
  reserve,
  setup,
  TERMS,
  tier,
  TUNDE,
  type T,
} from './r15-kit';

/**
 * R15 Part B money (the owner reviews these rules): refunds by policy, cancelling, moving, early
 * payouts, the reserve, settlement and problems. After each story the ledger still balances and
 * says the same as Earnings, to the kobo.
 */
const ACCEPT = { confirmAge: false, acceptances: TERMS, appVersion: '1.0.0' };
const REASON = 'Checked with the organiser by phone.';

/** Publishes an event in `days` with one ticket type and returns it. */
async function publish(
  t: T,
  api: ApiClient,
  store: string,
  o: { days?: number; price?: number; places?: number; over?: object } = {},
) {
  const start = t.events.now() + (o.days ?? 10) * DAY;
  const e = await draft(api, store, {
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + 3 * HOUR).toISOString(),
    capacity: o.places ?? 200,
    ticketTypes: [tier('Entry', o.price ?? 10_000, o.places ?? 200)],
    ...o.over,
  });
  await t.events.receiveImage(e.images[0]!.id, 'file:///c.jpg');
  await api.submitEvent(e.id, {
    expectedVersion: (await api.getMyEvent(e.id)).version,
    acceptances: ORGANISER,
    appVersion: '1.0.0',
  });
  await t.events.devReview(e.id, 'approve', null);
  const mine = await api.getMyEvent(e.id);
  expect(mine.state).toBe('published');
  return { id: e.id, type: mine.input.ticketTypes[0]!.id!, version: mine.version };
}
/** The ledger balances, and every total that the two sides share is the same. */
async function agrees(t: T, people: Record<string, ApiClient>) {
  const j = await t.earnings.ledger();
  expect(j.totals().balanced).toBe(true);
  for (const [id, api] of Object.entries(people)) {
    const s = await api.getEarningsSummary();
    expect(j.balance('seller_available', id) + j.balance('payouts_clearing', id)).toBe(
      s.available.amountKobo,
    );
    expect(j.balance('seller_pending', id)).toBe(s.pending.amountKobo);
    const held = Object.values(t.events.db.events)
      .filter((e) => e.organiserId === id)
      .map((e) => t.events.moneyOf(e.id));
    const total = (await Promise.all(held)).reduce((n, m) => n + m.heldKobo, 0);
    expect(j.balance('event_proceeds', id)).toBe(total);
  }
  const reserve = await t.earnings.eventReserve();
  expect(j.balance('event_reserve')).toBe(reserve.balanceKobo);
  return j;
}
const money = (api: ApiClient, id: string) => api.getEventMoney(id);
const refundsOf = async (t: T, orderId: string) =>
  (await t.earnings.ledger()).postings.filter(
    (p) => p.refs.orderId === orderId && p.kind === 'ticket_refund',
  );

let t: T;
let adaeze: ApiClient;
let kemi: ApiClient;
let chidi: ApiClient;
let ngozi: ApiClient;
beforeEach(async () => {
  t = setup(PART_B);
  [adaeze, kemi, chidi, ngozi] = (await Promise.all([ADAEZE, KEMI, CHIDI, NGOZI].map(t.as))) as [
    ApiClient,
    ApiClient,
    ApiClient,
    ApiClient,
  ];
});
const fresh = async (api: ApiClient, id: string): Promise<EventTicket> => api.getMyTicket(id);

describe('sample data', () => {
  it('agrees with the ledger before anything happens', async () => {
    await chidi.listMyTickets();
    await agrees(t, { usr_adaeze: adaeze, usr_kemi: kemi });
    expect((await money(adaeze, 'evt_fx_settled')).statement.state).toBe('settled');
  });
});

describe('the early payout, settling and owing', () => {
  /** An event that sold `naira` worth of tickets, 10 days away, by a trusted organiser. */
  async function sold(count: number, price = 10_000) {
    const e = await publish(t, adaeze, 'str_adaeze', { price });
    const ids: string[] = [];
    for (let left = count; left > 0; left -= 10)
      ids.push(...(await buy(t, chidi, e.id, e.type, Math.min(10, left))));
    return { ...e, ids };
  }

  it('pays 30% of the net once, in whole naira, and never more', async () => {
    const e = await sold(10);
    const before = (await adaeze.getEarningsSummary()).available.amountKobo;
    const m = await money(adaeze, e.id);
    // ₦100,000 less 5% + ₦10: ₦94,990. 30% is ₦28,497.
    expect([m.net, m.early?.available]).toEqual([N(94_990), N(28_497)]);
    await expect(adaeze.requestEarlyPayout(e.id, { expectedAmount: N(50_000) })).rejects.toEqual(
      code('PRICE_CHANGED'),
    );
    const [x, y] = await Promise.allSettled([
      adaeze.requestEarlyPayout(e.id, { expectedAmount: N(28_497) }),
      adaeze.requestEarlyPayout(e.id, { expectedAmount: N(28_497) }),
    ]);
    expect([x.status, y.status].filter((s) => s === 'fulfilled').length).toBeGreaterThan(0);
    const after = await money(adaeze, e.id);
    expect(after.early).toMatchObject({ canRequest: false, taken: N(28_497), waiting: null });
    expect(after.held).toEqual(N(94_990 - 28_497));
    expect((await adaeze.getEarningsSummary()).available.amountKobo - before).toBe(2_849_700);
    expect((await t.earnings.eventReserve()).outstandingKobo).toBe(2_849_700);
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('settles 48 hours after the event and pays only the rest', async () => {
    const e = await sold(10);
    await adaeze.requestEarlyPayout(e.id, { expectedAmount: N(28_497) });
    const start = Date.parse((await chidi.getEvent(e.id)).startsAt);
    await t.later(start - t.events.now() + HOUR);
    const pack = await adaeze.getDoorPack(e.id);
    await adaeze.syncDoorScans(e.id, {
      deviceId: 'd1',
      deviceName: 'Front door',
      sentAt: new Date(t.events.now()).toISOString(),
      packIssuedAt: null,
      wantPack: false,
      scans: [
        {
          scanId: 's1',
          ticketId: pack.tickets[0]!.id,
          version: null,
          token: null,
          method: 'manual',
          letIn: false,
          at: new Date(t.events.now()).toISOString(),
        },
      ],
    });
    await t.later(2 * HOUR + 47 * HOUR);
    expect((await money(adaeze, e.id)).statement.state).toBe('waiting');
    await t.later(2 * HOUR);
    const m = await money(adaeze, e.id);
    expect(m.statement).toMatchObject({ state: 'settled', paid: N(94_990 - 28_497) });
    expect(m.held).toEqual(N(0));
    expect(
      (await t.told('event_settled', 'usr_adaeze')).filter((l) => l.title.includes('Open Studio')),
    ).toHaveLength(1);
    expect((await t.earnings.eventReserve()).outstandingKobo).toBe(0);
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('a cancelled event still refunds everyone in full; the organiser owes what’s missing', async () => {
    const e = await sold(10);
    await adaeze.requestEarlyPayout(e.id, { expectedAmount: N(28_497) });
    // Pay out everything available, so there is nothing of theirs left to take.
    await t.later(8 * DAY);
    const available = (await adaeze.getEarningsSummary()).available.amountKobo;
    const { version } = await adaeze.getMyEvent(e.id);
    await adaeze.cancelEvent(e.id, {
      expectedVersion: version,
      message: 'We lost the venue, sorry.',
    });
    const m = await money(adaeze, e.id);
    expect(m.refunds).toEqual(N(100_000));
    const debt = await t.earnings.eventDebt('usr_adaeze');
    expect(debt).toBe(Math.max(0, 2_849_700 - available));
    const reserve = await t.earnings.eventReserve();
    expect(reserve.limitKobo - reserve.balanceKobo).toBe(debt);
    expect(reserve.outstandingKobo).toBe(0);
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('only for trusted organisers, in the window, and never beside an open problem', async () => {
    const early = await publish(t, adaeze, 'str_adaeze', { days: 20 });
    await buy(t, chidi, early.id, early.type, 10);
    expect((await money(adaeze, early.id)).early).toMatchObject({ canRequest: false });
    await expect(
      adaeze.requestEarlyPayout(early.id, { expectedAmount: N(28_497) }),
    ).rejects.toEqual(code('EARLY_PAYOUT_NOT_ALLOWED'));
    await t.later(7 * DAY);
    expect((await money(adaeze, early.id)).early?.canRequest).toBe(true);
    // Nexa takes the trust away: nothing to ask for.
    const femi = await t.adminAs('femi');
    const o = (await femi.listEventOrganisers()).data.find((x) => x.userId === 'usr_adaeze')!;
    expect(o).toMatchObject({ trusted: true, mode: 'granted' });
    await expect(
      (await t.adminAs('support')).setOrganiserTrust('usr_adaeze', 'remove', {
        reason: REASON,
        expectedVersion: o.version,
      }),
    ).rejects.toEqual(code('FORBIDDEN_ROLE'));
    await femi.setOrganiserTrust('usr_adaeze', 'remove', {
      reason: REASON,
      expectedVersion: o.version,
    });
    expect((await money(adaeze, early.id)).early?.canRequest).toBe(false);
    t.flags.delete('eventEarlyPayouts');
    expect((await money(adaeze, early.id)).early).toBeNull();
    await expect(
      adaeze.requestEarlyPayout(early.id, { expectedAmount: N(28_497) }),
    ).rejects.toEqual(code('FEATURE_OFF'));
  });

  it('above ₦200,000 two different admins approve, and it is checked again', async () => {
    const e = await sold(40, 50_000);
    const m = await money(adaeze, e.id);
    // ₦2,000,000 net of fees, 30% is more than the ₦500,000 cap.
    expect(m.early?.available).toEqual(N(500_000));
    const asked = await adaeze.requestEarlyPayout(e.id, { expectedAmount: N(500_000) });
    expect(asked.early).toMatchObject({ waiting: N(500_000), taken: null, canRequest: false });
    const [femi, ife, mod] = await Promise.all([
      t.adminAs('femi'),
      t.adminAs('ife'),
      t.adminAs('moderator'),
    ]);
    const find = async () => (await femi.listEarlyPayouts()).data.find((x) => x.eventId === e.id)!;
    let p = await find();
    const body = () => ({ reason: REASON, expectedVersion: p.version });
    await expect(mod.decideEarlyPayout(p.id, 'approve', body())).rejects.toEqual(
      code('FORBIDDEN_ROLE'),
    );
    p = await femi.decideEarlyPayout(p.id, 'approve', body());
    expect(p).toMatchObject({ state: 'waiting', canApprove: false });
    await expect(femi.decideEarlyPayout(p.id, 'approve', body())).rejects.toEqual(
      code('SELF_APPROVAL_NOT_ALLOWED'),
    );
    // Half the money went back meanwhile: the second yes is refused.
    const mine = await adaeze.getMyEvent(e.id);
    await adaeze.postponeEvent(e.id, {
      expectedVersion: mine.version,
      startsAt: new Date(t.events.now() + 12 * DAY).toISOString(),
      endsAt: new Date(t.events.now() + 12.2 * DAY).toISOString(),
      doorsAt: null,
      message: null,
    });
    for (const i of [0, 10, 20]) await chidi.refundTicketOrder(e.ids[i]!);
    await expect(ife.decideEarlyPayout(p.id, 'approve', body())).rejects.toEqual(
      code('INSUFFICIENT_BALANCE'),
    );
    p = await ife.decideEarlyPayout(p.id, 'refuse', {
      ...body(),
      ownerNote: 'Many tickets were refunded. Ask again.',
    });
    expect(p.state).toBe('refused');
    expect((await money(adaeze, e.id)).early).toMatchObject({ waiting: null, canRequest: true });
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('the reserve never goes below what is paid out early', async () => {
    const ola = await t.adminAs('ola');
    const { reserve } = await ola.listEvents();
    expect(reserve.limit).toEqual(N(2_000_000));
    const e = await sold(10);
    await adaeze.requestEarlyPayout(e.id, { expectedAmount: N(28_497) });
    const set = (naira: number, version = reserve.version) =>
      ola.setEventReserve({ reason: REASON, expectedVersion: version, limit: N(naira) });
    await expect(
      (await t.adminAs('femi')).setEventReserve({
        reason: REASON,
        expectedVersion: 1,
        limit: N(1),
      }),
    ).rejects.toEqual(code('FORBIDDEN_ROLE'));
    await expect(set(28_000)).rejects.toEqual(code('INSUFFICIENT_BALANCE'));
    const next = await set(30_000);
    expect(next).toMatchObject({ limit: N(30_000), outstanding: N(28_497) });
    // Only ₦1,503 of room is left, whatever else was sold.
    const two = await sold(10);
    const room = async () => (await money(adaeze, two.id)).early?.available;
    // A request that waits for Nexa (the sample one) keeps its part of the reserve.
    expect(await room()).toEqual(N(0));
    const waiting = (await ola.listEarlyPayouts()).data.find((p) => p.state === 'waiting')!;
    await ola.decideEarlyPayout(waiting.id, 'refuse', {
      reason: REASON,
      expectedVersion: waiting.version,
      ownerNote: 'Not this time: the reserve is smaller now.',
    });
    expect(await room()).toEqual(N(1_503));
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('a paid event with no check-ins waits for Nexa', async () => {
    const femi = await t.adminAs('femi');
    const e = await femi.getEvent('evt_fx_no_show');
    expect(e.statement.state).toBe('checking');
    expect(e.can.settle).toBe(true);
    const after = await femi.actOnEvent(e.id, 'settle', {
      reason: REASON,
      expectedVersion: e.version,
    });
    expect(after).toMatchObject({ state: 'settled', held: N(0) });
    expect((await femi.listAuditLog()).data.some((x) => x.action === 'events.settle')).toBe(true);
  });
});

describe('problems and bank disputes', () => {
  const YESTERDAY = 'tkt_fx_chidi_yesterday';
  /** A ticket really bought for an event that is now over. */
  async function been() {
    const e = await publish(t, adaeze, 'str_adaeze', { days: 5 });
    const [a] = await buy(t, chidi, e.id, e.type);
    const start = Date.parse((await chidi.getEvent(e.id)).startsAt);
    const ticket = await fresh(chidi, a!);
    await expect(report(ticket.problem.orderId!)).rejects.toEqual(code('ORDER_NOT_ELIGIBLE'));
    await t.later(start - t.events.now() + 2 * HOUR);
    return { e, ticket: await fresh(chidi, a!) };
  }
  const report = (orderId: string) =>
    chidi.createRefundRequest(orderId, {
      reason: 'event_didnt_happen',
      details: 'Nobody was at the hall when I got there.',
    } as never);

  it('freezes the money, then Nexa decides and the organiser isn’t paid', async () => {
    const { e, ticket } = await been();
    expect(ticket.problem.allowed).toBe(true);
    const d = await report(ticket.problem.orderId!);
    expect((await fresh(chidi, ticket.id)).problem).toMatchObject({ allowed: false });
    await t.later(4 * DAY);
    expect((await money(adaeze, e.id)).statement.state).toBe('frozen');
    const mod = await t.adminAs('moderator');
    const c = (await mod.listDisputes({})).data.find((x) => x.orderId === ticket.problem.orderId)!;
    const full = await mod.getDispute(c.id);
    expect(full.event).toMatchObject({ title: 'Open Studio Evening' });
    expect(full.event!.tickets).toHaveLength(1);
    expect(d).toBeTruthy();
    await t.disputes.adminDecide(c.id, 'refund', 'The hall was closed that day.');
    expect((await fresh(chidi, ticket.id)).state).toBe('refunded');
    const m = await money(adaeze, e.id);
    expect([m.refunds, m.held]).toEqual([N(10_000), N(0)]);
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('closes 48 hours after the event', async () => {
    expect((await fresh(chidi, YESTERDAY)).problem.allowed).toBe(false); // No order in the sample.
    const { ticket } = await been();
    await t.later(50 * HOUR);
    await expect(report(ticket.problem.orderId!)).rejects.toEqual(code('REFUND_WINDOW_CLOSED'));
  });

  it('a bank dispute stops the ticket; if the bank agrees with us it works again', async () => {
    const e = await publish(t, adaeze, 'str_adaeze', { days: 5 });
    const [a] = await buy(t, chidi, e.id, e.type);
    const orderId = (await fresh(chidi, a!)).problem.orderId!;
    const before = (await fresh(chidi, a!)).token;
    const id = await t.disputes.simulateChargeback(orderId);
    expect((await fresh(chidi, a!)).state).toBe('revoked');
    await agrees(t, { usr_adaeze: adaeze });
    await t.disputes.resolveChargeback(id!, 'won');
    const back = await fresh(chidi, a!);
    expect(back.state).toBe('active');
    expect(back.token).not.toBe(before);
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('a cancelled event leaves a disputed payment to the bank, and never pays twice', async () => {
    const e = await publish(t, adaeze, 'str_adaeze', { days: 5 });
    const [a] = await buy(t, chidi, e.id, e.type);
    const orderId = (await fresh(chidi, a!)).problem.orderId!;
    const id = await t.disputes.simulateChargeback(orderId);
    const { version } = await adaeze.getMyEvent(e.id);
    await adaeze.cancelEvent(e.id, {
      expectedVersion: version,
      message: 'We lost the venue, sorry.',
    });
    expect(await refundsOf(t, orderId)).toHaveLength(0);
    await t.disputes.resolveChargeback(id!, 'lost');
    expect(await refundsOf(t, orderId)).toHaveLength(1);
    await agrees(t, { usr_adaeze: adaeze });
  });
});

describe('refunds by the event’s policy', () => {
  it('gives the whole order back once, stops every ticket and frees the places', async () => {
    const e = await publish(t, adaeze, 'str_adaeze', { days: 20, places: 3 });
    const [a, b] = await buy(t, chidi, e.id, e.type, 2);
    const before = await fresh(chidi, a!);
    expect(before.refund).toMatchObject({ allowed: true, amount: N(20_000) });
    expect((await money(adaeze, e.id)).gross).toEqual(N(20_000));
    const after = await chidi.refundTicketOrder(a!);
    expect(after.state).toBe('refunded');
    expect(after.token).toBeNull();
    expect((await fresh(chidi, b!)).state).toBe('refunded');
    // Again, and from the other ticket: the same answer, no second refund.
    await chidi.refundTicketOrder(a!);
    await chidi.refundTicketOrder(b!);
    expect(await refundsOf(t, before.problem.orderId!)).toHaveLength(1);
    const m = await money(adaeze, e.id);
    expect([m.refunds, m.fee, m.net, m.held]).toEqual([N(20_000), N(0), N(0), N(0)]);
    expect((await chidi.getEvent(e.id)).ticketTypes[0]!.availability).not.toBe('sold_out');
    expect((await buy(t, ngozi, e.id, e.type, 3)).length).toBe(3);
    expect(await t.told('ticket_refunded', 'usr_chidi')).toHaveLength(1);
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('two taps at once still refund once', async () => {
    const e = await publish(t, adaeze, 'str_adaeze', { days: 20 });
    const [a] = await buy(t, chidi, e.id, e.type);
    const orderId = (await fresh(chidi, a!)).problem.orderId!;
    await Promise.all([chidi.refundTicketOrder(a!), chidi.refundTicketOrder(a!)]);
    expect(await refundsOf(t, orderId)).toHaveLength(1);
    await agrees(t, { usr_adaeze: adaeze });
  });

  it.each([
    ['until_7_days', 7 * DAY],
    ['until_24_hours', DAY],
  ] as const)('%s closes on time', async (refundPolicy, before) => {
    const e = await publish(t, adaeze, 'str_adaeze', { days: 20, over: { refundPolicy } });
    const [a] = await buy(t, chidi, e.id, e.type);
    const start = Date.parse((await chidi.getEvent(e.id)).startsAt);
    await t.later(start - before - t.events.now() - HOUR);
    expect((await fresh(chidi, a!)).refund.allowed).toBe(true);
    await t.later(HOUR + 60_000);
    expect((await fresh(chidi, a!)).refund.allowed).toBe(false);
    await expect(chidi.refundTicketOrder(a!)).rejects.toEqual(code('REFUND_NOT_ALLOWED_BY_POLICY'));
  });

  it('refuses a no-refund event, a free ticket and a ticket that was sent on', async () => {
    const no = await publish(t, adaeze, 'str_adaeze', { over: { refundPolicy: 'no_refunds' } });
    const [a] = await buy(t, chidi, no.id, no.type);
    await expect(chidi.refundTicketOrder(a!)).rejects.toEqual(code('REFUND_NOT_ALLOWED_BY_POLICY'));
    const free = await publish(t, adaeze, 'str_adaeze', {
      days: 20,
      over: { ticketTypes: [tier('Free', 0, 50)], refundPolicy: 'no_refunds' },
    });
    const [f] = await buy(t, chidi, free.id, free.type);
    await expect(chidi.refundTicketOrder(f!)).rejects.toEqual(code('REFUND_NOT_ALLOWED_BY_POLICY'));

    const e = await publish(t, adaeze, 'str_adaeze', { days: 20 });
    const [one, two] = await buy(t, chidi, e.id, e.type, 2);
    const tr = await chidi.transferTicket(one!, { phone: '0804 444 0000' });
    // While it is on its way, and after: neither person can turn the order into money.
    await expect(chidi.refundTicketOrder(two!)).rejects.toEqual(
      code('REFUND_NOT_ALLOWED_BY_POLICY'),
    );
    const got = await ngozi.acceptTicketTransfer(tr.id, ACCEPT);
    await expect(chidi.refundTicketOrder(two!)).rejects.toEqual(
      code('REFUND_NOT_ALLOWED_BY_POLICY'),
    );
    await expect(ngozi.refundTicketOrder(got.id)).rejects.toEqual(
      code('REFUND_NOT_ALLOWED_BY_POLICY'),
    );
    // The receiver never sees what the buyer paid.
    expect((await fresh(ngozi, got.id)).refund.amount).toBeNull();
    await expect(ngozi.refundTicketOrder(two!)).rejects.toEqual(code('NOT_FOUND'));
  });
});

describe('cancelling', () => {
  it('refunds everyone in full whatever the policy, with Nexa’s fee', async () => {
    const e = await publish(t, adaeze, 'str_adaeze', { over: { refundPolicy: 'no_refunds' } });
    const [a] = await buy(t, chidi, e.id, e.type, 2);
    const tr = await chidi.transferTicket(a!, { phone: '0804 444 0000' });
    const sentOn = await ngozi.acceptTicketTransfer(tr.id, ACCEPT);
    const tunde = await t.as(TUNDE);
    await buy(t, tunde, e.id, e.type, 1);
    const held = await reserve(ngozi, e.id, [{ ticketTypeId: e.type, quantity: 1 }]);
    const m = await money(adaeze, e.id);
    expect(m.cancelEffect[0]).toContain('₦30,000');

    await expect(
      adaeze.cancelEvent(e.id, { expectedVersion: 1, message: 'The venue was flooded, sorry.' }),
    ).rejects.toEqual(code('STALE_VERSION'));
    const { version } = await adaeze.getMyEvent(e.id);
    const body = { expectedVersion: version, message: 'The venue was flooded, sorry.' };
    expect((await adaeze.cancelEvent(e.id, body)).state).toBe('cancelled');
    // The same tap again changes nothing.
    expect((await adaeze.cancelEvent(e.id, body)).state).toBe('cancelled');

    const after = await money(adaeze, e.id);
    expect([after.gross, after.refunds, after.fee, after.held]).toEqual([
      N(30_000),
      N(30_000),
      N(0),
      N(0),
    ]);
    const mine = await fresh(chidi, a!);
    expect(mine.notice?.message).toContain('₦20,000');
    const theirs = await fresh(ngozi, sentOn.id);
    expect(theirs.state).toBe('cancelled');
    expect(theirs.notice?.message).toContain('The person who bought this ticket');
    await expect(ngozi.checkoutTickets(held.id, filled(held), key())).rejects.toEqual(
      code('EVENT_CANCELLED'),
    );
    for (const id of ['usr_chidi', 'usr_ngozi', 'usr_tunde'])
      expect(await t.told('event_cancelled', id)).toHaveLength(1);
    expect((await t.anon.getEvent(e.id)).state).toBe('cancelled');
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('a payment on its way when the event is cancelled comes straight back', async () => {
    const e = await publish(t, adaeze, 'str_adaeze');
    const r = await reserve(chidi, e.id, [{ ticketTypeId: e.type, quantity: 1 }]);
    const done = await chidi.checkoutTickets(r.id, filled(r), key());
    const start = await chidi.payOrder(done.order!.id, 'bank_transfer', key());
    const { version } = await adaeze.getMyEvent(e.id);
    await adaeze.cancelEvent(e.id, { expectedVersion: version, message: 'Too few people booked.' });
    // The provider's message arrives after the event was cancelled, and twice.
    await t.orders.simulateCheckout(start.paymentId, 'duplicate_events');
    await chidi.getOrder(done.order!.id);
    await t.events.tick();
    const m = await money(adaeze, e.id);
    expect([m.gross, m.refunds, m.held]).toEqual([N(10_000), N(10_000), N(0)]);
    expect(
      (await chidi.listMyTickets()).data.every((x) => x.event.id !== e.id || x.state !== 'active'),
    ).toBe(true);
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('only Nexa can cancel once it started', async () => {
    const live = await adaeze.getMyEvent('evt_fx_live');
    expect(live.can.cancel).toBe(false);
    await expect(
      adaeze.cancelEvent(live.id, { expectedVersion: live.version, message: 'We have to stop.' }),
    ).rejects.toEqual(code('INVALID_STATE'));
    const femi = await t.adminAs('femi');
    const e = await femi.getEvent(live.id);
    await expect(
      (await t.adminAs('moderator')).actOnEvent(live.id, 'cancel', {
        reason: REASON,
        expectedVersion: e.version,
        ownerNote: 'The venue had to be closed.',
      }),
    ).rejects.toEqual(code('FORBIDDEN_ROLE'));
    const after = await femi.actOnEvent(live.id, 'cancel', {
      reason: REASON,
      expectedVersion: e.version,
      ownerNote: 'The venue had to be closed.',
    });
    expect(after.state).toBe('cancelled');
    expect([after.refunds, after.held]).toEqual([after.gross, N(0)]);
    await agrees(t, { usr_adaeze: adaeze });
  });
});

describe('moving and changing', () => {
  it('without a date: tickets stay, anyone can have their money back, 30 days then cancelled', async () => {
    const e = await publish(t, adaeze, 'str_adaeze', { over: { refundPolicy: 'no_refunds' } });
    const [a] = await buy(t, chidi, e.id, e.type);
    const [b] = await buy(t, ngozi, e.id, e.type);
    let mine = await adaeze.getMyEvent(e.id);
    mine = await adaeze.postponeEvent(e.id, {
      expectedVersion: mine.version,
      startsAt: null,
      endsAt: null,
      doorsAt: null,
      message: 'The hall lost power.',
    });
    expect(mine.state).toBe('postponed');
    const held = await fresh(chidi, a!);
    expect(held).toMatchObject({ state: 'active', refund: { allowed: true } });
    expect(held.notice?.title).toBe('This event is being moved');
    await chidi.refundTicketOrder(a!);
    expect(await t.told('event_postponed', 'usr_ngozi')).toHaveLength(1);
    await expect(reserve(chidi, e.id, [{ ticketTypeId: e.type, quantity: 1 }])).rejects.toEqual(
      code('EVENT_NOT_PUBLISHED'),
    );
    await t.later(31 * DAY);
    expect((await fresh(ngozi, b!)).state).toBe('cancelled');
    const m = await money(adaeze, e.id);
    expect([m.refunds, m.held]).toEqual([N(20_000), N(0)]);
    await agrees(t, { usr_adaeze: adaeze });
  });

  it('a new date keeps the tickets and opens refunds for 7 days', async () => {
    const e = await publish(t, adaeze, 'str_adaeze', { over: { refundPolicy: 'no_refunds' } });
    const [a] = await buy(t, chidi, e.id, e.type);
    const mine = await adaeze.getMyEvent(e.id);
    const at = (days: number) => new Date(t.events.now() + days * DAY).toISOString();
    const move = (startsAt: string, endsAt: string) =>
      adaeze.postponeEvent(e.id, {
        expectedVersion: mine.version,
        startsAt,
        endsAt,
        doorsAt: null,
        message: null,
      });
    await expect(move(at(1), at(1.2))).rejects.toEqual(code('VALIDATION_ERROR'));
    await expect(move(at(30), at(29))).rejects.toEqual(code('VALIDATION_ERROR'));
    expect((await move(at(30), at(30.2))).state).toBe('published');
    expect((await fresh(chidi, a!)).refund.allowed).toBe(true);
    await t.later(7 * DAY + HOUR);
    expect((await fresh(chidi, a!)).refund.allowed).toBe(false);
  });

  it('a new place waits for Nexa, then opens refunds; details change at once', async () => {
    const e = await publish(t, adaeze, 'str_adaeze', { over: { refundPolicy: 'no_refunds' } });
    const [a] = await buy(t, chidi, e.id, e.type);
    let mine = await adaeze.getMyEvent(e.id);
    const change = (body: object) =>
      adaeze.changeEventDetails(e.id, { expectedVersion: mine.version, ...body } as never);
    await expect(change({})).rejects.toEqual(code('VALIDATION_ERROR'));
    mine = await change({ description: 'Now with a second press, and snacks at the break.' });
    expect((await chidi.listEventUpdates(e.id)).data[0]!.kind).toBe('change');
    const venue = { ...mine.input.venue!, name: 'The Annex', address: '9 Allen Avenue' };
    mine = await change({ venue });
    expect(mine.pendingChange?.venueLabel).toContain('The Annex');
    expect((await chidi.getEvent(e.id)).venue?.name).toBe('The Studio');
    expect((await fresh(chidi, a!)).refund.allowed).toBe(false);
    const mod = await t.adminAs('moderator');
    const row = (await mod.listEvents({ waiting: true })).data.find((x) => x.id === e.id)!;
    expect(row.waitingFor).toBe('New place');
    await mod.actOnEvent(e.id, 'approve-change', {
      reason: REASON,
      expectedVersion: mine.version,
    });
    expect((await chidi.getEvent(e.id)).venue?.name).toBe('The Annex');
    expect((await fresh(chidi, a!)).refund.allowed).toBe(true);
  });
});
