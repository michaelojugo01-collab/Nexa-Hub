import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient, STOCK_RESERVATION_MS } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { platformFeeKobo } from '../orders/fees';
import { seedPhysicalOrders, SAMPLE_PHYSICAL_ORDER_IDS } from '../physical/seed';

/**
 * R5 Part A physical orders in the mock server (money and stock rules; the owner reviews
 * these): one seller per cart; checkout holds stock for 15 minutes and a hold that ends
 * releases it; payment goes through F6; the seller accepts within 24 hours or the buyer is
 * refunded in full and the stock comes back; money is released in F7 ONLY at confirmed (the
 * buyer, the pickup code, or auto-confirm); every amount comes from the server.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';

const TOTE = 'prd_p01'; // ₦8,500, stock 12
const DRESS = 'prd_p02'; // variants
const FABRIC = 'prd_p03'; // stock 2

function setup(on: string[] = ['physicalProducts', 'physicalOrders']) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f) });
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
  type Api = Awaited<ReturnType<typeof as>>;
  let n = 0;
  const key = () => `r5-test-key-${(n++).toString().padStart(8, '0')}`;
  const hours = (h: number) => backend.earnings.advanceDays(h / 24);

  async function address(api: Api, state = 'lagos', lga = 'Eti-Osa') {
    return api.createAddress({
      name: 'Chidi Okafor',
      phone: '0805 555 0000',
      street: '14 Adeola Odeku Street',
      state,
      lga,
    });
  }

  /** Cart → quote → checkout for one line; returns the pending order. */
  async function order(
    api: Api,
    opts: {
      productId?: string;
      variantId?: string | null;
      quantity?: number;
      method?: 'pickup' | 'seller_delivery';
    } = {},
  ) {
    const method = opts.method ?? 'seller_delivery';
    await api.clearCart();
    await api.addCartItem({
      productId: opts.productId ?? TOTE,
      variantId: opts.variantId ?? null,
      quantity: opts.quantity ?? 1,
    });
    const addr = method === 'pickup' ? null : await address(api);
    const quotes = await api.quoteDelivery({ addressId: addr?.id ?? null });
    const q = quotes.data.find((x) => x.method === method && x.available)!;
    return api.createPhysicalOrder(
      { cartVersion: quotes.cartVersion, quoteId: q.id, addressId: addr?.id ?? null },
      key(),
    );
  }

  async function pay(api: Api, orderId: string) {
    const { paymentId } = await api.payOrder(orderId, 'card');
    await backend.orders.simulateCheckout(paymentId, 'card_success');
    return api.getOrder(orderId);
  }

  async function stock(seller: Api, productId: string) {
    const page = await seller.listInventory();
    return page.data.find((i) => i.productId === productId && i.variantId === null)!;
  }

  async function saleEntry(seller: Api, orderId: string) {
    const page = await seller.listEarningsTransactions({ limit: 50 });
    return page.data.filter((t) => t.order?.id === orderId);
  }

  return { backend, flags, as, key, hours, address, order, pay, stock, saleEntry };
}

async function rejects(p: Promise<unknown>, code: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ApiError);
  expect((e as ApiError).code).toBe(code);
  return e as ApiError;
}

describe('R5 physical orders: cart', () => {
  it('is off unless physicalOrders is on', async () => {
    const t = setup(['physicalProducts']);
    const chidi = await t.as(CHIDI);
    await rejects(chidi.getCart(), 'PHYSICAL_ORDERS_UNAVAILABLE');
  });

  it('holds one seller at a time and asks before switching', async () => {
    const t = setup();
    const amaka = await t.as(AMAKA);
    const chidi = await t.as(CHIDI);
    // Amaka lists something so there is a second seller.
    const store = await amaka.getMyStore().catch(() => null);
    expect(store).not.toBeNull();
    const cart = await chidi.addCartItem({ productId: TOTE, quantity: 2 });
    expect(cart.store?.slug).toBe('adaezeprints');
    expect(cart.itemCount).toBe(2);
    expect(cart.subtotal?.amountKobo).toBe(2 * 850_000);
    // The same item again adds to the line; never past the stock or 10.
    await rejects(chidi.addCartItem({ productId: TOTE, quantity: 9 }), 'OUT_OF_STOCK');
    // Variants must be chosen.
    await rejects(chidi.addCartItem({ productId: DRESS, quantity: 1 }), 'VARIANT_REQUIRED');
    const withDress = await chidi.addCartItem({
      productId: DRESS,
      variantId: 'var_p02_m_rust',
      quantity: 1,
    });
    expect(withDress.lines).toHaveLength(2);
    expect(withDress.lines[1]!.variantLabel).toBe('M · Rust');
  });

  it('refuses a different seller until the buyer says replace', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    await chidi.addCartItem({ productId: TOTE, quantity: 1 });
    // A second seller: move the fabric listing to Tunde's store for this test.
    const adaeze = await t.as(ADAEZE);
    await rejects(adaeze.addCartItem({ productId: TOTE, quantity: 1 }), 'OWN_PRODUCT');
    const fabric = (await t.backend.products.record(FABRIC))!;
    fabric.storeSlug = 'studysmartabuja';
    const e = await rejects(
      chidi.addCartItem({ productId: FABRIC, quantity: 1 }),
      'CART_DIFFERENT_SELLER',
    );
    expect((e.details as { storeName?: string } | undefined)?.storeName).toBeTruthy();
    const replaced = await chidi.addCartItem({
      productId: FABRIC,
      quantity: 1,
      replace: true,
    });
    expect(replaced.store?.slug).toBe('studysmartabuja');
    expect(replaced.lines).toHaveLength(1);
  });

  it('lowers a quantity the stock can no longer cover, with the server’s words', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    await chidi.addCartItem({ productId: FABRIC, quantity: 2 });
    const row = await t.stock(adaeze, FABRIC);
    await adaeze.adjustStock(
      row.id,
      { mode: 'delta', quantity: -1, reason: 'sold_elsewhere', expectedStock: 2 },
      t.key(),
    );
    const cart = await chidi.getCart();
    expect(cart.lines[0]!.quantity).toBe(1);
    expect(cart.lines[0]!.warning).toMatch(/Only 1 left/);
  });
});

describe('R5 physical orders: addresses and quotes', () => {
  it('checks the address and gives the server’s summary', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    await rejects(
      chidi.createAddress({ name: 'C', phone: '123', street: 'x', state: 'nowhere', lga: '' }),
      'VALIDATION_ERROR',
    );
    const a = await t.address(chidi);
    expect(a.phone).toBe('+2348055550000');
    expect(a.isDefault).toBe(true);
    expect(a.summary).toBe('14 Adeola Odeku Street, Eti-Osa, Lagos');
  });

  it('quotes pickup and delivery from the server, and says when an area isn’t served', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    await chidi.addCartItem({ productId: TOTE, quantity: 1 });
    const pickupOnly = await chidi.quoteDelivery({});
    expect(pickupOnly.data.map((q) => q.method)).toEqual(['pickup']);
    expect(pickupOnly.data[0]!.fee).toBeNull();

    const lagos = await t.address(chidi);
    const quotes = await chidi.quoteDelivery({ addressId: lagos.id });
    const delivery = quotes.data.filter((q) => q.method === 'seller_delivery');
    // Lagos: local ₦2,500 and nationwide ₦5,000 both serve; cheapest first.
    expect(delivery.map((q) => q.fee?.amountKobo)).toEqual([250_000, 500_000]);
    expect(delivery.every((q) => q.available && q.expiresAt)).toBe(true);

    const rivers = await t.address(chidi, 'rivers', 'Port Harcourt');
    const far = await chidi.quoteDelivery({ addressId: rivers.id });
    const local = far.data.find(
      (q) => q.method === 'seller_delivery' && q.label.includes('Lagos'),
    )!;
    expect(local.available).toBe(false);
    expect(local.unavailableCode).toBe('ADDRESS_NOT_SERVICEABLE');
    expect(local.unavailableReason).toMatch(/Rivers/);
  });

  it('refuses an expired quote and sends fresh ones', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    await chidi.addCartItem({ productId: TOTE, quantity: 1 });
    const a = await t.address(chidi);
    const quotes = await chidi.quoteDelivery({ addressId: a.id });
    await t.hours(0.5);
    const e = await rejects(
      chidi.createPhysicalOrder(
        { cartVersion: quotes.cartVersion, quoteId: quotes.data[0]!.id, addressId: a.id },
        t.key(),
      ),
      'QUOTE_EXPIRED',
    );
    expect((e.details as { quotes?: unknown[] }).quotes?.length).toBeGreaterThan(0);
  });
});

describe('R5 physical orders: checkout, holds and payment', () => {
  it('prices the order on the server: items + delivery, fee on the items only', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const o = await t.order(chidi, { quantity: 2 });
    expect(o.type).toBe('physical');
    expect(o.status).toBe('pending');
    expect(o.physical?.subtotal.amountKobo).toBe(1_700_000);
    expect(o.physical?.deliveryFee?.amountKobo).toBe(250_000);
    expect(o.physical?.total.amountKobo).toBe(1_950_000);
    expect(o.price.amountKobo).toBe(1_950_000);
    expect(o.fee.amountKobo).toBe(platformFeeKobo(1_700_000));
    expect(o.physical?.stage).toBe('awaiting_payment');
    expect(o.physical?.reservation?.released).toBe(false);
    expect(o.physical?.can.pay).toBe(true);
  });

  it('gives the same order for the same key', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    await chidi.addCartItem({ productId: TOTE, quantity: 1 });
    const quotes = await chidi.quoteDelivery({});
    const body = { cartVersion: quotes.cartVersion, quoteId: quotes.data[0]!.id, addressId: null };
    const k = t.key();
    const [a, b] = await Promise.all([
      chidi.createPhysicalOrder(body, k),
      chidi.createPhysicalOrder(body, k),
    ]);
    expect(a.id).toBe(b.id);
  });

  it('holds the stock for 15 minutes, then releases it and refuses payment', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.order(chidi, { productId: FABRIC, quantity: 2, method: 'pickup' });
    expect((await t.stock(adaeze, FABRIC)).reserved).toBe(2);
    // Someone else can't have the held units.
    const amaka = await t.as(AMAKA);
    await rejects(amaka.addCartItem({ productId: FABRIC, quantity: 1 }), 'OUT_OF_STOCK');

    await t.hours(STOCK_RESERVATION_MS / 3_600_000 + 0.01);
    expect((await t.stock(adaeze, FABRIC)).reserved).toBe(0);
    const after = await chidi.getOrder(o.id);
    expect(after.status).toBe('pending');
    expect(after.physical?.reservation?.released).toBe(true);
    expect(after.physical?.stage).toBe('cancelled');
    expect(after.physical?.can.pay).toBe(false);
    expect(after.timeline.map((e) => e.type)).toContain('reservation_expired');
    await rejects(chidi.payOrder(o.id, 'card'), 'RESERVATION_EXPIRED');
  });

  it('takes the stock on payment, empties the cart and holds the money', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const before = (await t.stock(adaeze, TOTE)).stock;
    const o = await t.order(chidi, { quantity: 2 });
    const paid = await t.pay(chidi, o.id);
    expect(paid.status).toBe('paid');
    expect(paid.physical?.stage).toBe('to_accept');
    expect(paid.physical?.release.state).toBe('held');
    expect(paid.physical?.fulfilment.acceptBy).toBeTruthy();
    const row = await t.stock(adaeze, TOTE);
    expect(row.stock).toBe(before - 2);
    expect(row.reserved).toBe(0);
    expect((await chidi.getCart()).lines).toHaveLength(0);

    // F7: a pending sale with no date, held until confirmed.
    const [sale] = await t.saleEntry(adaeze, o.id);
    expect(sale!.status).toBe('pending');
    expect(sale!.availableAt).toBeNull();
    expect(sale!.releaseLabel).toMatch(/buyer confirms/);
    expect(sale!.net.amountKobo).toBe(1_950_000 - platformFeeKobo(1_700_000));

    // The seller hears about it (F9).
    const inbox = await adaeze.listNotifications();
    expect(inbox.data.some((n) => n.event === 'physical_order_new')).toBe(true);
  });
});

describe('R5 physical orders: the seller', () => {
  it('sees the area before accepting and the full address after', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.order(chidi);
    await t.pay(chidi, o.id);
    const page = await adaeze.listPhysicalSales({ tab: 'to_accept' });
    expect(page.counts.to_accept).toBe(1);
    const sale = page.data[0]!;
    expect(sale.buyerFirstName).toBe('Chidi');
    expect(sale.buyerArea).toBe('Eti-Osa, Lagos');
    expect(sale.address).toBeNull();
    expect(sale.buyerPhone).toBeNull();
    expect(sale.can).toMatchObject({ accept: true, decline: true, pack: false, dispatch: [] });

    const accepted = await adaeze.acceptPhysicalSale(o.id);
    expect(accepted.stage).toBe('to_pack');
    expect(accepted.address?.street).toBe('14 Adeola Odeku Street');
    expect(accepted.buyerPhone).toBe('+2348055550000');
    // Other sellers can't see it.
    const amaka = await t.as(AMAKA);
    await rejects(amaka.getPhysicalSale(o.id), 'NOT_FOUND');
  });

  it('accept → pack → send → delivered, and money only at confirmed', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.order(chidi);
    await t.pay(chidi, o.id);
    await adaeze.acceptPhysicalSale(o.id);
    await rejects(
      adaeze.dispatchPhysicalSale(o.id, {
        method: 'self',
        rider: { name: 'Musa', phone: '0802 555 1234' },
      }),
      'ORDER_NOT_ACCEPTABLE',
    );
    const packed = await adaeze.packPhysicalSale(o.id);
    expect(packed.can.dispatch).toEqual(['self']);
    await rejects(
      adaeze.dispatchPhysicalSale(o.id, { method: 'self', rider: { name: 'M', phone: '12' } }),
      'VALIDATION_ERROR',
    );
    const sent = await adaeze.dispatchPhysicalSale(o.id, {
      method: 'self',
      rider: { name: 'Musa Bello', phone: '0802 555 1234' },
    });
    expect(sent.stage).toBe('in_transit');
    const update = await adaeze.addTrackingUpdate(o.id, {
      event: 'out_for_delivery',
      note: 'Near Lekki',
    });
    expect(update.fulfilment.events.at(-1)?.label).toBe('Out for delivery');

    // The buyer sees the rider's phone (R5-10) and can't confirm yet.
    const buyerView = await chidi.getOrder(o.id);
    expect(buyerView.physical?.fulfilment.rider).toEqual({
      name: 'Musa Bello',
      phone: '+2348025551234',
    });
    expect(buyerView.physical?.can.confirmReceived).toBe(false);
    await rejects(chidi.confirmReceived(o.id), 'ORDER_NOT_ACCEPTABLE');

    const delivered = await adaeze.markPhysicalSaleDelivered(o.id);
    expect(delivered.stage).toBe('delivered');
    expect(delivered.fulfilment.autoConfirmAt).toBeTruthy();
    expect(delivered.release.label).toMatch(/automatically on/);
    // Still held: delivered is not confirmed.
    expect((await t.saleEntry(adaeze, o.id))[0]!.status).toBe('pending');

    const confirmed = await chidi.confirmReceived(o.id);
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.physical?.release.state).toBe('released');
    expect(confirmed.timeline.map((e) => e.type)).toEqual(
      expect.arrayContaining([
        'order_accepted',
        'packed',
        'dispatched',
        'delivered',
        'confirmed_received',
        'funds_released',
      ]),
    );
    const [sale] = await t.saleEntry(adaeze, o.id);
    expect(sale!.status).toBe('available');
    expect(sale!.releaseLabel ?? null).toBeNull();
    // Confirming twice changes nothing.
    await chidi.confirmReceived(o.id);
    expect(await t.saleEntry(adaeze, o.id)).toHaveLength(1);
  });

  it('confirms by itself 5 days after the seller’s own delivery', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.order(chidi);
    await t.pay(chidi, o.id);
    await adaeze.acceptPhysicalSale(o.id);
    await adaeze.packPhysicalSale(o.id);
    await adaeze.dispatchPhysicalSale(o.id, {
      method: 'self',
      rider: { name: 'Musa Bello', phone: '08025551234' },
    });
    await adaeze.markPhysicalSaleDelivered(o.id);
    await t.backend.earnings.advanceDays(4.9);
    expect((await chidi.getOrder(o.id)).status).toBe('delivered');
    await t.backend.earnings.advanceDays(0.2);
    const after = await chidi.getOrder(o.id);
    expect(after.status).toBe('confirmed');
    expect(after.timeline.map((e) => e.type)).toContain('auto_confirmed');
    expect((await t.saleEntry(adaeze, o.id))[0]!.status).toBe('available');
  });

  it('pickup: the right code makes it delivered and confirmed in one step', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.order(chidi, { method: 'pickup' });
    expect(o.physical?.deliveryFee).toBeNull();
    await t.pay(chidi, o.id);
    await adaeze.acceptPhysicalSale(o.id);
    const packed = await adaeze.packPhysicalSale(o.id);
    expect(packed.can.dispatch).toEqual(['pickup']);
    const ready = await adaeze.dispatchPhysicalSale(o.id, { method: 'pickup' });
    expect(ready.stage).toBe('ready_for_pickup');
    expect(ready.fulfilment.pickupCode).toBeNull(); // never shown to the seller
    const code = (await chidi.getOrder(o.id)).physical!.fulfilment.pickupCode!;
    expect(code).toMatch(/^\d{6}$/);
    const wrong = code === '000000' ? '111111' : '000000';
    await rejects(adaeze.confirmPickup(o.id, wrong), 'INVALID_PICKUP_CODE');
    const done = await adaeze.confirmPickup(o.id, code);
    expect(done.status).toBe('confirmed');
    expect(done.release.state).toBe('released');
    expect((await t.saleEntry(adaeze, o.id))[0]!.status).toBe('available');
  });

  it('declined: full refund (delivery too), stock back, sale and refund net to zero', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const before = (await t.stock(adaeze, TOTE)).stock;
    const o = await t.order(chidi, { quantity: 3 });
    await t.pay(chidi, o.id);
    expect((await t.stock(adaeze, TOTE)).stock).toBe(before - 3);
    await rejects(
      adaeze.declinePhysicalSale(o.id, { reason: 'nope' as never }),
      'VALIDATION_ERROR',
    );
    const declined = await adaeze.declinePhysicalSale(o.id, { reason: 'out_of_stock', note: null });
    expect(declined.status).toBe('refunded');
    expect(declined.stage).toBe('cancelled');
    expect((await t.stock(adaeze, TOTE)).stock).toBe(before);
    const entries = await t.saleEntry(adaeze, o.id);
    expect(entries.map((e) => e.type).sort()).toEqual(['refund', 'sale']);
    expect(entries.reduce((sum, e) => sum + e.net.amountKobo, 0)).toBe(0);
    expect(entries.every((e) => e.status === 'available')).toBe(true);
    const buyer = await chidi.getOrder(o.id);
    expect(buyer.physical?.statusLine).toMatch(/refunded to you in full/);
    expect(buyer.physical?.release.state).toBe('refunded');
    await rejects(adaeze.acceptPhysicalSale(o.id), 'ORDER_NOT_ACCEPTABLE');
  });

  it('not accepted in 24 hours: reminder at 12, then refunded and stock back', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const before = (await t.stock(adaeze, TOTE)).stock;
    const o = await t.order(chidi);
    await t.pay(chidi, o.id);
    await t.hours(12.1);
    const inbox = await adaeze.listNotifications();
    expect(inbox.data.some((n) => n.event === 'physical_accept_reminder')).toBe(true);
    expect((await chidi.getOrder(o.id)).status).toBe('paid');
    await t.hours(12);
    const after = await chidi.getOrder(o.id);
    expect(after.status).toBe('refunded');
    expect(after.timeline.map((e) => e.type)).toContain('accept_window_missed');
    expect((await t.stock(adaeze, TOTE)).stock).toBe(before);
    await rejects(adaeze.acceptPhysicalSale(o.id), 'ACCEPT_WINDOW_PASSED');
  });

  it('keeps the earnings summary’s next date off held sales', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const before = await adaeze.getEarningsSummary();
    const o = await t.order(chidi);
    await t.pay(chidi, o.id);
    const after = await adaeze.getEarningsSummary();
    expect(after.pending.amountKobo - before.pending.amountKobo).toBe(o.sellerNet.amountKobo);
    expect(after.nextAvailableAt).toBe(before.nextAvailableAt);
    expect(after.available.amountKobo).toBe(before.available.amountKobo);
    // A little time passes; this held sale is not released. (Fixture sales may mature
    // meanwhile, depending on the wall clock, so check this sale, not the whole total.)
    await t.hours(1);
    const [sale] = await t.saleEntry(adaeze, o.id);
    expect(sale!.status).toBe('pending');
    expect(sale!.availableAt ?? null).toBeNull();
  });
});

describe('R5 physical orders: the ledger', () => {
  it('held, released and refunded physical sales keep the journal equal to Earnings', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const check = async () => {
      const s = await adaeze.getEarningsSummary();
      const j = await t.backend.earnings.ledger();
      expect(j.totals().balanced).toBe(true);
      expect(j.balance('seller_pending', 'usr_adaeze')).toBe(s.pending.amountKobo);
      expect(
        j.balance('seller_available', 'usr_adaeze') + j.balance('payouts_clearing', 'usr_adaeze'),
      ).toBe(s.available.amountKobo);
    };
    await seedPhysicalOrders(t.backend); // one released, three held, one waiting
    await check();
    const o = await t.order(chidi);
    await t.pay(chidi, o.id);
    await adaeze.declinePhysicalSale(o.id, { reason: 'cant_deliver', note: null });
    await check();
    await chidi.confirmReceived('ord_px_delivered');
    await t.backend.earnings.runPayout('usr_adaeze', 'paid');
    await check();
    await t.backend.earnings.advanceDays(6);
    await check();
  });
});

describe('R5 physical orders: buyer lists and samples', () => {
  it('hides physical orders from the orders list while the flag is off', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const o = await t.order(chidi);
    await t.pay(chidi, o.id);
    expect((await chidi.listOrders()).data.some((x) => x.id === o.id)).toBe(true);
    t.flags.delete('physicalOrders');
    expect((await chidi.listOrders()).data.some((x) => x.id === o.id)).toBe(false);
  });

  it('seeds one sample order per stage through the real flow, once', async () => {
    const t = setup();
    const first = await seedPhysicalOrders(t.backend);
    // Plus Part B's sample return; its courier sample needs `courierDelivery` (off here).
    expect(first.added).toBe(SAMPLE_PHYSICAL_ORDER_IDS.length + 1);
    const again = await seedPhysicalOrders(t.backend);
    expect(again.added).toBe(0);
    const adaeze = await t.as(ADAEZE);
    const counts = (await adaeze.listPhysicalSales({ tab: 'to_accept' })).counts;
    expect(counts).toMatchObject({
      to_accept: 1,
      to_pack: 1,
      in_transit: 1,
      delivered: 1,
      returns: 1,
      done: 1,
    });
    const chidi = await t.as(CHIDI);
    expect((await chidi.getOrder('ord_px_confirmed')).physical?.release.state).toBe('released');
  });
});

describe('R8 referral commission on physical orders', () => {
  const AMAKA_ID = 'usr_amaka';
  async function referred() {
    const t = setup();
    const amaka = await t.as(AMAKA);
    await amaka.listReferralEarnings(); // loads the referral mock
    t.backend.referrals.seedReferral({
      referrerId: AMAKA_ID,
      referredId: 'usr_adaeze',
      code: 'AMAKA',
      source: 'link',
      createdAt: t.backend.earnings.now(),
      deviceId: null,
      signals: [],
      review: 'approved',
      blocked: false,
      verifiedAt: null,
    });
    return { ...t, amaka, chidi: await t.as(CHIDI), adaeze: await t.as(ADAEZE) };
  }

  it('counts the items, never delivery, and waits for the buyer to confirm', async () => {
    const t = await referred();
    const o = await t.order(t.chidi);
    const paid = await t.pay(t.chidi, o.id);
    expect(paid.physical!.deliveryFee!.amountKobo).toBeGreaterThan(0);
    const [row] = (await t.amaka.listReferralEarnings()).data;
    // ₦8,500 × 5% × 25%, whatever delivery cost.
    expect(row).toMatchObject({ status: 'pending', availableAt: null });
    expect(row!.amount.amountKobo).toBe(10_625);
    expect(row!.basisLabel).toContain('delivery not counted');
    const tx = (await t.amaka.listEarningsTransactions({ type: 'referral' })).data[0]!;
    expect(tx).toMatchObject({
      availableAt: null,
      releaseLabel: expect.stringMatching(/confirms/),
    });

    await t.adaeze.acceptPhysicalSale(o.id);
    await t.adaeze.packPhysicalSale(o.id);
    await t.adaeze.dispatchPhysicalSale(o.id, {
      method: 'self',
      rider: { name: 'Musa', phone: '0803 000 1111' },
    });
    await t.adaeze.markPhysicalSaleDelivered(o.id);
    expect((await t.amaka.listReferralEarnings()).data[0]!.status).toBe('pending');
    await t.chidi.confirmReceived(o.id);
    const after = (await t.amaka.listReferralEarnings()).data[0]!;
    expect(after.status).toBe('available');
    expect(after.availableAt).toBeTruthy();
  });

  it('a declined order leaves nothing', async () => {
    const t = await referred();
    const o = await t.order(t.chidi);
    await t.pay(t.chidi, o.id);
    await t.adaeze.declinePhysicalSale(o.id, { reason: 'out_of_stock', note: null });
    const s = await t.amaka.getEarningsSummary();
    expect([s.pending.amountKobo, s.available.amountKobo]).toEqual([0, 0]);
  });
});
