import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient, type Subscription } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { DAY_MS, GRACE_DAYS } from '../memberships/rules';
import { platformFeeKobo } from '../orders/fees';

/**
 * R9-D12 retainers (money rules; the owner reviews these): a service's monthly package joins
 * through the R3 engine, but every paid month is a service order whose money sits in escrow. A
 * failed renewal follows R3 (retries, 5 days of grace, lapse) and adds no month until it is
 * paid. A retainer never opens members-only content.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const PKG = 'pkg_s03_2'; // Monthly coaching, ₦50,000 a month, no questions, 14 days
const PRODUCT = 'prd_s03';
const PRICE = 5_000_000;
const NET = PRICE - platformFeeKobo(PRICE);

const ngn = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });

async function setup(on: string[] = ['memberships', 'services', 'retainers']) {
  const flags = new Set(on);
  // Transfers confirm at once (the orders mock's own clock does not follow Advance time).
  const backend = createMockBackend({
    flagOn: (f) => flags.has(f),
    orders: { transferConfirmMs: () => 0 },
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
  let n = 0;
  const key = () => `r9-test-key-${(n++).toString().padStart(8, '0')}`;
  type Api = Awaited<ReturnType<typeof as>>;
  async function pay(
    api: Api,
    orderId: string,
    outcome = 'card_success',
    method: 'card' | 'bank_transfer' = 'card',
  ) {
    const { paymentId } = await api.payOrder(orderId, method);
    await backend.orders.simulateCheckout(paymentId, outcome as never);
    return api.getOrder(orderId);
  }
  /** Joins Adaeze's monthly coaching and pays the first month by card. */
  async function join(
    api: Api,
    tierId = PKG,
    priceKobo = PRICE,
    method: 'card' | 'bank_transfer' = 'card',
  ) {
    const r = await api.subscribeToTier(tierId, { expectedPrice: ngn(priceKobo), method }, key());
    await pay(api, r.order.id, method === 'card' ? 'card_success' : 'transfer_confirms', method);
    return api.getMySubscription(r.subscription.id);
  }
  const days = (d: number) => backend.earnings.advanceDays(d);
  /** Moves the clock to just after the membership's renewal date. */
  async function toRenewal(s: Subscription, extraDays = 0.01) {
    const left = (Date.parse(s.nextRenewalAt!) - backend.earnings.now()) / DAY_MS;
    await days(left + extraDays);
  }
  const chidi = await as(CHIDI);
  const adaeze = await as(ADAEZE);
  const cycles = async (id: string) => (await chidi.listRetainerCycles(id)).data;
  const held = async (orderId: string) => (await backend.earnings.escrowOf(orderId))?.inEscrow;
  async function balanced() {
    const s = await adaeze.getEarningsSummary();
    const j = await backend.earnings.ledger();
    expect(j.totals().balanced).toBe(true);
    expect(j.balance('escrow_hold', 'usr_adaeze')).toBe(
      (s.inEscrow?.amountKobo ?? 0) + (s.onHold?.amountKobo ?? 0),
    );
  }
  return { backend, flags, key, join, pay, days, toRenewal, chidi, adaeze, cycles, held, balanced };
}

async function rejects(p: Promise<unknown>, code: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ApiError);
  expect((e as ApiError).code).toBe(code);
}

describe('R9 retainers: the package', () => {
  it('exists for buyers only with all three flags on', async () => {
    const t = await setup();
    const names = async () =>
      (
        await t.chidi.getPublicProduct('adaezeprints', 'one-hour-business-coaching-call')
      ).service!.packages.map((p) => p.name);
    expect(await names()).toEqual(['One call', 'Monthly coaching']);
    for (const f of ['retainers', 'memberships']) {
      t.flags.delete(f);
      expect(await names()).toEqual(['One call']);
      t.flags.add(f);
    }
    t.flags.delete('retainers');
    await rejects(
      t.chidi.subscribeToTier(PKG, { expectedPrice: ngn(PRICE), method: 'card' }, t.key()),
      'NOT_FOUND',
    );
  });

  it('is never sold as a one-off, to its own seller, or at an old price', async () => {
    const t = await setup();
    await rejects(
      t.chidi.createServiceOrder(
        { productId: PRODUCT, packageId: PKG, expectedPrice: ngn(PRICE) },
        t.key(),
      ),
      'PACKAGE_UNAVAILABLE',
    );
    const body = { expectedPrice: ngn(PRICE), method: 'card' as const };
    await rejects(t.adaeze.subscribeToTier(PKG, body, t.key()), 'CANNOT_SUBSCRIBE_SELF');
    await rejects(
      t.chidi.subscribeToTier(PKG, { ...body, expectedPrice: ngn(1) }, t.key()),
      'PRICE_CHANGED',
    );
  });
});

describe('R9 retainers: months', () => {
  it('month 1 is a service order in escrow; nothing exists for the seller before payment', async () => {
    const t = await setup();
    const r = await t.chidi.subscribeToTier(
      PKG,
      { expectedPrice: ngn(PRICE), method: 'card' },
      t.key(),
    );
    expect(r.order.type).toBe('service');
    expect(r.subscription.status).toBe('pending');
    expect(await t.cycles(r.subscription.id)).toEqual([]);
    expect(
      (await t.adaeze.listServiceSales({ tab: 'in_progress' })).data.map((o) => o.id),
    ).not.toContain(r.order.id);
    const order = await t.pay(t.chidi, r.order.id);
    expect(order.status).toBe('paid_in_escrow');
    expect(order.service!.retainer).toMatchObject({ subscriptionId: r.subscription.id, cycle: 1 });
    const s = await t.chidi.getMySubscription(r.subscription.id);
    expect(s).toMatchObject({ status: 'active', service: { productId: PRODUCT } });
    expect(s.can.changeTier).toBe(false);
    expect(await t.held(r.order.id)).toBe(true);
    await rejects(
      t.chidi.subscribeToTier(PKG, { expectedPrice: ngn(PRICE), method: 'card' }, t.key()),
      'ALREADY_SUBSCRIBED',
    );
    await t.balanced();
  });

  it('each renewal adds a month with its own escrow and timer', async () => {
    const t = await setup();
    const s = await t.join(t.chidi);
    const [first] = await t.cycles(s.id);
    await t.adaeze.deliverServiceOrder(
      first!.orderId,
      { message: 'Your plan for the month is ready.', links: [], fileIds: [] },
      t.key(),
    );
    await t.toRenewal(s);
    const months = await t.cycles(s.id);
    expect(months.map((c) => c.cycle)).toEqual([2, 1]);
    expect(months.map((c) => c.stage)).toEqual(['in_progress', 'completed']); // 72 h passed
    expect(await t.held(months[0]!.orderId)).toBe(true);
    expect(await t.held(months[1]!.orderId)).toBe(false);
    const entries = await t.backend.earnings.entriesForOrder(months[0]!.orderId);
    expect(entries.map((e) => e.type)).toEqual(['sale']);
    expect((await t.chidi.getOrder(months[0]!.orderId)).service!.money.amount.amountKobo).toBe(
      PRICE,
    );
    expect(
      (await t.adaeze.getServiceSale(months[0]!.orderId)).service.money.amount.amountKobo,
    ).toBe(NET);
    await t.toRenewal(await t.chidi.getMySubscription(s.id));
    expect((await t.cycles(s.id)).map((c) => c.cycle)).toEqual([3, 2, 1]);
    await t.balanced();
  });

  it('keeps the price it was joined at', async () => {
    const t = await setup();
    const s = await t.join(t.chidi);
    const own = await t.adaeze.getOwnProduct(PRODUCT);
    await t.adaeze.updateProduct(PRODUCT, {
      service: {
        packages: own.service!.packages.map(
          ({ id, name, price, deliveryDays, revisions, includes, retainer }) => ({
            id,
            name,
            deliveryDays,
            revisions,
            includes,
            retainer,
            price: retainer ? ngn(9_000_000) : price,
          }),
        ),
      },
    });
    await t.toRenewal(s);
    const [second] = await t.cycles(s.id);
    expect((await t.chidi.getOrder(second!.orderId)).price.amountKobo).toBe(PRICE);
  });
});

describe('R9 retainers: failure, leaving and lapsing', () => {
  it('a failed renewal adds no month until it is paid', async () => {
    const t = await setup();
    const s = await t.join(t.chidi);
    await t.backend.memberships.devSetNextOutcome(s.id, 'insufficient_funds');
    await t.toRenewal(s);
    const due = await t.chidi.getMySubscription(s.id);
    expect(due.status).toBe('past_due');
    expect(due.notice!.message).toMatch(/retainer/);
    expect(due.notice!.message).not.toMatch(/membership|still have access/);
    expect(await t.cycles(s.id)).toHaveLength(1);
    const { order } = await t.chidi.paySubscription(s.id, t.key());
    expect(order.type).toBe('service');
    await t.pay(t.chidi, order.id);
    expect((await t.chidi.getMySubscription(s.id)).status).toBe('active');
    expect((await t.cycles(s.id)).map((c) => c.cycle)).toEqual([2, 1]);
  });

  it('lapses after grace; the month already paid for carries on', async () => {
    const t = await setup();
    const s = await t.join(t.chidi);
    await t.backend.memberships.devSetNextOutcome(s.id, 'declined');
    await t.toRenewal(s);
    await t.days(GRACE_DAYS);
    const after = await t.chidi.getMySubscription(s.id);
    expect(after.status).toBe('lapsed');
    expect(after.notice).toMatchObject({ title: 'Retainer ended' });
    expect(after.notice!.message).toMatch(/your retainer ended/);
    expect(after.can.rejoin).toBe(true);
    const [only, ...none] = await t.cycles(s.id);
    expect(none).toEqual([]);
    expect(only!.stage).toBe('in_progress');
    expect(await t.held(only!.orderId)).toBe(true);
    const again = await t.join(t.chidi);
    expect(again).toMatchObject({ id: s.id, status: 'active' });
    expect((await t.cycles(s.id)).map((c) => c.cycle)).toEqual([2, 1]);
  });

  it('cancelling stops renewals, not the open month', async () => {
    const t = await setup();
    const s = await t.join(t.chidi);
    expect((await t.chidi.cancelSubscription(s.id)).status).toBe('cancelled_active');
    await t.days(40);
    expect((await t.chidi.getMySubscription(s.id)).status).toBe('ended');
    expect((await t.cycles(s.id)).map((c) => c.stage)).toEqual(['in_progress']);
  });

  it('refunding the latest month ends the retainer', async () => {
    const t = await setup();
    const s = await t.join(t.chidi);
    const [c] = await t.cycles(s.id);
    await t.adaeze.declineServiceOrder(c!.orderId, { reason: 'too_busy' });
    expect((await t.chidi.getMySubscription(s.id)).status).toBe('ended');
    await t.days(40);
    expect((await t.cycles(s.id)).map((x) => x.stage)).toEqual(['refunded']);
    await t.balanced();
  });

  it('is not a membership: no members-only access, not counted as a member', async () => {
    const t = await setup();
    const stores = () => t.backend.memberships.storesWithAccess('usr_chidi');
    const had = await stores();
    const before = (await t.chidi.listStoreTiers('adaezeprints')).subscriberCount;
    const s = await t.join(t.chidi);
    const tiers = await t.chidi.listStoreTiers('adaezeprints');
    expect(tiers.subscriberCount).toBe(before);
    expect(tiers.viewer?.subscription?.id).not.toBe(s.id);
    expect(await stores()).toEqual(had);
  });

  it('nothing renews while retainers are off', async () => {
    const t = await setup();
    const s = await t.join(t.chidi);
    t.flags.delete('retainers');
    await t.days(60);
    await rejects(t.chidi.getMySubscription(s.id), 'NOT_FOUND');
    t.flags.add('retainers');
    expect((await t.cycles(s.id)).length).toBeGreaterThan(1);
  });
});
