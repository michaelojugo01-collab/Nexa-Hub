import { beforeEach, describe, expect, it } from 'vitest';

import { createApiClient, type ApiClient, type CampaignUpdate } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { CAMPAIGN_DOCUMENTS } from '../compliance/legal-documents';
import { CAMPAIGN_RULES } from '../campaigns/rules';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R14 Part A in the mock server (the owner reviews these rules): prepaid budgets, the fee on top,
 * a campaign that can never promise more than it holds, and who may submit what, when.
 */
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';
const CHIDI = '+2348055550000';
const NGOZI = '+2348044440000';
const N = (naira: number) => ({ amountKobo: naira * 100, currency: 'NGN' as const });
const DAY = 86_400_000;
const HOUR = 3_600_000;
const code = (c: string) => expect.objectContaining({ code: c });
let keys = 0;
const key = () => `test-key-${String(++keys).padStart(12, '0')}`;
const ACCEPT = {
  acceptances: CAMPAIGN_DOCUMENTS.map((documentId) => ({ documentId, version: 1 })),
  appVersion: '1.0.0',
};

function setup(on = ['campaigns', 'earnerLevels']) {
  const flags = new Set(on);
  const backend = createMockBackend({
    flagOn: (f) => flags.has(f),
    orders: { transferConfirmMs: () => 0 },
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

const FIELDS = {
  title: 'Clip my new course',
  description: 'Short clips from my new lettering course, please.',
  categorySlug: 'design',
  brief: {
    dos: ['Keep it under a minute'],
    donts: [],
    caption: null,
    hashtag: 'Letters',
    mention: null,
  },
  platforms: ['tiktok'] as CampaignUpdate['platforms'],
  ratePerThousand: N(500),
  budget: N(50_000),
  maxPerSubmission: N(20_000),
};
async function draft(t: T, api: ApiClient, more: Partial<CampaignUpdate> = {}) {
  const c = await api.createCampaign('clipping');
  await api.addCampaignAsset(c.id, {
    kind: 'link',
    title: 'Lesson 1',
    url: 'https://youtube.com/watch?v=abc',
  });
  const { version } = await api.getMyCampaign(c.id);
  return api.updateCampaign(c.id, {
    ...FIELDS,
    endsAt: new Date(t.earnings.now() + 20 * DAY).toISOString(),
    ...more,
    expectedVersion: version,
  });
}
async function approved(t: T, api: ApiClient, more: Partial<CampaignUpdate> = {}) {
  const d = await draft(t, api, more);
  await api.submitCampaign(d.id, { expectedVersion: d.version, ...ACCEPT });
  expect(await t.campaigns.nexaReview(d.id, 'approve', null)).toBe(true);
  return api.getMyCampaign(d.id);
}
async function pay(
  t: T,
  api: ApiClient,
  orderId: string,
  method: 'card' | 'bank_transfer' = 'card',
) {
  const p = await api.payOrder(orderId, method, key());
  await t.orders.simulateCheckout(
    p.paymentId,
    method === 'card' ? 'card_success' : 'transfer_confirms',
  );
  return api.getOrder(orderId);
}
async function live(t: T, api: ApiClient, more: Partial<CampaignUpdate> = {}) {
  const c = await approved(t, api, more);
  const order = await api.fundCampaign(c.id, c.quote.total, key());
  await pay(t, api, order.id, c.quote.paymentMethods[0] as 'card');
  return api.getMyCampaign(c.id);
}
/** A verified TikTok account for this person. */
async function verified(t: T, api: ApiClient, handle: string, followers = 5_000) {
  const a = await api.addSocialAccount({ platform: 'tiktok', handle: `@${handle}` });
  await api.checkSocialAccount(a.id);
  expect(await t.campaigns.nexaCheckAccount(a.id, true, followers)).toBe(true);
  return a.id;
}
let video = 7_400_000_000_000;
const send = (t: T, api: ApiClient, id: string, accountId: string, handle: string, more = {}) =>
  api.submitCampaignPost(
    id,
    {
      url: `https://www.tiktok.com/@${handle}/video/${++video}`,
      accountId,
      postedHoursAgo: 0,
      caption: 'So good #Letters',
      confirmed: true,
      ...more,
    },
    key(),
  );

describe('funding', () => {
  it('puts the fee on top: the escrow holds the whole budget, clippers keep the full rate', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    const before = (await t.earnings.ledger()).balance('platform_revenue');
    const c = await approved(t, api);
    expect(c.state).toBe('awaiting_funding');
    expect(c.quote).toMatchObject({ budget: N(50_000), fee: N(5_000), total: N(55_000) });
    const order = await api.fundCampaign(c.id, c.quote.total, key());
    expect(order).toMatchObject({
      type: 'campaign',
      status: 'pending',
      price: N(55_000),
      fee: N(5_000),
    });
    // Making the order (or coming back from the payment page) changes nothing.
    expect((await api.getMyCampaign(c.id)).state).toBe('awaiting_funding');
    await pay(t, api, order.id);

    const paid = await api.getMyCampaign(c.id);
    expect(paid.state).toBe('live');
    expect(paid.money).toMatchObject({ budget: N(50_000), fee: N(5_000), remaining: N(50_000) });
    const j = await t.earnings.ledger();
    const posting = j.postings.find((p) => p.key === `campaign_funding:${c.id}`)!;
    expect(posting.lines.map((l) => [l.account, l.debit - l.credit])).toEqual([
      ['payments_clearing', 5_500_000],
      ['campaign_escrow', -5_000_000],
      ['platform_revenue', -500_000],
    ]);
    expect(j.totals().balanced).toBe(true);
    // (Seeding on the first request also posts the fixtures' fees, so compare at least ours.)
    expect(j.balance('platform_revenue') - before).toBeGreaterThanOrEqual(0);
    expect((await (await t.as(CHIDI)).getCampaign(c.id)).pay.rate).toEqual(N(500));
  });

  it('one budget is one order, whatever key is sent, and a failed payment leaves it unpaid', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    const c = await approved(t, api);
    const [a, b] = await Promise.all([
      api.fundCampaign(c.id, c.quote.total, key()),
      api.fundCampaign(c.id, c.quote.total, key()),
    ]);
    expect(a.id).toBe(b.id);
    const p = await api.payOrder(a.id, 'card', key());
    await t.orders.simulateCheckout(p.paymentId, 'card_insufficient_funds');
    expect((await api.getMyCampaign(c.id)).state).toBe('awaiting_funding');
    await expect(api.fundCampaign(c.id, N(1), key())).rejects.toEqual(code('TOTAL_CHANGED'));
    await pay(t, api, a.id);
    await expect(api.fundCampaign(c.id, c.quote.total, key())).rejects.toEqual(
      code('INVALID_STATE'),
    );
    const j = await t.earnings.ledger();
    expect(j.postings.filter((x) => x.refs.orderId === a.id)).toHaveLength(1);
  });

  it('takes a card up to ₦200,000 in total and only a transfer above', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    const c = await approved(t, api, { budget: N(200_000) });
    expect(c.quote.paymentMethods).toEqual(['bank_transfer']);
    const order = await api.fundCampaign(c.id, c.quote.total, key());
    await expect(api.payOrder(order.id, 'card', key())).rejects.toEqual(
      code('PAYMENT_METHOD_NOT_ALLOWED'),
    );
    await pay(t, api, order.id, 'bank_transfer');
    expect((await api.getMyCampaign(c.id)).state).toBe('live');
  });

  it('goes back to draft unpaid after 14 days, and the old order can’t be paid', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    const c = await approved(t, api);
    const order = await api.fundCampaign(c.id, c.quote.total, key());
    await t.later(CAMPAIGN_RULES.fundWithinDays * DAY + HOUR);
    const back = await api.getMyCampaign(c.id);
    expect(back).toMatchObject({ state: 'draft', orderId: null });
    expect(back.reviewNote).toMatch(/14 days/);
    await expect(api.payOrder(order.id, 'card', key())).rejects.toEqual(
      code('PRODUCT_UNAVAILABLE'),
    );
  });

  it('is never a sale: not in Earnings, not a level, not refundable by request', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    await api.listMyCampaigns();
    const before = await api.getEarningsSummary();
    const volume = t.earner.volumeOf('usr_adaeze');
    const c = await live(t, api);
    const after = await api.getEarningsSummary();
    expect(after.pending).toEqual(before.pending);
    expect(after.available).toEqual(before.available);
    expect(t.earner.volumeOf('usr_adaeze')).toBe(volume);
    const eligibility = await api.getRefundEligibility(c.orderId!);
    expect(eligibility.allowed).toBe(false);
  });

  it('waits for its start date once paid', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    const c = await live(t, api, {
      startsAt: new Date(t.earnings.now() + 3 * DAY).toISOString(),
    });
    expect(c.state).toBe('scheduled');
    await expect(t.anon.getCampaign(c.id)).rejects.toEqual(code('NOT_FOUND'));
    await t.later(3 * DAY + HOUR);
    expect((await t.anon.getCampaign(c.id)).state).toBe('live');
    // Nobody posted, so it closes at once (Part B).
    await t.later(30 * DAY);
    expect((await api.getMyCampaign(c.id)).state).toBe('settled');
  });
});

describe('the budget can’t be over-promised', () => {
  it('reserves on approval, refuses posts without room, and pauses itself when committed', async () => {
    const t = setup();
    const owner = await t.as(ADAEZE);
    // ₦50,000 at ₦20,000 a post: two posts fit, ₦10,000 can't cover a third.
    const c = await live(t, owner);
    const [chidi, amaka] = [await t.as(CHIDI), await t.as(AMAKA)];
    const people = [
      { api: chidi, handle: 'chidi.cuts', account: 'soc_fx_chidi_tt' },
      { api: amaka, handle: 'amakaglow', account: await verified(t, amaka, 'amakaglow') },
    ];
    for (const p of people) await p.api.joinCampaign(c.id, ACCEPT);
    for (const p of people) await send(t, p.api, c.id, p.account, p.handle);
    // Nothing is reserved yet, but two posts are waiting for a decision.
    expect((await owner.getMyCampaign(c.id)).money!.remaining).toEqual(N(50_000));
    await expect(send(t, chidi, c.id, 'soc_fx_chidi_tt', 'chidi.cuts')).rejects.toEqual(
      code('BUDGET_EXHAUSTED'),
    );
    const { data } = await owner.listCampaignSubmissions(c.id, { group: 'waiting' });
    expect(data).toHaveLength(2);
    for (const s of data) {
      expect(s.reserve).toEqual(N(20_000));
      await owner.approveSubmission(c.id, s.id, s.version);
    }
    const full = await owner.getMyCampaign(c.id);
    expect(full.state).toBe('budget_exhausted');
    expect(full.money).toMatchObject({ committed: N(40_000), remaining: N(10_000), spent: N(0) });
    expect(await t.told('campaign_budget_exhausted', 'usr_adaeze')).toHaveLength(1);
    expect((await t.anon.listCampaigns({ limit: 50 })).data.some((x) => x.id === c.id)).toBe(false);
  });

  it('two approvals or two posts at the same moment never both take the last of it', async () => {
    const t = setup();
    const owner = await t.as(ADAEZE);
    const c = await live(t, owner, { maxPerSubmission: N(30_000) });
    const [chidi, amaka] = [await t.as(CHIDI), await t.as(AMAKA)];
    const account = await verified(t, amaka, 'amakaglow');
    await chidi.joinCampaign(c.id, ACCEPT);
    await amaka.joinCampaign(c.id, ACCEPT);
    const both = await Promise.allSettled([
      send(t, chidi, c.id, 'soc_fx_chidi_tt', 'chidi.cuts'),
      send(t, amaka, c.id, account, 'amakaglow'),
    ]);
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const [s] = (await owner.listCampaignSubmissions(c.id, { group: 'waiting' })).data;
    const twice = await Promise.allSettled([
      owner.approveSubmission(c.id, s!.id, s!.version),
      owner.approveSubmission(c.id, s!.id, s!.version),
    ]);
    expect(twice.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await owner.getMyCampaign(c.id)).money!.committed).toEqual(N(30_000));
  });

  it('stays within the budget for any mix of posts and decisions', async () => {
    const t = setup();
    const owner = await t.as(ADAEZE);
    const c = await live(t, owner, {
      // Rejections that can still be disputed keep their place, so leave room for them.
      budget: N(900_000),
      maxPerSubmission: N(25_000),
      maxPerCreator: N(60_000),
    });
    const [chidi, amaka] = [await t.as(CHIDI), await t.as(AMAKA)];
    const account = await verified(t, amaka, 'amakaglow');
    await chidi.joinCampaign(c.id, ACCEPT);
    await amaka.joinCampaign(c.id, ACCEPT);
    let seed = 42;
    const rand = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    for (let i = 0; i < 40; i++) {
      const who = rand() < 0.5;
      await send(
        t,
        who ? chidi : amaka,
        c.id,
        who ? 'soc_fx_chidi_tt' : account,
        who ? 'chidi.cuts' : 'amakaglow',
      ).catch(() => null);
      const { data } = await owner.listCampaignSubmissions(c.id, { group: 'waiting' });
      const s = data[0];
      if (s && rand() < 0.7) {
        await (
          rand() < 0.7
            ? owner.approveSubmission(c.id, s.id, s.version)
            : owner.rejectSubmission(c.id, s.id, {
                expectedVersion: s.version,
                reason: 'low_quality',
              })
        ).catch(() => null);
      }
      const m = (await owner.getMyCampaign(c.id)).money!;
      expect(m.remaining.amountKobo).toBeGreaterThanOrEqual(0);
      expect(m.spent.amountKobo + m.committed.amountKobo + m.remaining.amountKobo).toBe(90_000_000);
    }
    const approvedPosts = (
      await owner.listCampaignSubmissions(c.id, { group: 'approved', limit: 50 })
    ).data;
    for (const handle of ['chidi.cuts', 'amakaglow']) {
      const total = approvedPosts
        .filter((s) => s.account.handle === handle)
        .reduce((sum, s) => sum + s.reserve.amountKobo, 0);
      expect(total).toBeLessThanOrEqual(6_000_000);
    }
    // The last post of a creator near their limit reserves only what they can still earn.
    expect(approvedPosts.some((s) => s.reserve.amountKobo === 1_000_000)).toBe(true);
  });
});

describe('who can submit what', () => {
  let t: T;
  let owner: ApiClient;
  let chidi: ApiClient;
  let id: string;
  beforeEach(async () => {
    t = setup();
    owner = await t.as(ADAEZE);
    chidi = await t.as(CHIDI);
    id = (await live(t, owner, { budget: N(180_000), maxPerCreator: N(40_000) })).id;
  });
  const post = (more = {}) => send(t, chidi, id, 'soc_fx_chidi_tt', 'chidi.cuts', more);

  it('needs the terms and the licence, then joining, then a verified account', async () => {
    await expect(post()).rejects.toEqual(code('TERMS_REQUIRED'));
    await expect(
      chidi.joinCampaign(id, { acceptances: [], appVersion: '1' }),
    ).rejects.toMatchObject({ code: 'TERMS_REQUIRED' });
    await expect(
      chidi.joinCampaign(id, { ...ACCEPT, acceptances: ACCEPT.acceptances.slice(0, 1) }),
    ).rejects.toEqual(code('TERMS_REQUIRED'));
    await expect(chidi.listCampaignAssets(id)).rejects.toEqual(code('NOT_JOINED'));
    const joined = await chidi.joinCampaign(id, ACCEPT);
    expect(joined).toMatchObject({ joined: true, canSubmit: true, documents: [] });
    expect((await chidi.listCampaignAssets(id)).data).toHaveLength(1);
    const fresh = await chidi.addSocialAccount({ platform: 'tiktok', handle: 'chidi.two' });
    await expect(send(t, chidi, id, fresh.id, 'chidi.two')).rejects.toEqual(
      code('ACCOUNT_NOT_VERIFIED'),
    );
    expect((await post()).state).toBe('pending_owner');
  });

  it('refuses the wrong platform, someone else’s post, a bad link, an old post and a repeat', async () => {
    await chidi.joinCampaign(id, ACCEPT);
    await expect(send(t, chidi, id, 'soc_fx_chidi_ig', 'chidi.cuts')).rejects.toEqual(
      code('PLATFORM_NOT_ALLOWED'),
    );
    await expect(post({ url: 'https://x.com/chidi/status/1734567890123456789' })).rejects.toEqual(
      code('PLATFORM_NOT_ALLOWED'),
    );
    await expect(
      post({ url: 'https://www.tiktok.com/@someoneelse/video/7300000000000009999' }),
    ).rejects.toEqual(code('POST_NOT_FOUND'));
    await expect(post({ url: 'https://example.com/video/1' })).rejects.toEqual(
      code('POST_NOT_FOUND'),
    );
    await expect(post({ postedHoursAgo: 25 })).rejects.toEqual(code('POSTED_OUTSIDE_WINDOW'));
    await expect(post({ postedHoursAgo: 1 })).rejects.toEqual(code('POSTED_OUTSIDE_WINDOW')); // before the campaign went live
    await expect(post({ confirmed: false })).rejects.toEqual(code('VALIDATION_ERROR'));
    const url = 'https://www.tiktok.com/@chidi.cuts/video/7300000000000007777';
    await post({ url });
    await expect(post({ url: `${url}?is_from_webapp=1` })).rejects.toEqual(
      code('DUPLICATE_SUBMISSION'),
    );
  });

  it('the same key is one post; the creator cap stops the next one', async () => {
    await chidi.joinCampaign(id, ACCEPT);
    const body = {
      url: 'https://www.tiktok.com/@chidi.cuts/video/7300000000000008888',
      accountId: 'soc_fx_chidi_tt',
      postedHoursAgo: 0,
      confirmed: true,
    };
    const k = key();
    const [a, b] = await Promise.all([
      chidi.submitCampaignPost(id, body, k),
      chidi.submitCampaignPost(id, body, k),
    ]);
    expect(a.id).toBe(b.id);
    await post();
    await expect(post()).rejects.toEqual(code('PER_CREATOR_CAP'));
  });

  it('the owner and accounts linked to them can’t earn, and aren’t told why', async () => {
    await expect(owner.joinCampaign(id, ACCEPT)).rejects.toEqual(code('SELF_CAMPAIGN_NOT_ALLOWED'));
    const ngozi = await t.as(NGOZI);
    t.earner.links.signals = async (a, b) =>
      a === 'usr_adaeze' && b === 'usr_ngozi' ? ['shared_bank'] : [];
    const e = await ngozi.joinCampaign(id, ACCEPT).catch((x: Error) => x);
    expect(e).toEqual(code('SELF_CAMPAIGN_NOT_ALLOWED'));
    expect((e as Error).message).not.toMatch(/phone|device|bank|link/i);
  });

  it('checks the level and the followers', async () => {
    const kemi = await chidi.getCampaign('cmp_fx_kemi_ugc');
    expect(kemi.eligible).toBe(true);
    await expect(
      send(t, chidi, 'cmp_fx_kemi_ugc', 'soc_fx_chidi_ig', 'chidi.cuts'),
    ).rejects.toEqual(code('TERMS_REQUIRED'));
    await chidi.joinCampaign('cmp_fx_kemi_ugc', ACCEPT);
    await expect(
      send(t, chidi, 'cmp_fx_kemi_ugc', 'soc_fx_chidi_ig', 'chidi.cuts'),
    ).rejects.toEqual(code('NOT_ELIGIBLE')); // 640 followers, 1,000 needed
    await expect(chidi.joinCampaign('cmp_fx_brand_x', ACCEPT)).rejects.toEqual(
      code('NOT_ELIGIBLE'),
    );
  });
});

describe('decisions', () => {
  it('the owner can ask Nexa to decide at once', async () => {
    const t = setup();
    const owner = await t.as(ADAEZE);
    const chidi = await t.as(CHIDI);
    const c = await live(t, owner);
    await chidi.joinCampaign(c.id, ACCEPT);
    const s = await send(t, chidi, c.id, 'soc_fx_chidi_tt', 'chidi.cuts');
    await owner.escalateSubmission(c.id, s.id, {
      expectedVersion: 1,
      message: 'I can’t tell if this is my clip.',
    });
    expect((await chidi.getMySubmission(s.id)).state).toBe('escalated');
  });

  it('48 hours without a decision sends it to Nexa, after one reminder', async () => {
    const t = setup();
    const owner = await t.as(ADAEZE);
    const chidi = await t.as(CHIDI);
    const c = await live(t, owner);
    await chidi.joinCampaign(c.id, ACCEPT);
    const s = await send(t, chidi, c.id, 'soc_fx_chidi_tt', 'chidi.cuts');
    const reminders = async () => (await t.told('campaign_deadline', 'usr_adaeze')).length;
    await owner.getMyCampaign(c.id);
    const before = await reminders();
    await t.later(37 * HOUR);
    await owner.getMyCampaign(c.id);
    await owner.getMyCampaign(c.id);
    expect((await reminders()) - before).toBeGreaterThanOrEqual(1);
    const once = await reminders();
    await t.later(HOUR);
    await owner.getMyCampaign(c.id);
    expect(await reminders()).toBe(once);
    await t.later(11 * HOUR);
    expect((await chidi.getMySubmission(s.id)).state).toBe('escalated');
    // Too late for the owner; Nexa's approval reserves just the same.
    await expect(owner.approveSubmission(c.id, s.id, 1)).rejects.toEqual(code('INVALID_STATE'));
    expect(await t.campaigns.nexaDecide(s.id, true)).toBe(true);
    expect((await owner.getMyCampaign(c.id)).money!.committed).toEqual(N(20_000));
    // Sent to Nexa and approved, plus his fixture post that ran out of time as well.
    expect(await t.told('submission_decided', 'usr_chidi')).toHaveLength(3);
  });

  it('a rejection carries its reason, reserves nothing, and views stay an estimate', async () => {
    const t = setup();
    const owner = await t.as(ADAEZE);
    const chidi = await t.as(CHIDI);
    const c = await live(t, owner, { budget: N(100_000) });
    await chidi.joinCampaign(c.id, ACCEPT);
    const [a, b, w] = [
      await send(t, chidi, c.id, 'soc_fx_chidi_tt', 'chidi.cuts'),
      await send(t, chidi, c.id, 'soc_fx_chidi_tt', 'chidi.cuts'),
      await send(t, chidi, c.id, 'soc_fx_chidi_tt', 'chidi.cuts'),
    ];
    await expect(
      owner.rejectSubmission(c.id, a.id, { expectedVersion: 1, reason: 'other', message: 'no' }),
    ).rejects.toEqual(code('VALIDATION_ERROR'));
    await owner.rejectSubmission(c.id, a.id, { expectedVersion: 1, reason: 'low_quality' });
    expect((await chidi.getMySubmission(a.id)).rejection).toMatchObject({ by: 'owner' });
    await owner.approveSubmission(c.id, b.id, 1);
    expect((await chidi.withdrawSubmission(w.id)).state).toBe('withdrawn');
    await expect(chidi.withdrawSubmission(b.id)).rejects.toEqual(code('INVALID_STATE'));
    expect((await owner.getMyCampaign(c.id)).money!.committed).toEqual(N(20_000));
    await t.later(3 * DAY);
    const mid = await chidi.getMySubmission(b.id);
    expect(mid.views).toMatchObject({ estimated: true });
    expect(mid.earnings).toBeNull();
    await t.later(30 * DAY);
    const end = await chidi.getMySubmission(b.id);
    await t.later(5 * DAY);
    // The count stops when the window closes, and Part A never pays anything.
    expect((await chidi.getMySubmission(b.id)).views!.count).toBe(end.views!.count);
    expect((await owner.getMyCampaign(c.id)).money!.spent).toEqual(N(0));
  });

  it('pausing stops new posts only; a pause by Nexa is lifted by Nexa', async () => {
    const t = setup();
    const owner = await t.as(ADAEZE);
    const chidi = await t.as(CHIDI);
    const c = await live(t, owner);
    await chidi.joinCampaign(c.id, ACCEPT);
    const s = await send(t, chidi, c.id, 'soc_fx_chidi_tt', 'chidi.cuts');
    const paused = await owner.actOnCampaign(c.id, 'pause', c.version);
    await expect(send(t, chidi, c.id, 'soc_fx_chidi_tt', 'chidi.cuts')).rejects.toEqual(
      code('CAMPAIGN_NOT_LIVE'),
    );
    expect((await owner.approveSubmission(c.id, s.id, 1)).state).toBe('approved_tracking');
    await owner.actOnCampaign(c.id, 'resume', paused.version);
    await t.campaigns.nexaPause(c.id, true);
    const held = await owner.getMyCampaign(c.id);
    expect(held.can.resume).toBe(false);
    await expect(owner.actOnCampaign(c.id, 'resume', held.version)).rejects.toEqual(
      code('INVALID_STATE'),
    );
  });
});

describe('before it goes live', () => {
  it('blocked topics, prohibited categories, missing fields and terms stop a review', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    const sendDraft = async (more: Partial<CampaignUpdate>, body = ACCEPT) => {
      const d = await draft(t, api, more);
      return api.submitCampaign(d.id, { expectedVersion: d.version, ...body });
    };
    for (const title of [
      'Double your money today',
      'Best sports betting tips',
      'Quick loans app',
    ]) {
      await expect(sendDraft({ title })).rejects.toEqual(code('CAMPAIGN_TOPIC_BLOCKED'));
    }
    await expect(sendDraft({ budget: N(49_999) })).rejects.toEqual(code('VALIDATION_ERROR'));
    await expect(sendDraft({ ratePerThousand: N(49) })).rejects.toEqual(code('VALIDATION_ERROR'));
    await expect(sendDraft({ maxPerSubmission: null })).rejects.toEqual(code('VALIDATION_ERROR'));
    await expect(
      sendDraft({ endsAt: new Date(t.earnings.now() + 91 * DAY).toISOString() }),
    ).rejects.toEqual(code('VALIDATION_ERROR'));
    await expect(sendDraft({}, { ...ACCEPT, acceptances: [] })).rejects.toEqual(
      code('TERMS_REQUIRED'),
    );
    expect((await sendDraft({})).state).toBe('in_review');
  });

  it('Nexa can ask for changes or reject; only sellers with a store can create', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    const d = await draft(t, api);
    await api.submitCampaign(d.id, { expectedVersion: d.version, ...ACCEPT });
    await expect(
      api.updateCampaign(d.id, { title: 'Sneaky', expectedVersion: d.version + 1 }),
    ).rejects.toEqual(code('INVALID_STATE'));
    await t.campaigns.nexaReview(d.id, 'changes', 'Add an example please.');
    const back = await api.getMyCampaign(d.id);
    expect(back).toMatchObject({ state: 'draft', reviewNote: 'Add an example please.' });
    await expect(
      api.updateCampaign(d.id, { title: 'Old tab', expectedVersion: 1 }),
    ).rejects.toEqual(code('STALE_VERSION'));
    await expect((await t.as(CHIDI)).createCampaign('clipping')).rejects.toEqual(
      code('NOT_ALLOWED'),
    );
    await expect((await t.as(AMAKA)).getMyCampaign(d.id)).rejects.toEqual(code('NOT_FOUND'));
  });

  it('an uploaded video has to arrive before the campaign can be sent', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    const d = await draft(t, api);
    const { asset, upload } = await api.addCampaignAsset(d.id, {
      kind: 'video',
      title: 'Raw footage',
      contentType: 'video/mp4',
      sizeBytes: 5_000_000,
    });
    expect(upload?.uploadUrl).toContain(asset.id);
    expect((await api.getMyCampaign(d.id)).missing.map((m) => m.field)).toEqual(['assets']);
    await t.campaigns.receiveAsset(asset.id, 'file:///raw.mp4');
    expect((await api.getMyCampaign(d.id)).missing).toEqual([]);
  });
});

describe('social accounts', () => {
  it('a code works for 30 minutes, once, and one person can hold an account', async () => {
    const t = setup();
    const amaka = await t.as(AMAKA);
    const a = await amaka.addSocialAccount({
      platform: 'instagram',
      handle: 'https://www.instagram.com/AmakaGlow/',
    });
    expect(a).toMatchObject({ handle: 'amakaglow', status: 'code_pending' });
    await t.later(31 * 60_000);
    await expect(amaka.checkSocialAccount(a.id)).rejects.toEqual(code('CODE_EXPIRED'));
    const renewed = await amaka.renewSocialAccountCode(a.id);
    expect(renewed.code).not.toBe(a.code);
    expect((await amaka.checkSocialAccount(a.id)).status).toBe('checking');
    // Someone else can claim it until it is verified; only one of them ends up with it.
    const chidi = await t.as(CHIDI);
    const other = await chidi.addSocialAccount({ platform: 'instagram', handle: 'amakaglow' });
    await chidi.checkSocialAccount(other.id);
    await t.campaigns.nexaCheckAccount(a.id, true, 900);
    await t.campaigns.nexaCheckAccount(other.id, true, 900);
    const mine = (await chidi.listSocialAccounts()).data.find((x) => x.id === other.id)!;
    expect(mine.status).toBe('failed');
    await expect(
      (await t.as(NGOZI)).addSocialAccount({ platform: 'instagram', handle: 'amakaglow' }),
    ).rejects.toEqual(code('ACCOUNT_TAKEN'));
    await expect(chidi.removeSocialAccount('soc_fx_chidi_tt')).rejects.toEqual(
      code('INVALID_STATE'),
    );
  });
});

describe('dark by default', () => {
  it('with the flag off there is no endpoint, document or ledger trace', async () => {
    const t = setup([]);
    const api = await t.as(ADAEZE);
    await expect(t.anon.listCampaigns()).rejects.toEqual(code('FEATURE_OFF'));
    await expect(t.anon.getCampaignOptions()).rejects.toEqual(code('FEATURE_OFF'));
    await expect(api.listMyCampaigns()).rejects.toEqual(code('FEATURE_OFF'));
    await expect(api.listSocialAccounts()).rejects.toEqual(code('FEATURE_OFF'));
    const docs = (await t.anon.listLegalDocuments()).data.map((d) => d.id);
    expect(docs).not.toContain('campaign_terms');
    expect((await t.earnings.ledger()).balance('campaign_escrow')).toBe(0);
  });

  it('never sends a clipper’s name or contact to the owner', async () => {
    const t = setup();
    const owner = await t.as(ADAEZE);
    const text = JSON.stringify(await owner.listCampaignSubmissions('cmp_fx_adaeze_clip'));
    expect(text).not.toMatch(/usr_|\+234|Chidi|Tobi Ogunleye|@example/);
    expect(text).toContain('beatsbytobi');
  });
});
