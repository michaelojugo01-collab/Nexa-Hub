import { describe, expect, it } from 'vitest';

import { createApiClient } from '@nexa/api-contract';

import { MockAuthServer } from '../auth/server';
import { MockEarningsServer } from '../earnings/server';
import { MOCK_OTP_CODE, productRecords } from '../fixtures';
import { MockLibraryServer } from '../library/server';
import { createMockFetch } from '../mock-fetch';
import { MockOrderServer } from '../orders/server';
import { memoryPersistence } from '../persistence';
import { createSearchBackend } from '../search/backend';

/**
 * F7 fix: a sale reaches the seller's earnings for ANY product, not only the hand-written
 * fixtures (products sellers publish in the app, the generated F10 catalogue). The seller is
 * the owner of the store the order was placed with.
 */
const CHIDI = '+2348055550000';
const AMAKA = '+2348077770000';
const fixtureIds = new Set(productRecords.map((p) => p.id));

function setup() {
  const now = Date.parse('2026-11-29T09:00:00Z');
  const clock = () => now;
  const p = () => memoryPersistence();
  const auth = new MockAuthServer({ persistence: p(), accessTokenTtlSec: 1e9, now: clock });
  const { stores, products, search } = createSearchBackend({
    auth,
    catalogue: { products: 300, stores: 30, now },
    now: clock,
  });
  const library = new MockLibraryServer({ auth, stores, products, persistence: p(), now: clock });
  const orders = new MockOrderServer({
    auth,
    stores,
    products,
    library,
    persistence: p(),
    now: clock,
  });
  const earnings = new MockEarningsServer({ auth, stores, orders, persistence: p(), now: clock });
  const fetch = createMockFetch({
    server: auth,
    stores,
    products,
    library,
    orders,
    earnings,
    search,
  });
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
  async function buy(productId: string, amountKobo: number) {
    const chidi = await as(CHIDI);
    const order = await chidi.createOrder(
      { productId, expectedPrice: { amountKobo, currency: 'NGN' } },
      `key-${productId}-0123456789`,
    );
    const { paymentId } = await chidi.payOrder(order.id, 'card');
    await orders.simulateCheckout(paymentId, 'card_success');
    return order;
  }
  return { stores, products, earnings, as, buy };
}

describe('earnings: a sale is recorded for any product', () => {
  it('a product published in the app (not a fixture) shows in its seller’s earnings', async () => {
    const { products, as, buy } = setup();
    // A new product in Amaka's store (amakaskincare), like one she published in the app.
    await products.devChurn({ add: 1, storeSlug: 'amakaskincare' });
    const created = (await products.listedRecords()).find(
      (r) => r.storeSlug === 'amakaskincare' && !fixtureIds.has(r.id),
    )!;
    expect(created).toBeDefined();
    const order = await buy(created.id, created.price!.amountKobo);
    const amaka = await as(AMAKA);
    const txns = await amaka.listEarningsTransactions({});
    expect(txns.data.some((t) => t.order?.id === order.id && t.type === 'sale')).toBe(true);
  });

  it('a generated catalogue product credits that store’s owner', async () => {
    const { stores, products, earnings, buy } = setup();
    const generated = (await products.listedRecords()).find((r) => r.id.startsWith('prd_g'))!;
    const owner = (await stores.findStoreRecord(generated.storeSlug))!.ownerId;
    const before = (await earnings.rawTotals(owner)).entriesNet;
    await buy(generated.id, generated.price!.amountKobo);
    expect((await earnings.rawTotals(owner)).entriesNet).toBeGreaterThan(before);
  });
});
