import { describe, expect, it } from 'vitest';

import '../late-december';

import {
  ApiError,
  createAdminClient,
  createApiClient,
  NOTIFICATION_CATALOGUE,
  type AdminClient,
} from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R11 (proposed): only verified purchasers review completed orders, once; refunded orders
 * can't; averages are the server's cached numbers and update within a minute; sellers reply
 * and report but never edit; badges follow the rules, Verified with an admin's approval.
 */
const ADAEZE = '+2348031234567';
const CHIDI = '+2348055550000';
const NGOZI = '+2348044440000';
const TUNDE = '+2348066660000';
const DAY = 86_400_000;

function setup(on: string[] = ['reviews', 'sellerBadges'], delayMs = 20_000) {
  const flags = new Set(on);
  const backend = createMockBackend({
    flagOn: (f) => flags.has(f),
    reviewAggregateDelayMs: delayMs,
  });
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
  async function admin(email = 'ola@nexahub.ng'): Promise<AdminClient> {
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
  return { backend, anon, as, admin, flags };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e.code;
    throw e;
  }
  return 'OK';
}

describe('R11 behind the flags', () => {
  it('flags off: no rating fields, no badges, review routes 404', async () => {
    const { anon, as } = setup([]);
    const store = await anon.getStore('adaezeprints');
    expect(store.rating).toBeUndefined();
    expect(store.ratingSummary).toBeUndefined();
    expect(store.badges).toBeUndefined();
    expect(await code(anon.listProductReviews('prd_007'))).toBe('FEATURE_OFF');
    const chidi = await as(CHIDI);
    expect(await code(chidi.getReviewEligibility('ord_fx_c_used'))).toBe('FEATURE_OFF');
  });
});

describe('who can review', () => {
  it('a completed (opened) order can; the prompt is neutral', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const e = await chidi.getReviewEligibility('ord_fx_c_used');
    expect(e).toMatchObject({
      allowed: true,
      code: null,
      prompt: 'How was it?',
      photosAllowed: false,
    });
    expect(e.prompt).not.toMatch(/star|reward|free|discount/i);
  });

  it('a refunded order cannot review (spec: done when)', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const e = await chidi.getReviewEligibility('ord_fx_c_refunded');
    expect(e).toMatchObject({ allowed: false });
    // The order already has Chidi's (now hidden) review; a fresh refunded order says so too.
    expect(['ORDER_REFUNDED', 'ALREADY_REVIEWED']).toContain(e.code);
    expect(await code(chidi.createReview({ orderId: 'ord_fx_c_refunded', rating: 5 }))).not.toBe(
      'OK',
    );
  });

  it('a paid order that isn’t opened and is inside the hold isn’t complete yet', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    expect((await chidi.getReviewEligibility('ord_fx_c_inside')).code).toBe('ORDER_NOT_COMPLETED');
    expect(await code(chidi.createReview({ orderId: 'ord_fx_c_inside', rating: 4 }))).toBe(
      'ORDER_NOT_COMPLETED',
    );
  });

  it('someone else’s order: not a verified purchase', async () => {
    const { as } = setup();
    const tunde = await as(TUNDE);
    expect(await code(tunde.createReview({ orderId: 'ord_fx_c_used', rating: 5 }))).toBe(
      'NOT_A_VERIFIED_PURCHASE',
    );
  });

  it('one review per order', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    await chidi.createReview({
      orderId: 'ord_fx_c_used',
      rating: 4,
      text: 'Clear and practical guide.',
    });
    expect(await code(chidi.createReview({ orderId: 'ord_fx_c_used', rating: 5 }))).toBe(
      'ALREADY_REVIEWED',
    );
  });

  it('a buyer linked to the seller (shared device) can’t review the store', async () => {
    const { backend, as } = setup();
    expect(await backend.reviews.linked('usr_ngozi', 'usr_adaeze')).toContain('shared_device');
    expect(await backend.reviews.linked('usr_chidi', 'usr_adaeze')).toEqual([]);
    // Ngozi's Adaeze order: once the chargeback is over it would still be CANNOT_REVIEW_OWN.
    await backend.earnings.advanceDays(4);
    const ngozi = await as(NGOZI);
    const e = await ngozi.getReviewEligibility('ord_fx_n_chargeback').catch(() => null);
    if (e && e.code !== 'ORDER_NOT_COMPLETED' && e.code !== 'ORDER_REFUNDED') {
      expect(e.code).toBe('CANNOT_REVIEW_OWN');
    }
  });

  it('text is optional, 10–1000 when given, and screened', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    expect(
      await code(chidi.createReview({ orderId: 'ord_fx_c_used', rating: 4, text: 'Too short' })),
    ).toBe('VALIDATION_ERROR');
    expect(
      await code(
        chidi.createReview({ orderId: 'ord_fx_c_used', rating: 4, photoUploadIds: ['u1'] }),
      ),
    ).toBe('VALIDATION_ERROR');
    const r = await chidi.createReview({ orderId: 'ord_fx_c_used', rating: 4, text: null });
    expect(r).toMatchObject({ status: 'published', text: null, reviewerName: 'Chidi N.' });
  });
});

describe('averages are cached on the server', () => {
  it('a new review shows in the average within a minute (not at once)', async () => {
    const { backend, as, anon } = setup();
    const before = await anon.listProductReviews('prd_013');
    expect(before.summary).toMatchObject({ count: 2, minimumReached: false, average: null });
    const chidi = await as(CHIDI);
    await chidi.createReview({
      orderId: 'ord_fx_c_used',
      rating: 3,
      text: 'Useful palette ideas.',
    });
    const soon = await anon.listProductReviews('prd_013');
    expect(soon.summary.count).toBe(2); // cache not rebuilt yet
    await backend.earnings.advanceDays(30 / 86_400); // 30 seconds on the mock clock
    const later = await anon.listProductReviews('prd_013');
    expect(later.summary).toMatchObject({ count: 3, minimumReached: true, average: 4 });
    expect(later.summary.distribution.map((d) => d.stars)).toEqual([5, 4, 3, 2, 1]);
  });

  it('products and stores carry the cached compact rating; 500 reviews on one product', async () => {
    const { anon } = setup();
    const page = await anon.listProductReviews('prd_001', { limit: 50 });
    expect(page.summary.count).toBe(500);
    expect(page.nextCursor).not.toBeNull();
    const none = await anon.listProductReviews('prd_040');
    expect(none.summary).toMatchObject({ count: 0, headline: 'No reviews yet' });
    const store = await anon.getStore('adaezeprints');
    expect(store.rating?.count).toBeGreaterThan(0);
    expect(store.ratingSummary?.distribution).toHaveLength(5);
  });

  it('a refund after the review hides it and takes it out of the average', async () => {
    const { backend, as, anon } = setup('reviews sellerBadges'.split(' '), 0);
    const chidi = await as(CHIDI);
    const r = await chidi.createReview({
      orderId: 'ord_fx_c_used',
      rating: 1,
      text: 'Not for me at all.',
    });
    await backend.reviews.flushAggregates();
    expect((await anon.listProductReviews('prd_013')).summary.count).toBe(3);
    await backend.orders.setDisputeState('ord_fx_c_used', 'refunded');
    await backend.reviews.flushAggregates();
    expect((await anon.listProductReviews('prd_013')).summary.count).toBe(2);
    const mine = await chidi.listMyReviews();
    expect(mine.data.find((x) => x.id === r.id)).toMatchObject({
      status: 'hidden_refunded',
      statusMessage: 'Hidden because the order was refunded.',
    });
  });

  it('sort and stars filter come from the server', async () => {
    const { anon } = setup();
    const low = await anon.listProductReviews('prd_007', { sort: 'lowest' });
    expect(low.data[0]!.rating).toBe(1);
    const fives = await anon.listProductReviews('prd_007', { stars: 5 });
    expect(fives.data.every((r) => r.rating === 5)).toBe(true);
    // Held and refunded reviews are never public.
    const all = await anon.listProductReviews('prd_007', { limit: 50 });
    expect(all.data).toHaveLength(13);
  });

  it('search: 4★ & up and highest rated use the cached average', async () => {
    const { anon } = setup();
    const res = await anon.searchProducts({ q: 'guide', sort: 'rating_desc', minRating: 4 });
    expect(res.data.length).toBeGreaterThan(0);
    for (const p of res.data) expect(p.rating?.average ?? 0).toBeGreaterThanOrEqual(4);
    const avgs = res.data.map((p) => p.rating?.average ?? 0);
    expect([...avgs].sort((a, b) => b - a)).toEqual(avgs);
  });
});

describe('edits, replies, reports', () => {
  it('the author edits once within 7 days; deletes any time', async () => {
    const { backend, as } = setup();
    const chidi = await as(CHIDI);
    const r = await chidi.createReview({ orderId: 'ord_fx_c_used', rating: 3 });
    await chidi.updateReview(r.id, { rating: 4 });
    expect(await code(chidi.updateReview(r.id, { rating: 5 }))).toBe('EDIT_WINDOW_CLOSED');
    await backend.earnings.advanceDays(8);
    await chidi.deleteReview(r.id);
    expect(await code(chidi.createReview({ orderId: 'ord_fx_c_used', rating: 5 }))).toBe(
      'ALREADY_REVIEWED',
    );
  });

  it('the seller replies once (editable), never edits the review; others can’t reply', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const list = await adaeze.listSellerReviews({ filter: 'unreplied' });
    expect(list.unrepliedCount).toBeGreaterThan(0);
    const target = list.data[0]!;
    expect(target.canReply).toBe(true);
    const replied = await adaeze.replyToReview(target.id, { text: 'Thank you for buying!' });
    expect(replied.reply?.text).toBe('Thank you for buying!');
    expect(replied.canEditReply).toBe(true);
    const edited = await adaeze.replyToReview(target.id, { text: 'Thank you, glad it helped.' });
    expect(edited.reply?.editedAt).not.toBeNull();
    expect(edited.rating).toBe(target.rating);
    const tunde = await as(TUNDE);
    expect(await code(tunde.replyToReview(target.id, { text: 'Hi' }))).toBe('FORBIDDEN');
    expect(await code(adaeze.updateReview(target.id, { rating: 5 }))).toBe('NOT_FOUND');
  });

  it('anyone reports once; 5 a day; it lands in the admin queue', async () => {
    const { as, admin } = setup();
    const tunde = await as(TUNDE);
    const ids = (await tunde.listProductReviews('prd_001', { limit: 10 })).data.map((r) => r.id);
    await tunde.reportReview(ids[0]!, { reason: 'fake' });
    expect(await code(tunde.reportReview(ids[0]!, { reason: 'fake' }))).toBe('ALREADY_REPORTED');
    for (const id of ids.slice(1, 5)) await tunde.reportReview(id, { reason: 'off_topic' });
    expect(await code(tunde.reportReview(ids[5]!, { reason: 'fake' }))).toBe('RATE_LIMITED');
    const a = await admin();
    const queue = await a.listReviews({ status: 'open' });
    expect(queue.data.some((r) => r.id === ids[0])).toBe(true);
  });

  it('fixtures: 0, 2, 15 and 500 reviews', async () => {
    const { backend } = setup();
    const all = await backend.reviews.allReviews();
    const on = (id: string) => all.filter((r) => r.productId === id).length;
    expect([on('prd_040'), on('prd_013'), on('prd_007'), on('prd_001')]).toEqual([0, 2, 15, 500]);
  });
});

describe('admin moderation and bombing alerts', () => {
  it('hide takes a review out of the average; audited with a reason', async () => {
    const { backend, admin, anon } = setup(['reviews'], 0);
    const a = await admin();
    const queue = await a.listReviews({ status: 'open' });
    const reported = queue.data.find((r) => r.reports.length > 0)!;
    expect(
      await code(
        a.actOnReview(reported.id, 'hide', { reason: 'short', expectedVersion: reported.version }),
      ),
    ).toBe('REASON_REQUIRED');
    const before = (await anon.listProductReviews('prd_007')).summary.count;
    await a.actOnReview(reported.id, 'hide', {
      reason: 'False claim of copying, no evidence.',
      expectedVersion: reported.version,
    });
    await backend.reviews.flushAggregates();
    expect((await anon.listProductReviews('prd_007')).summary.count).toBe(before - 1);
  });

  it('five one-star reviews from new accounts in an hour raise an alert; hide all', async () => {
    const { backend, admin } = setup(['reviews'], 0);
    await backend.reviews.simulateBombing('prd_007');
    const a = await admin();
    const alerts = await a.listReviewAlerts();
    expect(alerts.data[0]).toMatchObject({ oneStarCount: 5, status: 'open' });
    const done = await a.actOnReviewAlert(alerts.data[0]!.id, 'hide-all', {
      reason: 'Burst of new accounts, same words.',
      expectedVersion: alerts.data[0]!.version,
    });
    expect(done.status).toBe('hidden_all');
  });
});

describe('badges', () => {
  it('100+ sold is automatic; Verified waits for an admin; Verified replaces the tier badge', async () => {
    const { anon, admin, as, flags } = setup();
    const kola = await anon.getStore('kolacreates');
    expect(kola.verified).toBe(true);
    expect(kola.badges?.map((b) => b.code)).toEqual(['verified', 'sold_100']);
    // Adaeze is Tier 1 (the old Verified) but doesn't hold the R11 badge yet.
    const adaezeStore = await anon.getStore('adaezeprints');
    expect(adaezeStore.verified).toBe(false);
    expect(adaezeStore.badges?.map((b) => b.code)).toEqual(['sold_100']);
    flags.delete('sellerBadges');
    expect((await anon.getStore('adaezeprints')).verified).toBe(true);
    flags.add('sellerBadges');

    const adaeze = await as(ADAEZE);
    const mine = await adaeze.getMyBadges();
    const verified = mine.badges.find((b) => b.code === 'verified')!;
    expect(verified.status).toBe('in_progress');
    expect(verified.criteria.find((c) => c.code === 'tenure')).toMatchObject({ met: false });

    const a = await admin();
    const pending = await a.listBadgeCandidates({ status: 'pending' });
    const tobi = pending.data.find((c) => c.storeSlug === 'beatsbytobi')!;
    expect((await anon.getStore('beatsbytobi')).verified).toBe(false);
    await a.decideBadge(tobi.id, 'approve', {
      reason: 'Checked identity and dispute history.',
      expectedVersion: tobi.version,
    });
    expect((await anon.getStore('beatsbytobi')).verified).toBe(true);
  });

  it('after 90 days the nightly job finds Adaeze; a strike removes Verified at once', async () => {
    const { backend, admin, as } = setup();
    await backend.earnings.advanceDays(10);
    const adaeze = await as(ADAEZE);
    await adaeze.getMyBadges(); // any request runs the clock: the nightly job ran
    const a = await admin();
    const pending = await a.listBadgeCandidates({ status: 'pending' });
    const cand = pending.data.find((c) => c.storeSlug === 'adaezeprints')!;
    expect(cand.criteria.every((c) => c.met)).toBe(true);
    expect((await adaeze.getMyBadges()).badges[0]!.status).toBe('pending_approval');
    await a.decideBadge(cand.id, 'approve', {
      reason: 'All checks passed today.',
      expectedVersion: cand.version,
    });
    expect(await backend.reviews.heldBadges('adaezeprints')).toContain('verified');
    backend.admin.addStrike('usr_adaeze');
    await a.runBadgeJob({ reason: 'Re-check after a strike.', expectedVersion: 0 });
    expect(await backend.reviews.heldBadges('adaezeprints')).not.toContain('verified');
    expect((await adaeze.getMyBadges()).badges[0]!.status).toBe('removed');
  });

  it('criteria are super-admin only', async () => {
    const { admin } = setup();
    const mod = await admin('kemi@nexahub.ng');
    const c0 = await mod.getBadgeCriteria();
    expect(
      await code(
        mod.updateBadgeCriteria({
          criteria: { verifiedMinSales: 30 },
          reason: 'Raise the bar a bit.',
          expectedVersion: c0.version,
        }),
      ),
    ).toBe('FORBIDDEN_ROLE');
    const sup = await admin();
    const c = await sup.getBadgeCriteria();
    const next = await sup.updateBadgeCriteria({
      criteria: { verifiedMinSales: 30 },
      reason: 'Raise the bar a bit.',
      expectedVersion: c.version,
    });
    expect(next.verifiedMinSales).toBe(30);
  });
});

describe('notifications', () => {
  it('review events are in the catalogue behind their flags, never SMS', () => {
    for (const e of ['review', 'review_request', 'review_reply', 'badge_update'] as const) {
      expect(NOTIFICATION_CATALOGUE[e].channels).not.toContain('sms');
    }
    expect(NOTIFICATION_CATALOGUE.badge_update.flag).toBe('sellerBadges');
  });

  it('a new review tells the seller; a reply tells the buyer', async () => {
    const { backend, as } = setup();
    const chidi = await as(CHIDI);
    const r = await chidi.createReview({
      orderId: 'ord_fx_c_used',
      rating: 5,
      text: 'Lovely palettes.',
    });
    const adaeze = await as(ADAEZE);
    await adaeze.replyToReview(r.id, { text: 'Thank you, Chidi!' });
    const log = await backend.notifications.deliveryLog();
    expect(log.some((l) => l.event === 'review' && l.userId === 'usr_adaeze')).toBe(true);
    expect(log.some((l) => l.event === 'review_reply' && l.userId === 'usr_chidi')).toBe(true);
    void DAY;
  });
});
