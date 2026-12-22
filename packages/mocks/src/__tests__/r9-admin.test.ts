import { describe, expect, it } from 'vitest';

import { ApiError, createAdminClient, createApiClient, type AdminClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { seedServiceOrders } from '../services/seed';

/**
 * R9 Part B, the admin side (money rules; the owner reviews these): who may see and settle
 * service orders, force release and force refund (reason, version, audit), an open problem
 * settled in the same step, and files opened only with a reason.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const HOUR = 3_600_000;
const ID = 'ord_sv_delivered'; // Basic ₦15,000, 1 revision, delivered just now
const NET = 1_424_000;

async function setup() {
  const backend = createMockBackend({ flagOn: (f) => f === 'services' });
  const fetch = backend.fetch();
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function as(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  await seedServiceOrders(backend);
  const chidi = await as(CHIDI);
  const adaeze = await as(ADAEZE);
  const hours = (h: number) => backend.earnings.advanceTime(h * HOUR);
  const report = (id = ID) =>
    chidi.createRefundRequest(id, { reason: 'poor_quality', details: 'The logo is blurry.' });
  const escrow = async (id = ID) => (await backend.earnings.escrowOf(id))!.inEscrow;
  const types = async (id = ID) =>
    (await backend.earnings.entriesForOrder(id)).map((e) => e.type).sort();
  async function books() {
    const s = await adaeze.getEarningsSummary();
    const j = await backend.earnings.ledger();
    expect(j.totals().balanced).toBe(true);
    expect(j.balance('escrow_hold', 'usr_adaeze')).toBe(
      (s.inEscrow?.amountKobo ?? 0) + (s.onHold?.amountKobo ?? 0),
    );
    expect(
      j.balance('seller_available', 'usr_adaeze') + j.balance('payouts_clearing', 'usr_adaeze'),
    ).toBe(s.available.amountKobo);
    return s;
  }
  async function admin(email: string): Promise<AdminClient> {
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
  return { backend, admin, chidi, adaeze, hours, report, escrow, types, books };
}

async function rejects(p: Promise<unknown>, code: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ApiError);
  expect((e as ApiError).code).toBe(code);
}

const REASON = 'Read the brief and both deliveries before deciding.';

describe('R9 admin: seeing service orders', () => {
  it('support and finance see them; a moderator has no section; finance can’t settle', async () => {
    const t = await setup();
    const support = await t.admin('bisi@nexahub.ng');
    const all = (await support.listServiceOrders()).data;
    expect(all).toHaveLength(5);
    expect(JSON.stringify(all)).not.toContain('Chidi’s Chops'); // no brief in the list
    const only = (await support.listServiceOrders({ stage: 'delivered' })).data;
    expect(only.map((o) => o.id)).toEqual([ID]);

    const o = await support.getServiceOrder(ID);
    expect(o).toMatchObject({
      total: { amountKobo: 1_500_000 },
      sellerReceives: { amountKobo: NET },
      money: { state: 'in_escrow' },
      sellerDeclines: { declined: 0, orders: 5 },
      can: { forceRelease: true, forceRefund: true },
    });
    expect(JSON.stringify(o)).not.toMatch(/\+?234805|0805/);

    const finance = await t.admin('femi@nexahub.ng');
    const seen = await finance.getServiceOrder(ID);
    expect(seen.can).toMatchObject({ forceRelease: false, forceRefund: false });
    await rejects(
      finance.actOnServiceOrder(ID, 'force-release', {
        reason: REASON,
        expectedVersion: seen.version,
      }),
      'FORBIDDEN_ROLE',
    );
    const kemi = await t.admin('kemi@nexahub.ng');
    expect((await kemi.getMe()).sections).not.toContain('service_orders');
  });

  it('late only, and how many orders the seller declined', async () => {
    const t = await setup();
    const support = await t.admin('bisi@nexahub.ng');
    await t.adaeze.declineServiceOrder('ord_sv_brief', { reason: 'too_busy' });
    expect((await support.getServiceOrder(ID)).sellerDeclines).toEqual({ declined: 1, orders: 5 });
    await t.backend.services.devMakeLate('ord_sv_working');
    const late = (await support.listServiceOrders({ late: true })).data;
    expect(late.map((o) => o.id)).toContain('ord_sv_working');
    expect(late.every((o) => o.late)).toBe(true);
  });
});

describe('R9 admin: force release and force refund', () => {
  it('needs a reason and the current version, and changes nothing without them', async () => {
    const t = await setup();
    const support = await t.admin('bisi@nexahub.ng');
    const { version } = await support.getServiceOrder(ID);
    const go = (reason: string, expectedVersion: number) =>
      support.actOnServiceOrder(ID, 'force-release', { reason, expectedVersion });
    await rejects(go('short', version), 'REASON_REQUIRED');
    await rejects(go(REASON, version - 1), 'STALE_VERSION');
    expect(await t.escrow()).toBe(true);
  });

  it('release: the seller is paid once, both are told, and it’s audited', async () => {
    const t = await setup();
    const support = await t.admin('bisi@nexahub.ng');
    const before = await t.books();
    const { version } = await support.getServiceOrder(ID);
    const done = await support.actOnServiceOrder(ID, 'force-release', {
      reason: REASON,
      expectedVersion: version,
    });
    expect(done).toMatchObject({ status: 'released', stage: 'completed' });
    expect(done.can).toMatchObject({ forceRelease: false, forceRefund: false });
    const after = await t.books();
    expect(after.inEscrow!.amountKobo).toBe(before.inEscrow!.amountKobo - NET);
    expect(await t.types()).toEqual(['sale']);
    // After release Nexa can't take it back here.
    await rejects(
      support.actOnServiceOrder(ID, 'force-refund', {
        reason: REASON,
        expectedVersion: done.version,
      }),
      'NOT_ALLOWED',
    );
    const log = (await support.listAuditLog({})).data[0]!;
    expect(log).toMatchObject({ action: 'service_order.force_release', reason: REASON });
    // The admin's reason stays inside Nexa.
    expect(JSON.stringify(await t.chidi.getOrder(ID))).not.toContain(REASON);
  });

  it('refund before delivery: in full from escrow, the books balance', async () => {
    const t = await setup();
    const support = await t.admin('bisi@nexahub.ng');
    const id = 'ord_sv_working';
    const { version } = await support.getServiceOrder(id);
    const done = await support.actOnServiceOrder(id, 'force-refund', {
      reason: REASON,
      expectedVersion: version,
    });
    expect(done).toMatchObject({ status: 'refunded', money: { state: 'refunded' } });
    expect(await t.types(id)).toEqual(['refund', 'sale']);
    await t.books();
    expect(JSON.stringify(done.timeline)).not.toContain(REASON);
  });

  it.each([
    ['force-release', 'released', 'decided_no_refund'],
    ['force-refund', 'refunded', 'refunded'],
  ] as const)('%s with a problem open settles the case too', async (action, status, dispute) => {
    const t = await setup();
    const d = await t.report();
    const support = await t.admin('bisi@nexahub.ng');
    const { version } = await support.getServiceOrder(ID);
    await support.actOnServiceOrder(ID, action, { reason: REASON, expectedVersion: version });
    await t.hours(1);
    expect((await t.chidi.getOrder(ID)).status).toBe(status);
    expect((await t.chidi.getDispute(d.id)).status).toBe(dispute);
    await t.books();
  });

  it('a bank dispute is the bank’s: nothing to force', async () => {
    const t = await setup();
    await t.backend.disputes.simulateChargeback(ID);
    const support = await t.admin('bisi@nexahub.ng');
    const o = await support.getServiceOrder(ID);
    expect(o.can).toMatchObject({ forceRelease: false, forceRefund: false });
    await rejects(
      support.actOnServiceOrder(ID, 'force-refund', { reason: REASON, expectedVersion: o.version }),
      'NOT_ALLOWED',
    );
    expect(await t.escrow()).toBe(true);
  });
});

describe('R9 admin: the work, side by side', () => {
  it('a service case carries the brief and the deliveries; files need a reason', async () => {
    const t = await setup();
    const d = await t.report();
    const support = await t.admin('bisi@nexahub.ng');
    const view = await support.getDispute(d.id);
    expect(view.service?.brief.answers.length).toBeGreaterThan(0);
    const file = view.service!.deliveries[0]!.files[0]!;
    await rejects(support.openServiceFile(ID, file.id, { reason: 'x' }), 'REASON_REQUIRED');
    const link = await support.openServiceFile(ID, file.id, { reason: REASON });
    expect(link.url).toContain('signature=');
    expect((await support.listAuditLog({})).data[0]).toMatchObject({
      action: 'service_order.open_file',
    });
    // Not through another order.
    await rejects(
      support.openServiceFile('ord_sv_working', file.id, { reason: REASON }),
      'NOT_FOUND',
    );
  });
});
