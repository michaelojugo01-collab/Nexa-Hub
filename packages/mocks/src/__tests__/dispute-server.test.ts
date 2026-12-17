import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient } from '@nexa/api-contract';

import { MockAuthServer } from '../auth/server';
import { MockDisputeServer } from '../disputes/server';
import { MockEarningsServer } from '../earnings/server';
import { MOCK_OTP_CODE } from '../fixtures';
import { MockLibraryServer } from '../library/server';
import { createMockFetch } from '../mock-fetch';
import { MockOrderServer } from '../orders/server';
import { memoryPersistence } from '../persistence';
import { MockProductServer } from '../products/server';
import { MockStoreServer } from '../stores/server';

/**
 * F8 mock rules: the server decides eligibility and outcomes, and one completed refund
 * changes the order, the library and earnings together, exactly once.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const NGOZI = '+2348044440000';
const HOUR = 3_600_000;

function setup() {
  let now = Date.parse('2026-11-28T10:00:00Z');
  const clock = () => now;
  const p = () => memoryPersistence();
  const auth = new MockAuthServer({ persistence: p(), accessTokenTtlSec: 1e9, now: clock });
  const stores = new MockStoreServer({ auth, persistence: p(), now: clock });
  const products = new MockProductServer({ auth, stores, persistence: p(), now: clock });
  const library = new MockLibraryServer({ auth, stores, products, persistence: p(), now: clock });
  const orders = new MockOrderServer({
    auth,
    stores,
    products,
    library,
    persistence: p(),
    now: clock,
  });
  const earnings = new MockEarningsServer({ auth, stores, orders, persistence: p(), now: clock });
  const disputes = new MockDisputeServer({
    auth,
    stores,
    orders,
    library,
    earnings,
    persistence: p(),
  });
  const fetch = createMockFetch({
    server: auth,
    stores,
    products,
    library,
    orders,
    earnings,
    disputes,
  });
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
  return { as, disputes, earnings, library, orders, tick: (ms: number) => (now += ms) };
}

async function code(promise: Promise<unknown>) {
  try {
    await promise;
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

describe('mock refunds and disputes', () => {
  it('library items name the order that granted them (Phase 5: Report a problem from the menu)', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const items = (await chidi.listLibrary({ limit: 50 })).data;
    expect(items.find((i) => i.id === 'ent_f01')?.orderId).toBe('ord_fx_c_inside');
    // Fixture grants with no order say so.
    expect(items.some((i) => i.orderId === null)).toBe(true);
  });

  it('eligibility: every refusal comes from the server, with a reason and a date', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    expect((await chidi.getRefundEligibility('ord_fx_c_inside', 'cant_open')).allowed).toBe(true);
    const outside = await chidi.getRefundEligibility('ord_fx_c_outside');
    expect(outside).toMatchObject({ allowed: false, code: 'REFUND_WINDOW_CLOSED' });
    expect(outside.message).toMatch(/within 7 days; this order was on \d+ \w{3}\./);
    expect(await chidi.getRefundEligibility('ord_fx_c_used', 'not_as_described')).toMatchObject({
      allowed: false,
      code: 'CONTENT_SUBSTANTIALLY_USED',
    });
    // "Didn't get access" isn't refused for use.
    expect((await chidi.getRefundEligibility('ord_fx_c_used', 'no_access')).allowed).toBe(true);
    expect(await chidi.getRefundEligibility('ord_fx_c_waiting')).toMatchObject({
      code: 'REFUND_ALREADY_REQUESTED',
      disputeId: 'dsp_fx_waiting',
    });
    expect(await chidi.getRefundEligibility('ord_fx_c_refunded')).toMatchObject({
      code: 'REFUND_ALREADY_REQUESTED',
    });
    const ngozi = await as(NGOZI);
    const abuse = await ngozi.getRefundEligibility('ord_fx_n_new', 'cant_open');
    expect(abuse.code).toBe('REFUND_NOT_ALLOWED');
    // Neutral: no numbers, no limits, no rates.
    expect(abuse.message).not.toMatch(/\d|limit|rate|too many|times/i);
    expect(await code(ngozi.createRefundRequest('ord_fx_n_new', { reason: 'cant_open' }))).toBe(
      'REFUND_NOT_ALLOWED',
    );
  });

  it('approve: order refunded, access revoked, one negative entry, notifications, timeline', async () => {
    const { as, earnings, library, disputes } = setup();
    const chidi = await as(CHIDI);
    const adaeze = await as(ADAEZE);
    const before = await adaeze.getEarningsSummary();
    const d = await chidi.createRefundRequest(
      'ord_fx_c_inside',
      { reason: 'cant_open' },
      'key-0123456789abcdef',
    );
    expect(d.status).toBe('requested');
    // Same key → same request.
    const again = await chidi.createRefundRequest(
      'ord_fx_c_inside',
      { reason: 'cant_open' },
      'key-0123456789abcdef',
    );
    expect(again.id).toBe(d.id);
    const seen = await adaeze.getDispute(d.id);
    expect(seen.canRespond).toBe(true);
    expect(seen.earningsEffect?.message).toMatch(/^₦[\d,]+ will be removed/);
    expect(seen.usage?.summary).toMatch(/not downloaded/);

    const done = await adaeze.respondToDispute(d.id, { decision: 'approve' });
    expect(done.status).toBe('refunded');
    const order = await chidi.getOrder('ord_fx_c_inside');
    expect(order.status).toBe('refunded');
    expect(order.timeline.map((e) => [e.actor, e.type])).toEqual([
      ['buyer', 'order_placed'],
      ['system', 'payment_received'],
      ['system', 'added_to_library'],
      ['buyer', 'refund_requested'],
      ['seller', 'seller_approved'],
      ['system', 'refund_started'],
      ['system', 'refunded'],
      ['system', 'access_removed'],
    ]);
    expect((await library.entitlement('ent_f01'))!.revokedAt).not.toBeNull();
    const entries = await earnings.entriesForOrder('ord_fx_c_inside');
    expect(entries.map((e) => e.type).sort()).toEqual(['refund', 'sale']);
    const sale = entries.find((e) => e.type === 'sale')!;
    const refund = entries.find((e) => e.type === 'refund')!;
    expect(refund.netKobo).toBe(-sale.netKobo);
    expect(seen.earningsEffect?.amount.amountKobo).toBe(sale.netKobo);
    // The sale was still pending: pending drops by exactly the server's amount.
    const after = await adaeze.getEarningsSummary();
    expect(before.pending.amountKobo - after.pending.amountKobo).toBe(sale.netKobo);
    expect((await disputes.notificationsOf('usr_chidi')).map((n) => n.type)).toContain('refunded');
    expect((await disputes.notificationsOf('usr_adaeze')).map((n) => n.type)).toEqual([
      'refund_requested',
      'refunded',
    ]);
    // Repeating does nothing more.
    expect(await code(adaeze.respondToDispute(d.id, { decision: 'approve' }))).toBe(
      'DISPUTE_NOT_OPEN',
    );
    await earnings.recordRefund('ord_fx_c_inside', 'refund');
    expect(await earnings.entriesForOrder('ord_fx_c_inside')).toHaveLength(2);
  });

  it('decline → escalate → admin decides no refund (final), then refund on another', async () => {
    const { as, disputes } = setup();
    const chidi = await as(CHIDI);
    const adaeze = await as(ADAEZE);
    expect(
      await code(adaeze.respondToDispute('dsp_fx_waiting', { decision: 'decline', reason: 'no' })),
    ).toBe('VALIDATION_ERROR');
    const declined = await adaeze.respondToDispute('dsp_fx_waiting', {
      decision: 'decline',
      reason: 'The ZIP opens fine; try the Files app.',
    });
    expect(declined.status).toBe('seller_declined');
    const buyerView = await chidi.getDispute('dsp_fx_waiting');
    expect(buyerView).toMatchObject({ canEscalate: true, canCancel: true, earningsEffect: null });
    const escalated = await chidi.escalateDispute('dsp_fx_waiting', { note: 'Still broken.' });
    expect(escalated.status).toBe('escalated');
    expect((await chidi.getOrder('ord_fx_c_waiting')).status).toBe('disputed');
    expect(await disputes.adminDecide('dsp_fx_waiting', 'no_refund', 'The file works.')).toBe(true);
    const final = await chidi.getDispute('dsp_fx_waiting');
    expect(final).toMatchObject({
      status: 'decided_no_refund',
      open: false,
      decisionNote: 'The file works.',
    });
    expect((await chidi.getOrder('ord_fx_c_waiting')).status).toBe('fulfilled');
    expect(final.timeline.at(-1)).toMatchObject({
      actor: 'admin',
      type: 'admin_decided_no_refund',
    });

    expect(await disputes.adminDecide('dsp_fx_review', 'refund', 'Videos are broken.')).toBe(true);
    expect((await chidi.getDispute('dsp_fx_review')).status).toBe('refunded');
    expect((await chidi.getOrder('ord_fx_c_review')).status).toBe('refunded');
  });

  it('the seller deadline passes → auto-escalated, and answering is refused', async () => {
    const { as, earnings } = setup();
    const adaeze = await as(ADAEZE);
    expect((await adaeze.getDispute('dsp_fx_waiting')).canRespond).toBe(true);
    await earnings.advanceDays(2);
    const d = await adaeze.getDispute('dsp_fx_waiting');
    expect(d.status).toBe('escalated');
    expect(d.canRespond).toBe(false);
    expect(d.timeline.at(-1)).toMatchObject({ actor: 'system', type: 'auto_escalated' });
    expect(await code(adaeze.respondToDispute(d.id, { decision: 'approve' }))).toBe(
      'RESPONSE_DEADLINE_PASSED',
    );
  });

  it('refund failed at the provider → retried → refunded once', async () => {
    const { as, disputes, earnings, tick } = setup();
    const adaeze = await as(ADAEZE);
    await disputes.setRefundFailsNext(true);
    const failed = await adaeze.respondToDispute('dsp_fx_waiting', { decision: 'approve' });
    expect(failed.status).toBe('refund_failed');
    expect(failed.refund?.status).toBe('failed');
    expect(await earnings.entriesForOrder('ord_fx_c_waiting')).toHaveLength(1);
    tick(61 * 60_000);
    const retried = await adaeze.getDispute('dsp_fx_waiting');
    expect(retried.status).toBe('refunded');
    expect(retried.timeline.map((e) => e.type)).toEqual(
      expect.arrayContaining(['refund_failed', 'refund_retried', 'refunded']),
    );
    expect(await earnings.entriesForOrder('ord_fx_c_waiting')).toHaveLength(2);
  });

  it('chargeback: hold, then lost (reversal) or won (released)', async () => {
    const { as, disputes, earnings } = setup();
    const adaeze = await as(ADAEZE);
    const s1 = await adaeze.getEarningsSummary();
    expect(s1.onHold?.amountKobo).toBeGreaterThan(0);
    const cb = await adaeze.getDispute('dsp_fx_chargeback');
    expect(cb).toMatchObject({ kind: 'chargeback', canRespond: false, canAddNote: true });
    expect(cb.earningsEffect?.message).toMatch(/on hold/);
    await disputes.resolveChargeback('dsp_fx_chargeback', 'won');
    expect((await adaeze.getEarningsSummary()).onHold).toBeNull();
    expect(await earnings.entriesForOrder('ord_fx_n_chargeback')).toHaveLength(1);

    const id = (await disputes.simulateChargeback('ord_fx_c_inside'))!;
    expect((await adaeze.getEarningsSummary()).onHold).not.toBeNull();
    await disputes.resolveChargeback(id, 'lost');
    const entries = await earnings.entriesForOrder('ord_fx_c_inside');
    expect(entries.map((e) => e.type).sort()).toEqual(['reversal', 'sale']);
    expect((await adaeze.getEarningsSummary()).onHold).toBeNull();
  });

  it('evidence: type and size limits, upload required, 5 per side', async () => {
    const { as, disputes } = setup();
    const chidi = await as(CHIDI);
    expect(
      await code(chidi.requestEvidenceUpload({ contentType: 'application/pdf', sizeBytes: 10 })),
    ).toBe('EVIDENCE_TYPE_NOT_ALLOWED');
    expect(
      await code(
        chidi.requestEvidenceUpload({ contentType: 'image/jpeg', sizeBytes: 11 * 2 ** 20 }),
      ),
    ).toBe('EVIDENCE_TOO_LARGE');
    const t = await chidi.requestEvidenceUpload({ contentType: 'image/jpeg', sizeBytes: 1000 });
    expect(await code(chidi.addDisputeEvidence('dsp_fx_waiting', [t.uploadId]))).toBe(
      'VALIDATION_ERROR',
    ); // not uploaded yet
    await disputes.receiveEvidence(t.uploadId, 'file:///photo.jpg');
    const d = await chidi.addDisputeEvidence('dsp_fx_waiting', [t.uploadId]);
    expect(d.evidence).toHaveLength(1);
    expect(d.timeline.at(-1)).toMatchObject({ actor: 'buyer', type: 'evidence_added' });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const u = await chidi.requestEvidenceUpload({ contentType: 'image/png', sizeBytes: 10 });
      await disputes.receiveEvidence(u.uploadId, `file:///p${i}.png`);
      ids.push(u.uploadId);
    }
    expect(await code(chidi.addDisputeEvidence('dsp_fx_waiting', ids))).toBe(
      'EVIDENCE_LIMIT_REACHED',
    );
  });

  it('lists: buyer and seller sides, groups, needsAttention, no strangers', async () => {
    const { as, tick } = setup();
    const chidi = await as(CHIDI);
    const adaeze = await as(ADAEZE);
    const mine = await chidi.listDisputes({ role: 'buyer' });
    expect(mine.data.map((d) => d.id).sort()).toEqual([
      'dsp_fx_refunded',
      'dsp_fx_review',
      'dsp_fx_waiting',
    ]);
    const open = await adaeze.listDisputes({ role: 'seller', status: 'open' });
    expect(open.data.map((d) => d.id)).toEqual(['dsp_fx_waiting']);
    expect(open.needsAttention).toBe(2); // the waiting request + the open chargeback
    expect(
      (await adaeze.listDisputes({ role: 'seller', status: 'escalated' })).data.map((d) => d.id),
    ).toEqual(['dsp_fx_chargeback', 'dsp_fx_review']);
    expect(await code(chidi.listDisputes({ role: 'seller' }))).toBe('NOT_SELLER');
    const tunde = await as('+2348066660000');
    expect(await code(tunde.getDispute('dsp_fx_waiting'))).toBe('NOT_FOUND');
    tick(HOUR);
    expect((await chidi.cancelDispute('dsp_fx_waiting')).status).toBe('cancelled');
    expect((await chidi.getRefundEligibility('ord_fx_c_waiting', 'other')).allowed).toBe(true);
  });
});
