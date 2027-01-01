import { beforeEach, describe, expect, it } from 'vitest';

import type { ApiClient, DoorPack, DoorSync } from '@nexa/api-contract';

import { readTicketToken, signTicket } from '../events/tokens';
import {
  ADAEZE,
  buy,
  CHIDI,
  code,
  DAY,
  filled,
  HOUR,
  key,
  MINUTE,
  N,
  NGOZI,
  PART_B,
  reserve,
  setup,
  TERMS,
  TUNDE,
  type T,
} from './r15-kit';

/**
 * R15 Part B at the door and around it: what a phone without network can and can't be fooled by,
 * which of two scans counts, who sees which personal data, and where the join link may appear.
 */
const LIVE = 'evt_fx_live';
const DESIGN = 'evt_fx_design_night';
const REASON = 'Checked with the organiser by phone.';
type Scan = DoorSync['scans'][number];

let t: T;
let adaeze: ApiClient;
let tunde: ApiClient;
let chidi: ApiClient;
let ngozi: ApiClient;
beforeEach(async () => {
  t = setup(PART_B);
  [adaeze, tunde, chidi, ngozi] = (await Promise.all([ADAEZE, TUNDE, CHIDI, NGOZI].map(t.as))) as [
    ApiClient,
    ApiClient,
    ApiClient,
    ApiClient,
  ];
});
const at = (ms: number) => new Date(ms).toISOString();
let scans = 0;
const scanOf = (o: Partial<Scan> & { ticketId: string }): Scan => ({
  scanId: `scan-${++scans}`,
  version: null,
  token: null,
  method: 'qr',
  letIn: false,
  at: at(t.events.now()),
  ...o,
});
const sync = (api: ApiClient, device: string, list: Scan[], sentAt = t.events.now(), id = LIVE) =>
  api.syncDoorScans(id, {
    deviceId: device,
    deviceName: device,
    sentAt: at(sentAt),
    packIssuedAt: null,
    wantPack: true,
    scans: list,
  });
/** What a phone without network does: the signature, then the version and state in its list. */
async function offline(pack: DoorPack, token: string) {
  const read = await readTicketToken(token, pack.publicKey);
  if (!read) return 'invalid';
  const row = pack.tickets.find((x) => x.id === read.ticketId);
  if (!row) return 'unknown';
  if (row.version !== read.version || row.state === 'stopped') return 'revoked';
  return row.state === 'used' ? 'already_used' : 'valid';
}
const token = async (api: ApiClient, id: string) => (await api.getMyTicket(id)).token!;

describe('checking tickets', () => {
  it('lets a real ticket in once and answers the same scan the same way', async () => {
    const code1 = await token(chidi, 'tkt_fx_chidi_live');
    const pack = await tunde.getDoorPack(LIVE);
    expect(await offline(pack, code1)).toBe('valid');
    const scan = scanOf({ ticketId: 'tkt_fx_chidi_live', token: code1 });
    const before = (await tunde.getDoorStatus(LIVE)).checkedInLabel;
    const one = await sync(tunde, 'Tunde', [scan]);
    expect(one.results[0]).toMatchObject({ outcome: 'valid', name: 'Chidi Nwosu', tier: 'Entry' });
    expect(one.status.checkedInLabel).not.toBe(before);
    expect(await offline(one.pack!, code1)).toBe('already_used');
    // The answer got lost and the phone sends it again: still the same scan.
    expect((await sync(tunde, 'Tunde', [scan])).results[0]!.outcome).toBe('valid');
    const again = await sync(adaeze, 'Side', [
      scanOf({ ticketId: 'tkt_fx_chidi_live', token: code1 }),
    ]);
    expect(again.results[0]).toMatchObject({ outcome: 'already_used' });
    expect(again.results[0]!.message).toContain('Tunde');
    // Refused on the spot, so nobody has to be told.
    expect(await t.told('event_scan_conflict', 'usr_adaeze')).toHaveLength(0);
    expect((await chidi.getMyTicket('tkt_fx_chidi_live')).state).toBe('checked_in');
  });

  it('refuses a made-up code, another event’s ticket and a changed token', async () => {
    const pack = await tunde.getDoorPack(LIVE);
    const real = await token(chidi, 'tkt_fx_chidi_live');
    const other = await token(chidi, 'tkt_fx_chidi_1');
    const changed = real.replace('chidi_live', 'chidi_lice');
    const wrongKey = `${real.slice(0, -6)}AAAAAA`;
    for (const fake of ['hello', changed, wrongKey, other])
      expect(['invalid', 'unknown']).toContain(await offline(pack, fake));
    const { results } = await sync(tunde, 'Tunde', [
      scanOf({ ticketId: 'tkt_fx_chidi_live', token: wrongKey }),
      scanOf({ ticketId: 'tkt_fx_chidi_1', token: other }),
      scanOf({ ticketId: 'tkt_nope', method: 'manual' }),
      // A QR scan with no code proves nothing.
      scanOf({ ticketId: 'tkt_fx_chidi_live' }),
    ]);
    expect(results.map((r) => r.outcome)).toEqual(['invalid', 'wrong_event', 'invalid', 'invalid']);
    // Somebody else's event: the door never learns the name.
    expect(results[1]!.name).toBeNull();
  });

  it('two phones without network: the earlier scan counts, whichever arrives first', async () => {
    const qr = await token(chidi, 'tkt_fx_chidi_live');
    const now = t.events.now();
    const scan = (minutesAgo: number) =>
      scanOf({
        ticketId: 'tkt_fx_chidi_live',
        token: qr,
        letIn: true,
        at: at(now - minutesAgo * MINUTE),
      });
    const late = scan(5);
    const first = await sync(adaeze, 'Side door', [late]);
    expect(first.results[0]!.outcome).toBe('valid');
    const early = scan(20);
    const second = await sync(tunde, 'Front door', [early]);
    expect(second.results[0]!.outcome).toBe('valid');
    expect(second.status.alerts[0]!.message).toMatch(/Front door.*Side door/);
    expect((await sync(adaeze, 'Side door', [late])).results[0]!.outcome).toBe('already_used');
    expect(await t.told('event_scan_conflict', 'usr_adaeze')).toHaveLength(1);
    const admin = await t.adminAs('support');
    const log = await admin.listEventCheckIns(LIVE, { conflicts: true });
    expect(
      log.data
        .filter((s) => s.name === 'Chidi Nwosu')
        .map((s) => s.outcome)
        .sort(),
    ).toEqual(['already_used', 'valid']);
  });

  it('a lost answer: the phone decided alone, so the organiser is told', async () => {
    const qr = await token(chidi, 'tkt_fx_chidi_live');
    await sync(adaeze, 'Front', [scanOf({ ticketId: 'tkt_fx_chidi_live', token: qr })]);
    const scan = scanOf({ ticketId: 'tkt_fx_chidi_live', token: qr });
    const before = (await sync(tunde, 'Side', [scan])).status.alerts.length;
    const again = await sync(tunde, 'Side', [{ ...scan, letIn: true }]);
    expect(again.results[0]!.outcome).toBe('already_used');
    expect(again.status.alerts).toHaveLength(before + 1);
    const light = {
      deviceId: 'x',
      deviceName: 'x',
      sentAt: at(t.events.now()),
      packIssuedAt: null,
    };
    const res = await tunde.syncDoorScans(LIVE, { ...light, wantPack: false, scans: [] });
    expect(res.pack).toBeNull();
  });

  it('corrects a phone whose clock is wrong', async () => {
    const qr = await token(chidi, 'tkt_fx_chidi_live');
    const now = t.events.now();
    await sync(tunde, 'Right', [
      scanOf({ ticketId: 'tkt_fx_chidi_live', token: qr, letIn: true, at: at(now - 10 * MINUTE) }),
    ]);
    // This phone is a day behind: it says "yesterday" but scanned 2 minutes ago.
    const res = await sync(
      adaeze,
      'Slow clock',
      [
        scanOf({
          ticketId: 'tkt_fx_chidi_live',
          token: qr,
          letIn: true,
          at: at(now - DAY - 2 * MINUTE),
        }),
      ],
      now - DAY,
    );
    expect(res.results[0]!.outcome).toBe('already_used');
  });

  it('a ticket sent on or refunded after the download is refused, and flagged if let in', async () => {
    await t.later(Date.parse((await chidi.getEvent(DESIGN)).startsAt) - t.events.now() - 8 * DAY);
    const old = await token(chidi, 'tkt_fx_chidi_1');
    const pack = await adaeze.getDoorPack(DESIGN);
    expect(await offline(pack, old)).toBe('valid');
    const tr = await chidi.transferTicket('tkt_fx_chidi_1', { phone: '0804 444 0000' });
    const mine = await ngozi.acceptTicketTransfer(tr.id, {
      confirmAge: false,
      acceptances: TERMS,
      appVersion: '1.0.0',
    });
    // The list now says so; the old screenshot has the old version in it, signed.
    expect(await offline(await adaeze.getDoorPack(DESIGN), old)).toBe('revoked');
    await t.later(8 * DAY - HOUR);
    const { results, status } = await sync(
      adaeze,
      'Front',
      [
        scanOf({ ticketId: 'tkt_fx_chidi_1', token: old, letIn: true }),
        scanOf({ ticketId: mine.id, token: await token(ngozi, mine.id) }),
      ],
      undefined,
      DESIGN,
    );
    expect(results.map((r) => r.outcome)).toEqual(['revoked', 'valid']);
    expect(status.alerts).toHaveLength(1);
    expect(status.alerts[0]!.message).toContain('it was sent to someone else');
    // A correctly signed token with a made-up next version is no better.
    const forged = await signTicket({ id: mine.id, eventId: DESIGN, version: 99 });
    const res = await sync(
      adaeze,
      'F',
      [scanOf({ ticketId: mine.id, token: forged })],
      undefined,
      DESIGN,
    );
    expect(res.results[0]!.outcome).toBe('revoked');
  });

  it('opens 6 hours before the doors and closes with the list', async () => {
    await expect(
      sync(
        adaeze,
        'F',
        [scanOf({ ticketId: 'tkt_fx_chidi_1', method: 'manual' })],
        undefined,
        DESIGN,
      ),
    ).rejects.toEqual(code('INVALID_STATE'));
    const pack = await adaeze.getDoorPack(LIVE);
    await t.later(Date.parse(pack.deleteAt) - t.events.now() + MINUTE);
    await expect(adaeze.getDoorPack(LIVE)).rejects.toEqual(code('INVALID_STATE'));
    expect((await adaeze.listDoorEvents()).data.some((e) => e.id === LIVE)).toBe(false);
  });
});

describe('who may check tickets', () => {
  it('one event only, and not any more once removed', async () => {
    expect((await tunde.listDoorEvents()).data.map((e) => [e.id, e.role])).toEqual(
      expect.arrayContaining([[LIVE, 'staff']]),
    );
    await expect(tunde.getDoorPack(DESIGN)).rejects.toEqual(code('NOT_DOOR_STAFF'));
    await expect(ngozi.getDoorPack(LIVE)).rejects.toEqual(code('NOT_DOOR_STAFF'));
    // A helper at the door can't run the event.
    for (const call of [
      tunde.getMyEvent(LIVE),
      tunde.getEventMoney(LIVE),
      tunde.listEventAttendees(LIVE),
      tunde.exportEventAttendees(LIVE),
      tunde.sendEventUpdate(LIVE, { message: 'Hello everyone' }),
      tunde.addEventStaff(LIVE, { username: 'ngozi' }),
    ])
      await expect(call).rejects.toEqual(code('NOT_FOUND'));
    expect((await adaeze.listEventStaff(LIVE)).data.map((s) => s.waiting)).toEqual([false, true]);
    await adaeze.removeEventStaff(LIVE, 'stf_fx_tunde');
    await expect(sync(tunde, 'T', [])).rejects.toEqual(code('NOT_DOOR_STAFF'));
  });

  it('by phone: says nothing about accounts, and works once that person signs in', async () => {
    const s = await adaeze.addEventStaff(LIVE, { phone: '0804 444 0000' });
    expect(s).toMatchObject({ waiting: true, username: null });
    expect(JSON.stringify(s)).not.toContain('4440000');
    expect(JSON.stringify(s)).not.toContain('Ngozi');
    expect((await ngozi.getDoorStatus(LIVE)).event.role).toBe('staff');
    await expect(adaeze.addEventStaff(LIVE, { phone: '0803 123 4567' })).rejects.toEqual(
      code('OWN_STAFF'),
    );
  });
});

describe('guests’ details', () => {
  it('a phone number or email only from a guest who agreed', async () => {
    const { data, contactNote } = await adaeze.listEventAttendees(LIVE, { limit: 50 });
    const chidis = data.find((a) => a.name === 'Chidi Nwosu')!;
    expect(chidis.phone).toBe(CHIDI);
    expect(data.filter((a) => a !== chidis).every((a) => !a.phone && !a.email)).toBe(true);
    expect(contactNote).toBeTruthy();
    const design = JSON.stringify(await adaeze.listEventAttendees(DESIGN, { limit: 50 }));
    expect(design).not.toContain(CHIDI);
    const { csv } = await adaeze.exportEventAttendees(DESIGN);
    expect(csv).not.toContain(CHIDI.slice(4));
    expect(csv).toContain('Chidi Nwosu');
    // The door never gets contacts, agreed or not.
    expect(JSON.stringify(await adaeze.getDoorPack(LIVE))).not.toContain(CHIDI.slice(4));
  });

  it('agreeing doesn’t travel with a ticket that was sent on', async () => {
    const e = await chidi.getEvent(DESIGN);
    const r = await reserve(chidi, e.id, [{ ticketTypeId: 'tt_design_regular', quantity: 1 }]);
    const done = await chidi.checkoutTickets(r.id, { ...filled(r), shareContacts: true }, key());
    const start = await chidi.payOrder(done.order!.id, 'card', key());
    await t.orders.simulateCheckout(start.paymentId, 'card_success');
    const id = (await chidi.getOrder(done.order!.id)).ticket!.ticketIds[0]!;
    const tr = await chidi.transferTicket(id, { phone: '0804 444 0000' });
    const got = await ngozi.acceptTicketTransfer(tr.id, {
      confirmAge: false,
      acceptances: TERMS,
      appVersion: '1.0.0',
    });
    const row = (await adaeze.listEventAttendees(DESIGN, { limit: 50 })).data.find(
      (a) => a.ticketId === got.id,
    )!;
    expect([row.phone, row.email, row.answers]).toEqual([null, null, []]);
  });

  it('a name can’t run as a formula in a spreadsheet', async () => {
    const r = await reserve(ngozi, DESIGN, [{ ticketTypeId: 'tt_design_regular', quantity: 1 }]);
    const body = filled(r);
    body.attendees[0]!.name = '=HYPERLINK("http://x")';
    const done = await ngozi.checkoutTickets(r.id, body, key());
    const start = await ngozi.payOrder(done.order!.id, 'card', key());
    await t.orders.simulateCheckout(start.paymentId, 'card_success');
    await ngozi.getOrder(done.order!.id);
    const { csv } = await adaeze.exportEventAttendees(DESIGN);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
  });
});

describe('the join link', () => {
  const LINK = 'meet.example.com';
  it('is only in the holder’s own answer, and only near the start', async () => {
    await expect(chidi.joinOnlineEvent('tkt_fx_chidi_online')).rejects.toEqual(
      code('JOIN_NOT_OPEN'),
    );
    await expect(ngozi.joinOnlineEvent('tkt_fx_chidi_now')).rejects.toEqual(code('NOT_FOUND'));
    const j = await chidi.joinOnlineEvent('tkt_fx_chidi_now');
    expect(j.joinUrl).toContain(LINK);
    await expect(chidi.joinOnlineEvent('tkt_fx_chidi_live')).rejects.toEqual(code('INVALID_STATE'));
    // Everywhere else, for everyone else.
    const admin = await t.adminAs('ola');
    const answers = await Promise.all([
      t.anon.getEvent('evt_fx_online_now'),
      t.anon.listEvents({ limit: 50 }),
      t.anon.getEventSections(),
      t.anon.listEventReviews('evt_fx_online_now'),
      chidi.getMyTicket('tkt_fx_chidi_now'),
      chidi.listMyTickets({ limit: 50 }),
      chidi.listEventUpdates('evt_fx_online_now'),
      tunde.listEventAttendees('evt_fx_online_now'),
      tunde.getEventMoney('evt_fx_online_now'),
      admin.listEventCheckIns('evt_fx_online_now'),
    ]);
    expect(JSON.stringify(answers)).not.toContain(LINK);
    expect(JSON.stringify(await t.notifications.deliveryLog())).not.toContain(LINK);
    // The panel sees where it goes, never the address itself.
    const e = await admin.getEvent('evt_fx_online_now');
    expect(e.onlineHost).toBe(LINK);
    expect(JSON.stringify(e)).not.toContain('/exam-week"');
  });

  it('can’t be pasted into a message or the description', async () => {
    const e = await tunde.getMyEvent('evt_fx_workshop');
    for (const message of [
      'Join us here: https://meet.example.com/study-smarter',
      'The room is meet.example.com/study-smarter',
      'Use www.zoom.example/j/1',
    ])
      await expect(tunde.sendEventUpdate(e.id, { message })).rejects.toEqual(
        code('VALIDATION_ERROR'),
      );
    await expect(
      tunde.changeEventDetails(e.id, {
        expectedVersion: e.version,
        description: 'All welcome, go to meet.example.com/study-smarter at four.',
      }),
    ).rejects.toEqual(code('VALIDATION_ERROR'));
  });
});

describe('messages and reviews', () => {
  it('guests only, three a day, screened', async () => {
    await expect(ngozi.listEventUpdates(DESIGN)).rejects.toEqual(code('NOT_FOUND'));
    for (const n of [1, 2, 3])
      await adaeze.sendEventUpdate(DESIGN, { message: `Doors open at five. (${n})` });
    await expect(adaeze.sendEventUpdate(DESIGN, { message: 'One more thing' })).rejects.toEqual(
      code('TOO_MANY_REQUESTS'),
    );
    expect((await chidi.listEventUpdates(DESIGN)).data).toHaveLength(4);
    expect((await adaeze.listMyEventUpdates(DESIGN)).data).toHaveLength(4);
    expect((await chidi.getMyTicket('tkt_fx_chidi_1')).updates.count).toBe(4);
    // Two tickets, one message each time.
    expect(await t.told('event_updated', 'usr_chidi')).toHaveLength(3);
  });

  it('only guests who were let in review, once, for 14 days', async () => {
    const id = 'tkt_fx_chidi_yesterday';
    await expect(chidi.reviewEvent('tkt_fx_chidi_1', { rating: 5, comment: null })).rejects.toEqual(
      code('NOT_ALLOWED'),
    );
    await expect(chidi.reviewEvent(id, { rating: 6, comment: null })).rejects.toEqual(
      code('VALIDATION_ERROR'),
    );
    await chidi.reviewEvent(id, { rating: 3, comment: 'Good band, long queue.' });
    await chidi.reviewEvent(id, { rating: 4, comment: 'Good band, long queue.' });
    const seen = await t.anon.listEventReviews('evt_fx_postponed');
    expect(seen).toMatchObject({ ratingLabel: '4.0 from 1 guest' });
    expect(seen.data[0]).toMatchObject({ rating: 4, authorName: 'Chidi' });
    await t.later(15 * DAY);
    await expect(chidi.reviewEvent(id, { rating: 1, comment: null })).rejects.toEqual(
      code('NOT_ALLOWED'),
    );
  });
});

describe('Nexa’s side', () => {
  it('another admin approves Nexa’s own event, and its money is Nexa’s', async () => {
    const mod = await t.adminAs('moderator');
    const start = t.events.now() + 5 * DAY;
    const body = {
      reason: REASON,
      title: 'Nexa Creator Breakfast',
      categorySlug: 'business',
      description: 'Breakfast and a chat about what sells, with the Nexa team in Lagos.',
      kind: 'in_person' as const,
      startsAt: at(start),
      endsAt: at(start + 2 * HOUR),
      doorsAt: null,
      venue: {
        name: 'The Zone',
        address: '12 Gbagada Expressway',
        landmark: null,
        city: 'Lagos',
        stateSlug: 'lagos',
      },
      onlinePlatform: null,
      joinUrl: null,
      capacity: 20,
      coverUrl: 'https://picsum.photos/seed/breakfast/1280/720',
      refundPolicy: 'no_refunds' as const,
      minimumAge: null,
      ticketTypes: [{ name: 'Seat', price: N(5_000), quantity: 20 }],
    };
    await expect((await t.adminAs('femi')).createEvent(body as never)).rejects.toEqual(
      code('FORBIDDEN_ROLE'),
    );
    const e = await mod.createEvent(body as never);
    expect(e).toMatchObject({ state: 'in_review', can: { approve: false } });
    const yes = { reason: REASON, expectedVersion: e.version };
    await expect(mod.actOnEvent(e.id, 'approve', yes)).rejects.toEqual(
      code('SELF_APPROVAL_NOT_ALLOWED'),
    );
    const ola = await t.adminAs('ola');
    expect((await ola.actOnEvent(e.id, 'approve', yes)).state).toBe('published');
    const type = (await chidi.getEvent(e.id)).ticketTypes[0]!.id;
    await buy(t, chidi, e.id, type);
    await t.later(5 * DAY + 3 * DAY);
    const got = await ola.getEvent(e.id);
    if (got.can.settle)
      await ola.actOnEvent(e.id, 'settle', { reason: REASON, expectedVersion: got.version });
    const j = await t.earnings.ledger();
    expect(j.totals().balanced).toBe(true);
    expect(j.balance('event_proceeds', 'nexa')).toBe(0);
    expect(j.balance('seller_available', 'nexa')).toBe(0);
  });

  it('roles are checked on every call, and changes are written down', async () => {
    const support = await t.adminAs('support');
    const e = await support.getEvent(LIVE);
    const body = { reason: REASON, expectedVersion: e.version, ownerNote: 'Please read this.' };
    await expect(support.actOnEvent(LIVE, 'pause', body)).rejects.toEqual(code('FORBIDDEN_ROLE'));
    const mod = await t.adminAs('moderator');
    const d = await mod.getEvent(DESIGN);
    await expect(
      mod.actOnEvent(DESIGN, 'pause', { reason: 'short', expectedVersion: d.version }),
    ).rejects.toEqual(code('REASON_REQUIRED'));
    await mod.actOnEvent(DESIGN, 'pause', { reason: REASON, expectedVersion: d.version });
    expect((await adaeze.getMyEvent(DESIGN)).state).toBe('sales_paused');
    const log = (await (await t.adminAs('ola')).listAuditLog()).data.find(
      (a) => a.action === 'events.pause',
    );
    expect(log).toMatchObject({ reason: REASON });
  });
});

describe('switched off', () => {
  it('leaves no trace', async () => {
    const off = setup([]);
    const api = await off.as(CHIDI);
    const calls = [
      api.joinOnlineEvent('tkt_fx_chidi_now'),
      api.refundTicketOrder('tkt_fx_chidi_1'),
      api.listDoorEvents(),
      api.getDoorPack(LIVE),
      api.getEventMoney(LIVE),
      api.cancelEvent(LIVE, { expectedVersion: 1, message: 'A long enough message.' }),
      off.anon.listEventReviews(LIVE),
    ];
    for (const c of calls) await expect(c).rejects.toEqual(code('FEATURE_OFF'));
    const { explainers } = (await api.getExplainers()) as unknown as { explainers?: unknown };
    expect(JSON.stringify(explainers ?? '')).not.toContain('offline');
    expect((await off.earnings.ledger()).balance('event_reserve')).toBe(0);
  });
});

describe('the demo tools', () => {
  it('jump to each moment, and give the door every kind of code', async () => {
    const dev = t.events.dev;
    const moments = await dev.moments(DESIGN);
    expect(moments.map((m) => m.key)).toEqual(
      expect.arrayContaining(['refunds', 'door', 'start', 'end', 'hold']),
    );
    expect(await dev.transfer(LIVE)).toBe(true);
    const codes = await dev.codes(LIVE);
    const pack = await adaeze.getDoorPack(LIVE);
    const answer: Record<string, string> = {};
    for (const c of codes) answer[c.key] = await offline(pack, c.token);
    expect(answer).toMatchObject({
      used: 'already_used',
      sent: 'revoked',
      other: 'invalid',
      fake: 'invalid',
    });
    expect(Object.values(answer)).toContain('valid');
    expect(await dev.twoPhones(LIVE)).toBe(true);
    expect((await adaeze.getDoorStatus(LIVE)).alerts.length).toBeGreaterThan(1);
    await dev.goTo(moments.find((m) => m.key === 'hold')!.at);
    expect((await adaeze.getMyEvent(LIVE)).state).toBe('settled');
    expect(await dev.cancel(LIVE)).toBe(false);
  });
});
