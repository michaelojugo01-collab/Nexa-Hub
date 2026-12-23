import { describe, expect, it } from 'vitest';

import { createAdminClient, createApiClient, type AdminClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { memoryPersistence, type MockPersistence } from '../persistence';

/**
 * R12 Part A in the mock server (the owner reviews these rules): one level-up per line, ever;
 * linked accounts and refunds; the public badge without the volume; the Earner card's figures;
 * the admin's fraud reset.
 */
const AMAKA = '+2348077770000'; // seller, no sales
const TUNDE = '+2348066660000'; // seller, one sale still in its hold
const CHIDI = '+2348055550000'; // buyer
const amaka = 'usr_amaka';
const N = (naira: number) => naira * 100;
const REASON = 'These buyers were opened by the seller.';

function setup(on: string[] = ['earnerLevels'], persistence?: (n: string) => MockPersistence) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f), persistence });
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function as(phone: string, deviceId = phone) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  async function signInAdmin(email: string): Promise<AdminClient> {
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
  const levelUps = async (userId = amaka) => {
    const log = await backend.notifications.deliveryLog();
    return log.filter(
      (l) => l.event === 'level_up' && l.userId === userId && l.channel === 'in_app',
    );
  };
  const lastAudit = () => backend.admin.auditEntries()[0];
  return { ...backend, flags, anon, as, signInAdmin, levelUps, lastAudit };
}

const reached = (events: { kind: string; level: { key: string } | null }[]) =>
  events.filter((e) => e.kind === 'reached').map((e) => e.level?.key);

describe('level-ups happen exactly once', () => {
  it('goes Bronze, Silver, Gold, Platinum at the spec’s lines', async () => {
    const t = setup();
    const api = await t.as(AMAKA);
    expect((await api.getMyEarner()).level).toBeNull();
    const steps: [number, string][] = [
      [N(100), 'bronze'],
      [N(49_899), 'bronze'], // ₦49,999
      [N(1), 'silver'], // ₦50,000 exactly
      [N(450_000), 'gold'],
      [N(4_500_000), 'platinum'],
    ];
    for (const [kobo, level] of steps) {
      await t.earner.devAddSale(amaka, kobo);
      expect((await api.getMyEarner()).level?.key).toBe(level);
    }
    const me = await api.getMyEarner();
    expect(me.next).toBeNull();
    expect(me.progressPercent).toBe(100);
    expect(reached((await api.listMyLevelEvents()).data)).toEqual([
      'platinum',
      'gold',
      'silver',
      'bronze',
    ]);
    expect(await t.levelUps()).toHaveLength(4);
  });

  it('refund, then cross again: the level stays and nothing fires twice', async () => {
    const t = setup();
    const api = await t.as(AMAKA);
    await t.earner.devAddSale(amaka, N(40_000));
    await t.earner.devAddSale(amaka, N(20_000));
    expect(await t.levelUps()).toHaveLength(2);
    await t.earner.devRefundLast(amaka);
    const after = await api.getMyEarner();
    expect(after.volume.amountKobo).toBe(N(40_000));
    expect(after.level?.key).toBe('silver');
    for (let i = 0; i < 3; i++) {
      await t.earner.devAddSale(amaka, N(20_000));
      await t.earner.devRefundLast(amaka);
    }
    await t.earner.devAddSale(amaka, N(20_000));
    expect(reached((await api.listMyLevelEvents()).data)).toEqual(['silver', 'bronze']);
    expect(await t.levelUps()).toHaveLength(2);
  });

  it('two sales arriving at once, and repeated reads, still make one', async () => {
    const t = setup();
    const api = await t.as(AMAKA);
    await t.earner.devAddSale(amaka, N(45_000));
    await Promise.all([
      t.earner.devAddSale(amaka, N(10_000)),
      t.earner.devAddSale(amaka, N(10_000)),
      ...Array.from({ length: 5 }, () => api.getMyEarner()),
      ...Array.from({ length: 5 }, () => t.earner.tick()),
    ]);
    expect(reached((await api.listMyLevelEvents()).data)).toEqual(['silver', 'bronze']);
    expect(await t.levelUps()).toHaveLength(2);
  });

  it('one sale over several lines: every line in the history, one moment, one notification', async () => {
    const t = setup();
    const api = await t.as(AMAKA);
    await t.earner.devAddSale(amaka, N(600_000));
    expect(reached((await api.listMyLevelEvents()).data)).toEqual(['gold', 'silver', 'bronze']);
    const log = await t.levelUps();
    expect(log.map((l) => l.title)).toEqual(['You’re Gold']);
    const pending = (await api.getMyEarner()).pendingLevelUp!;
    expect(pending.level.key).toBe('gold');
    expect((await api.markLevelUpSeen(pending.id)).pendingLevelUp).toBeNull();
  });

  it('the moment waits across restarts and never returns once seen', async () => {
    const files = new Map<string, MockPersistence>();
    const persistence = (n: string) => {
      if (!files.has(n)) files.set(n, memoryPersistence());
      return files.get(n)!;
    };
    const first = setup(['earnerLevels'], persistence);
    await first.as(AMAKA);
    await first.earner.devAddSale(amaka, N(60_000));

    const second = setup(['earnerLevels'], persistence);
    const api = await second.as(AMAKA);
    const pending = (await api.getMyEarner()).pendingLevelUp!;
    expect(pending.level.key).toBe('silver');
    await api.markLevelUpSeen(pending.id);
    await api.markLevelUpSeen(pending.id);

    const third = setup(['earnerLevels'], persistence);
    const again = await (await third.as(AMAKA, 'new-phone')).getMyEarner();
    expect(again.level?.key).toBe('silver');
    expect(again.pendingLevelUp).toBeNull();
    expect(await third.levelUps()).toHaveLength(1);
  });

  it('switching the flag on gives earned levels one moment and no push', async () => {
    const t = setup([]);
    const api = await t.as(AMAKA);
    await t.earner.devAddSale(amaka, N(70_000));
    await expect(api.getMyEarner()).rejects.toMatchObject({ code: 'FEATURE_OFF' });
    expect((await t.anon.getStore('amakaskincare')).earnerLevel ?? null).toBeNull();
    t.flags.add('earnerLevels');
    const me = await api.getMyEarner();
    expect(me.level?.key).toBe('silver');
    expect(me.pendingLevelUp?.level.key).toBe('silver');
    expect(await t.levelUps()).toHaveLength(0);
    expect((await t.anon.getStore('amakaskincare')).earnerLevel?.key).toBe('silver');
    t.flags.delete('earnerLevels');
    expect((await t.anon.getStore('amakaskincare')).earnerLevel ?? null).toBeNull();
  });
});

describe('what counts', () => {
  it('a sale counts when its hold ends, not before', async () => {
    const t = setup();
    const api = await t.as(TUNDE);
    const before = await api.getMyEarner();
    expect(before.level).toBeNull();
    expect(before.volume.amountKobo).toBe(0);
    await t.earnings.advanceDays(4);
    const after = await api.getMyEarner();
    expect(after.level?.key).toBe('bronze');
    expect(after.volume.amountKobo).toBeGreaterThan(0);
    expect(await t.levelUps('usr_tunde')).toHaveLength(1);
  });

  it('linked accounts never count: known links, one phone, one bank account', async () => {
    const t = setup();
    const api = await t.as(AMAKA, 'phone-1');
    await t.earner.devAddSale(amaka, N(900_000), true);
    expect((await api.getMyEarner()).volume.amountKobo).toBe(0);
    expect((await api.getMyEarner()).level).toBeNull();

    // Chidi signs in on Amaka's phone, then buys.
    await t.as(CHIDI, 'phone-1');
    await t.earnings.addCompletedSale(amaka, N(900_000), 'usr_chidi');
    expect((await api.getMyEarner()).volume.amountKobo).toBe(0);

    // Ngozi is paid into Amaka's bank account.
    await t.earnings.addTestAccount(amaka, 'AMAKA OBI');
    await t.earnings.addTestAccount('usr_ngozi', 'NGOZI EZE');
    await t.earnings.addCompletedSale(amaka, N(900_000), 'usr_ngozi');
    await t.earnings.addCompletedSale(amaka, N(900_000), amaka);
    expect((await api.getMyEarner()).level).toBeNull();
    expect(await t.levelUps()).toHaveLength(0);
    expect(await t.earner.links.signals(amaka, 'usr_ngozi')).toEqual(['shared_bank']);
  });

  it('a manual credit from the marketing budget is never volume', async () => {
    const t = setup();
    const api = await t.as(AMAKA);
    await t.earnings.applyAdjustment({
      id: 'adj_t',
      debit: { account: 'marketing_budget', sellerId: null },
      credit: { account: 'seller_available', sellerId: amaka },
      amountKobo: N(500_000),
      sellerNote: 'Goodwill',
      reason: 'test',
    });
    expect((await api.getMyEarner()).volume.amountKobo).toBe(0);
    expect((await api.getMyEarner()).level).toBeNull();
  });

  it('says how far the next level is', async () => {
    const t = setup();
    const api = await t.as(AMAKA);
    await t.earner.devAddSale(amaka, N(380_000));
    let me = await api.getMyEarner();
    expect(me.next?.remaining?.amountKobo).toBe(N(120_000));
    expect(me).toMatchObject({ progressPercent: 76, near: false });
    await t.earner.devAddSale(amaka, N(100_000));
    me = await api.getMyEarner();
    expect(me).toMatchObject({ progressPercent: 96, near: true });
  });
});

describe('who sees what', () => {
  it('others see the level and never the volume', async () => {
    const t = setup();
    await t.earner.devAddSale(amaka, N(123_456));
    const store = await t.anon.getStore('amakaskincare');
    expect(store.earnerLevel).toEqual({ key: 'silver', name: 'Silver', rank: 2 });
    const profile = await t.anon.getPublicProfile('amaka');
    expect(profile.store?.earnerLevel?.key).toBe('silver');
    expect(JSON.stringify([store, profile])).not.toContain('12345600');
  });

  it('is for sellers only', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    await expect(chidi.getMyEarner()).rejects.toMatchObject({ code: 'NOT_SELLER' });
    await expect(t.anon.getMyEarner()).rejects.toMatchObject({ status: 401 });
  });

  it('the card carries only the figures asked for; none by default', async () => {
    const t = setup();
    const api = await t.as(AMAKA);
    await expect(api.getMyEarnerCard()).rejects.toMatchObject({ code: 'NOT_ELIGIBLE' });
    await t.earner.devAddSale(amaka, N(60_000));
    const plain = await api.getMyEarnerCard();
    expect(plain.figures.every((f) => !f.on && f.amount === null && f.count === null)).toBe(true);
    expect(JSON.stringify(plain)).not.toContain('6000000');
    const one = await api.getMyEarnerCard(['sales_count']);
    expect(one.figures.filter((f) => f.on)).toEqual([
      expect.objectContaining({ key: 'sales_count', count: 1, amount: null }),
    ]);
    const total = await api.getMyEarnerCard(['total_sales']);
    expect(total.figures.find((f) => f.on)?.amount?.amountKobo).toBe(N(60_000));
  });
});

describe('admin fraud reset', () => {
  it('leaves orders out, lowers the level, is audited, and never makes a second level-up', async () => {
    const t = setup();
    const api = await t.as(AMAKA);
    await t.earner.devAddSale(amaka, N(10_000));
    const fake = await t.earner.devAddSale(amaka, N(600_000));
    const finance = await t.signInAdmin('femi@nexahub.ng');
    const before = await finance.getEarner(amaka);
    expect(before.level?.key).toBe('gold');
    const body = { reason: REASON, expectedVersion: before.version, excludeOrderIds: [fake] };
    await expect(finance.fraudResetEarner(amaka, { ...body, reason: 'no' })).rejects.toMatchObject({
      code: 'REASON_REQUIRED',
    });
    const after = await finance.fraudResetEarner(amaka, body);
    expect(after.level?.key).toBe('bronze');
    expect(after.volume.amountKobo).toBe(N(10_000));
    await expect(finance.fraudResetEarner(amaka, body)).rejects.toMatchObject({
      code: 'STALE_VERSION',
    });
    expect(t.lastAudit()).toMatchObject({ action: 'earner.level_lowered', reason: REASON });
    const mine = await api.getMyEarner();
    expect(mine.level?.key).toBe('bronze');
    expect(mine.pendingLevelUp).toBeNull();

    const told = (await t.levelUps()).length;
    await t.earnings.advanceDays(1);
    await t.earner.devAddSale(amaka, N(45_000));
    const again = await api.getMyEarner();
    expect(again.level?.key).toBe('silver');
    expect(again.pendingLevelUp).toBeNull();
    expect(await t.levelUps()).toHaveLength(told);
    expect((await api.listMyLevelEvents()).data[0]).toMatchObject({ kind: 'restored' });
  });

  it('support can look but not reset; moderators see nothing', async () => {
    const t = setup();
    await t.earner.devAddSale(amaka, N(10_000));
    const support = await t.signInAdmin('bisi@nexahub.ng');
    const seen = await support.getEarner(amaka);
    expect(seen.canReset).toBe(false);
    await expect(
      support.fraudResetEarner(amaka, {
        reason: REASON,
        expectedVersion: seen.version,
        excludeOrderIds: [seen.orders[0]!.orderId],
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN_ROLE' });
    const moderator = await t.signInAdmin('kemi@nexahub.ng');
    await expect(moderator.listEarners()).rejects.toMatchObject({ code: 'FORBIDDEN_ROLE' });
  });

  it('has a seller at every level and just below each line', async () => {
    const t = setup();
    const ola = await t.signInAdmin('ola@nexahub.ng');
    const all = (await ola.listEarners({ limit: 100 })).data;
    const of = (id: string) => all.find((e) => e.userId === id)!;
    expect(of('usr_kola').level?.key).toBe('platinum');
    expect(of('usr_tobi').level?.key).toBe('gold');
    expect(of('usr_zainab').level?.key).toBe('silver');
    expect(of('usr_funmi').level?.key).toBe('bronze');
    expect(of('usr_emeka')).toMatchObject({ level: { key: 'bronze' }, linkedOrders: 3 });
    const linked = (await ola.listEarners({ linked: true, limit: 100 })).data;
    expect(linked.map((e) => e.userId)).toEqual(['usr_emeka']);
  });
});
