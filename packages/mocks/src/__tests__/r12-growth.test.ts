import { describe, expect, it } from 'vitest';

import '../late-december';

import { createAdminClient, createApiClient, type AdminClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { AIRDROP_CAPS } from '../earner/airdrops';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R12 Part B in the mock server (the owner reviews these rules): hidden earnings and people who
 * opted out never reach a public leaderboard; challenges count the right sales and settle once;
 * one claim per win; airdrops need two people, keep to the caps and are never sales.
 */
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';
const CHIDI = '+2348055550000';
const ALL = ['earnerLevels', 'earnerLeaderboards', 'challenges', 'rewards', 'airdrops'];
const N = (naira: number) => naira * 100;
const REASON = 'Agreed with the marketing team.';
const code = (c: string) => expect.objectContaining({ code: c });

function setup(on = ALL) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f) });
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
  async function admin(name: string): Promise<AdminClient> {
    let token: string | null = null;
    const c = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await c.signIn({
      email: `${name}@nexahub.ng`,
      password: 'nexa-admin',
    });
    token = (await c.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return c;
  }
  const told = async (event: string, userId: string) =>
    (await backend.notifications.deliveryLog()).filter(
      (l) => l.event === event && l.userId === userId && l.channel === 'in_app',
    );
  /** The admin panel's own flags (publishing a challenge checks them). */
  return { ...backend, flags, anon, as, adminAs: admin, told };
}
const board = async (
  api: { listEarnerLeaderboard: ReturnType<typeof createApiClient>['listEarnerLeaderboard'] },
  q = {},
) => (await api.listEarnerLeaderboard({ limit: 50, ...q })).data;

describe('leaderboards', () => {
  it('never sends a hidden amount, in any month, category or viewer', async () => {
    const t = setup();
    const { months, categories } = await t.anon.getLeaderboardHub();
    // Only Kola and Zainab chose to show their figures.
    const showing: string[] = [];
    for (const id of ['usr_kola', 'usr_zainab']) {
      showing.push((await t.stores.findStoreRecordByOwner(id))!.slug);
    }
    let seen = 0;
    for (const viewer of [t.anon, await t.as(ADAEZE), await t.as(CHIDI)]) {
      for (const m of months) {
        for (const c of [undefined, ...categories.map((x) => x.slug)]) {
          const rows = await board(viewer, { month: m.key, category: c });
          seen += rows.length;
          rows.forEach((r, i) => {
            expect(r.rank).toBe(i + 1);
            const shows = showing.includes(r.store.slug);
            if (!shows) expect(r.amount).toBeNull();
          });
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
    // Both kinds of line really occur.
    const rows = await board(t.anon);
    expect(rows.some((r) => r.amount)).toBe(true);
    expect(rows.some((r) => !r.amount)).toBe(true);
  });

  it('hides earnings by default; the seller alone sees their own figure', async () => {
    const t = setup();
    const amaka = await t.as(AMAKA);
    await t.earner.devAddSale('usr_amaka', N(300_000));
    const mine = await amaka.listEarnerLeaderboard({});
    expect(mine.me).toMatchObject({ state: 'ranked', amountPublic: false });
    expect(mine.me!.amount!.amountKobo).toBe(N(300_000));
    const raw = JSON.stringify(await t.anon.listEarnerLeaderboard({ limit: 50 }));
    expect(raw).toContain('amakaskincare');
    expect(raw).not.toContain(String(N(300_000)));
    const shown = await amaka.updateLeaderboardPrivacy({ hideEarnings: false });
    expect(shown.preview?.amount?.amountKobo).toBe(N(300_000));
    expect(JSON.stringify(await board(t.anon))).toContain(String(N(300_000)));
  });

  it('opting out removes the seller everywhere at once and closes the ranks', async () => {
    const t = setup();
    const amaka = await t.as(AMAKA);
    await t.earner.devAddSale('usr_amaka', N(9_000_000));
    const before = await board(t.anon);
    expect(before[0]!.store.slug).toBe('amakaskincare');
    const p = await amaka.updateLeaderboardPrivacy({ hideFromLeaderboards: true });
    expect(p.preview).toBeNull();
    const after = await board(t.anon);
    expect(after.map((r) => r.store.slug)).toEqual(before.slice(1).map((r) => r.store.slug));
    expect(after[0]!.rank).toBe(1);
    expect((await amaka.listEarnerLeaderboard({})).me).toMatchObject({ state: 'opted_out' });
  });

  it('a closed month is a snapshot: a later refund doesn’t change it, privacy still does', async () => {
    const t = setup();
    const amaka = await t.as(AMAKA);
    await t.earner.devAddSale('usr_amaka', N(8_000_000));
    const month = (await t.anon.getLeaderboardHub()).months[0]!.key;
    await t.earnings.advanceDays(32);
    const closed = await t.anon.listEarnerLeaderboard({ month, limit: 50 });
    expect(closed.final).toBe(true);
    expect(closed.data[0]!.store.slug).toBe('amakaskincare');
    await t.earner.devRefundLast('usr_amaka');
    expect((await board(t.anon, { month }))[0]!.store.slug).toBe('amakaskincare');
    await amaka.updateLeaderboardPrivacy({ hideFromLeaderboards: true });
    expect(JSON.stringify(await board(t.anon, { month }))).not.toContain('amakaskincare');
  });

  it('linked orders and airdrops don’t count', async () => {
    const t = setup();
    await t.earner.devAddSale('usr_amaka', N(50_000), true);
    await t.airdrops.devSend('usr_amaka', N(20_000), 'a test');
    expect(JSON.stringify(await board(t.anon))).not.toContain('amakaskincare');
  });

  it('an admin can leave a seller out, with a reason, and it is audited', async () => {
    const t = setup();
    const kemi = await t.adminAs('kemi');
    const kola = (await board(t.anon)).find((r) => r.amount)!.store.slug;
    const id = (await t.stores.findStoreRecord(kola))!.ownerId;
    await expect(kemi.excludeFromLeaderboards({ userId: id, reason: 'no' })).rejects.toEqual(
      code('REASON_REQUIRED'),
    );
    const x = await kemi.excludeFromLeaderboards({ userId: id, reason: REASON });
    expect(t.admin.auditEntries()[0]!.action).toBe('leaderboards.exclude');
    expect(JSON.stringify(await board(t.anon))).not.toContain(kola);
    await kemi.includeInLeaderboards(id, { reason: REASON, expectedVersion: x.version });
    expect(JSON.stringify(await board(t.anon))).toContain(kola);
    const femi = await t.adminAs('femi');
    await expect(femi.excludeFromLeaderboards({ userId: id, reason: REASON })).rejects.toEqual(
      code('FORBIDDEN_ROLE'),
    );
  });
});

describe('challenges and rewards', () => {
  const RACE = 'chl_fx_first200'; // ₦200,000 in sales, first five
  const SPRINT = 'chl_fx_sprint'; // 10 sales, hoodie

  it('counts completed sales, tells 50% and 90% once, and names the winner at the end', async () => {
    const t = setup();
    const amaka = await t.as(AMAKA);
    expect((await amaka.getChallenge(RACE)).progress).toBeNull();
    await amaka.joinChallenge(RACE);
    await expect(amaka.joinChallenge(RACE)).rejects.toEqual(code('ALREADY_JOINED'));
    await t.earner.devAddSale('usr_amaka', N(60_000), true); // linked: never counts
    expect((await amaka.getChallenge(RACE)).progress!.percent).toBe(0);
    await t.earner.devAddSale('usr_amaka', N(110_000));
    const half = await amaka.getChallenge(RACE);
    expect(half.progress).toMatchObject({ percent: 55, label: '₦110,000 of ₦200,000' });
    expect(half.progress!.milestones).toEqual([
      { percent: 50, reached: true },
      { percent: 90, reached: false },
    ]);
    expect(await t.told('challenge_progress', 'usr_amaka')).toHaveLength(1);
    await t.earner.devRefundLast('usr_amaka');
    await t.earner.devAddSale('usr_amaka', N(110_000)); // 50% again: no second message
    await amaka.getChallenge(RACE);
    expect(await t.told('challenge_progress', 'usr_amaka')).toHaveLength(1);
    await t.earner.devAddSale('usr_amaka', N(75_000));
    await amaka.getChallenge(RACE);
    expect(await t.told('challenge_progress', 'usr_amaka')).toHaveLength(2);
    await t.earner.devAddSale('usr_amaka', N(20_000));
    expect((await amaka.getChallenge(RACE)).result).toBeNull();
    // Past the goal reads as the goal (U-05), never "₦205,000 of ₦200,000".
    expect((await amaka.getChallenge(RACE)).progress!.label).toBe('₦200,000 of ₦200,000. Done');
    await expect(amaka.listChallengeResults(RACE)).rejects.toEqual(code('INVALID_STATE'));
    await t.earnings.advanceDays(17);
    const done = await amaka.getChallenge(RACE);
    expect(done).toMatchObject({ status: 'ended', result: { state: 'won', rewardId: null } });
    // A refund after the end doesn't undo the win, and nobody is told twice.
    await t.earner.devRefundLast('usr_amaka');
    expect((await amaka.getChallenge(RACE)).result!.state).toBe('won');
    expect(await t.told('challenge_won', 'usr_amaka')).toHaveLength(1);
    expect((await amaka.listChallengeResults(RACE)).data.some((w) => w.isMe)).toBe(true);
  });

  it('a winner limit goes to the first ones there; sales outside the dates don’t count', async () => {
    const t = setup();
    const ola = await t.adminAs('ola');
    for (const f of ['challenges']) {
      const flag = (await ola.listFlags()).data.find((x) => x.key === f)!;
      await ola.updateFlag(f, { enabled: true, reason: REASON, expectedVersion: flag.version });
    }
    const now = t.earner.now();
    const draft = await ola.createChallenge({
      name: 'First one there',
      description: 'Complete one sale before anyone else.',
      metric: 'sales_count',
      target: 1,
      startsAt: new Date(now + 1000).toISOString(),
      endsAt: new Date(now + 5 * 86_400_000).toISOString(),
      eligibility: { categorySlugs: [], campusSlugs: [], levels: [] },
      rewardType: 'badge',
      rewardTitle: 'First',
      rewardDescription: '',
      winnerLimit: 1,
    });
    const [amaka, adaeze] = [await t.as(AMAKA), await t.as(ADAEZE)];
    await expect(amaka.getChallenge(draft.id)).rejects.toEqual(code('NOT_FOUND'));
    await ola.actOnChallenge(draft.id, 'publish', { reason: REASON, expectedVersion: 1 });
    await t.earner.devAddSale('usr_amaka', N(1_000)); // before the start
    await amaka.joinChallenge(draft.id);
    await adaeze.joinChallenge(draft.id);
    await t.earnings.advanceDays(1);
    expect((await amaka.getChallenge(draft.id)).progress!.percent).toBe(0);
    expect(await t.told('challenge_started', 'usr_amaka')).toHaveLength(1);
    await t.earner.devAddSale('usr_amaka', N(1_000));
    await t.earnings.advanceDays(1);
    await t.earner.devAddSale('usr_adaeze', N(1_000));
    await t.earnings.advanceDays(5);
    const winners = (await ola.getChallenge(draft.id)).winners.map((w) => w.userId);
    expect(winners).toHaveLength(1);
    await expect(amaka.joinChallenge(draft.id)).rejects.toEqual(code('CHALLENGE_ENDED'));
  });

  it('refuses sellers who aren’t eligible, and buyers', async () => {
    const t = setup();
    const amaka = await t.as(AMAKA);
    await expect(amaka.joinChallenge('chl_fx_gold')).rejects.toEqual(code('NOT_ELIGIBLE'));
    await expect((await t.as(CHIDI)).listChallenges({})).rejects.toEqual(code('NOT_SELLER'));
  });

  it('ending early settles with the sales so far', async () => {
    const t = setup();
    const kemi = await t.adminAs('kemi');
    const amaka = await t.as(AMAKA);
    await amaka.joinChallenge(RACE);
    await t.earner.devAddSale('usr_amaka', N(250_000));
    const c = await kemi.getChallenge(RACE);
    const ended = await kemi.actOnChallenge(RACE, 'end', {
      reason: REASON,
      expectedVersion: c.version,
    });
    expect(ended).toMatchObject({ state: 'ended', endedEarly: true });
    expect(ended.winners.map((w) => w.userId)).toContain('usr_amaka');
  });

  it('one claim per win: size, stock, address, then the queue moves it on', async () => {
    const t = setup();
    const api = await t.as(ADAEZE);
    const reward = (await api.listMyRewards()).data[0]!;
    expect(reward).toMatchObject({ status: 'to_claim', challengeId: 'chl_fx_closers' });
    await expect(api.claimReward(reward.id, { size: 'L' })).rejects.toEqual(
      code('ADDRESS_REQUIRED'),
    );
    const { id: addressId } = await api.createAddress({
      name: 'Adaeze O.',
      phone: '08031234567',
      street: '14 Adeola Odeku Street',
      state: 'lagos',
      lga: 'Eti-Osa',
    });
    await expect(api.claimReward(reward.id, { size: 'XXL', addressId })).rejects.toEqual(
      code('REWARD_OUT_OF_STOCK'),
    );
    // Two phones at once: one claim. A double tap on one phone gets the same answer (M-02).
    const otherPhone = await t.as(ADAEZE);
    const [first, second, other] = await Promise.allSettled([
      api.claimReward(reward.id, { size: 'L', addressId }),
      api.claimReward(reward.id, { size: 'L', addressId }),
      otherPhone.claimReward(reward.id, { size: 'L', addressId }),
    ]);
    expect([first.status, other.status].filter((x) => x === 'fulfilled')).toHaveLength(1);
    expect(second).toEqual(first);
    await expect(api.claimReward(reward.id, { size: 'M', addressId })).rejects.toEqual(
      code('REWARD_ALREADY_CLAIMED'),
    );
    const bisi = await t.adminAs('bisi');
    expect((await bisi.getRewardStock()).items.find((i) => i.size === 'L')!.stock).toBe(8);
    const act = async (a: 'confirm-address' | 'ship' | 'deliver', note?: string) => {
      const row = (await bisi.listRewardClaims({})).data.find((r) => r.id === reward.id)!;
      return bisi.actOnRewardClaim(row.id, a, {
        reason: REASON,
        expectedVersion: row.version,
        trackingNote: note,
      });
    };
    await expect(act('ship', 'GIG 123')).rejects.toEqual(code('INVALID_STATE'));
    const queue = JSON.stringify(await bisi.listRewardClaims({ limit: 50 }));
    expect(queue).toContain('+234 ••• ••• ');
    expect(queue).not.toMatch(/\+234\d{6,}/);
    await act('confirm-address');
    await expect(act('ship')).rejects.toEqual(code('VALIDATION_ERROR'));
    await act('ship', 'GIG 123, two days');
    expect(await api.getMyReward(reward.id)).toMatchObject({
      status: 'shipped',
      trackingNote: 'GIG 123, two days',
    });
    expect(await t.told('reward_shipped', 'usr_adaeze')).toHaveLength(1);
    await act('deliver');
    expect((await api.getMyReward(reward.id)).steps.every((s) => s.at)).toBe(true);
  });

  it('has a claim in every step in the fixtures', async () => {
    const t = setup();
    const claims = (await (await t.adminAs('bisi')).listRewardClaims({})).data;
    expect(new Set(claims.map((c) => c.status))).toEqual(
      new Set(['to_claim', 'claimed', 'address_confirmed', 'shipped', 'delivered']),
    );
    const sprint = (await (await t.as(ADAEZE)).getChallenge(SPRINT)).progress;
    expect(sprint).not.toBeNull();
  });
});

describe('airdrops', () => {
  const body = (over = {}) => ({
    sellerIds: ['usr_amaka'],
    amountKobo: N(15_000),
    sellerReason: 'winning a challenge',
    reason: REASON,
    idempotencyKey: `key-${Math.random()}`,
    ...over,
  });

  it('needs a different second person, then lands in Earnings once and never as volume', async () => {
    const t = setup();
    const [femi, ifeoma, amaka] = [
      await t.adminAs('femi'),
      await t.adminAs('ifeoma'),
      await t.as(AMAKA),
    ];
    const a = await femi.proposeAirdrop(body());
    expect(a.can.approve).toBe(false);
    const go = { reason: REASON, expectedVersion: a.version };
    await expect(femi.decideAirdrop(a.id, 'approve', go)).rejects.toEqual(
      code('SELF_APPROVAL_NOT_ALLOWED'),
    );
    expect((await amaka.listMyAirdrops()).data).toEqual([]);
    const both = await Promise.allSettled([
      ifeoma.decideAirdrop(a.id, 'approve', go),
      ifeoma.decideAirdrop(a.id, 'approve', go),
    ]);
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const lines = (await amaka.listEarningsTransactions({})).data;
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ type: 'airdrop', buyerFirstName: null, order: null });
    expect(lines[0]!.net.amountKobo).toBe(N(15_000));
    expect((await amaka.getEarningsSummary()).available.amountKobo).toBe(N(15_000));
    // Never sales.
    const me = await amaka.getMyEarner();
    expect(me.level).toBeNull();
    expect(me.volume.amountKobo).toBe(0);
    // Marketing budget → seller available, balanced.
    const sent = await ifeoma.getAirdrop(a.id);
    const journal = await t.earnings.ledger();
    const posting = journal.postings.find((p) => p.id === sent.recipients[0]!.postingId)!;
    expect(posting.lines).toEqual([
      { account: 'marketing_budget', sellerId: null, debit: N(15_000), credit: 0 },
      { account: 'seller_available', sellerId: 'usr_amaka', debit: 0, credit: N(15_000) },
    ]);
    expect(await t.told('airdrop_received', 'usr_amaka')).toHaveLength(1);
    expect(t.admin.auditEntries()[0]!.action).toBe('airdrops.approve');
    const mine = (await amaka.listMyAirdrops()).data[0]!;
    expect(mine).toMatchObject({
      seen: false,
      message: 'Nexa sent you ₦15,000 for winning a challenge.',
    });
    await amaka.markAirdropSeen(mine.id);
    expect((await amaka.listMyAirdrops()).data[0]!.seen).toBe(true);
  });

  it('the same key makes one proposal; support can look but not propose', async () => {
    const t = setup();
    const femi = await t.adminAs('femi');
    const b = body();
    expect((await femi.proposeAirdrop(b)).id).toBe((await femi.proposeAirdrop(b)).id);
    await expect((await t.adminAs('bisi')).proposeAirdrop(body())).rejects.toEqual(
      code('FORBIDDEN_ROLE'),
    );
  });

  it('keeps to the caps: per airdrop, per seller a month, and the monthly budget', async () => {
    const t = setup();
    const [femi, ola] = [await t.adminAs('femi'), await t.adminAs('ola')];
    const cap = code('AIRDROP_CAP_EXCEEDED');
    const most = AIRDROP_CAPS.perAirdropKobo;
    await expect(femi.proposeAirdrop(body({ amountKobo: most + 1 }))).rejects.toEqual(cap);
    for (let i = 0; i < 2; i++) {
      const a = await femi.proposeAirdrop(body({ amountKobo: most }));
      await ola.decideAirdrop(a.id, 'approve', { reason: REASON, expectedVersion: 1 });
    }
    await expect(femi.proposeAirdrop(body({ amountKobo: 1 }))).rejects.toEqual(cap);
    const { budget } = await femi.listAirdrops();
    expect(budget.sentThisMonth.amountKobo).toBe(2 * most);
    expect(budget.remaining.amountKobo).toBe(
      budget.monthlyCap.amountKobo - budget.sentThisMonth.amountKobo - budget.waiting.amountKobo,
    );
    // A new month starts again.
    await t.earnings.advanceDays(32);
    expect((await femi.listAirdrops()).budget.sentThisMonth.amountKobo).toBe(0);
    await femi.proposeAirdrop(body({ amountKobo: most }));
  });

  it('only winners can be on a challenge’s list', async () => {
    const t = setup();
    const femi = await t.adminAs('femi');
    await expect(femi.proposeAirdrop(body({ challengeId: 'chl_fx_closers' }))).rejects.toEqual(
      code('VALIDATION_ERROR'),
    );
    const winners = (await femi.getChallenge('chl_fx_closers')).winners.map((w) => w.userId);
    const a = await femi.proposeAirdrop(
      body({ challengeId: 'chl_fx_closers', sellerIds: winners }),
    );
    expect(a.total.amountKobo).toBe(N(15_000) * winners.length);
  });
});

describe('each flag hides only its own part', () => {
  const calls = {
    earnerLevels: 'getMyEarner',
    earnerLeaderboards: 'getLeaderboardPrivacy',
    challenges: 'listChallenges',
    rewards: 'listMyRewards',
    airdrops: 'listMyAirdrops',
  } as const;
  it.each(Object.keys(calls) as (keyof typeof calls)[])('%s alone', async (flag) => {
    const t = setup([flag]);
    const api = await t.as(ADAEZE);
    for (const [key, method] of Object.entries(calls)) {
      const call = (api[method] as () => Promise<unknown>)();
      if (key === flag) await expect(call).resolves.toBeTruthy();
      else await expect(call).rejects.toEqual(code('FEATURE_OFF'));
    }
    const hub = await t.anon.getLeaderboardHub();
    expect(hub.tabs).toHaveLength(flag === 'earnerLeaderboards' ? 1 : 0);
  });
});
