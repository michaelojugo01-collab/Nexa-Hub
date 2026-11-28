import { createApiClient, type ApiError, type PaymentStatus } from '@nexa/api-contract';
import {
  createMockFetch,
  isFixtureOrderId,
  memoryPersistence,
  MockAuthServer,
  MockLibraryServer,
  MockOrderServer,
  MockProductServer,
  MockStoreServer,
  MOCK_OTP_CODE,
  platformFeeKobo,
} from '@nexa/mocks';

const BASE = 'https://test.nexahub.ng';
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const KEY = 'key-0001-abcdefgh';
const naira = (kobo: number) => ({ amountKobo: kobo, currency: 'NGN' as const });

function setup(opts: { transferMs?: number; flags?: { checkoutDisabled?: boolean } } = {}) {
  let now = Date.parse('2026-11-28T10:00:00Z');
  const clock = () => now;
  const auth = new MockAuthServer({
    persistence: memoryPersistence(),
    accessTokenTtlSec: 100 * 86_400,
    now: clock,
  });
  const stores = new MockStoreServer({ auth, persistence: memoryPersistence(), now: clock });
  const products = new MockProductServer({
    auth,
    stores,
    persistence: memoryPersistence(),
    now: clock,
  });
  const library = new MockLibraryServer({
    auth,
    stores,
    products,
    persistence: memoryPersistence(),
    now: clock,
  });
  const orders = new MockOrderServer({
    auth,
    stores,
    products,
    library,
    persistence: memoryPersistence(),
    now: clock,
    transferConfirmMs: () => opts.transferMs ?? 120_000,
  });
  const flags = { smsDown: false, rateLimited: false, offline: false, ...opts.flags };
  const fetch = createMockFetch({
    server: auth,
    stores,
    products,
    library,
    orders,
    getFlags: () => flags,
  });
  const anon = createApiClient({ baseUrl: BASE, fetch });
  async function as(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'dev_a' });
    return createApiClient({
      baseUrl: BASE,
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  return { as, orders, library, products, flags, advance: (ms: number) => (now += ms) };
}

const fail = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error('Expected the request to fail');
    },
    (e: ApiError) => e,
  );

/** prd_006: Shea Butter Skincare Guide (₦2,500), a PDF nobody owns yet. */
/** Orders made in the test (the F8 refund fixtures are left out). */
const fresh = <T extends { id: string }>(list: T[]) => list.filter((o) => !isFixtureOrderId(o.id));

const SHEA = { productId: 'prd_006', expectedPrice: naira(250000) };

describe('mock checkout server', () => {
  it('applies the fee rule (5% rounded + ₦10) only on the server, in the snapshot', async () => {
    expect(platformFeeKobo(350000)).toBe(18500);
    expect(platformFeeKobo(10050)).toBe(1503); // 502.5 rounds to 503
    expect(platformFeeKobo(0)).toBe(0);
    const { as } = setup();
    const api = await as(CHIDI);
    const order = await api.createOrder(SHEA, KEY);
    expect(order).toMatchObject({
      status: 'pending',
      price: naira(250000),
      fee: naira(13500),
      sellerNet: naira(236500),
      payment: null,
      entitlementId: null,
    });
  });

  it('returns the same order for the same Idempotency-Key, never a second one', async () => {
    const { as, orders } = setup();
    const api = await as(CHIDI);
    const [a, b] = await Promise.all([api.createOrder(SHEA, KEY), api.createOrder(SHEA, KEY)]);
    // Concurrent Pay with one key: one payment attempt.
    const [p1, p2] = await Promise.all([
      api.payOrder(a.id, 'card', 'pay-key-0002-abcd'),
      api.payOrder(a.id, 'card', 'pay-key-0002-abcd'),
    ]);
    expect(p1.paymentId).toBe(p2.paymentId);
    expect(await orders.paymentsOf(a.id)).toHaveLength(1);
    const c = await api.createOrder(SHEA, KEY);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect((await orders.allOrders()).filter((o) => !isFixtureOrderId(o.id))).toHaveLength(1);
    const conflict = await fail(
      api.createOrder({ productId: 'prd_006', expectedPrice: naira(1) }, KEY),
    );
    expect(conflict.code).toBe('IDEMPOTENCY_CONFLICT');
    expect((await fail(api.createOrder(SHEA, 'short'))).code).toBe('VALIDATION_ERROR');
  });

  it('refuses already owned, own product, unavailable and a changed price', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const owned = await fail(
      chidi.createOrder({ productId: 'prd_002', expectedPrice: naira(150000) }, KEY),
    );
    expect([owned.code, owned.details?.entitlementId]).toEqual(['ALREADY_OWNED', 'ent_c01']);
    const gone = await fail(
      chidi.createOrder({ productId: 'prd_034', expectedPrice: naira(1) }, 'key-0002-abcdefgh'),
    );
    expect([gone.status, gone.code]).toEqual([410, 'PRODUCT_UNAVAILABLE']);
    const changed = await fail(
      chidi.createOrder(
        { productId: 'prd_006', expectedPrice: naira(300000) },
        'key-0003-abcdefgh',
      ),
    );
    expect(changed.code).toBe('PRICE_CHANGED');
    expect(changed.details?.currentPrice).toEqual(naira(250000));

    const adaeze = await as(ADAEZE);
    const own = await fail(
      adaeze.createOrder({ productId: 'prd_001', expectedPrice: naira(450000) }, KEY),
    );
    expect(own.code).toBe('OWN_PRODUCT');
  });

  it('obeys the checkout kill switch', async () => {
    const { as, flags } = setup();
    const api = await as(CHIDI);
    const order = await api.createOrder(SHEA, KEY);
    Object.assign(flags, { checkoutDisabled: true });
    expect((await fail(api.createOrder(SHEA, 'key-0009-abcdefgh'))).status).toBe(503);
    const e = await fail(api.payOrder(order.id, 'card'));
    expect(e.code).toBe('CHECKOUT_DISABLED');
  });

  it('card success: fulfilled once, with one entitlement in the library', async () => {
    const { as, orders } = setup();
    const api = await as(CHIDI);
    const order = await api.createOrder(SHEA, KEY);
    const start = await api.payOrder(order.id, 'card', 'pay-key-0001-abcd');
    expect(start).toMatchObject({ status: 'initiated', method: 'card' });
    expect(start.returnUrl).toBe(`nexahub://checkout/return?order=${order.id}`);
    // A double tap on Pay returns the same attempt.
    expect((await api.payOrder(order.id, 'card', 'pay-key-0001-abcd')).paymentId).toBe(
      start.paymentId,
    );
    expect(await orders.paymentsOf(order.id)).toHaveLength(1);

    expect((await api.getOrder(order.id)).status).toBe('pending');
    await orders.simulateCheckout(start.paymentId, 'card_success');
    const paid = await api.getOrder(order.id);
    expect(paid).toMatchObject({ status: 'fulfilled', payment: { status: 'successful' } });
    expect(paid.receipt).toMatchObject({
      buyerName: 'Chidi Nwosu',
      buyerContact: '+234 805 *** 0000',
      sellerName: 'Amaka Skincare',
    });
    const lib = await api.listLibrary({ limit: 50 });
    expect(lib.data.filter((i) => i.product.id === 'prd_006')).toHaveLength(1);
    expect(lib.data[0]!.id).toBe(paid.entitlementId);
    expect(await orders.fulfilmentCount(order.id)).toBe(1);
    // Paying again is refused.
    expect((await fail(api.payOrder(order.id, 'card'))).code).toBe('ORDER_ALREADY_PAID');
  });

  it('100 duplicate and out-of-order events produce exactly one fulfilment', async () => {
    const { as, orders, library } = setup();
    const api = await as(CHIDI);
    const order = await api.createOrder(SHEA, KEY);
    const { paymentId } = await api.payOrder(order.id, 'card');
    await orders.setProviderStatus(paymentId, 'successful');
    const statuses: PaymentStatus[] = ['pending', 'successful', 'failed', 'cancelled', 'pending'];
    const events = Array.from({ length: 100 }, (_, i) => ({
      id: `evt_${i % 37}`, // many repeats of the same event id
      paymentId,
      status: statuses[(i * 7) % statuses.length]!,
    }));
    await Promise.all(events.map((e) => orders.handleEvent(e)));
    await orders.simulateCheckout(paymentId, 'duplicate_events');
    expect((await api.getOrder(order.id)).status).toBe('fulfilled');
    expect(await orders.fulfilmentCount(order.id)).toBe(1);
    const owned = (await library.entitlementsOf('usr_chidi')).filter(
      (e) => e.productId === 'prd_006',
    );
    expect(owned).toHaveLength(1);
  });

  it('card failed → Pay again on the same order works', async () => {
    const { as, orders } = setup();
    const api = await as(CHIDI);
    const order = await api.createOrder(SHEA, KEY);
    const first = await api.payOrder(order.id, 'card');
    await orders.simulateCheckout(first.paymentId, 'card_insufficient_funds');
    const failed = await api.getOrder(order.id);
    expect(failed).toMatchObject({
      status: 'pending',
      payment: { status: 'failed', failureCode: 'insufficient_funds' },
    });
    expect(failed.payment!.failureMessage).toMatch(/insufficient funds/);
    const second = await api.payOrder(order.id, 'bank_transfer');
    expect(second.reference).not.toBe(first.reference);
    await orders.simulateCheckout(second.paymentId, 'card_success');
    expect((await api.getOrder(order.id)).status).toBe('fulfilled');
  });

  it('bank transfer confirms by the clock, even with nobody asking in between', async () => {
    const { as, orders, advance } = setup({ transferMs: 15_000 });
    const api = await as(CHIDI);
    const order = await api.createOrder(SHEA, KEY);
    const { paymentId } = await api.payOrder(order.id, 'bank_transfer');
    expect((await orders.simulateCheckout(paymentId, 'transfer_confirms')).redirect).toBe(
      'pending',
    );
    expect((await api.getOrder(order.id)).payment!.status).toBe('pending');
    advance(16_000);
    expect((await api.getOrder(order.id)).status).toBe('fulfilled');
  });

  it('a transfer that never confirms expires; then a new attempt is possible', async () => {
    const { as, orders, advance } = setup();
    const api = await as(CHIDI);
    const order = await api.createOrder(SHEA, KEY);
    const { paymentId } = await api.payOrder(order.id, 'ussd');
    await orders.simulateCheckout(paymentId, 'transfer_never_confirms');
    advance(31 * 60_000);
    const expired = await api.getOrder(order.id);
    expect(expired).toMatchObject({ status: 'pending', payment: { status: 'expired' } });
    const list = await api.listOrders({ status: 'failed' });
    expect(fresh(list.data).map((o) => o.id)).toEqual([order.id]);
    const again = await api.payOrder(order.id, 'card');
    expect(again.status).toBe('initiated');
  });

  it('a price change after the order makes Pay again say PRICE_CHANGED', async () => {
    const { as, products } = setup();
    const api = await as(CHIDI);
    const order = await api.createOrder(SHEA, KEY);
    (await products.record('prd_006'))!.price = naira(300000);
    const e = await fail(api.payOrder(order.id, 'card'));
    expect(e.code).toBe('PRICE_CHANGED');
    expect(e.details?.currentPrice).toEqual(naira(300000));
  });

  it('lists only orders with a payment attempt, filtered by status', async () => {
    const { as, orders } = setup();
    const api = await as(CHIDI);
    await api.createOrder(SHEA, KEY); // never paid: not listed
    const o2 = await api.createOrder(
      {
        productId: 'prd_018',
        expectedPrice: naira(
          (await api.listProducts({ limit: 50 })).data.find((p) => p.id === 'prd_018')!.price
            .amountKobo,
        ),
      },
      'key-0002-abcdefgh',
    );
    const pay = await api.payOrder(o2.id, 'card');
    await orders.simulateCheckout(pay.paymentId, 'card_success');
    expect(fresh((await api.listOrders({ limit: 50 })).data).map((o) => o.id)).toEqual([o2.id]);
    expect(fresh((await api.listOrders({ status: 'paid', limit: 50 })).data)).toHaveLength(1);
    expect(fresh((await api.listOrders({ status: 'pending' })).data)).toHaveLength(0);
    expect((await api.resendReceiptEmail(o2.id)).sentTo).toBe('c***@example.com');
  });

  it('tells a signed-in viewer if they own the product or it is theirs', async () => {
    const { as } = setup();
    const chidi = await as(CHIDI);
    const owned = await chidi.getPublicProduct(
      'studysmartabuja',
      'jamb-physics-study-guide-topics-and-formulas',
    );
    expect(owned.viewer).toEqual({ owned: true, entitlementId: 'ent_c01', isOwnProduct: false });
    const adaeze = await as(ADAEZE);
    const mine = await adaeze.getPublicProduct(
      'adaezeprints',
      'ankara-print-pattern-pack-40-designs',
    );
    expect(mine.viewer).toMatchObject({ isOwnProduct: true });
  });
});
