import { describe, expect, it } from 'vitest';

import {
  createAdminClient,
  createApiClient,
  type AdminClient,
  type ApiClient,
  type CampaignType,
  type CampaignUpdate,
} from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { CAMPAIGN_RULES, feeShareKobo, payForViews } from '../campaigns/rules';
import { emptyInput } from '../campaigns/server';
import { CAMPAIGN_DOCUMENTS } from '../compliance/legal-documents';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R14 Part B money (the owner reviews these rules): checked views → pay, the hold, voids,
 * disputes, settling with a refund, Nexa's own campaigns, brands, and the ledger behind them.
 */
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';
const CHIDI = '+2348055550000';
const NGOZI = '+2348044440000';
const N = (naira: number) => ({ amountKobo: naira * 100, currency: 'NGN' as const });
const DAY = 86_400_000;
const HOUR = 3_600_000;
const REASON = 'Checked against the post itself.';
const code = (c: string) => expect.objectContaining({ code: c });
let keys = 0;
const key = () => `part-b-key-${String(++keys).padStart(12, '0')}`;
const ACCEPT = {
  acceptances: CAMPAIGN_DOCUMENTS.map((documentId) => ({ documentId, version: 1 })),
  appVersion: '1.0.0',
};

function setup(on = ['campaigns', 'earnerLevels', 'brandAccounts', 'earnerLeaderboards']) {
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
  async function admin(who: 'femi' | 'ola' | 'mod' | 'support'): Promise<AdminClient> {
    const email = {
      femi: 'femi@nexahub.ng',
      ola: 'ola@nexahub.ng',
      mod: 'kemi@nexahub.ng',
      support: 'bisi@nexahub.ng',
    }[who];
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
  const later = (ms: number) => backend.earnings.advanceDays(ms / DAY);
  return { ...backend, flags, anon, as, adminAs: admin, later };
}
type T = ReturnType<typeof setup>;

const FIELDS: Partial<CampaignUpdate> = {
  title: 'Clip my new course',
  description: 'Short clips from my new lettering course, please.',
  categorySlug: 'design',
  brief: { dos: ['Under a minute'], donts: [], caption: null, hashtag: null, mention: null },
  platforms: ['tiktok'],
  budget: N(100_000),
};
const PER_VIEW = { ratePerThousand: N(500), maxPerSubmission: N(20_000), minimumViews: 1_000 };

async function live(
  t: T,
  api: ApiClient,
  more: Partial<CampaignUpdate> = PER_VIEW,
  type: CampaignType = 'ugc_views',
) {
  const c = await api.createCampaign(type);
  const d = await api.updateCampaign(c.id, {
    ...FIELDS,
    endsAt: new Date(t.earnings.now() + 20 * DAY).toISOString(),
    ...more,
    expectedVersion: c.version,
  });
  await api.submitCampaign(d.id, { expectedVersion: d.version, ...ACCEPT });
  expect(await t.campaigns.nexaReview(d.id, 'approve', null)).toBe(true);
  const order = await api.fundCampaign(d.id, d.quote.total, key());
  const method = d.quote.paymentMethods[0]!;
  const p = await api.payOrder(order.id, method, key());
  await t.orders.simulateCheckout(
    p.paymentId,
    method === 'card' ? 'card_success' : 'transfer_confirms',
  );
  return api.getMyCampaign(d.id);
}
let video = 7_500_000_000_000;
/** Chidi posts and the owner approves it. */
async function approvedPost(owner: ApiClient, chidi: ApiClient, id: string) {
  await chidi.joinCampaign(id, ACCEPT);
  const s = await chidi.submitCampaignPost(
    id,
    {
      url: `https://www.tiktok.com/@chidi.cuts/video/${++video}`,
      accountId: 'soc_fx_chidi_tt',
      postedHoursAgo: 0,
      caption: null,
      confirmed: true,
    },
    key(),
  );
  const post = (await owner.listCampaignSubmissions(id, { group: 'waiting' })).data.find(
    (x) => x.id === s.id,
  )!;
  await owner.approveSubmission(id, s.id, post.version);
  return s.id;
}
const LOCK = CAMPAIGN_RULES.viewWindowDays * DAY + HOUR;
const HOLD = CAMPAIGN_RULES.holdDays * DAY + HOUR;
const check = (t: T, id: string, views: number | null, stillUp = true) =>
  t.campaigns.checkPost(id, { stillUp, views, message: null });

/** The statement, the owner's view and the ledger say the same, and nothing is lost. */
async function expectAllAgree(t: T, owner: ApiClient, id: string) {
  const [c, s] = [await owner.getMyCampaign(id), await owner.getCampaignStatement(id)];
  const m = c.money!;
  const k = (x: { amountKobo: number }) => x.amountKobo;
  expect(k(s.paidIn)).toBe(k(s.paidToCreators) + k(s.nexaFee) + k(s.refunded) + k(s.held));
  expect(k(s.paidIn)).toBe(k(m.total));
  expect(k(s.paidToCreators)).toBe(k(m.spent));
  expect(k(s.held)).toBe(k(m.committed) + k(m.remaining));
  const sum = s.lines.reduce(
    (total, l) => total + (l.direction === 'in' ? 1 : -1) * k(l.amount),
    0,
  );
  expect(sum).toBe(k(s.held));
  const j = await t.earnings.ledger();
  expect(j.totals().balanced).toBe(true);
  // The whole escrow account = what every campaign still holds.
  const db = await t.campaigns.nexaData();
  let held = 0;
  for (const x of Object.values(db.campaigns)) {
    const money = await t.earnings.campaignMoney(x.id);
    held += (money.funding?.budgetKobo ?? 0) - money.paidKobo - (money.refund?.budgetKobo ?? 0);
  }
  expect(j.balance('campaign_escrow')).toBe(held);
  return { c, s };
}

describe('what a checked post earns', () => {
  const input = { ...emptyInput('ugc_views'), ...FIELDS, ...PER_VIEW } as Parameters<
    typeof payForViews
  >[0];
  it('is rate × views, rounded down to a kobo, never above the reservation', () => {
    expect(payForViews(input, 12_345, 2_000_000).payKobo).toBe(617_250);
    expect(
      payForViews({ ...input, ratePerThousand: { ...N(0), amountKobo: 5_001 } }, 1_999, 2_000_000)
        .payKobo,
    ).toBe(9_996);
    expect(payForViews(input, 900_000, 2_000_000).payKobo).toBe(2_000_000);
    expect(payForViews(input, 999, 2_000_000)).toMatchObject({ payKobo: 0 });
    expect(payForViews(input, 1_000, 2_000_000).payKobo).toBe(50_000);
    expect(payForViews({ ...input, minimumViews: null }, 0, 2_000_000).payKobo).toBe(0);
  });
  it('gives back the fee’s share rounded down, exact for very large budgets', () => {
    expect(feeShareKobo(1_000_000, 3_333_333, 10_000_000)).toBe(333_333);
    expect(feeShareKobo(900_000_000_000, 9_000_000_000_000, 9_000_000_000_000)).toBe(
      900_000_000_000,
    );
    expect(feeShareKobo(0, 5, 10)).toBe(0);
  });
});

describe('from locked views to the bank', () => {
  it('pays nothing before the lock, then holds 3 days, then the weekly payout', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner);
    const id = await approvedPost(owner, chidi, c.id);
    expect(await check(t, id, 10_000)).toMatchObject({ status: 409 });
    expect((await chidi.getMySubmission(id)).earnings).toBeNull();

    await t.later(LOCK);
    const locked = await chidi.getMySubmission(id);
    expect(locked).toMatchObject({ state: 'views_locked', earnings: null });
    expect(locked.can.addInsights).toBe(true);
    const before = (await chidi.getEarningsSummary()).pending.amountKobo;

    expect(await check(t, id, 12_345)).toBeNull();
    const checked = await chidi.getMySubmission(id);
    expect(checked).toMatchObject({
      state: 'earnings_pending',
      earnings: { amountKobo: 617_250 },
      views: { count: 12_345, estimated: false },
    });
    const summary = await chidi.getEarningsSummary();
    expect(summary.pending.amountKobo - before).toBe(617_250);
    const [entry] = (await chidi.listEarningsTransactions({ type: 'campaign' })).data;
    expect(entry).toMatchObject({
      id: checked.transactionId,
      type: 'campaign',
      status: 'pending',
      order: null,
    });
    // The rest of the reservation is free again.
    const { c: now } = await expectAllAgree(t, owner, c.id);
    expect(now.money).toMatchObject({ committed: N(0), spent: { amountKobo: 617_250 } });

    await t.later(HOLD);
    expect((await chidi.getMySubmission(id)).stateLabel).toBe('Ready for payout');
    // D1: campaign money waits for a verified adult.
    const waiting = await chidi.getEarningsSummary();
    expect(waiting.noPayoutReason).toBe('identity_required');
    expect(waiting.noPayoutMessage).toMatch(/campaign pay/);
    await t.earnings.addTestAccount('usr_chidi', 'CHIDI OKAFOR');
    await t.compliance.seedTier1('usr_chidi', false);
    expect((await t.earnings.runPayout('usr_chidi', 'paid')).reason).toBe('age_required');
    await t.compliance.seedTier1('usr_chidi', true);
    const run = await t.earnings.runPayout('usr_chidi', 'paid');
    expect(run.payout!.amount.amountKobo).toBe(waiting.available.amountKobo);
    expect((await chidi.getMySubmission(id)).state).toBe('paid');
    // Not a sale: no Earner volume (D10) and never the owner's income.
    expect(t.earner.volumeOf('usr_chidi')).toBe(0);
    await expectAllAgree(t, owner, c.id);
  });

  it('checks a post once, whatever happens at the same moment', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner);
    const id = await approvedPost(owner, chidi, c.id);
    await t.later(LOCK);
    const both = await Promise.all([check(t, id, 5_000), check(t, id, 40_000)]);
    expect(both.filter((r) => r === null)).toHaveLength(1);
    const m = await t.earnings.campaignMoney(c.id);
    expect(m.pay).toHaveLength(1);
    await expectAllAgree(t, owner, c.id);
  });

  it('below the minimum earns nothing and the whole reservation comes back', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner);
    const id = await approvedPost(owner, chidi, c.id);
    await t.later(LOCK);
    expect(await check(t, id, null)).toMatchObject({ body: { code: 'VALIDATION_ERROR' } });
    expect(await check(t, id, 999)).toBeNull();
    expect(await chidi.getMySubmission(id)).toMatchObject({
      state: 'not_qualified',
      earnings: N(0),
      transactionId: null,
    });
    expect((await owner.getMyCampaign(c.id)).money!.remaining).toEqual(N(100_000));
  });

  it('a fixed fee is paid in full without a view count', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner, { fixedFee: N(5_000) }, 'ugc_fixed');
    const id = await approvedPost(owner, chidi, c.id);
    await t.later(LOCK);
    expect((await chidi.getMySubmission(id)).can.addInsights).toBe(false);
    expect(await check(t, id, null)).toBeNull();
    expect((await chidi.getMySubmission(id)).earnings).toEqual(N(5_000));
  });

  it('takes one insights screenshot within 72 hours; the check works without it too', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner);
    const id = await approvedPost(owner, chidi, c.id);
    const file = { contentType: 'image/png', sizeBytes: 200_000 };
    await expect(chidi.addSubmissionInsights(id, file)).rejects.toEqual(code('INVALID_STATE'));
    await t.later(LOCK);
    const { upload } = await chidi.addSubmissionInsights(id, file);
    expect(await t.campaigns.receiveAsset(upload.uploadId, 'file:///insights.png')).toBe(true);
    const s = await chidi.getMySubmission(id);
    expect(s.insightsSentAt).not.toBeNull();
    expect(s.can.addInsights).toBe(false);
    const second = await approvedPost(owner, chidi, c.id);
    await t.later(LOCK + CAMPAIGN_RULES.insightsHours * HOUR);
    await expect(chidi.addSubmissionInsights(second, file)).rejects.toEqual(code('INVALID_STATE'));
    expect(await check(t, second, 2_000)).toBeNull();
  });
});

describe('cancelling a post', () => {
  it('a deleted post earns nothing and frees its money', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner);
    const id = await approvedPost(owner, chidi, c.id);
    await t.later(LOCK);
    expect(await check(t, id, null, false)).toBeNull();
    expect((await chidi.getMySubmission(id)).state).toBe('voided');
    expect((await owner.getMyCampaign(c.id)).money).toMatchObject({
      committed: N(0),
      remaining: N(100_000),
    });
  });

  it('during the hold the pay is reversed into the escrow, once, and never paid out', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner);
    const id = await approvedPost(owner, chidi, c.id);
    await t.later(LOCK);
    const before = (await chidi.getEarningsSummary()).pending;
    await check(t, id, 20_000);
    const both = await Promise.all([
      t.campaigns.voidPost(id, 'The views were bought.'),
      t.campaigns.voidPost(id, 'The views were bought.'),
    ]);
    expect(both.filter((r) => r === null)).toHaveLength(1);
    expect((await chidi.getEarningsSummary()).pending).toEqual(before);
    const { s } = await expectAllAgree(t, owner, c.id);
    expect(s.paidToCreators).toEqual(N(0));
    expect(s.lines.filter((l) => l.kind === 'post')).toHaveLength(2);

    await t.later(HOLD);
    await t.earnings.addTestAccount('usr_chidi', 'CHIDI OKAFOR');
    await t.compliance.seedTier1('usr_chidi', true);
    const run = await t.earnings.runPayout('usr_chidi', 'paid');
    // Only the fixture's earlier pay goes out, not this one.
    const pays = (await t.earnings.campaignMoney(c.id)).pay.map((p) => p.id);
    const detail = await chidi.getPayout(run.payout!.id);
    expect(detail.entries.some((e) => pays.includes(e.id))).toBe(false);
  });

  it('after the hold it is refused: the money needs a ledger adjustment', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner);
    const id = await approvedPost(owner, chidi, c.id);
    await t.later(LOCK);
    await check(t, id, 20_000);
    await t.later(HOLD);
    expect(await t.campaigns.voidPost(id, 'Too late for this.')).toMatchObject({ status: 409 });
    expect((await chidi.getMySubmission(id)).earnings).toEqual(N(10_000));
  });
});

describe('disputing the owner’s rejection', () => {
  async function rejected(t: T) {
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner);
    await chidi.joinCampaign(c.id, ACCEPT);
    const s = await chidi.submitCampaignPost(
      c.id,
      {
        url: `https://www.tiktok.com/@chidi.cuts/video/${++video}`,
        accountId: 'soc_fx_chidi_tt',
        postedHoursAgo: 0,
        caption: null,
        confirmed: true,
      },
      key(),
    );
    const post = (await owner.listCampaignSubmissions(c.id, { group: 'waiting' })).data[0]!;
    await owner.rejectSubmission(c.id, s.id, {
      expectedVersion: post.version,
      reason: 'low_quality',
    });
    return { owner, chidi, c, id: s.id };
  }

  it('goes to Nexa once; an approval still finds its money', async () => {
    const t = setup();
    const { chidi, id, owner, c } = await rejected(t);
    expect((await chidi.getMySubmission(id)).can.dispute).toBe(true);
    await expect(chidi.disputeSubmission(id, { message: 'short' })).rejects.toEqual(
      code('VALIDATION_ERROR'),
    );
    const sent = await chidi.disputeSubmission(id, { message: 'The sound is clear on my phone.' });
    expect(sent.state).toBe('escalated');
    expect(await t.campaigns.nexaDecide(id, true)).toBe(true);
    expect((await chidi.getMySubmission(id)).state).toBe('approved_tracking');
    expect((await owner.getMyCampaign(c.id)).money!.committed).toEqual(N(20_000));
  });

  it('Nexa’s no is final, and after 3 days there is nothing to dispute', async () => {
    const t = setup();
    const { chidi, id } = await rejected(t);
    await chidi.disputeSubmission(id, { message: 'The sound is clear on my phone.' });
    await t.campaigns.nexaDecide(id, false, 'The brief asks for your own voice.');
    expect((await chidi.getMySubmission(id)).can.dispute).toBe(false);
    await expect(
      chidi.disputeSubmission(id, { message: 'Please look one more time.' }),
    ).rejects.toEqual(code('INVALID_STATE'));

    const u = setup();
    const late = await rejected(u);
    await u.later(CAMPAIGN_RULES.disputeDays * DAY + HOUR);
    expect((await late.chidi.getMySubmission(late.id)).can.dispute).toBe(false);
  });
});

describe('ending and settling', () => {
  it('ends early, pays what was approved, then returns the rest with the fee’s share, once', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner);
    const id = await approvedPost(owner, chidi, c.id);
    const open = await owner.getMyCampaign(c.id);
    const ended = await owner.actOnCampaign(c.id, 'end', open.version);
    expect(ended.state).toBe('ended');
    expect(ended.refund!.sentAt).toBeNull();
    await t.later(LOCK);
    await check(t, id, 20_000); // ₦10,000
    // Still voidable, so not settled yet.
    expect((await owner.getMyCampaign(c.id)).state).toBe('ended');
    await t.later(HOLD);
    const { c: done, s } = await expectAllAgree(t, owner, c.id);
    expect(done.state).toBe('settled');
    // ₦90,000 unused of ₦100,000, and 90% of the ₦10,000 fee.
    expect(done.refund).toMatchObject({ budget: N(90_000), fee: N(9_000), total: N(99_000) });
    expect(done.refund!.methodLabel).toBe('your card');
    expect(s).toMatchObject({ final: true, held: N(0), nexaFee: N(1_000), refunded: N(99_000) });
    const j = await t.earnings.ledger();
    const posting = j.postings.filter((p) => p.key === `campaign_refund:${c.id}`);
    expect(posting).toHaveLength(1);
    expect(posting[0]!.lines.map((l) => [l.account, l.debit - l.credit])).toEqual([
      ['campaign_escrow', 9_000_000],
      ['platform_revenue', 900_000],
      ['payments_clearing', -9_900_000],
    ]);
    await expect(owner.actOnCampaign(c.id, 'end', done.version)).rejects.toEqual(
      code('INVALID_STATE'),
    );
    expect(
      await t.earnings.recordCampaignRefund({ campaignId: c.id, budgetKobo: 1, feeKobo: 0 }),
    ).toBe(false);
  });

  it('with no posts it closes at once and everything goes back', async () => {
    const t = setup();
    const owner = await t.as(ADAEZE);
    const c = await live(t, owner);
    const done = await owner.actOnCampaign(c.id, 'end', c.version);
    expect(done).toMatchObject({ state: 'settled', refund: { total: N(110_000) } });
    await expectAllAgree(t, owner, c.id);
  });

  it('agrees to the kobo for any mix of checks, voids and disputes', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    const c = await live(t, owner, { ...PER_VIEW, budget: N(175_000), maxPerCreator: N(150_000) });
    let seed = 7;
    const rand = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) ids.push(await approvedPost(owner, chidi, c.id));
    await t.later(LOCK);
    for (const id of ids) {
      await check(t, id, Math.floor(rand() * 60_000), rand() > 0.2);
      if (rand() < 0.3) await t.campaigns.voidPost(id, 'The views were bought.');
      await expectAllAgree(t, owner, c.id);
    }
    const open = await owner.getMyCampaign(c.id);
    await owner.actOnCampaign(c.id, 'end', open.version);
    await t.later(HOLD);
    const { s } = await expectAllAgree(t, owner, c.id);
    expect(s).toMatchObject({ final: true, held: N(0) });
  });

  it('nobody else can read the statement, end it, or see it with the flag off', async () => {
    const t = setup();
    const [owner, chidi] = [await t.as(ADAEZE), await t.as(CHIDI)];
    await owner.listMyCampaigns();
    for (const call of [
      chidi.getCampaignStatement('cmp_fx_adaeze_clip'),
      chidi.actOnCampaign('cmp_fx_adaeze_clip', 'end', 1),
      chidi.getMyCampaign('cmp_fx_adaeze_clip'),
    ])
      await expect(call).rejects.toEqual(code('NOT_FOUND'));
    t.flags.delete('campaigns');
    for (const call of [
      owner.getCampaignStatement('cmp_fx_adaeze_clip'),
      owner.getBrand(),
      owner.listTopClippers(),
    ])
      await expect(call).rejects.toEqual(code('FEATURE_OFF'));
  });
});

describe('Nexa’s side', () => {
  it('checks the role, the reason and the version, and writes it all down', async () => {
    const t = setup();
    const [femi, mod, support] = [
      await t.adminAs('femi'),
      await t.adminAs('mod'),
      await t.adminAs('support'),
    ];
    const [post] = (await support.listCampaignPosts({ queue: 'views' })).data;
    expect(post!.can).toEqual({ approve: false, reject: false, check: false, void: false });
    const body = { reason: REASON, expectedVersion: post!.version, stillUp: true, views: 8_000 };
    await expect(support.actOnCampaignPost(post!.id, 'check', body)).rejects.toEqual(
      code('FORBIDDEN_ROLE'),
    );
    await expect(
      mod.actOnCampaignPost(post!.id, 'void', { ...body, message: 'Bought the views.' }),
    ).rejects.toEqual(code('FORBIDDEN_ROLE'));
    await expect(
      femi.actOnCampaignPost(post!.id, 'check', { ...body, reason: 'no' }),
    ).rejects.toEqual(code('REASON_REQUIRED'));
    await expect(
      femi.actOnCampaignPost(post!.id, 'check', { ...body, expectedVersion: 99 }),
    ).rejects.toEqual(code('STALE_VERSION'));
    const done = await femi.actOnCampaignPost(post!.id, 'check', body);
    expect(done.state).toBe('earnings_pending');
    expect(done.can.void).toBe(true);
    const audit = (await (await t.adminAs('ola')).listAuditLog()).data.find(
      (a) => a.action === 'campaigns.post_check',
    );
    expect(audit).toMatchObject({ action: 'campaigns.post_check', reason: REASON });
  });

  it('a super-admin adjusts the monthly limit: at once, audited, never by finance', async () => {
    const t = setup();
    const [ola, femi] = [await t.adminAs('ola'), await t.adminAs('femi')];
    const { escrow } = await ola.listCampaigns();
    expect(escrow.marketingLimit).toEqual(N(1_000_000));
    const used = escrow.marketingLimit.amountKobo - escrow.marketingLeft.amountKobo;
    const body = {
      limitKobo: 250_000_000,
      reason: REASON,
      expectedVersion: escrow.marketingLimitVersion,
    };
    await expect(femi.updateCampaignLimit(body)).rejects.toEqual(code('FORBIDDEN_ROLE'));
    for (const limitKobo of [-100, 150, NaN, 10_000_000_100])
      await expect(ola.updateCampaignLimit({ ...body, limitKobo })).rejects.toEqual(
        code('VALIDATION_ERROR'),
      );
    const raised = await ola.updateCampaignLimit(body);
    expect(raised.marketingLimit).toEqual(N(2_500_000));
    expect(raised.marketingLeft.amountKobo).toBe(250_000_000 - used);
    // Two people at once: the second one has to look again.
    await expect(ola.updateCampaignLimit({ ...body, limitKobo: 0 })).rejects.toEqual(
      code('STALE_VERSION'),
    );
    const none = await ola.updateCampaignLimit({
      ...body,
      limitKobo: 0,
      expectedVersion: raised.marketingLimitVersion,
    });
    // Below what was used: nothing left, never negative, and money already set aside stays.
    expect(none.marketingLeft).toEqual(N(0));
    expect(none.held).toEqual(escrow.held);
    expect((await ola.listAuditLog({ limit: 10 })).data).toContainEqual(
      expect.objectContaining({ action: 'campaigns.limit', reason: REASON }),
    );
  });

  it('a Nexa campaign needs two people and stays inside the marketing budget', async () => {
    const t = setup();
    const [femi, ola] = [await t.adminAs('femi'), await t.adminAs('ola')];
    const proposal = {
      type: 'ugc_fixed' as const,
      title: 'Nexa for students',
      description: 'Show how you sell to people on your campus with Nexa Hub.',
      categorySlug: 'business',
      dos: ['Show your store'],
      hashtag: null,
      assetUrl: null,
      platforms: ['tiktok' as const],
      rateKobo: 1_000_000,
      maxPerSubmissionKobo: null,
      budgetKobo: 20_000_000,
      days: 14,
      reason: 'Agreed in the weekly plan.',
      idempotencyKey: 'nexa-students-1',
    };
    const p = await femi.proposeCampaign(proposal);
    expect((await femi.proposeCampaign(proposal)).id).toBe(p.id);
    expect(p).toMatchObject({ state: 'in_review', can: { approve: false } });
    const body = { reason: REASON, expectedVersion: p.version };
    await expect(femi.actOnCampaign(p.id, 'approve', body)).rejects.toEqual(
      code('SELF_APPROVAL_NOT_ALLOWED'),
    );
    const left = (await ola.listCampaigns()).escrow.marketingLeft.amountKobo;
    const ok = await ola.actOnCampaign(p.id, 'approve', body);
    expect(ok).toMatchObject({ state: 'live', quote: { fee: N(0) } });
    expect((await ola.listCampaigns()).escrow.marketingLeft.amountKobo).toBe(left - 20_000_000);
    const j = await t.earnings.ledger();
    expect(j.postings.find((x) => x.key === `campaign_funding:${p.id}`)!.lines[0]).toMatchObject({
      account: 'marketing_budget',
      debit: 20_000_000,
    });
    const big = await femi.proposeCampaign({
      ...proposal,
      budgetKobo: 100_000_000,
      idempotencyKey: 'nexa-students-2',
    });
    await expect(
      ola.actOnCampaign(big.id, 'approve', { reason: REASON, expectedVersion: big.version }),
    ).rejects.toEqual(code('INSUFFICIENT_BALANCE'));
    // Ending it puts the rest back in the marketing budget.
    const ended = await ola.actOnCampaign(p.id, 'end', {
      reason: REASON,
      expectedVersion: ok.version,
    });
    expect(ended.state).toBe('settled');
    expect((await ola.listCampaigns()).escrow.marketingLeft.amountKobo).toBe(left);
  });

  it('the overview’s held money is the ledger’s, and someone blocked can’t join', async () => {
    const t = setup();
    const ola = await t.adminAs('ola');
    const { escrow, queues } = await ola.listCampaigns();
    expect(escrow.held.amountKobo).toBe((await t.earnings.ledger()).balance('campaign_escrow'));
    expect(queues.views).toBeGreaterThan(0);
    await ola.blockClipper('usr_chidi', 'block', 'Bought views on three posts.');
    const chidi = await t.as(CHIDI);
    const open = await chidi.getCampaign('cmp_fx_kemi_ugc');
    expect(open.submitBlock!.code).toBe('NOT_ALLOWED');
    expect(open.submitBlock!.message).not.toMatch(/bought|views/i);
    await ola.blockClipper('usr_chidi', 'unblock', 'Cleared after an appeal.');
    expect((await chidi.getCampaign('cmp_fx_kemi_ugc')).submitBlock?.code).not.toBe('NOT_ALLOWED');
  });
});

describe('brands (D15)', () => {
  it('may write a campaign while it is checked, but only sends it once approved', async () => {
    const t = setup();
    const ola = await t.adminAs('ola');
    const chidi = await t.as(CHIDI);
    const form = {
      name: 'Bright Kitchen',
      website: null,
      about: 'We make spice mixes for busy cooks.',
      contactName: 'Chidi Okafor',
      contactRole: 'Founder',
      cacNumber: null,
    };
    expect(await chidi.getBrand()).toMatchObject({ state: 'none', can: { apply: true } });
    await expect(chidi.applyBrand({ ...form, cacNumber: '12' })).rejects.toEqual(
      code('VALIDATION_ERROR'),
    );
    // No CAC number: the contact's identity has to be checked before Nexa can say yes.
    expect(await chidi.applyBrand(form)).toMatchObject({
      state: 'pending',
      can: { verifyIdentity: true, createCampaigns: true },
    });
    const c = await chidi.createCampaign('ugc_fixed');
    expect(c.missing.map((m) => m.field)).toContain('brand');
    const [b] = (await ola.listBrands({ state: 'pending' })).data.filter(
      (x) => x.name === 'Bright Kitchen',
    );
    const yes = { reason: REASON, expectedVersion: b!.version };
    await expect(ola.decideBrand(b!.id, 'approve', yes)).rejects.toEqual(code('INVALID_STATE'));
    await chidi.startTier1Verification({
      idType: 'nin',
      number: '22200000001',
      dateOfBirth: '1996-04-12',
    });
    expect((await chidi.getBrand()).can.verifyIdentity).toBe(false);
    await ola.decideBrand(b!.id, 'approve', yes);
    expect((await chidi.getMyCampaign(c.id)).missing.map((m) => m.field)).not.toContain('brand');
    expect((await chidi.getMe()).roles).not.toContain('seller');
  });

  it('sees only its own campaigns; a seller has no use for one', async () => {
    const t = setup();
    const ngozi = await t.as(NGOZI);
    expect((await ngozi.listMyCampaigns()).data.map((c) => c.id)).toEqual(['cmp_fx_brand_x']);
    expect((await (await t.as(AMAKA)).getBrand()).can.apply).toBe(false);
    t.flags.delete('brandAccounts');
    await expect(ngozi.getBrand()).rejects.toEqual(code('FEATURE_OFF'));
  });
});

describe('Top clippers (D18)', () => {
  it('ranks by checked views, never sends an amount, and hiding leaves no gap', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const owner = await t.as(ADAEZE);
    const c = await live(t, owner);
    const id = await approvedPost(owner, chidi, c.id);
    await t.later(LOCK);
    await check(t, id, 500_000);
    const board = await t.anon.listTopClippers();
    expect(board.data[0]).toMatchObject({ rank: 1, username: 'chidi' });
    expect(JSON.stringify(board)).not.toMatch(/amountKobo/);
    const hub = await t.anon.getLeaderboardHub();
    expect(hub.tabs.map((x) => x.key)).toEqual(['earners', 'clippers']);
    expect((await chidi.setClipperPrivacy(true)).state).toBe('hidden');
    const after = await t.anon.listTopClippers();
    expect(after.data.map((e) => e.rank)).toEqual(after.data.map((_, i) => i + 1));
    expect(after.data.some((e) => e.username === 'chidi')).toBe(false);
  });
});
