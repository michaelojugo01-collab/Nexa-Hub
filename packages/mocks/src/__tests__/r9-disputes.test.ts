import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { seedServiceOrders } from '../services/seed';

/**
 * R9 Part B, problems on service orders (money rules; the owner reviews these). They are F8
 * disputes: only after delivery and inside the 72 hours, once per delivery; the timer stops and
 * the money stays in escrow while the case is open; it ends in a full refund from escrow, in a
 * release, or back where it was if the buyer withdraws.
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
  return { backend, chidi, adaeze, hours, report, escrow, types, books };
}

async function rejects(p: Promise<unknown>, code: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ApiError);
  expect((e as ApiError).code).toBe(code);
}

describe('R9 disputes: when a problem can be reported', () => {
  it('offers the service reasons, only after delivery', async () => {
    const t = await setup();
    const yes = await t.chidi.getRefundEligibility(ID);
    expect(yes.allowed).toBe(true);
    expect(yes.reasons).toEqual(['not_as_described', 'poor_quality', 'not_delivered', 'other']);
    expect(yes.deadline).toBe((await t.chidi.getOrder(ID)).service!.disputeClosesAt);
    for (const id of ['ord_sv_brief', 'ord_sv_working', 'ord_sv_revision']) {
      expect((await t.chidi.getOrder(id)).service!.can.reportProblem).toBe(false);
      await rejects(t.report(id), 'NOT_DELIVERED');
    }
    await rejects(t.report('ord_sv_released'), 'ALREADY_RELEASED');
    // The digital reasons don't fit a service.
    await rejects(t.chidi.createRefundRequest(ID, { reason: 'cant_open' }), 'VALIDATION_ERROR');
  });

  it('closes with the 72 hours, when the money is released', async () => {
    const t = await setup();
    await t.hours(71);
    expect((await t.chidi.getOrder(ID)).service!.can.reportProblem).toBe(true);
    await t.hours(1);
    await rejects(t.report(), 'DISPUTE_WINDOW_CLOSED');
    expect(await t.escrow()).toBe(false);
  });
});

describe('R9 disputes: money while a case is open', () => {
  it('stops the 72-hour timer: nothing releases, however long it takes', async () => {
    const t = await setup();
    const d = await t.report();
    expect(d.orderType).toBe('service');
    const o = await t.chidi.getOrder(ID);
    expect(o.status).toBe('disputed');
    expect(o.service).toMatchObject({ stage: 'disputed', disputeId: d.id, autoReleaseAt: null });
    expect(o.service!.can).toMatchObject({ approve: false, requestRevision: false });
    await rejects(t.chidi.approveServiceOrder(ID), 'ORDER_NOT_DELIVERABLE');
    await rejects(t.report(), 'REFUND_ALREADY_REQUESTED');
    await t.hours(24 * 30); // the seller never answers: it goes to Nexa and waits there
    expect((await t.chidi.getDispute(d.id)).status).toBe('escalated');
    expect(await t.escrow()).toBe(true);
    expect((await t.adaeze.listServiceSales({ tab: 'disputed' })).data[0]?.id).toBe(ID);
    await t.books();
  });

  it('the seller approves: a full refund from escrow, once', async () => {
    const t = await setup();
    const before = await t.books();
    const d = await t.report();
    await t.adaeze.respondToDispute(d.id, { decision: 'approve' });
    const o = await t.chidi.getOrder(ID);
    expect(o.status).toBe('refunded');
    expect(o.service!.money).toMatchObject({
      state: 'refunded',
      amount: { amountKobo: 1_500_000 },
    });
    expect(await t.types()).toEqual(['refund', 'sale']);
    const after = await t.books();
    expect(after.available.amountKobo).toBe(before.available.amountKobo);
    expect(after.inEscrow!.amountKobo).toBe(before.inEscrow!.amountKobo - NET);
  });

  it('a failed refund at the provider keeps the money in escrow until the retry works', async () => {
    const t = await setup();
    const d = await t.report();
    await t.backend.disputes.setRefundFailsNext(true);
    const r = await t.adaeze.respondToDispute(d.id, { decision: 'approve' });
    expect(r.status).toBe('refund_failed');
    expect(await t.escrow()).toBe(true);
    await t.backend.disputes.retryRefund(d.id);
    expect(await t.types()).toEqual(['refund', 'sale']);
    await t.books();
  });

  it('declined and not taken to Nexa in time: released, even if only Earnings is read', async () => {
    const t = await setup();
    const before = await t.books();
    const d = await t.report();
    await t.adaeze.respondToDispute(d.id, {
      decision: 'decline',
      reason: 'The files are sharp at full size.',
    });
    await t.hours(24 * 6);
    expect(await t.escrow()).toBe(true);
    await t.hours(24 + 1);
    const after = await t.books();
    expect(await t.escrow()).toBe(false);
    expect(after.inEscrow!.amountKobo).toBe(before.inEscrow!.amountKobo - NET);
    expect((await t.chidi.getOrder(ID)).status).toBe('released');
    expect((await t.chidi.getDispute(d.id)).status).toBe('closed');
  });

  it('Nexa decides: refund, or no refund and the money is released', async () => {
    for (const outcome of ['refund', 'no_refund'] as const) {
      const t = await setup();
      const d = await t.report();
      await t.adaeze.respondToDispute(d.id, {
        decision: 'decline',
        reason: 'This is what was agreed.',
      });
      await t.chidi.escalateDispute(d.id, {});
      expect(await t.escrow()).toBe(true);
      await t.backend.disputes.adminDecide(d.id, outcome, 'Checked the delivery.');
      expect((await t.chidi.getOrder(ID)).status).toBe(
        outcome === 'refund' ? 'refunded' : 'released',
      );
      expect(await t.types()).toEqual(outcome === 'refund' ? ['refund', 'sale'] : ['sale']);
      await t.books();
    }
  });

  it('withdrawing gives back exactly the time that was left, once per delivery', async () => {
    const t = await setup();
    await t.hours(70);
    const d = await t.report();
    await t.hours(40);
    await t.chidi.cancelDispute(d.id);
    const o = await t.chidi.getOrder(ID);
    expect(o.status).toBe('delivered');
    expect(o.service!.stage).toBe('delivered');
    expect(o.service!.can).toMatchObject({ approve: true, reportProblem: false });
    await rejects(t.report(), 'REFUND_ALREADY_REQUESTED');
    await t.hours(1);
    expect(await t.escrow()).toBe(true);
    await t.hours(1.1);
    expect((await t.chidi.getOrder(ID)).status).toBe('released');
    expect(await t.types()).toEqual(['sale']);
    await t.books();
  });
});

describe('R9 disputes: bank disputes', () => {
  it('while in escrow: everything stops; won carries on, lost is one reversal', async () => {
    for (const outcome of ['won', 'lost'] as const) {
      const t = await setup();
      const before = (await t.chidi.getOrder('ord_sv_working')).service!.dueAt!;
      const id = (await t.backend.disputes.simulateChargeback('ord_sv_working'))!;
      expect((await t.chidi.getOrder('ord_sv_working')).status).toBe('disputed');
      await t.hours(48);
      await t.books();
      await t.backend.disputes.resolveChargeback(id, outcome);
      const o = await t.chidi.getOrder('ord_sv_working');
      if (outcome === 'won') {
        expect(o.service!.stage).toBe('in_progress');
        expect(Date.parse(o.service!.dueAt!) - Date.parse(before)).toBeGreaterThanOrEqual(
          48 * HOUR,
        );
        expect(await t.escrow('ord_sv_working')).toBe(true);
      } else {
        expect(o.status).toBe('refunded');
        expect(await t.types('ord_sv_working')).toEqual(['reversal', 'sale']);
      }
      await t.books();
    }
  });

  it('after release: held, then reversed if the bank sides with the buyer', async () => {
    const t = await setup();
    const id = (await t.backend.disputes.simulateChargeback('ord_sv_released'))!;
    await t.books();
    await t.backend.disputes.resolveChargeback(id, 'lost');
    expect(await t.types('ord_sv_released')).toEqual(['reversal', 'sale']);
    await t.books();
  });
});

describe('R9: cancelling tells the other side', () => {
  it('decline tells the buyer; a late cancel tells the seller', async () => {
    const t = await setup();
    await t.adaeze.declineServiceOrder('ord_sv_brief', { reason: 'too_busy' });
    const o = await t.chidi.getOrder('ord_sv_revision');
    await t.hours((Date.parse(o.service!.cancelableAt!) - t.backend.earnings.now()) / HOUR + 0.1);
    await t.chidi.cancelLateServiceOrder('ord_sv_revision');
    const events = async (u: string) =>
      (await t.backend.notifications.inboxOf(u)).map((n) => n.event);
    expect(await events('usr_chidi')).toContain('service_cancelled');
    expect(await events('usr_adaeze')).toContain('service_cancelled');
  });

  it('order statuses follow the spec: delivered, back to escrow for changes, delivered', async () => {
    const t = await setup();
    expect((await t.chidi.getOrder(ID)).status).toBe('delivered');
    const o = await t.chidi.requestServiceRevision(ID, { note: 'Bigger name please.' });
    expect(o.status).toBe('paid_in_escrow');
  });
});
