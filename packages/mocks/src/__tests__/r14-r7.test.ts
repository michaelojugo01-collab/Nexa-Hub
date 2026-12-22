import { describe, expect, it } from 'vitest';

import { createApiClient, type CampaignUpdate } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { CAMPAIGN_RULES } from '../campaigns/rules';
import { CAMPAIGN_DOCUMENTS } from '../compliance/legal-documents';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R14 with R7 (the owner reviews these rules): an under-18 can post and earn, but no campaign
 * money is paid out; and campaigns only for verified students of chosen campuses (D14).
 */
const ADAEZE = '+2348031234567';
const CHIDI = '+2348055550000';
const TEMI = '+2348081110000'; // verified UNILAG student
const DAYO = '+2348099990000'; // verified YABATECH student, under 18, sells
const DAY = 86_400_000;
const N = (naira: number) => ({ amountKobo: naira * 100, currency: 'NGN' as const });
const UNILAG = { id: 'cmp_unilag', shortName: 'UNILAG' };
let keys = 0;
const key = () => `r14-r7-key-${String(++keys).padStart(12, '0')}`;
const ACCEPT = {
  acceptances: CAMPAIGN_DOCUMENTS.map((documentId) => ({ documentId, version: 1 })),
  appVersion: '1.0.0',
};

function setup(on = ['campaigns', 'studentMarketplace']) {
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
  return { ...backend, flags, anon, as };
}

async function live(t: ReturnType<typeof setup>, more: Partial<CampaignUpdate> = {}) {
  const owner = await t.as(ADAEZE);
  const c = await owner.createCampaign('ugc_fixed');
  const d = await owner.updateCampaign(c.id, {
    title: 'Show my lettering course',
    description: 'A short video about my new lettering course, please.',
    categorySlug: 'design',
    brief: { dos: ['Under a minute'], donts: [], caption: null, hashtag: null, mention: null },
    platforms: ['tiktok'],
    fixedFee: N(5_000),
    budget: N(100_000),
    endsAt: new Date(t.earnings.now() + 20 * DAY).toISOString(),
    ...more,
    expectedVersion: c.version,
  });
  await owner.submitCampaign(d.id, { expectedVersion: d.version, ...ACCEPT });
  await t.campaigns.nexaReview(d.id, 'approve', null);
  const order = await owner.fundCampaign(d.id, d.quote.total, key());
  const p = await owner.payOrder(order.id, d.quote.paymentMethods[0]!, key());
  await t.orders.simulateCheckout(p.paymentId, 'card_success');
  return { owner, c: await owner.getMyCampaign(d.id) };
}

/** Chidi earns ₦5,000 from a checked post, and the hold ends. */
async function chidiEarns(t: ReturnType<typeof setup>) {
  const { owner, c } = await live(t);
  const chidi = await t.as(CHIDI);
  await chidi.joinCampaign(c.id, ACCEPT);
  const s = await chidi.submitCampaignPost(
    c.id,
    {
      url: 'https://www.tiktok.com/@chidi.cuts/video/7600000000001',
      accountId: 'soc_fx_chidi_tt',
      postedHoursAgo: 0,
      caption: null,
      confirmed: true,
    },
    key(),
  );
  const post = (await owner.listCampaignSubmissions(c.id, { group: 'waiting' })).data[0]!;
  await owner.approveSubmission(c.id, s.id, post.version);
  await t.earnings.advanceDays(CAMPAIGN_RULES.viewWindowDays + 1);
  expect(
    await t.campaigns.checkPost(s.id, { stillUp: true, views: null, message: null }),
  ).toBeNull();
  await t.earnings.advanceDays(CAMPAIGN_RULES.holdDays + 1);
  return { chidi, c, postId: s.id };
}

describe('under 18', () => {
  it('is told before joining, earns, and no campaign money goes out', async () => {
    const t = setup();
    await t.compliance.seedTier1('usr_chidi', false);
    const { chidi, c, postId } = await chidiEarns(t);
    expect((await chidi.getCampaign(c.id)).payNote).toMatch(/under 18/);
    const s = await chidi.getEarningsSummary();
    expect(s.available.amountKobo).toBeGreaterThanOrEqual(500_000);
    expect(s).toMatchObject({ noPayoutReason: 'age_required' });
    // Words for campaign pay, never "keep selling" or "referral pay".
    expect(s.noPayoutMessage).toMatch(/^Campaign pay/);
    expect(s.payoutGuard ?? null).toBeNull();
    await t.earnings.addTestAccount('usr_chidi', 'CHIDI OKAFOR');
    expect((await t.earnings.runPayout('usr_chidi', 'paid')).payout ?? null).toBeNull();
    expect((await chidi.getMySubmission(postId)).state).not.toBe('paid');
  });

  it('a verified adult is paid, and reads no note', async () => {
    const t = setup();
    await t.compliance.seedTier1('usr_chidi', true);
    const { chidi, c, postId } = await chidiEarns(t);
    expect((await chidi.getCampaign(c.id)).payNote).toBeNull();
    await t.earnings.addTestAccount('usr_chidi', 'CHIDI OKAFOR');
    expect((await t.earnings.runPayout('usr_chidi', 'paid')).payout).toBeTruthy();
    expect((await chidi.getMySubmission(postId)).state).toBe('paid');
  });

  it('counts a student’s own answer too; guests and R7 off get no note', async () => {
    const t = setup();
    const { c } = await live(t);
    const dayo = await t.as(DAYO);
    expect(await dayo.getCampaign(c.id)).toMatchObject({ canJoin: true });
    expect((await dayo.getCampaign(c.id)).payNote).toMatch(/under 18/);
    expect((await t.anon.getCampaign(c.id)).payNote).toBeNull();
    t.flags.delete('studentMarketplace');
    expect((await dayo.getCampaign(c.id)).payNote).toBeNull();
  });
});

describe('campaigns for students (D14)', () => {
  const eligibility = (campuses: { id: string; shortName: string }[]) => ({
    eligibility: { minimumLevel: null, minimumFollowers: null, campuses },
  });

  it('only verified students of the campus can join, and the filter finds it', async () => {
    const t = setup();
    // The server keeps its own name for a campus and drops ones it doesn't know.
    const { c } = await live(
      t,
      eligibility([
        { ...UNILAG, shortName: 'Hacked' },
        { id: 'cmp_nowhere', shortName: 'X' },
      ]),
    );
    expect(c.input.eligibility.campuses).toEqual([UNILAG]);
    const [temi, dayo] = [await t.as(TEMI), await t.as(DAYO)];
    const row = (met: boolean | null) =>
      expect.objectContaining({ key: 'campus', label: 'Verified student at UNILAG', met });
    expect(await temi.getCampaign(c.id)).toMatchObject({ canJoin: true, eligibility: [row(true)] });
    expect((await t.anon.getCampaign(c.id)).eligibility).toEqual([row(null)]);
    expect((await dayo.getCampaign(c.id)).joinBlock).toMatchObject({ code: 'NOT_ELIGIBLE' });
    await expect(dayo.joinCampaign(c.id, ACCEPT)).rejects.toMatchObject({ status: 409 });
    const ids = async (campus: string) =>
      (await temi.listCampaigns({ campus })).data.map((x) => x.id);
    expect(await ids('cmp_unilag')).toEqual([c.id]);
    expect(await ids('cmp_yabatech')).toEqual([]);
    // An expired check no longer counts.
    await t.campus.devExpire('usr_temi');
    expect((await temi.getCampaign(c.id)).canJoin).toBe(false);
  });

  it('can’t be set while the student marketplace is off, and never opens up by itself', async () => {
    const off = setup(['campaigns']);
    expect((await live(off, eligibility([UNILAG]))).c.input.eligibility.campuses).toEqual([]);
    const t = setup();
    const { c } = await live(t, eligibility([UNILAG]));
    t.flags.delete('studentMarketplace');
    expect((await (await t.as(CHIDI)).getCampaign(c.id)).canJoin).toBe(false);
  });
});
