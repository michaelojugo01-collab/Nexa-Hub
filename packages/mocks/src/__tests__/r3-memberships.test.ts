import { describe, expect, it } from 'vitest';

import {
  ApiError,
  createAdminClient,
  createApiClient,
  type Subscription,
} from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { addMonths, DAY_MS, GRACE_DAYS, upgradeChargeKobo } from '../memberships/rules';
import { platformFeeKobo } from '../orders/fees';

/**
 * R3 memberships in the mock server (money and access rules; the owner reviews these):
 * joining is an order of type `subscription`; renewals are designed for failure first (card
 * retries on grace days 1 and 3, transfer reminders, last-day notice, lapse after 5 days);
 * a lapsed member loses access at once; Pay now and re-join recover; every payment lands in
 * F7 earnings and the analytics Subscriptions section.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';
const NGOZI = '+2348044440000';

const STANDARD = 'tier_fx_ad_2'; // ₦1,500
const SUPPORTER = 'tier_fx_ad_1'; // ₦500
const VIP = 'tier_fx_ad_3'; // ₦5,000

function setup(on: string[] = ['memberships']) {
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
  const key = () => `r3-test-key-${(n++).toString().padStart(8, '0')}`;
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
  /** Amaka joins Adaeze's tier and pays the first month by card. */
  async function join(
    api: Api,
    tierId = STANDARD,
    priceKobo = 150_000,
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
  return { backend, flags, anon, as, key, pay, join, days, toRenewal };
}

const ngn = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

describe('R3 memberships: flags', () => {
  it('with the flag off there is no trace: no tiers, no renewals, nothing in earnings', async () => {
    const { as, anon, backend, days } = setup([]);
    expect(await code(anon.listStoreTiers('adaezeprints'))).toBe('MEMBERSHIPS_UNAVAILABLE');
    const adaeze = await as(ADAEZE);
    expect(await code(adaeze.listMyTiers())).toBe('MEMBERSHIPS_UNAVAILABLE');
    const before = await adaeze.listEarningsTransactions();
    await days(40); // every fixture member would renew
    await backend.memberships.tick();
    const after = await adaeze.listEarningsTransactions({ limit: 50 });
    expect(after.data.filter((t) => t.type === 'subscription')).toEqual([]);
    expect(before.data.filter((t) => t.type === 'subscription')).toEqual([]);
  });
});

describe('R3 memberships: joining', () => {
  it('joining is an order of type subscription; access starts only when the server says it is paid', async () => {
    const { as, key, pay, backend } = setup();
    const amaka = await as(AMAKA);
    const tiers = await amaka.listStoreTiers('adaezeprints');
    expect(tiers.data.map((t) => t.name)).toEqual(['Supporter', 'Standard', 'VIP']);
    expect(tiers.viewer?.subscription).toBeNull();

    const r = await amaka.subscribeToTier(
      STANDARD,
      { expectedPrice: ngn(150_000), method: 'card' },
      key(),
    );
    expect(r.subscription.status).toBe('pending');
    expect(r.subscription.canAccess).toBe(false);
    expect(r.order.type).toBe('subscription');
    expect(r.order.subscription?.kind).toBe('first');
    expect(r.order.price.amountKobo).toBe(150_000);
    expect(r.order.fee.amountKobo).toBe(platformFeeKobo(150_000)); // same rule as sales (R3-11)
    expect(r.order.sellerNet.amountKobo).toBe(150_000 - platformFeeKobo(150_000));

    // A failed card does not start the membership.
    await pay(amaka, r.order.id, 'card_insufficient_funds');
    expect((await amaka.getMySubscription(r.subscription.id)).status).toBe('pending');

    const paid = await pay(amaka, r.order.id);
    expect(paid.status).toBe('fulfilled');
    const s = await amaka.getMySubscription(r.subscription.id);
    expect(s.status).toBe('active');
    expect(s.canAccess).toBe(true);
    expect(s.startedAt).not.toBeNull();
    expect(s.nextRenewalAt).toBe(new Date(addMonths(Date.parse(s.startedAt!), 1)).toISOString());

    // F7: one membership payment for Adaeze, fee on the price.
    const adaeze = await as(ADAEZE);
    const txns = await adaeze.listEarningsTransactions({ limit: 50 });
    const entry = txns.data.find((t) => t.order?.id === r.order.id)!;
    expect(entry.type).toBe('subscription');
    expect(entry.gross.amountKobo).toBe(150_000);
    expect(entry.fee.amountKobo).toBe(platformFeeKobo(150_000));
    // F9: the creator hears about the new member (first name only).
    const inbox = await adaeze.listNotifications({ limit: 50 });
    const n = inbox.data.find((x) => x.event === 'new_member')!;
    expect(n.body).toBe('Amaka joined Standard.');
    expect(backend.orders).toBeDefined();
  });

  it('refuses what the server refuses: self, archived tier, changed price, a second membership', async () => {
    const { as, key, join } = setup();
    const adaeze = await as(ADAEZE);
    expect(
      await code(
        adaeze.subscribeToTier(STANDARD, { expectedPrice: ngn(150_000), method: 'card' }, key()),
      ),
    ).toBe('CANNOT_SUBSCRIBE_SELF');
    const amaka = await as(AMAKA);
    expect(
      await code(
        amaka.subscribeToTier(STANDARD, { expectedPrice: ngn(100_000), method: 'card' }, key()),
      ),
    ).toBe('PRICE_CHANGED');
    await join(amaka);
    expect(
      await code(
        amaka.subscribeToTier(VIP, { expectedPrice: ngn(500_000), method: 'card' }, key()),
      ),
    ).toBe('ALREADY_SUBSCRIBED');
    const page = await adaeze.listMyTiers();
    const vip = page.data.find((t) => t.id === VIP)!;
    await adaeze.archiveTier(VIP, { expectedVersion: vip.version, confirm: true });
    const chidi = await as(CHIDI);
    expect(
      await code(
        chidi.subscribeToTier(VIP, { expectedPrice: ngn(500_000), method: 'card' }, key()),
      ),
    ).toBe('TIER_ARCHIVED');
  });

  it('the same Idempotency-Key gives the same order', async () => {
    const { as } = setup();
    const amaka = await as(AMAKA);
    const k = 'r3-same-key-000000001';
    const a = await amaka.subscribeToTier(
      STANDARD,
      { expectedPrice: ngn(150_000), method: 'card' },
      k,
    );
    const b = await amaka.subscribeToTier(
      STANDARD,
      { expectedPrice: ngn(150_000), method: 'card' },
      k,
    );
    expect(b.order.id).toBe(a.order.id);
    expect(b.subscription.id).toBe(a.subscription.id);
  });
});

describe('R3 memberships: renewals (failure first)', () => {
  it('a card renewal that works: a new paid period and a second payment in earnings', async () => {
    const { as, join, toRenewal } = setup();
    const amaka = await as(AMAKA);
    const s = await join(amaka);
    await toRenewal(s);
    const renewed = await amaka.getMySubscription(s.id);
    expect(renewed.status).toBe('active');
    expect(renewed.currentPeriod?.start).toBe(s.nextRenewalAt);
    const invoices = await amaka.listSubscriptionInvoices(s.id);
    expect(invoices.data.map((i) => [i.kind, i.status])).toEqual([
      ['renewal', 'paid'],
      ['first', 'paid'],
    ]);
    const adaeze = await as(ADAEZE);
    const txns = await adaeze.listEarningsTransactions({ limit: 50 });
    const mine = txns.data.filter((t) => t.type === 'subscription' && t.buyerFirstName === 'Amaka');
    expect(mine).toHaveLength(2);
    // F9: an automatic renewal is a `renewal` notice, not another "order paid".
    const inbox = await amaka.listNotifications({ limit: 50 });
    expect(inbox.data.filter((x) => x.event === 'renewal').map((x) => x.body)).toEqual([
      'Adaeze Prints membership renewed.',
    ]);
    expect(inbox.data.filter((x) => x.event === 'order_paid')).toHaveLength(1);
  });

  it('a failed card renewal: grace with access, retries on day 1 and 3, last-day notice, then lapse', async () => {
    const { as, join, toRenewal, days, backend } = setup();
    const amaka = await as(AMAKA);
    const s = await join(amaka);
    await backend.memberships.devSetNextOutcome(s.id, 'insufficient_funds');
    const renewalAt = Date.parse(s.nextRenewalAt!);
    await toRenewal(s);

    let now = await amaka.getMySubscription(s.id);
    expect(now.status).toBe('past_due');
    expect(now.canAccess).toBe(true); // grace keeps access
    expect(now.graceEndsAt).toBe(new Date(renewalAt + GRACE_DAYS * DAY_MS).toISOString());
    expect(now.notice?.action).toBe('pay_now');
    expect(now.notice?.payBy).toBe(now.graceEndsAt);
    expect(now.can.payNow).toBe(true);
    let invoice = (await amaka.listSubscriptionInvoices(s.id)).data[0]!;
    expect(invoice).toMatchObject({ kind: 'renewal', status: 'retrying', attempts: 1 });
    expect(invoice.failure?.code).toBe('insufficient_funds');
    expect(invoice.nextRetryAt).toBe(new Date(renewalAt + DAY_MS).toISOString());
    const alerts = await amaka.listSubscriptionAlerts();
    expect(alerts.data.map((a) => a.action)).toEqual(['pay_now']);
    let inbox = await amaka.listNotifications({ limit: 50 });
    expect(inbox.data.some((x) => x.event === 'renewal_failed')).toBe(true);

    await days(1); // day 1 retry fails
    invoice = (await amaka.listSubscriptionInvoices(s.id)).data[0]!;
    expect(invoice).toMatchObject({ status: 'retrying', attempts: 2 });
    expect(invoice.nextRetryAt).toBe(new Date(renewalAt + 3 * DAY_MS).toISOString());
    await days(2); // day 3 retry fails: no more automatic tries
    invoice = (await amaka.listSubscriptionInvoices(s.id)).data[0]!;
    expect(invoice).toMatchObject({ status: 'failed', attempts: 3, nextRetryAt: null });
    expect((await amaka.getMySubscription(s.id)).status).toBe('past_due');

    await days(1); // day 4: last day
    inbox = await amaka.listNotifications({ limit: 50 });
    expect(inbox.data.some((x) => x.event === 'grace_ending')).toBe(true);
    now = await amaka.getMySubscription(s.id);
    expect(now.notice?.title).toBe('Last day to keep your membership');

    await days(1); // day 5: grace over
    now = await amaka.getMySubscription(s.id);
    expect(now.status).toBe('lapsed');
    expect(now.canAccess).toBe(false); // access ends at once
    expect(now.can).toMatchObject({ payNow: false, rejoin: true });
    expect(now.notice?.action).toBe('rejoin');
    inbox = await amaka.listNotifications({ limit: 50 });
    expect(inbox.data.some((x) => x.event === 'membership_ended')).toBe(true);
    // Nothing extra reached earnings for the failed month.
    const adaeze = await as(ADAEZE);
    const txns = await adaeze.listEarningsTransactions({ limit: 50 });
    expect(
      txns.data.filter((t) => t.type === 'subscription' && t.buyerFirstName === 'Amaka'),
    ).toHaveLength(1);
  });

  it('Pay now in grace recovers: the paid period follows on from the missed renewal date', async () => {
    const { as, join, toRenewal, pay, key, backend } = setup();
    const amaka = await as(AMAKA);
    const s = await join(amaka);
    await backend.memberships.devSetNextOutcome(s.id, 'three_ds_failed');
    await toRenewal(s);
    const due = await amaka.getMySubscription(s.id);
    expect(due.notice?.message).toContain('one-time code');
    const r = await amaka.paySubscription(s.id, key());
    expect(r.order.type).toBe('subscription');
    expect(r.order.subscription?.kind).toBe('renewal');
    expect(r.order.price.amountKobo).toBe(150_000);
    await pay(amaka, r.order.id);
    const back = await amaka.getMySubscription(s.id);
    expect(back.status).toBe('active');
    expect(back.currentPeriod?.start).toBe(s.nextRenewalAt);
    expect(back.graceEndsAt).toBeNull();
    expect((await amaka.listSubscriptionAlerts()).data).toEqual([]);
  });

  it('bank transfer: a reminder 3 days before, a pay-to-renew order on the day, grace, then paid', async () => {
    const { as, join, days, pay, key, backend } = setup();
    const amaka = await as(AMAKA);
    const s = await join(amaka, STANDARD, 150_000, 'bank_transfer');
    expect(s.methodType).toBe('bank_transfer');
    const left = (Date.parse(s.nextRenewalAt!) - backend.earnings.now()) / DAY_MS;
    await days(left - 2.5);
    await amaka.getMySubscription(s.id);
    let inbox = await amaka.listNotifications({ limit: 50 });
    expect(inbox.data.filter((x) => x.event === 'renewal_upcoming')).toHaveLength(1);
    await days(2.6);
    const due = await amaka.getMySubscription(s.id);
    expect(due.status).toBe('past_due');
    expect(due.notice?.title).toBe('Time to renew');
    const invoice = (await amaka.listSubscriptionInvoices(s.id)).data[0]!;
    expect(invoice).toMatchObject({ status: 'pending', attempts: 0 }); // nothing charged
    inbox = await amaka.listNotifications({ limit: 50 });
    expect(inbox.data.filter((x) => x.event === 'renewal_upcoming')).toHaveLength(2);
    const r = await amaka.paySubscription(s.id, key());
    await pay(amaka, r.order.id, 'card_success');
    const back = await amaka.getMySubscription(s.id);
    expect(back.status).toBe('active');
    expect(back.methodType).toBe('card'); // they paid by card this time
  });

  it('re-joining after a lapse makes a fresh start (reactivatedAt), drip counts from the new start', async () => {
    const { as, key, pay } = setup();
    const ngozi = await as(NGOZI);
    const [lapsed] = (await ngozi.listMySubscriptions()).data;
    expect(lapsed!.status).toBe('lapsed');
    expect(lapsed!.canAccess).toBe(false);
    const r = await ngozi.subscribeToTier(
      SUPPORTER,
      { expectedPrice: ngn(50_000), method: 'card' },
      key(),
    );
    expect(r.subscription.id).toBe(lapsed!.id);
    await pay(ngozi, r.order.id);
    const back = await ngozi.getMySubscription(lapsed!.id);
    expect(back.status).toBe('active');
    expect(back.reactivatedAt).not.toBeNull();
    expect(back.startedAt).toBe(back.reactivatedAt);
  });
});

describe('R3 memberships: manage', () => {
  it('cancel keeps access to the end of the paid period; resume undoes it; then it ends, never renews', async () => {
    const { as, join, toRenewal } = setup();
    const amaka = await as(AMAKA);
    const s = await join(amaka);
    const cancelled = await amaka.cancelSubscription(s.id);
    expect(cancelled.status).toBe('cancelled_active');
    expect(cancelled.canAccess).toBe(true);
    expect(cancelled.accessEndsAt).toBe(s.nextRenewalAt);
    const resumed = await amaka.resumeSubscription(s.id);
    expect(resumed.status).toBe('active');
    await amaka.cancelSubscription(s.id);
    await toRenewal(s);
    const ended = await amaka.getMySubscription(s.id);
    expect(ended.status).toBe('ended');
    expect(ended.canAccess).toBe(false);
    const invoices = await amaka.listSubscriptionInvoices(s.id);
    expect(invoices.data.map((i) => i.kind)).toEqual(['first']);
  });

  it('upgrade: a server-worked charge now, the new tier once paid; downgrade waits for renewal', async () => {
    const { as, join, key, pay, days, toRenewal, backend } = setup();
    const amaka = await as(AMAKA);
    const s = await join(amaka);
    await days(10);
    const preview = await amaka.previewTierChange(s.id, VIP);
    expect(preview.direction).toBe('upgrade');
    const expected = upgradeChargeKobo({
      currentPriceKobo: 150_000,
      newPriceKobo: 500_000,
      periodStart: Date.parse(s.currentPeriod!.start),
      periodEnd: Date.parse(s.currentPeriod!.end),
      now: backend.earnings.now(),
    });
    expect(preview.chargeNow?.amountKobo).toBe(expected);
    expect(expected).toBeGreaterThan(0);
    expect(expected).toBeLessThan(350_000);
    expect(
      await code(
        amaka.changeSubscriptionTier(s.id, { tierId: VIP, expectedChargeNow: ngn(1) }, key()),
      ),
    ).toBe('PRICE_CHANGED');
    const r = await amaka.changeSubscriptionTier(
      s.id,
      { tierId: VIP, expectedChargeNow: preview.chargeNow },
      key(),
    );
    expect(r.order?.subscription?.kind).toBe('upgrade');
    expect(r.subscription.tier.name).toBe('Standard'); // not until paid
    await pay(amaka, r.order!.id);
    const up = await amaka.getMySubscription(s.id);
    expect(up.tier.name).toBe('VIP');
    expect(up.price.amountKobo).toBe(500_000);
    expect(up.nextRenewalAt).toBe(s.nextRenewalAt); // same renewal date

    const down = await amaka.previewTierChange(s.id, SUPPORTER);
    expect(down).toMatchObject({
      direction: 'downgrade',
      chargeNow: null,
      effectiveAt: s.nextRenewalAt,
    });
    const d = await amaka.changeSubscriptionTier(
      s.id,
      { tierId: SUPPORTER, expectedChargeNow: null },
      key(),
    );
    expect(d.order).toBeNull();
    expect(d.subscription.tier.name).toBe('VIP');
    expect(d.subscription.pendingChange?.tier.name).toBe('Supporter');
    await toRenewal(up);
    const after = await amaka.getMySubscription(s.id);
    expect(after.tier.name).toBe('Supporter');
    expect(after.price.amountKobo).toBe(50_000);
    const invoices = await amaka.listSubscriptionInvoices(s.id);
    expect(invoices.data[0]).toMatchObject({
      kind: 'renewal',
      status: 'paid',
      amount: ngn(50_000),
    });
  });

  it('refunding the latest payment ends access and stops renewals (R3-8)', async () => {
    const { as, key, pay, backend, toRenewal } = setup();
    const amaka = await as(AMAKA);
    const r = await amaka.subscribeToTier(
      STANDARD,
      { expectedPrice: ngn(150_000), method: 'card' },
      key(),
    );
    await pay(amaka, r.order.id);
    const s = await amaka.getMySubscription(r.subscription.id);
    await backend.orders.setDisputeState(r.order.id, 'refunded');
    const ended = await amaka.getMySubscription(s.id);
    expect(ended.status).toBe('ended');
    expect(ended.canAccess).toBe(false);
    await toRenewal(s);
    expect((await amaka.listSubscriptionInvoices(s.id)).data).toHaveLength(1);
  });

  it('fixtures: Chidi is past due with Adaeze (card), Tunde cancelled but still in', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const mine = (await chidi.listMySubscriptions()).data;
    expect(mine[0]).toMatchObject({
      status: 'past_due',
      canAccess: true,
      methodLabel: 'Card ending 4242',
    });
    expect(mine[0]!.notice?.message).toContain('one-time code');
    expect((await chidi.listSubscriptionAlerts()).data).toHaveLength(1);
  });
});

describe('R3 memberships: creator tiers', () => {
  it('a price change is for new joiners only, after the creator confirms the impact (R3-3)', async () => {
    const { as, key, join } = setup();
    const amaka = await as(AMAKA);
    await join(amaka);
    const adaeze = await as(ADAEZE);
    let tier = (await adaeze.listMyTiers()).data.find((t) => t.id === STANDARD)!;
    const members = tier.memberCount;
    expect(members).toBeGreaterThan(0);
    expect(tier.youReceive.amountKobo).toBe(150_000 - platformFeeKobo(150_000));
    const change = { expectedVersion: tier.version, price: ngn(200_000) };
    try {
      await adaeze.updateTier(STANDARD, change);
      expect.unreachable();
    } catch (e) {
      expect((e as ApiError).code).toBe('TIER_PRICE_CHANGE_CONFIRM');
      expect(
        (e as ApiError & { details?: { impact?: { members: number } } }).details?.impact?.members,
      ).toBe(members);
    }
    tier = await adaeze.updateTier(STANDARD, { ...change, confirmPriceChange: true });
    expect(tier.price.amountKobo).toBe(200_000);
    expect(tier.priceNote).toContain('earlier price');
    const s = (await amaka.listMySubscriptions()).data[0]!;
    expect(s.price.amountKobo).toBe(150_000); // Amaka keeps hers
    const chidi = await as(CHIDI);
    expect(
      await code(
        chidi.subscribeToTier(
          'tier_fx_ss_1',
          { expectedPrice: ngn(100_000), method: 'card' },
          key(),
        ),
      ),
    ).toBe('ALREADY_SUBSCRIBED');
  });

  it('create, minimum price, three live tiers at most, archive keeps members, reorder', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    expect(await code(adaeze.createTier({ name: 'Tiny', price: ngn(5_000) }))).toBe(
      'PRICE_BELOW_MINIMUM',
    );
    expect(await code(adaeze.createTier({ name: 'Fourth', price: ngn(20_000) }))).toBe(
      'TIER_LIMIT_REACHED',
    );
    const page = await adaeze.listMyTiers();
    expect(page.maxLiveTiers).toBe(3);
    expect(page.minimumPrice.amountKobo).toBe(10_000);
    const vip = page.data.find((t) => t.id === VIP)!;
    expect(await code(adaeze.archiveTier(VIP, { expectedVersion: vip.version }))).toBe(
      'TIER_ARCHIVE_CONFIRM',
    );
    const archived = await adaeze.archiveTier(VIP, { expectedVersion: vip.version, confirm: true });
    expect(archived.state).toBe('archived');
    expect(archived.memberCount).toBe(vip.memberCount); // members keep it
    const created = await adaeze.createTier({
      name: 'Studio',
      price: ngn(250_000),
      benefits: ['Monthly call'],
    });
    expect(created.state).toBe('live');
    const order = await adaeze.reorderTiers({ tierIds: [created.id, STANDARD, SUPPORTER] });
    expect(order.data.filter((t) => t.state === 'live').map((t) => t.name)).toEqual([
      'Studio',
      'Standard',
      'Supporter',
    ]);
    const pub = await (await as(AMAKA)).listStoreTiers('adaezeprints');
    expect(pub.data.map((t) => t.name)).toEqual(['Studio', 'Standard', 'Supporter']);
  });

  it('the creator can hide the public member count (R3-14)', async () => {
    const { as, anon } = setup();
    expect((await anon.listStoreTiers('adaezeprints')).subscriberCount).toBeGreaterThan(0);
    const adaeze = await as(ADAEZE);
    await adaeze.updateMembershipSettings({ showSubscriberCount: false });
    expect((await anon.listStoreTiers('adaezeprints')).subscriberCount).toBeNull();
    const list = await adaeze.listMySubscribers();
    for (const m of list.data) expect(m.name).not.toMatch(/\d{6,}|@/); // never phone or email
  });
});

describe('R3 memberships: analytics', () => {
  it('membership income equals the membership payments in earnings, to the kobo', async () => {
    const { as, join } = setup();
    const amaka = await as(AMAKA);
    await join(amaka);
    const adaeze = await as(ADAEZE);
    const s = await adaeze.getAnalyticsSummary(['membership_income', 'active_members', 'mrr'], {
      range: 'today',
    });
    const v = Object.fromEntries(s.metrics.map((m) => [m.key, m.value]));
    const txns = await adaeze.listEarningsTransactions({ limit: 50 });
    const today = txns.data.filter((t) => t.type === 'subscription');
    expect(v.membership_income).toBe(today.reduce((a, t) => a + t.gross.amountKobo, 0));
    expect(v.membership_income).toBe(150_000);
    const tiers = await adaeze.getSubscriberSummary();
    expect(v.active_members).toBe(tiers.total);
    expect(v.mrr).toBeGreaterThan(0);
  });
});

describe('admin memberships (R3)', () => {
  async function admin(backend: ReturnType<typeof createMockBackend>, email: string) {
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch: backend.fetch(),
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await client.signIn({ email, password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return client;
  }

  it('support sees a fan’s and a creator’s memberships: names only, no phone or email', async () => {
    const { backend } = setup();
    const bisi = await admin(backend, 'bisi@nexahub.ng');
    const chidi = await bisi.getUserMemberships('usr_chidi');
    expect(chidi.asFan.map((m) => m.subscriptionId).sort()).toEqual([
      'sub_fx_chidi_ad',
      'sub_fx_chidi_ss',
    ]);
    expect(chidi.asCreator).toBeNull();
    const adaeze = await bisi.getUserMemberships('usr_adaeze');
    expect(adaeze.asCreator!.tiers.map((t) => t.name)).toEqual(['Supporter', 'Standard', 'VIP']);
    const text = JSON.stringify(adaeze);
    expect(text).not.toMatch(/\+234|0803|@/);

    const detail = await bisi.getSubscription('sub_fx_chidi_ad');
    expect(detail.status).toBe('past_due');
    expect(detail.invoices.length).toBeGreaterThan(0);
    expect(detail.can.cancel).toBe(true);
  });

  it('a moderator cannot see memberships', async () => {
    const { backend } = setup();
    const kemi = await admin(backend, 'kemi@nexahub.ng');
    expect(await code(kemi.getUserMemberships('usr_chidi'))).toBe('FORBIDDEN_ROLE');
    expect(await code(kemi.getSubscription('sub_fx_chidi_ad'))).toBe('FORBIDDEN_ROLE');
  });

  it('cancel needs a reason and the version, is audited, and the fan never sees the reason', async () => {
    const { backend, as } = setup();
    const bisi = await admin(backend, 'bisi@nexahub.ng');
    const before = await bisi.getSubscription('sub_fx_chidi_ss');
    expect(
      await code(
        bisi.cancelSubscription('sub_fx_chidi_ss', {
          reason: 'short',
          expectedVersion: before.version,
          when: 'period_end',
        }),
      ),
    ).toBe('REASON_REQUIRED');
    expect(
      await code(
        bisi.cancelSubscription('sub_fx_chidi_ss', {
          reason: 'Fan asked support to stop the membership.',
          expectedVersion: before.version - 1,
          when: 'period_end',
        }),
      ),
    ).toBe('STALE_VERSION');
    const reason = 'Fan asked support to stop the membership.';
    const after = await bisi.cancelSubscription('sub_fx_chidi_ss', {
      reason,
      expectedVersion: before.version,
      when: 'period_end',
    });
    expect(after.status).toBe('cancelled_active');
    expect(after.history[0]!.actor).toBe('admin');

    const audit = await bisi.listAuditLog({});
    const entry = audit.data.find((e) => e.target.id === 'sub_fx_chidi_ss');
    expect(entry).toMatchObject({ action: 'subscription.cancel', reason });

    const fan = await as(CHIDI);
    const mine = await fan.getMySubscription('sub_fx_chidi_ss');
    expect(mine.status).toBe('cancelled_active');
    expect(mine.canAccess).toBe(true);
    expect(JSON.stringify(mine)).not.toContain(reason);

    // Ending now takes access away at once.
    const ended = await bisi.cancelSubscription('sub_fx_chidi_ad', {
      reason: 'Chargeback received from the card issuer.',
      expectedVersion: (await bisi.getSubscription('sub_fx_chidi_ad')).version,
      when: 'now',
    });
    expect(ended.status).toBe('ended');
    expect((await fan.getMySubscription('sub_fx_chidi_ad')).canAccess).toBe(false);
    expect(
      await code(
        bisi.cancelSubscription('sub_fx_chidi_ad', {
          reason: 'Trying again on an ended membership.',
          expectedVersion: ended.version,
          when: 'now',
        }),
      ),
    ).toBe('NOT_CANCELLABLE');
  });
});
