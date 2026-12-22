import { describe, expect, it } from 'vitest';

import { ApiError, createAdminClient, createApiClient, type AdminClient } from '@nexa/api-contract';

import { createMockBackend, type MockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import {
  AMBASSADOR_BASE_KOBO,
  AMBASSADOR_BONUS_KOBO,
  REVIEW_FIRST_N,
  ambassadorPay,
  monthEnd,
  monthKey,
  referralCommissionKobo,
  shiftMonth,
} from '../referrals/rules';

/**
 * R8 (proposed): referrals, campus ambassadors and the referral leaderboard. Every amount,
 * status and rank is the server's; the money lands in the earnings mock (F7, payouts, ledger).
 */
const ADAEZE = 'usr_adaeze';
const ADAEZE_PHONE = '+2348031234567';
const REASON = 'Checked both accounts: separate people and phones.';
const EMAIL = {
  support: 'bisi@nexahub.ng',
  moderator: 'kemi@nexahub.ng',
  finance: 'femi@nexahub.ng',
  finance2: 'ifeoma@nexahub.ng',
  super_admin: 'ola@nexahub.ng',
};

let phoneSeq = 0;
const newPhone = () => `+23480911${String(10000 + phoneSeq++).slice(-5)}`;

function setup(flags: Record<string, boolean> = {}) {
  const backend = createMockBackend({ flagOn: (f) => flags[f] ?? false });
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function user(phone: string, deviceId = 'phone-1') {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({
      challengeId,
      code: MOCK_OTP_CODE,
      deviceId,
      acceptances: [
        { documentId: 'terms', version: 1 },
        { documentId: 'privacy', version: 1 },
      ],
    });
    const api = createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    return Object.assign(api, { id: s.user.id });
  }
  async function admin(who: keyof typeof EMAIL): Promise<AdminClient> {
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await client.signIn({ email: EMAIL[who], password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return client;
  }
  /** A new account referred by Adaeze (link), made a seller. */
  async function referredSeller(deviceId = `dev-${phoneSeq}`) {
    const seller = await user(newPhone(), deviceId);
    const attached = await seller.attachReferral({ code: 'ADAEZE', source: 'link', deviceId });
    await seller.becomeSeller({
      acceptances: [
        { documentId: 'seller_agreement', version: 1 },
        { documentId: 'prohibited_items', version: 1 },
      ],
      appVersion: '1.0.0',
    });
    return { seller, attached };
  }
  async function approve(referredId: string) {
    const r = (await backend.referrals.referralOf(referredId))!;
    const finance = await admin('finance');
    return finance.decideReferralReview(r.id, {
      decision: 'approve',
      reason: REASON,
      expectedVersion: r.version,
    });
  }
  return { backend, anon, user, admin, referredSeller, approve };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

async function failure(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error('expected the call to fail');
}

const orderOf = (entryId: string) => `ord_test_${entryId}`;

async function r8Entries(backend: MockBackend, userId: string) {
  return backend.earnings.r8EntriesOf(userId, 'referral');
}

describe('commission (decision 1)', () => {
  it.each([
    ['product', 1],
    ['bundle', 1],
    ['tip', 0],
    ['subscription', 1],
    ['physical', 1],
  ] as const)('a %s order pays %i commission (decision 21)', async (type, count) => {
    const { backend, referredSeller, approve } = setup();
    const { seller } = await referredSeller();
    await approve(seller.id);
    await seller.createStore({
      name: `Decision ${type}`,
      slug: `decision-${type}`,
      categorySlug: 'food',
    });
    await backend.earnings.recordSale({
      id: `ord_${type}`,
      type,
      userId: 'usr_chidi',
      productId: 'prd_x',
      productTitle: 'Thing',
      storeSlug: `decision-${type}`,
      priceKobo: 1_000_000,
      feeKobo: 51_000,
      sellerNetKobo: 949_000,
    });
    expect((await backend.earnings.analyticsEntries(seller.id)).length).toBe(1);
    const mine = await r8Entries(backend, ADAEZE);
    expect(mine).toHaveLength(count);
    if (!count) return;
    expect(mine[0]).toMatchObject({ amountKobo: 12_500, status: 'pending' });
    // Physical money waits for the buyer, however long; the rest completes after its hold.
    await backend.earnings.advanceDays(30);
    expect((await r8Entries(backend, ADAEZE))[0]!.status).toBe(
      type === 'physical' ? 'pending' : 'available',
    );
    // A refund, before or after, never leaves commission behind.
    if (type === 'physical') await backend.earnings.refundPhysical('ord_physical');
    else await backend.earnings.recordRefund(`ord_${type}`, 'refund');
    const after = await r8Entries(backend, ADAEZE);
    expect(after.map((e) => e.amountKobo)).toEqual([12_500, -12_500]);
    expect(after.every((e) => e.status === 'available')).toBe(true);
    const journal = await backend.earnings.ledger();
    expect(journal.totals().balanced).toBe(true);
    expect(journal.balance('seller_pending', ADAEZE)).toBe(
      (await backend.earnings.payoutFigures(ADAEZE)).pendingKobo,
    );
  });

  describe('services (owner, 2026-12-22): earned when the money leaves escrow', () => {
    async function serviceSale(userId = 'usr_chidi') {
      const t = setup();
      const { seller } = await t.referredSeller();
      await t.approve(seller.id);
      await seller.createStore({ name: 'Svc', slug: 'svc-store', categorySlug: 'food' });
      const sell = (id: string, buyer = userId) =>
        t.backend.earnings.recordSale({
          id,
          type: 'service',
          userId: buyer,
          productId: 'prd_x',
          productTitle: 'Logo design',
          storeSlug: 'svc-store',
          priceKobo: 1_000_000,
          feeKobo: 51_000,
          sellerNetKobo: 949_000,
        });
      await sell('ord_svc');
      return { ...t, seller, sell };
    }

    it('nothing while in escrow, then 25% of the 5% part, once, from Nexa’s fee', async () => {
      const { backend, seller, user } = await serviceSale();
      await backend.earnings.advanceDays(30);
      expect(await r8Entries(backend, ADAEZE)).toHaveLength(0);
      const adaeze = await user(ADAEZE_PHONE);
      expect((await adaeze.listReferredPeople()).data[0]!.salesCount).toBe(0);

      expect(await backend.earnings.releaseService('ord_svc')).toBe(true);
      expect(await backend.earnings.releaseService('ord_svc')).toBe(false);
      const mine = await r8Entries(backend, ADAEZE);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ amountKobo: 12_500, status: 'available' });
      expect((await adaeze.listReferralEarnings()).data[0]!.basisLabel).toMatch(/service$/);
      expect((await adaeze.listReferredPeople()).data[0]!.salesCount).toBe(1);
      // The seller's share is untouched.
      const sales = await backend.earnings.analyticsEntries(seller.id);
      expect(sales.map((e) => e.netKobo)).toEqual([949_000]);
      expect((await backend.earnings.ledger()).totals().balanced).toBe(true);
    });

    it('a refund from escrow never earns; a chargeback after release takes it back', async () => {
      const { backend, sell } = await serviceSale();
      await backend.earnings.refundService('ord_svc');
      expect(await r8Entries(backend, ADAEZE)).toHaveLength(0);
      await sell('ord_svc2');
      await backend.earnings.releaseService('ord_svc2');
      await backend.earnings.refundService('ord_svc2', 'reversal');
      expect((await r8Entries(backend, ADAEZE)).map((e) => e.amountKobo)).toEqual([
        12_500, -12_500,
      ]);
      expect((await backend.earnings.ledger()).totals().balanced).toBe(true);
    });

    it('the referrer buying from their own referred seller earns nothing', async () => {
      const { backend, seller } = await serviceSale(ADAEZE);
      await backend.earnings.releaseService('ord_svc');
      expect(await r8Entries(backend, ADAEZE)).toHaveLength(0);
      expect((await backend.referrals.referralOf(seller.id))!.signals).toContain('self_purchase');
    });

    it('a service bought before the seller was referred earns nothing', async () => {
      const { backend, seller } = await serviceSale();
      const r = (await backend.referrals.referralOf(seller.id))!;
      r.createdAt = backend.earnings.now() + 1;
      await backend.earnings.releaseService('ord_svc');
      expect(await r8Entries(backend, ADAEZE)).toHaveLength(0);
    });
  });

  it('rejecting a referral clears a held physical commission at once', async () => {
    const { backend, referredSeller, admin } = setup();
    const { seller } = await referredSeller(); // still under review
    await seller.createStore({ name: 'Held', slug: 'held-store', categorySlug: 'food' });
    await backend.earnings.recordSale({
      id: 'ord_held',
      type: 'physical',
      userId: 'usr_chidi',
      productId: 'prd_x',
      productTitle: 'Thing',
      storeSlug: 'held-store',
      priceKobo: 1_000_000,
      feeKobo: 51_000,
      sellerNetKobo: 949_000,
    });
    expect((await r8Entries(backend, ADAEZE))[0]!.status).toBe('on_hold');
    const r = (await backend.referrals.referralOf(seller.id))!;
    await (
      await admin('finance')
    ).decideReferralReview(r.id, {
      decision: 'reject',
      reason: REASON,
      expectedVersion: r.version,
    });
    const rows = await r8Entries(backend, ADAEZE);
    expect(rows.map((e) => [e.amountKobo, e.status])).toEqual([
      [12_500, 'available'],
      [-12_500, 'available'],
    ]);
    // The buyer confirming later changes nothing.
    await backend.earnings.releasePhysical('ord_held');
    expect(await r8Entries(backend, ADAEZE)).toHaveLength(2);
  });

  it('is 25% of the 5% part of the fee, in whole kobo, never the ₦10', () => {
    expect(referralCommissionKobo(1_000_000)).toBe(12_500); // ₦10,000 → ₦500 × 25% = ₦125
    expect(referralCommissionKobo(250_000)).toBe(3_125);
    expect(referralCommissionKobo(99_999)).toBe(1_250); // 5% = 5,000 kobo (rounded)
    expect(referralCommissionKobo(3)).toBe(0);
    expect(referralCommissionKobo(0)).toBe(0);
    for (const p of [1, 7, 333, 12_345, 1_000_001]) {
      expect(Number.isInteger(referralCommissionKobo(p))).toBe(true);
    }
  });

  it('a sale by an approved referred seller earns Adaeze a pending commission, then available', async () => {
    const { backend, user, referredSeller, approve } = setup();
    const { seller, attached } = await referredSeller();
    expect(attached.status).toBe('under_review'); // one of the first 100
    await approve(seller.id);
    await backend.earnings.addTestSale(seller.id, 1_000_000, { emit: true });
    const adaeze = await user(ADAEZE_PHONE);
    const earnings = await adaeze.listReferralEarnings();
    expect(earnings.data).toHaveLength(1);
    expect(earnings.data[0]).toMatchObject({
      status: 'pending',
      amount: { amountKobo: 12_500 },
    });
    expect(earnings.data[0]!.basisLabel).toContain('25%');
    // F7 shows the same entry, with its own type.
    const tx = await adaeze.listEarningsTransactions({ type: 'referral' });
    expect(tx.data.map((t) => t.net.amountKobo)).toEqual([12_500]);
    await backend.earnings.advanceDays(4);
    const after = await adaeze.getMyReferrals();
    expect(after.totals.available.amountKobo).toBe(12_500);
    const people = await adaeze.listReferredPeople();
    expect(people.data[0]).toMatchObject({ status: 'selling', salesCount: 1 });
  });

  it('posts to referral_payable out of platform revenue, and the journal stays balanced', async () => {
    const { backend, referredSeller, approve } = setup();
    const { seller } = await referredSeller();
    await approve(seller.id);
    await backend.earnings.addTestSale(seller.id, 1_000_000, { emit: true });
    let j = await backend.earnings.ledger();
    expect(j.totals().balanced).toBe(true);
    expect(j.balance('referral_payable', ADAEZE)).toBe(12_500);
    await backend.earnings.advanceDays(4);
    j = await backend.earnings.ledger();
    expect(j.balance('referral_payable', ADAEZE)).toBe(0);
    expect(j.postings.some((p) => p.kind === 'referral')).toBe(true);
    expect(j.totals().balanced).toBe(true);
  });

  it('no commission when the referrer buys from their own referred seller (sent to review)', async () => {
    const { backend, referredSeller, approve } = setup();
    const { seller } = await referredSeller();
    await approve(seller.id);
    await backend.earnings.addTestSale(seller.id, 1_000_000, { emit: true, buyerId: ADAEZE });
    expect(await r8Entries(backend, ADAEZE)).toHaveLength(0);
    const r = await backend.referrals.referralOf(seller.id);
    expect(r).toMatchObject({ review: 'pending' });
    expect(r!.signals).toContain('self_purchase');
  });
});

describe('refunds reverse commission (decision 3)', () => {
  it('a refund before payout adds a reversal; the total goes back to zero', async () => {
    const { backend, user, referredSeller, approve } = setup();
    const { seller } = await referredSeller();
    await approve(seller.id);
    const sale = await backend.earnings.addTestSale(seller.id, 2_000_000, { emit: true });
    await backend.earnings.recordRefund(orderOf(sale), 'refund');
    const adaeze = await user(ADAEZE_PHONE);
    const rows = (await adaeze.listReferralEarnings()).data;
    expect(rows.map((r) => [r.status, r.amount.amountKobo]).sort()).toEqual(
      [
        ['pending', 25_000],
        ['reversed', -25_000],
      ].sort(),
    );
    expect((await adaeze.getMyReferrals()).totals.earned.amountKobo).toBe(0);
    expect((await backend.earnings.ledger()).totals().balanced).toBe(true);
  });

  it('a refund after payout is taken from later referral earnings only, never a debt', async () => {
    const { backend, user, referredSeller, approve } = setup();
    const { seller } = await referredSeller();
    await approve(seller.id);
    const sale = await backend.earnings.addTestSale(seller.id, 2_000_000, { emit: true });
    await backend.earnings.advanceDays(4);
    const run = await backend.earnings.runPayout(ADAEZE, 'paid');
    expect(run.payout?.status).toBe('paid');
    const adaeze = await user(ADAEZE_PHONE);
    expect((await adaeze.getMyReferrals()).totals.paid.amountKobo).toBe(25_000);
    const salesBefore = (await adaeze.getEarningsSummary()).available.amountKobo;

    await backend.earnings.recordRefund(orderOf(sale), 'refund');
    // Nothing is taken from her sales: only a "to be taken back" note on referral earnings.
    expect((await adaeze.getEarningsSummary()).available.amountKobo).toBe(salesBefore);
    const owed = (await adaeze.listReferralEarnings()).data.find(
      (r) => r.statusLabel === 'To be taken back',
    );
    expect(owed?.amount.amountKobo).toBe(-25_000);

    // A later commission of ₦125 pays ₦125 of it back.
    await backend.earnings.addTestSale(seller.id, 1_000_000, { emit: true });
    const rows = (await adaeze.listReferralEarnings()).data;
    expect(rows.find((r) => r.statusLabel === 'Taken back')?.amount.amountKobo).toBe(-12_500);
    expect(rows.find((r) => r.statusLabel === 'To be taken back')?.amount.amountKobo).toBe(-12_500);
    const recoveries = await backend.referrals.recoveriesOf(ADAEZE);
    expect(recoveries[0]!.remainingKobo).toBe(12_500);
    expect((await backend.earnings.ledger()).totals().balanced).toBe(true);
  });
});

describe('attaching a referral (decision 7)', () => {
  it('self-referral is blocked with a neutral message', async () => {
    const { user } = setup();
    const me = await user(newPhone());
    const own = (await me.getMyReferrals()).code;
    const e = await failure(me.attachReferral({ code: own, source: 'code_field', deviceId: 'x' }));
    expect(e.code).toBe('SELF_REFERRAL_BLOCKED');
    expect(e.message).not.toMatch(/yourself|self|fraud/i);
  });

  it('a second account on the referrer’s own phone is blocked and never earns', async () => {
    const { backend, user } = setup();
    await user(ADAEZE_PHONE, 'adaeze-phone'); // the referrer signs in on her phone
    const second = await user(newPhone(), 'adaeze-phone');
    const e = await failure(
      second.attachReferral({ code: 'ADAEZE', source: 'code_field', deviceId: 'adaeze-phone' }),
    );
    expect(e.code).toBe('SELF_REFERRAL_BLOCKED');
    const r = await backend.referrals.referralOf(second.id);
    expect(r).toMatchObject({ blocked: true });
    expect(r!.signals).toContain('shared_device');
  });

  it('works from a link, `?ref=` and the code field; one referrer, never changed', async () => {
    const { user } = setup();
    for (const source of ['link', 'web_ref', 'code_field'] as const) {
      const me = await user(newPhone(), `d-${source}`);
      const r = await me.attachReferral({ code: 'adaeze', source, deviceId: `d-${source}` });
      expect(r.referredBy.displayName).toBe('Adaeze Okafor');
      expect(
        await code(me.attachReferral({ code: 'TUNDE', source: 'code_field', deviceId: 'x' })),
      ).toBe('REFERRAL_ALREADY_SET');
    }
  });

  it('the sign-up code (onboarding) attaches it too', async () => {
    const { backend, user } = setup();
    const me = await user(newPhone(), 'd-onb');
    await me.updateOnboarding({ referralCode: 'ADAEZE' });
    expect((await backend.referrals.referralOf(me.id))?.referrerId).toBe(ADAEZE);
    expect((await me.getMyReferrals()).referredBy?.displayName).toBe('Adaeze Okafor');
  });

  it('closes 7 days after joining; unknown codes are refused', async () => {
    const { backend, user } = setup();
    const me = await user(newPhone());
    expect((await me.getMyReferrals()).attach.open).toBe(true);
    expect(
      await code(me.attachReferral({ code: 'NOSUCH99', source: 'code_field', deviceId: 'd' })),
    ).toBe('CODE_NOT_FOUND');
    await backend.earnings.advanceDays(8);
    expect((await me.getMyReferrals()).attach.open).toBe(false);
    expect(
      await code(me.attachReferral({ code: 'ADAEZE', source: 'code_field', deviceId: 'd' })),
    ).toBe('REFERRAL_WINDOW_CLOSED');
  });
});

describe('the review queue (decision 14)', () => {
  it('the first 100 wait for a person; commission is held, then released on approval', async () => {
    const { backend, user, referredSeller, approve } = setup();
    const { seller } = await referredSeller();
    await backend.earnings.addTestSale(seller.id, 1_000_000, { emit: true });
    const adaeze = await user(ADAEZE_PHONE);
    expect((await adaeze.listReferralEarnings()).data[0]?.status).toBe('held');
    expect((await adaeze.getMyReferrals()).reviewNote).not.toBeNull();
    const finance = await admin(backend);
    const queue = await finance.listReferralReviews({ status: 'pending' });
    expect(queue.pendingCount).toBe(1);
    expect(queue.data[0]!.signals.map((s) => s.key)).toContain('first_hundred');
    expect(queue.data[0]!.referred.phoneMasked).not.toContain(seller.id);
    await approve(seller.id);
    expect((await adaeze.listReferralEarnings()).data[0]?.status).toBe('pending');
  });

  it('a rejected referral never earns: its commission is voided', async () => {
    const { backend, user, referredSeller } = setup();
    const { seller } = await referredSeller();
    await backend.earnings.addTestSale(seller.id, 1_000_000, { emit: true });
    const r = (await backend.referrals.referralOf(seller.id))!;
    const finance = await admin(backend);
    await finance.decideReferralReview(r.id, {
      decision: 'reject',
      reason: 'Same person: matching ID documents on both accounts.',
      expectedVersion: r.version,
    });
    const adaeze = await user(ADAEZE_PHONE);
    const prog = await adaeze.getMyReferrals();
    expect(prog.totals.earned.amountKobo).toBe(0);
    expect((await adaeze.listReferredPeople()).data[0]?.status).toBe('not_counted');
    // Later sales by that seller earn nothing.
    await backend.earnings.addTestSale(seller.id, 1_000_000, { emit: true });
    expect((await adaeze.getMyReferrals()).totals.earned.amountKobo).toBe(0);
    expect((await backend.earnings.ledger()).totals().balanced).toBe(true);
  });

  it('after the first 100, a clean referral is counted at once', async () => {
    const { backend, user } = setup();
    await backend.referrals.getProgramme(undefined); // load
    for (let i = 0; i < REVIEW_FIRST_N; i++) {
      backend.referrals.seedReferral({
        referrerId: 'usr_tunde',
        referredId: `fake_${i}`,
        code: 'TUNDE',
        source: 'link',
        createdAt: Date.now() - 30 * 86_400_000,
        deviceId: null,
        signals: [],
        review: 'approved',
        blocked: false,
        verifiedAt: null,
      });
    }
    const me = await user(newPhone(), 'clean-phone');
    const r = await me.attachReferral({ code: 'ADAEZE', source: 'link', deviceId: 'clean-phone' });
    expect(r.status).toBe('counted');
  });

  it('only finance, moderators and super-admins decide; support only looks', async () => {
    const { backend, referredSeller } = setup();
    const { seller } = await referredSeller();
    const r = (await backend.referrals.referralOf(seller.id))!;
    const support = await adminAs(backend, 'support');
    expect((await support.listReferralReviews()).pendingCount).toBe(1);
    expect(
      await code(
        support.decideReferralReview(r.id, {
          decision: 'approve',
          reason: REASON,
          expectedVersion: 1,
        }),
      ),
    ).toBe('FORBIDDEN_ROLE');
    const finance = await adminAs(backend, 'finance');
    expect(
      await code(
        finance.decideReferralReview(r.id, {
          decision: 'approve',
          reason: 'short',
          expectedVersion: 1,
        }),
      ),
    ).toBe('REASON_REQUIRED');
  });
});

describe('custom codes (decision 8)', () => {
  it('need the programme terms; 4–20 letters and numbers; reserved and taken refused', async () => {
    const { user } = setup();
    const me = await user(newPhone());
    expect(await code(me.setReferralCode({ code: 'MYSHOP' }))).toBe('PROGRAMME_TERMS_REQUIRED');
    const terms = (await me.getMyReferrals()).terms.document;
    expect(terms.draft).toBe(true);
    await me.acceptLegalDocuments({
      acceptances: [{ documentId: 'referral_terms', version: terms.version }],
      appVersion: '1.0.0',
    });
    expect((await me.getMyReferrals()).terms.accepted).toBe(true);
    expect(await code(me.setReferralCode({ code: 'ab' }))).toBe('VALIDATION_ERROR');
    expect(await code(me.setReferralCode({ code: 'my-shop' }))).toBe('VALIDATION_ERROR');
    expect(await code(me.setReferralCode({ code: 'ADMIN' }))).toBe('CODE_RESERVED');
    expect(await code(me.setReferralCode({ code: 'ADAEZE' }))).toBe('CODE_TAKEN');
    const set = await me.setReferralCode({ code: 'myshop2026' });
    expect(set.code).toBe('MYSHOP2026');
    expect(set.link).toContain('ref=MYSHOP2026');
    expect(set.link).toContain('utm_source=referral');
    expect(set.customCode.canChange).toBe(false);
    expect(await code(me.setReferralCode({ code: 'OTHER2026' }))).toBe('CODE_CHANGE_TOO_SOON');
  });

  it('the old code keeps working for 90 days', async () => {
    const { backend, user, anon } = setup();
    const me = await user(newPhone());
    const old = (await me.getMyReferrals()).code;
    const terms = (await me.getMyReferrals()).terms.document;
    await me.acceptLegalDocuments({
      acceptances: [{ documentId: 'referral_terms', version: terms.version }],
      appVersion: '1.0.0',
    });
    await me.setReferralCode({ code: 'NEWCODE1' });
    expect((await anon.lookupReferralCode(old)).code).toBe(old);
    await backend.earnings.advanceDays(91);
    expect(await code(anon.lookupReferralCode(old))).toBe('CODE_NOT_FOUND');
    expect((await anon.lookupReferralCode('newcode1')).referrer.displayName).toBeTruthy();
  });
});

describe('ambassadors (decisions 4, 10, 15)', () => {
  it('pay is ₦15,000 base with 10+ verified sign-ups plus ₦500 each', () => {
    expect(ambassadorPay(9)).toEqual({ base: 0, bonus: 9 * AMBASSADOR_BONUS_KOBO, total: 450_000 });
    expect(ambassadorPay(10)).toEqual({
      base: AMBASSADOR_BASE_KOBO,
      bonus: 500_000,
      total: 2_000_000,
    });
  });

  it('a sign-up counts once verified (a purchase); the month closes and is paid after approval', async () => {
    const { backend, user } = setup();
    const finance = await adminAs(backend, 'finance');
    await finance.setAmbassador('usr_adaeze', {
      campusId: 'cmp_unilag',
      reason: 'Approved campus ambassador for UNILAG.',
      expectedVersion: 0,
    });
    const adaeze = await user(ADAEZE_PHONE);
    const buyer = await user(newPhone(), 'amb-buyer');
    await buyer.attachReferral({ code: 'ADAEZE', source: 'link', deviceId: 'amb-buyer' });
    let signups = await adaeze.listAmbassadorSignups();
    expect(signups.data[0]).toMatchObject({
      verified: false,
      missing: 'Needs to list a product or make a purchase',
    });
    // The first 100 are reviewed: approve, then the buyer completes a purchase.
    const r = (await backend.referrals.referralOf(buyer.id))!;
    await finance.decideReferralReview(r.id, {
      decision: 'approve',
      reason: REASON,
      expectedVersion: r.version,
    });
    const order = await buyer.createOrder(
      { productId: 'prd_006', expectedPrice: { amountKobo: 250000, currency: 'NGN' } },
      'key-r8-ambassador-0123456789',
    );
    const { paymentId } = await buyer.payOrder(order.id, 'card');
    await backend.orders.simulateCheckout(paymentId, 'card_success');
    signups = await adaeze.listAmbassadorSignups();
    expect(signups.data[0]).toMatchObject({ verified: true, missing: null });
    const dash = await adaeze.getAmbassador();
    expect(dash.current).toMatchObject({ verifiedSignups: 1, status: 'open' });
    expect(dash.current.bonus.amountKobo).toBe(AMBASSADOR_BONUS_KOBO);
    expect(dash.current.base.amountKobo).toBe(0);
    expect(dash.link).toContain('utm_source=ambassador');

    // Close the month ("Advance time") and approve it.
    const month = dash.current.month;
    const days = Math.ceil((monthEnd(month) - backend.earnings.now()) / 86_400_000) + 1;
    await backend.earnings.advanceDays(days);
    const m = await finance.getAmbassadorMonth(month);
    expect(m.status).toBe('awaiting_approval');
    expect(m.approvalsNeeded).toBe(1);
    const approved = await finance.approveAmbassadorMonth(month, {
      reason: 'Checked every verified sign-up for the month.',
      expectedVersion: m.version,
    });
    expect(approved.status).toBe('approved');
    const tx = await adaeze.listEarningsTransactions({});
    expect(
      tx.data.some((t) => t.type === 'ambassador' && t.net.amountKobo === AMBASSADOR_BONUS_KOBO),
    ).toBe(true);
    const periods = await adaeze.listAmbassadorPeriods();
    expect(periods.data.find((p) => p.month === month)?.status).toBe('approved');
    expect(
      await code(adaeze.createAmbassadorStatement(`amp_${ADAEZE}_${month}`, { format: 'csv' })),
    ).toBe('OK');
  });

  it('above ₦100,000 for one ambassador a second, different admin approves', async () => {
    const { backend } = setup();
    const finance = await adminAs(backend, 'finance');
    await finance.setAmbassador('usr_tunde', {
      campusId: 'cmp_ui',
      reason: 'Approved campus ambassador for UI.',
      expectedVersion: 0,
    });
    const now = backend.earnings.now();
    const month = monthKey(now);
    for (let i = 0; i < 180; i++) {
      backend.referrals.seedReferral({
        referrerId: 'usr_tunde',
        referredId: `p_${i}`,
        code: 'TUNDE',
        source: 'link',
        createdAt: now - 1000,
        deviceId: null,
        signals: [],
        review: 'approved',
        blocked: false,
        verifiedAt: now - 500,
      });
    }
    await backend.earnings.advanceDays(Math.ceil((monthEnd(month) - now) / 86_400_000) + 1);
    let m = await finance.getAmbassadorMonth(month);
    expect(m.total.amountKobo).toBe(AMBASSADOR_BASE_KOBO + 180 * AMBASSADOR_BONUS_KOBO);
    expect(m.approvalsNeeded).toBe(2);
    m = await finance.approveAmbassadorMonth(month, {
      reason: 'First check of the month’s pay.',
      expectedVersion: m.version,
    });
    expect(m.status).toBe('awaiting_approval');
    expect(
      await code(
        finance.approveAmbassadorMonth(month, {
          reason: 'Second check of the month’s pay.',
          expectedVersion: m.version,
        }),
      ),
    ).toBe('SELF_APPROVAL_NOT_ALLOWED');
    const second = await adminAs(backend, 'finance2');
    m = await second.approveAmbassadorMonth(month, {
      reason: 'Second check of the month’s pay.',
      expectedVersion: m.version,
    });
    expect(m.status).toBe('approved');
    expect(m.approvals).toHaveLength(2);
  });

  it('the dashboard is only for ambassadors', async () => {
    const { user } = setup();
    expect(await code((await user(newPhone())).getAmbassador())).toBe('NOT_AN_AMBASSADOR');
  });
});

describe('leaderboard and badge (decisions 12, 13)', () => {
  async function seedBoard(backend: MockBackend) {
    await backend.referrals.getProgramme(undefined);
    const now = backend.earnings.now();
    const last = shiftMonth(monthKey(now), 1);
    const lastAt = monthEnd(last) - 5 * 86_400_000;
    backend.referrals.seedPerson({
      id: 'rfp_seller',
      displayName: 'Some Seller',
      username: 'someseller',
      storeName: 'Some Store',
      storeSlug: null,
      isSeller: true,
      phoneMasked: '+234 800 *** 0000',
      joinedAt: lastAt,
    });
    for (const referrerId of ['usr_adaeze', 'usr_chidi']) {
      backend.referrals.seedReferral({
        referrerId,
        referredId: 'rfp_seller',
        code: 'X',
        source: 'link',
        createdAt: lastAt,
        deviceId: null,
        signals: [],
        review: 'approved',
        blocked: false,
        verifiedAt: lastAt,
      });
    }
    return last;
  }

  it('opted-out people never appear; the badge is last month’s top 10, with its flag', async () => {
    const { backend, user, anon } = setup({ affiliateLeaderboard: true });
    const last = await seedBoard(backend);
    const chidi = await user('+2348055550000');
    await chidi.updateReferralSettings({ leaderboardOptOut: true });
    const adaeze = await user(ADAEZE_PHONE);
    const board = await adaeze.getReferralLeaderboard({ month: last });
    expect(board.data.map((r) => r.username)).toEqual(['adaeze']);
    expect(board.data[0]).toMatchObject({ rank: 1, isMe: true, badge: 'Top referrer' });
    const mine = await chidi.getReferralLeaderboard({ month: last });
    expect(mine.me).toMatchObject({ rank: null, optedOut: true });
    // No amounts anywhere on the board.
    expect(JSON.stringify(board)).not.toContain('amountKobo');
    const store = await anon.getStore('adaezeprints');
    expect(store.affiliateBadge?.label).toBe('Top referrer');
  });

  it('no badge while the flag is off', async () => {
    const { backend, anon } = setup({ affiliateLeaderboard: false });
    await seedBoard(backend);
    expect((await anon.getStore('adaezeprints')).affiliateBadge ?? null).toBeNull();
  });
});

describe('F7 and the payout run (decision 16)', () => {
  it('R8 money waits for verified identity showing 18+; other money is paid as usual', async () => {
    const { backend, user, referredSeller, approve } = setup();
    // Tunde (Tier 0) refers a seller.
    const tunde = await user('+2348066660000');
    const seller = await user(newPhone(), 'd-t');
    await seller.attachReferral({ code: 'TUNDE', source: 'link', deviceId: 'd-t' });
    await seller.becomeSeller({
      acceptances: [
        { documentId: 'seller_agreement', version: 1 },
        { documentId: 'prohibited_items', version: 1 },
      ],
      appVersion: '1.0.0',
    });
    await approve(seller.id);
    await backend.earnings.addTestSale(seller.id, 20_000_000, { emit: true }); // ₦2,500 commission
    await backend.earnings.addTestAccount('usr_tunde', 'Tunde Bakare');
    await backend.earnings.advanceDays(4);
    const prog = await tunde.getMyReferrals();
    expect(prog.payNote).toMatch(/verify your identity/i);
    const before = await tunde.getEarningsSummary();
    const run = await backend.earnings.runPayout('usr_tunde', 'paid');
    const covered = run.payout ? run.payout.amount.amountKobo : 0;
    // Only his own sale money was paid; the referral earning stays.
    expect(covered).toBe(before.available.amountKobo - 250_000);
    expect((await tunde.getMyReferrals()).totals.available.amountKobo).toBe(250_000);

    // Verified but under 18: still held, with the gentle message.
    await backend.compliance.seedTier1('usr_tunde', false);
    expect((await tunde.getMyReferrals()).payNote).toMatch(/from age 18/);
    // Verified adult: paid in the next run.
    await backend.compliance.seedTier1('usr_tunde', true);
    expect((await tunde.getMyReferrals()).payNote).toBeNull();
    await backend.earnings.advanceDays(7);
    const next = await backend.earnings.runPayout('usr_tunde', 'paid');
    expect(next.payout?.amount.amountKobo).toBe(250_000);
    void referredSeller;
  });
});

describe('buyers who refer can verify and be paid (owner, 2026-12-22)', () => {
  const DOB = '1996-04-12';
  /** A buyer whose code brought one approved seller with one sale: ₦2,500 commission. */
  async function buyerReferrer(s: ReturnType<typeof setup>) {
    const buyer = await s.user(newPhone(), 'd-buyer');
    await buyer.updateMe({ username: 'payme', displayName: 'Bisi Lawal' });
    const { user } = s;
    const seller = await user(newPhone(), 'd-seller');
    await seller.attachReferral({ code: 'PAYME', source: 'link', deviceId: 'd-seller' });
    await seller.becomeSeller({
      acceptances: [
        { documentId: 'seller_agreement', version: 1 },
        { documentId: 'prohibited_items', version: 1 },
      ],
      appVersion: '1.0.0',
    });
    await s.approve(seller.id);
    await s.backend.earnings.addTestSale(seller.id, 20_000_000, { emit: true });
    await s.backend.earnings.advanceDays(4);
    return buyer;
  }

  it('from held to paid through the same checks as a seller, without becoming one', async () => {
    const s = setup();
    const buyer = await buyerReferrer(s);
    const held = await buyer.getEarningsSummary();
    expect(held.available.amountKobo).toBe(250_000);
    expect(held).toMatchObject({ nextPayout: null, noPayoutReason: 'identity_required' });
    expect(held.tierLimit).toBeNull(); // ₦50,000 unverified is for sales money only
    expect(await buyer.getMyReferrals()).toMatchObject({ payNoteAction: 'verify' });
    expect((await buyer.getVerification()).allows).toMatch(/referral and ambassador pay/);

    await buyer.startTier1Verification({ idType: 'nin', number: '22200000001', dateOfBirth: DOB });
    expect(await buyer.getMyReferrals()).toMatchObject({ payNote: null, payNoteAction: null });
    expect((await buyer.getEarningsSummary()).noPayoutReason).toBe('no_payout_account');

    // The bank account still needs the step-up code.
    const bank = (await buyer.listBanks()).data[0]!;
    const { resolveId } = await buyer.resolvePayoutAccount({
      bankCode: bank.code,
      accountNumber: '0123456781',
    });
    expect(await code(buyer.putPayoutAccount({ resolveId }))).toBe('STEP_UP_REQUIRED');
    const { challengeId } = await buyer.requestStepUpOtp('sms');
    const { stepUpToken } = await buyer.verifyStepUpOtp({
      challengeId,
      code: MOCK_OTP_CODE,
      deviceId: 'd-buyer',
    });
    await buyer.putPayoutAccount({ resolveId }, stepUpToken);

    expect((await buyer.getEarningsSummary()).nextPayout?.amount.amountKobo).toBe(250_000);
    const run = await s.backend.earnings.runPayout(buyer.id, 'paid');
    expect(run.payout?.amount.amountKobo).toBe(250_000);
    expect((await buyer.getMyReferrals()).totals.paid.amountKobo).toBe(250_000);
    expect((await buyer.getMe()).roles).not.toContain('seller');
    expect((await buyer.getDeletion()).kept.join()).toMatch(/identity-check records/);
  });

  it('under 18: the pay waits, with nothing to press', async () => {
    const s = setup();
    const buyer = await buyerReferrer(s);
    await s.backend.earnings.addTestAccount(buyer.id, 'BISI LAWAL');
    await s.backend.compliance.seedTier1(buyer.id, false);
    expect(await buyer.getMyReferrals()).toMatchObject({ payNoteAction: null });
    expect((await buyer.getEarningsSummary()).noPayoutReason).toBe('age_required');
    expect((await s.backend.earnings.runPayout(buyer.id, 'paid')).payout).toBeNull();
  });

  it('other buyers are still refused, and no BVN or NIN is taken from them', async () => {
    const { user } = setup();
    const chidi = await user('+2348055550000');
    for (const call of [
      chidi.getEarningsSummary(),
      chidi.getVerification(),
      chidi.listPayouts(),
      chidi.getPayoutAccount(),
      chidi.startTier1Verification({ idType: 'nin', number: '22200000001', dateOfBirth: DOB }),
    ]) {
      expect(await code(call)).toBe('NOT_SELLER');
    }
  });

  it('an ambassador can verify before the first month is paid, only while the flag is on', async () => {
    const flags: Record<string, boolean> = { ambassadors: true };
    const { backend, user } = setup(flags);
    const chidi = await user('+2348055550000');
    await chidi.getMyReferrals();
    backend.referrals.seedAmbassador({
      userId: chidi.id,
      campusId: 'cmp_unilag',
      since: Date.now(),
      active: true,
      version: 1,
    });
    expect(await chidi.getVerification()).toMatchObject({ tier: 0, limit: null });
    expect((await chidi.getEarningsSummary()).noPayoutReason).toBe('identity_required');
    flags.ambassadors = false;
    expect(await code(chidi.getVerification())).toBe('NOT_SELLER');
  });
});

// Admin sign-in helpers (outside setup, for tests that only need the backend).
async function adminAs(backend: MockBackend, who: keyof typeof EMAIL) {
  let token: string | null = null;
  const client = createAdminClient({
    baseUrl: 'https://t',
    fetch: backend.fetch({ delayMs: 0 }),
    getToken: () => token,
    onSessionEnded: () => {},
  });
  const { twoStepToken } = await client.signIn({ email: EMAIL[who], password: 'nexa-admin' });
  token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
  return client;
}
const admin = (backend: MockBackend) => adminAs(backend, 'finance');

describe('the demo data (seedReferrals)', () => {
  it('loads Adaeze’s referrals, two ambassadors and a balanced ledger', async () => {
    const backend = createMockBackend({ seedReferrals: true, flagOn: () => true });
    const fetch = backend.fetch({ delayMs: 0 });
    const anon = createApiClient({ baseUrl: 'https://t', fetch });
    async function login(phone: string) {
      const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
      const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'demo' });
      return createApiClient({
        baseUrl: 'https://t',
        fetch,
        auth: {
          getAccessToken: () => s.accessToken,
          refresh: async () => null,
          onSessionEnded() {},
        },
      });
    }
    const adaeze = await login(ADAEZE_PHONE);
    const prog = await adaeze.getMyReferrals();
    expect(prog.totals.earned.amountKobo).toBeGreaterThan(0);
    const people = await adaeze.listReferredPeople({ limit: 50 });
    expect(people.data.length).toBeGreaterThanOrEqual(10);
    const statuses = new Set(people.data.map((p) => p.status));
    for (const s of ['selling', 'under_review', 'not_counted']) expect(statuses).toContain(s);
    const tolu = await login('+2348022220000');
    const dash = await tolu.getAmbassador();
    expect(dash.campus.name).toContain('Lagos');
    const halima = await login('+2348088880000');
    expect((await halima.getMyReferrals()).payNote).not.toBeNull();
    expect((await backend.earnings.ledger()).totals().balanced).toBe(true);
    const finance = await adminAs(backend, 'finance');
    expect((await finance.listReferralReviews({ status: 'pending' })).pendingCount).toBeGreaterThan(
      0,
    );
  });
});
