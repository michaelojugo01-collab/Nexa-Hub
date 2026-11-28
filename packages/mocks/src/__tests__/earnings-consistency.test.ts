import { describe, expect, it } from 'vitest';

import { createApiClient, type EarningsSummary } from '@nexa/api-contract';

import { MockAuthServer } from '../auth/server';
import { MockEarningsServer, type PayoutRunOutcome } from '../earnings/server';
import { MOCK_OTP_CODE } from '../fixtures';
import { createMockFetch } from '../mock-fetch';
import { memoryPersistence } from '../persistence';
import { MockStoreServer } from '../stores/server';

/**
 * Mock consistency (F7): whatever happens, the summary the app shows equals what the mock's
 * entries add up to: pending + available + on hold (F8) + paid to date = the net of every entry, and paid to
 * date = the paid payouts. A seeded random walk of sales, refunds, time jumps and payout runs.
 */
function setup() {
  let now = Date.parse('2026-11-28T10:00:00Z');
  const clock = () => now;
  const auth = new MockAuthServer({
    persistence: memoryPersistence(),
    accessTokenTtlSec: 1000 * 86_400,
    now: clock,
  });
  const stores = new MockStoreServer({ auth, persistence: memoryPersistence(), now: clock });
  const earnings = new MockEarningsServer({
    auth,
    stores,
    persistence: memoryPersistence(),
    now: clock,
  });
  const fetch = createMockFetch({ server: auth, stores, earnings });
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
  return { as, earnings, tick: (ms: number) => (now += ms) };
}

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

async function check(earnings: MockEarningsServer, sellerId: string, s: EarningsSummary) {
  const raw = await earnings.rawTotals(sellerId);
  expect(
    s.pending.amountKobo +
      s.available.amountKobo +
      (s.onHold?.amountKobo ?? 0) +
      s.paidToDate.amountKobo,
  ).toBe(raw.entriesNet);
  expect(s.paidToDate.amountKobo).toBe(raw.paidPayouts);
  for (const m of [s.pending, s.available, s.paidToDate, s.today.net]) {
    expect(Number.isSafeInteger(m.amountKobo)).toBe(true);
  }
}

describe('mock earnings consistency', () => {
  it.each([
    ['usr_adaeze', '+2348031234567'],
    ['usr_tunde', '+2348066660000'],
    ['usr_amaka', '+2348077770000'],
  ])('summary = entries for %s through a random walk', async (sellerId, phone) => {
    const { as, earnings, tick } = setup();
    const api = await as(phone);
    const random = rng(sellerId.length * 31);
    const sales: string[] = [];
    await check(earnings, sellerId, await api.getEarningsSummary());
    for (let step = 0; step < 120; step++) {
      const r = random();
      if (r < 0.4)
        sales.push(await earnings.addTestSale(sellerId, 10_000 + Math.floor(random() * 2_000_000)));
      else if (r < 0.5 && sales.length)
        await earnings.addTestRefund(sales[Math.floor(random() * sales.length)]!);
      else if (r < 0.75) tick(Math.floor(random() * 3 * 86_400_000));
      else if (r < 0.9) {
        const outcomes: PayoutRunOutcome[] = ['paid', 'failed_then_paid', 'failed_twice_frozen'];
        await earnings.runPayout(sellerId, outcomes[Math.floor(random() * 3)]!);
      } else await earnings.advanceDays(1);
      await check(earnings, sellerId, await api.getEarningsSummary());
    }
  });

  it('a payout covers exactly what the summary said it would', async () => {
    const { as, earnings } = setup();
    const api = await as('+2348031234567');
    await earnings.advanceDays(4);
    const before = await api.getEarningsSummary();
    expect(before.nextPayout).not.toBeNull();
    const { payout } = await earnings.runPayout('usr_adaeze', 'paid');
    expect(payout!.amount).toEqual(before.nextPayout!.amount);
    const detail = await api.getPayout(payout!.id);
    const covered = detail.entries.reduce((t, e) => t + e.net.amountKobo, 0);
    expect(covered).toBe(payout!.amount.amountKobo);
    const after = await api.getEarningsSummary();
    expect(after.paidToDate.amountKobo - before.paidToDate.amountKobo).toBe(
      payout!.amount.amountKobo,
    );
  });
});
