import { describe, expect, it } from 'vitest';

import { ApiError, createAdminClient, createApiClient, type AdminClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { platformFeeKobo } from '../orders/fees';
import { SAMPLE_PART_B_ORDER_IDS, seedPhysicalOrders } from '../physical/seed';

/**
 * R5 Part B in the mock server (money rules; the owner reviews these): courier quotes, booking,
 * a failed booking's fallback and tracking; returns (photos, the seller's 48 hours, approve,
 * received → full refund, decline → Nexa); "report a problem" (pauses auto-confirm, Nexa
 * decides); the admin's force-confirm and refund (reason, version, audit); WhatsApp updates
 * (opt-in, template log) and the store's verified number; the physical trust sheet.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const TOTE = 'prd_p01'; // ₦8,500
const REASON = 'Checked the tracking, the photos and both sides’ notes.';
const ALL = ['physicalProducts', 'physicalOrders', 'courierDelivery', 'whatsappOrderMessages'];

function setup(on: string[] = ALL) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f) });
  const fetch = backend.fetch({ delayMs: 0 });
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
  async function admin(email: string): Promise<AdminClient> {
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
  type Api = Awaited<ReturnType<typeof as>>;
  let n = 0;
  const key = () => `r5b-test-key-${(n++).toString().padStart(8, '0')}`;
  const hours = (h: number) => backend.earnings.advanceDays(h / 24);

  async function order(
    api: Api,
    opts: { method?: 'seller_delivery' | 'courier'; service?: string; whatsapp?: boolean } = {},
  ) {
    await api.clearCart();
    await api.addCartItem({ productId: TOTE, variantId: null, quantity: 1 });
    const addr = await api.createAddress({
      name: 'Chidi Okafor',
      phone: '0805 555 0000',
      street: '14 Adeola Odeku Street',
      state: 'lagos',
      lga: 'Eti-Osa',
    });
    const quotes = await api.quoteDelivery({ addressId: addr.id });
    const method = opts.method ?? 'seller_delivery';
    const q = quotes.data.find(
      (x) =>
        x.method === method &&
        x.available &&
        (!opts.service || x.courier?.service === opts.service),
    )!;
    const o = await api.createPhysicalOrder(
      {
        cartVersion: quotes.cartVersion,
        quoteId: q.id,
        addressId: addr.id,
        ...(opts.whatsapp === undefined ? {} : { whatsappUpdates: { whatsapp: opts.whatsapp } }),
      },
      key(),
    );
    const { paymentId } = await api.payOrder(o.id, 'card');
    await backend.orders.simulateCheckout(paymentId, 'card_success');
    return { order: await api.getOrder(o.id), quote: q, quotes };
  }

  /** Paid → accepted → packed → sent with the seller's rider → delivered. */
  async function delivered(buyer: Api, seller: Api) {
    const { order: o } = await order(buyer);
    await seller.acceptPhysicalSale(o.id);
    await seller.packPhysicalSale(o.id);
    await seller.dispatchPhysicalSale(o.id, {
      method: 'self',
      rider: { name: 'Musa Bello', phone: '0802 555 1234' },
    });
    await seller.markPhysicalSaleDelivered(o.id);
    return o.id;
  }

  async function photos(api: Api, count: number) {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const u = await api.requestEvidenceUpload({ contentType: 'image/jpeg', sizeBytes: 1000 });
      await backend.disputes.receiveEvidence(u.uploadId, `file:///return-${i}.jpg`);
      ids.push(u.uploadId);
    }
    return ids;
  }

  async function entries(orderId: string) {
    return backend.earnings.entriesForOrder(orderId);
  }

  async function ledgerMatches(seller: Api) {
    const s = await seller.getEarningsSummary();
    const j = await backend.earnings.ledger();
    expect(j.totals().balanced).toBe(true);
    expect(j.balance('seller_pending', 'usr_adaeze')).toBe(s.pending.amountKobo);
    expect(
      j.balance('seller_available', 'usr_adaeze') + j.balance('payouts_clearing', 'usr_adaeze'),
    ).toBe(s.available.amountKobo);
  }

  return {
    backend,
    flags,
    as,
    admin,
    key,
    hours,
    order,
    delivered,
    photos,
    entries,
    ledgerMatches,
  };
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

describe('R5 Part B: couriers', () => {
  it('quotes couriers only with courierDelivery, from the adapter', async () => {
    const off = setup(['physicalProducts', 'physicalOrders']);
    const chidiOff = await off.as(CHIDI);
    const { quotes: q1 } = await off.order(chidiOff);
    expect(q1.data.some((q) => q.method === 'courier')).toBe(false);

    const t = setup();
    const chidi = await t.as(CHIDI);
    const { quotes } = await t.order(chidi);
    const couriers = quotes.data.filter((q) => q.method === 'courier');
    expect(couriers.map((q) => q.courier)).toEqual([
      { name: 'Mock Express', service: 'standard' },
      { name: 'Mock Express', service: 'express' },
    ]);
    expect(couriers[0]!.fee).toEqual({ amountKobo: 300_000, currency: 'NGN' });
  });

  it('keeps the courier’s fee out of the seller’s net', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const { order: o } = await t.order(chidi, { method: 'courier', service: 'standard' });
    expect(o.price.amountKobo).toBe(850_000 + 300_000);
    const sale = await adaeze.getPhysicalSale(o.id);
    expect(sale.sellerNet.amountKobo).toBe(850_000 - platformFeeKobo(850_000));
    expect(sale.deliveryFee?.amountKobo).toBe(300_000);
  });

  it('books, falls back to the seller’s rider after a failure, and tracks to delivered', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const { order: o } = await t.order(chidi, { method: 'courier', service: 'standard' });
    await adaeze.acceptPhysicalSale(o.id);
    const packed = await adaeze.packPhysicalSale(o.id);
    expect(packed.can.dispatch).toEqual(['courier']);
    // Own rider isn't allowed while the paid-for courier can still be booked.
    await rejects(
      adaeze.dispatchPhysicalSale(o.id, {
        method: 'self',
        rider: { name: 'Musa Bello', phone: '0802 555 1234' },
      }),
      'VALIDATION_ERROR',
    );
    const set = await adaeze.quoteCourierForSale(o.id);
    expect(set.data[0]!.courier?.service).toBe('standard'); // the buyer's service first
    await rejects(adaeze.dispatchPhysicalSale(o.id, { method: 'courier' }), 'VALIDATION_ERROR');

    t.backend.physicalOrders.devFailNextBooking();
    await rejects(
      adaeze.dispatchPhysicalSale(o.id, { method: 'courier', quoteId: set.data[0]!.id }),
      'COURIER_BOOKING_FAILED',
    );
    const failed = await adaeze.getPhysicalSale(o.id);
    expect(failed.can.dispatch).toEqual(['courier', 'self']);
    expect(failed.timeline.at(-1)?.type).toBe('courier_booking_failed');

    // Trying again works.
    const sent = await adaeze.dispatchPhysicalSale(o.id, {
      method: 'courier',
      quoteId: set.data[0]!.id,
    });
    expect(sent.stage).toBe('in_transit');
    expect(sent.fulfilment.courier).toEqual({
      name: 'Mock Express',
      service: 'Standard',
    });
    expect(sent.fulfilment.trackingNumber).toMatch(/^MX\d+NG$/);
    expect(sent.can.markDelivered).toBe(false); // the courier says when it's delivered

    await t.hours(7);
    const moving = await chidi.getOrder(o.id);
    expect(moving.physical?.fulfilment.events.map((e) => e.type)).toEqual([
      'picked_up',
      'in_transit',
    ]);
    expect(moving.physical?.fulfilment.events.every((e) => e.source === 'courier')).toBe(true);

    await t.hours(20);
    const done = await chidi.getOrder(o.id);
    expect(done.physical?.stage).toBe('delivered');
    // R5-1: courier deliveries confirm themselves after 3 days.
    const autoAt = Date.parse(done.physical!.fulfilment.autoConfirmAt!);
    const deliveredAt = Date.parse(done.physical!.fulfilment.deliveredAt!);
    expect(autoAt - deliveredAt).toBe(3 * 86_400_000);
  });

  it('records errors when the provider is down and shows them to admins', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    t.backend.physicalOrders.devSetCourierDown(true);
    const { quotes } = await t.order(chidi);
    expect(quotes.data.some((q) => q.method === 'courier')).toBe(false);
    const support = await t.admin('bisi@nexahub.ng');
    const status = await support.getCourierStatus();
    expect(status.providers[0]).toMatchObject({ key: 'mock', active: true, up: false });
    expect(status.providers[0]!.lastErrors[0]).toMatchObject({ operation: 'quote' });
  });

  it('returned to sender: full refund and the stock comes back', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const before = (await adaeze.listInventory()).data.find((i) => i.productId === TOTE)!.stock;
    const { order: o } = await t.order(chidi, { method: 'courier', service: 'express' });
    await adaeze.acceptPhysicalSale(o.id);
    await adaeze.packPhysicalSale(o.id);
    const set = await adaeze.quoteCourierForSale(o.id);
    await adaeze.dispatchPhysicalSale(o.id, { method: 'courier', quoteId: set.data[0]!.id });
    expect(await t.backend.physicalOrders.devReturnToSender(o.id)).toBe(true);
    const view = await chidi.getOrder(o.id);
    expect(view.status).toBe('refunded');
    expect(view.physical?.release.state).toBe('refunded');
    expect(view.physical?.fulfilment.events.at(-1)?.type).toBe('returned_to_sender');
    const after = (await adaeze.listInventory()).data.find((i) => i.productId === TOTE)!.stock;
    expect(after).toBe(before);
    await t.ledgerMatches(adaeze);
  });
});

describe('R5 Part B: returns', () => {
  it('needs photos, pauses auto-confirm, and refunds in full once the seller has it back', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const id = await t.delivered(chidi, adaeze);
    const view = await chidi.getOrder(id);
    expect(view.physical?.can.requestReturn).toBe(true);
    expect(view.physical?.returnWindowEndsAt).toBeTruthy();
    await rejects(chidi.getReturn(id), 'NOT_FOUND');
    await rejects(
      chidi.requestReturn(id, { reason: 'damaged', photoUploadIds: [] }),
      'VALIDATION_ERROR',
    );
    const ids = await t.photos(chidi, 2);
    const ret = await chidi.requestReturn(id, {
      reason: 'damaged',
      note: 'The strap came torn.',
      photoUploadIds: ids,
    });
    expect(ret.status).toBe('requested');
    expect(ret.photos).toHaveLength(2);

    const paused = await chidi.getOrder(id);
    expect(paused.status).toBe('returned');
    expect(paused.physical?.stage).toBe('returns');
    expect(paused.physical?.fulfilment.autoConfirmAt).toBeNull();
    expect(paused.physical?.can.confirmReceived).toBe(false);
    const sale = await adaeze.getPhysicalSale(id);
    expect(sale.can.handleReturn).toBe(true);
    expect(sale.return?.reason).toBe('damaged');
    const approved = await adaeze.actOnReturn(id, 'approve');
    expect(approved.return?.status).toBe('approved');
    // Six days later the money is still held (auto-confirm is paused).
    await t.hours(24 * 6);
    expect((await t.entries(id))[0]!.heldUntilConfirmed).toBe(true);
    const buyer = await chidi.getReturn(id);
    expect(buyer.instructions).toMatch(/pays for the return delivery/);

    const received = await adaeze.actOnReturn(id, 'received');
    expect(received.status).toBe('refunded');
    expect(received.return?.status).toBe('refunded');
    // The whole total (items + delivery), never a part of it.
    expect(received.return?.refund).toEqual({ amountKobo: 850_000 + 250_000, currency: 'NGN' });
    const all = await t.entries(id);
    expect(all.map((e) => e.type).sort()).toEqual(['refund', 'sale']);
    expect(all.reduce((sum, e) => sum + e.netKobo, 0)).toBe(0);
    // Received twice changes nothing.
    await adaeze.actOnReturn(id, 'received');
    expect(await t.entries(id)).toHaveLength(2);
    await t.ledgerMatches(adaeze);
  });

  it('after the money was released, the refund comes off the seller’s earnings', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const id = await t.delivered(chidi, adaeze);
    await chidi.confirmReceived(id);
    await chidi.requestReturn(id, {
      reason: 'not_as_described',
      photoUploadIds: await t.photos(chidi, 1),
    });
    await adaeze.actOnReturn(id, 'approve');
    const done = await adaeze.actOnReturn(id, 'received');
    expect(done.release.state).toBe('reversed');
    expect((await chidi.getOrder(id)).physical?.release.label).toBe('Refunded to you in full.');
    await t.ledgerMatches(adaeze);
  });

  it('closes 7 days after delivery; a late problem can still be reported', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const id = await t.delivered(chidi, adaeze);
    await t.hours(24 * 8);
    const view = await chidi.getOrder(id);
    expect(view.status).toBe('confirmed'); // auto-confirmed after 5 days
    expect(view.physical?.can.requestReturn).toBe(false);
    expect(view.physical?.can.reportProblem).toBe(true);
    expect(view.physical?.problemKinds).toEqual(['damaged_late', 'other']);
    await rejects(
      chidi.requestReturn(id, { reason: 'damaged', photoUploadIds: await t.photos(chidi, 1) }),
      'RETURN_WINDOW_CLOSED',
    );
    await rejects(chidi.reportPhysicalProblem(id, { kind: 'not_received' }), 'PROBLEM_NOT_ALLOWED');
    const reported = await chidi.reportPhysicalProblem(id, {
      kind: 'damaged_late',
      note: 'Cracked',
    });
    expect(reported.physical?.problem).toMatchObject({ kind: 'damaged_late', status: 'open' });
  });

  it('declined: the buyer can ask Nexa; not asking closes it after 3 days and releases', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const id = await t.delivered(chidi, adaeze);
    await chidi.requestReturn(id, {
      reason: 'wrong_item',
      photoUploadIds: await t.photos(chidi, 1),
    });
    await rejects(adaeze.actOnReturn(id, 'decline', { reason: 'no' }), 'VALIDATION_ERROR');
    await rejects(adaeze.actOnReturn(id, 'received'), 'RETURN_NOT_ALLOWED');
    const declined = await adaeze.actOnReturn(id, 'decline', {
      reason: 'The photos show the right item.',
    });
    expect(declined.return?.status).toBe('declined');
    const buyer = await chidi.getOrder(id);
    expect(buyer.physical?.can.escalateReturn).toBe(true);
    expect(buyer.physical?.return?.declineReason).toBe('The photos show the right item.');

    await t.hours(24 * 3 + 1);
    const closed = await chidi.getOrder(id);
    expect(closed.status).toBe('confirmed');
    expect(closed.physical?.return?.status).toBe('closed');
    expect(closed.physical?.release.state).toBe('released');
    await t.ledgerMatches(adaeze);
  });

  it('declined, and the buyer asks Nexa: it waits for a decision and pays nobody', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const id = await t.delivered(chidi, adaeze);
    await chidi.requestReturn(id, {
      reason: 'wrong_item',
      photoUploadIds: await t.photos(chidi, 1),
    });
    await adaeze.actOnReturn(id, 'decline', { reason: 'The photos show the right item.' });
    const asked = await chidi.escalateReturn(id, { note: 'It is the wrong colour.' });
    expect(asked.status).toBe('escalated');
    await t.hours(24 * 10);
    expect((await chidi.getOrder(id)).physical?.release.state).toBe('held');
  });

  it('a seller who doesn’t answer in 48 hours sends it to Nexa', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const id = await t.delivered(chidi, adaeze);
    await chidi.requestReturn(id, { reason: 'damaged', photoUploadIds: await t.photos(chidi, 1) });
    await t.hours(49);
    const view = await chidi.getReturn(id);
    expect(view.status).toBe('escalated');
    expect(view.timeline.at(-1)?.type).toBe('auto_escalated');
    const support = await t.admin('bisi@nexahub.ng');
    const page = await support.listPhysicalOrders({ needsNexa: true });
    expect(page.data.map((o) => o.id)).toContain(id);
  });
});

describe('R5 Part B: problems and Nexa’s decisions', () => {
  it('not received: pauses everything; only the decide permission acts, with a reason', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const id = await t.delivered(chidi, adaeze);
    const reported = await chidi.reportPhysicalProblem(id, {
      kind: 'not_received',
      note: 'Nothing came.',
    });
    expect(reported.physical?.can.confirmReceived).toBe(false);
    expect(reported.physical?.fulfilment.autoConfirmAt).toBeNull();
    expect(reported.physical?.statusLine).toMatch(/Nexa is looking at it/);
    expect(reported.timeline.at(-1)?.type).toBe('problem_reported');
    await t.hours(24 * 10);
    expect((await t.entries(id))[0]!.heldUntilConfirmed).toBe(true);

    const moderator = await t.admin('kemi@nexahub.ng');
    const seen = await moderator.getPhysicalOrder(id);
    expect(seen.needsNexa).toBe(true);
    expect(seen.can).toEqual({ forceConfirm: false, refund: false });
    await rejects(
      moderator.actOnPhysicalOrder(id, 'refund', { reason: REASON, expectedVersion: seen.version }),
      'FORBIDDEN_ROLE',
    );

    const support = await t.admin('bisi@nexahub.ng');
    const order = await support.getPhysicalOrder(id);
    expect(order.can).toEqual({ forceConfirm: true, refund: true });
    expect(JSON.stringify(order)).not.toMatch(/Adeola|0805|\+234805/); // no address or phone
    await rejects(
      support.actOnPhysicalOrder(id, 'refund', { reason: 'short', expectedVersion: order.version }),
      'REASON_REQUIRED',
    );
    await rejects(
      support.actOnPhysicalOrder(id, 'refund', { reason: REASON, expectedVersion: 1 }),
      'STALE_VERSION',
    );
    const refunded = await support.actOnPhysicalOrder(id, 'refund', {
      reason: REASON,
      expectedVersion: order.version,
    });
    expect(refunded.status).toBe('refunded');
    expect(refunded.problem?.status).toBe('resolved');
    expect(refunded.needsNexa).toBe(false);
    expect(refunded.can.refund).toBe(false);
    const audit = await support.listAuditLog({});
    expect(audit.data[0]).toMatchObject({ action: 'physical_order.refund' });
    await t.ledgerMatches(adaeze);
  });

  it('force-confirm sides with the seller and releases the money', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const id = await t.delivered(chidi, adaeze);
    await chidi.reportPhysicalProblem(id, { kind: 'other', note: 'The colour is off.' });
    const support = await t.admin('bisi@nexahub.ng');
    const o = await support.getPhysicalOrder(id);
    const done = await support.actOnPhysicalOrder(id, 'force-confirm', {
      reason: REASON,
      expectedVersion: o.version,
    });
    expect(done.status).toBe('confirmed');
    expect(done.release.state).toBe('released');
    expect(done.timeline.map((e) => e.type)).toEqual(
      expect.arrayContaining(['admin_decided_no_refund', 'funds_released']),
    );
    const [sale] = await t.entries(id);
    expect(sale!.heldUntilConfirmed).toBe(false);
    await t.ledgerMatches(adaeze);
  });
});

describe('R5 Part B: WhatsApp', () => {
  it('is off without the flag, and off by default with it', async () => {
    const off = setup(['physicalProducts', 'physicalOrders']);
    const c = await off.as(CHIDI);
    await rejects(c.getOrderUpdates(), 'FEATURE_OFF');
    const t = setup();
    const chidi = await t.as(CHIDI);
    expect(await chidi.getOrderUpdates()).toEqual({ whatsapp: false, phone: CHIDI });
    await rejects(chidi.setOrderUpdates({ whatsapp: true, phone: '123' }), 'VALIDATION_ERROR');
  });

  it('sends the templates only to buyers who opted in, and logs them masked', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const { order: quiet } = await t.order(chidi);
    expect(quiet.physical?.whatsappUpdates).toBe(false);
    const { order: o } = await t.order(chidi, { whatsapp: true });
    expect(o.physical?.whatsappUpdates).toBe(true);
    expect((await chidi.getOrderUpdates()).whatsapp).toBe(true); // kept for next time
    await adaeze.acceptPhysicalSale(o.id);
    await adaeze.packPhysicalSale(o.id);
    await t.backend.physicalOrders.devSetWhatsappDown(true);
    await adaeze.dispatchPhysicalSale(o.id, {
      method: 'self',
      rider: { name: 'Musa Bello', phone: '0802 555 1234' },
    });
    const support = await t.admin('bisi@nexahub.ng');
    const log = await support.listWhatsappMessages();
    expect(log.data.map((m) => [m.template, m.status])).toEqual([
      ['dispatch', 'failed'],
      ['payment_receipt', 'delivered'],
      ['order_confirmation', 'delivered'],
    ]);
    expect(log.data.every((m) => m.orderId === o.id && m.to === '•••• 0000')).toBe(true);
  });

  it('shows the store’s number only after the code is verified', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    expect(await adaeze.getStoreWhatsapp()).toEqual({
      phone: null,
      verified: false,
      challengeId: null,
    });
    await rejects(chidi.getStoreWhatsapp(), 'NOT_SELLER');
    const started = await adaeze.startStoreWhatsapp('0803 123 4567');
    expect(started).toMatchObject({ phone: '•••• 4567', verified: false });
    expect(started.challengeId).toBeTruthy();
    const product = await chidi.getPublicProduct(
      'adaezeprints',
      (await t.backend.products.record(TOTE))!.slug,
    );
    expect(product.physical?.sellerWhatsapp ?? null).toBeNull();
    await rejects(adaeze.verifyStoreWhatsapp(started.challengeId!, '000000'), 'INVALID_CODE');
    await rejects(adaeze.verifyStoreWhatsapp('wac_wrong', MOCK_OTP_CODE), 'CHALLENGE_EXPIRED');
    const verified = await adaeze.verifyStoreWhatsapp(started.challengeId!, MOCK_OTP_CODE);
    expect(verified).toEqual({ phone: ADAEZE, verified: true, challengeId: null });
    expect(
      (await chidi.getPublicProduct('adaezeprints', (await t.backend.products.record(TOTE))!.slug))
        .physical?.sellerWhatsapp,
    ).toBe(ADAEZE);
    const { order: o } = await t.order(chidi);
    expect(o.physical?.sellerWhatsapp).toBe(ADAEZE);
    // Removing it takes it away everywhere.
    await adaeze.startStoreWhatsapp(null);
    expect((await chidi.getOrder(o.id)).physical?.sellerWhatsapp).toBeNull();
  });
});

describe('R5 Part B: the physical trust sheet', () => {
  it('comes from the server, only while physicalOrders is on', async () => {
    const off = setup(['physicalProducts']);
    const c = await off.as(CHIDI);
    expect((await c.getExplainers()).physicalTrustSheet ?? null).toBeNull();
    const t = setup();
    const chidi = await t.as(CHIDI);
    const sheet = (await chidi.getExplainers()).physicalTrustSheet;
    expect(sheet?.title).toBe('How buying things works');
    expect(sheet?.points.map((p) => p.id)).toEqual(['held', 'track', 'return', 'help']);
  });
});

describe('R5 Part B: sample orders', () => {
  it('adds a packed courier order and a requested return with a photo, once', async () => {
    const t = setup();
    const first = await seedPhysicalOrders(t.backend);
    expect(first.added).toBe(5 + SAMPLE_PART_B_ORDER_IDS.length);
    expect((await seedPhysicalOrders(t.backend)).added).toBe(0);
    const adaeze = await t.as(ADAEZE);
    const courier = await adaeze.getPhysicalSale('ord_px_courier');
    expect(courier.can.dispatch).toEqual(['courier']);
    const ret = await adaeze.getPhysicalSale('ord_px_return');
    expect(ret.return?.status).toBe('requested');
    expect(ret.return?.photos).toHaveLength(1);
    expect(ret.can.handleReturn).toBe(true);
  });
});
