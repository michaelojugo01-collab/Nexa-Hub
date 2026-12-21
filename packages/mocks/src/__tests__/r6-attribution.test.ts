import { describe, expect, it } from 'vitest';

import {
  ApiError,
  createApiClient,
  parseLinkTag,
  shareTag,
  tagLink,
  type AttributionInput,
} from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R6 attribution in the mock server (docs/decisions.md 2026-12-21 R6): link tags, clicks, the
 * rule (last tagged click within 7 days, else Direct split by entry), storage on the order
 * (physical and digital), tracking links (create, list with exact orders, archive) and the
 * flag.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const TOTE = 'prd_p01'; // Adaeze, physical
const DIGITAL = 'prd_001'; // Adaeze, digital
const ALL = ['physicalProducts', 'physicalOrders', 'vendorAnalytics'];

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
  type Api = Awaited<ReturnType<typeof as>>;
  let n = 0;
  const key = () => `r6-test-key-${(n++).toString().padStart(8, '0')}`;
  const days = (d: number) => backend.earnings.advanceDays(d);

  async function buyPhysical(api: Api, attribution: AttributionInput | null, viaCart = false) {
    await api.clearCart();
    await api.addCartItem({
      productId: TOTE,
      variantId: null,
      quantity: 2,
      ...(viaCart ? { attribution } : {}),
    });
    const quotes = await api.quoteDelivery({ addressId: null });
    const q = quotes.data.find((x) => x.method === 'pickup' && x.available)!;
    return api.createPhysicalOrder(
      {
        cartVersion: quotes.cartVersion,
        quoteId: q.id,
        addressId: null,
        ...(viaCart ? {} : { attribution }),
      },
      key(),
    );
  }
  async function paid(api: Api, orderId: string) {
    const p = await api.payOrder(orderId, 'card', key());
    await backend.orders.simulateCheckout(p.paymentId, 'card_success');
  }
  /** The seller sees an order once it is paid. */
  async function sale(seller: Api, orderId: string) {
    const buyer = await as(CHIDI);
    const o = await buyer.getOrder(orderId);
    if (o.status === 'pending') await paid(buyer, orderId);
    return seller.getPhysicalSale(orderId);
  }
  return { backend, anon, as, key, days, buyPhysical, paid, sale };
}

describe('link tags (shared reader and writer)', () => {
  it('writes and reads the share tag for every target, and tracking links carry their code', () => {
    for (const source of [
      'whatsapp',
      'instagram',
      'tiktok',
      'x',
      'qr',
      'copy_link',
      'bio',
      'other',
    ] as const) {
      const url = tagLink('https://nexahub.app/adaezeprints/tote', shareTag(source, 'product'));
      expect(parseLinkTag(url)).toEqual({
        source,
        medium: source === 'qr' ? 'qr' : 'share',
        campaign: 'product',
        linkCode: null,
      });
    }
    const tracking = tagLink('https://nexahub.app/adaezeprints', {
      source: 'link',
      medium: 'tracking_link',
      campaign: 'store',
      linkCode: 'K7Q2M9',
    });
    expect(tracking).toBe(
      'https://nexahub.app/adaezeprints?utm_source=link&utm_medium=tracking_link&utm_campaign=store&nxl=K7Q2M9',
    );
    expect(parseLinkTag(tracking)?.linkCode).toBe('K7Q2M9');
  });

  it('keeps ?ref= (referral codes) and replaces an old tag; unknown sources are no tag', () => {
    const url = tagLink(
      'https://nexahub.app/x?ref=AMAKA1&utm_source=x',
      shareTag('whatsapp', 'store'),
    );
    expect(url).toContain('ref=AMAKA1');
    expect(url.match(/utm_source=/g)).toHaveLength(1);
    expect(parseLinkTag('?utm_source=evil.example')).toBeNull();
    expect(parseLinkTag('?ref=AMAKA1')).toBeNull();
  });

  it('adds nothing but the four tag keys (no personal data in links)', () => {
    const url = tagLink('https://nexahub.app/adaezeprints', shareTag('whatsapp', 'store'));
    const keys = [...new URL(url).searchParams.keys()];
    expect(keys).toEqual(['utm_source', 'utm_medium', 'utm_campaign']);
    expect(url).not.toMatch(/usr_|\+234|phone|email|buyer|seller/i);
  });
});

describe('clicks and the attribution rule', () => {
  it('a tagged click within 7 days wins and is stored on the physical order', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const click = await t.anon.recordLinkClick({
      path: '/adaezeprints/tote',
      tag: shareTag('whatsapp', 'product'),
      platform: 'android',
    });
    await t.days(3);
    const order = await t.buyPhysical(chidi, {
      clickId: click.clickId,
      tag: shareTag('whatsapp', 'product'),
      taggedAt: new Date().toISOString(),
      entry: 'product_page',
    });
    const seen = await t.sale(adaeze, order.id);
    expect(seen.attribution).toMatchObject({
      source: 'whatsapp',
      kind: 'tagged',
      label: 'WhatsApp',
    });
  });

  it('an expired tag (over 7 days) falls back to direct, split by the entry screen', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const click = await t.anon.recordLinkClick({
      path: '/adaezeprints',
      tag: shareTag('instagram', 'store'),
      platform: 'ios',
    });
    await t.days(7.2);
    const order = await t.buyPhysical(chidi, {
      clickId: click.clickId,
      tag: shareTag('instagram', 'store'),
      taggedAt: null,
      entry: 'search',
    });
    expect((await t.sale(adaeze, order.id)).attribution).toMatchObject({
      source: 'direct_search',
      kind: 'direct',
    });
  });

  it('the attribution sent with the cart counts when checkout sends none (app restart)', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const click = await t.anon.recordLinkClick({
      path: '/adaezeprints/tote',
      tag: shareTag('tiktok', 'product'),
      platform: 'android',
    });
    const order = await t.buyPhysical(
      chidi,
      { clickId: click.clickId, tag: null, taggedAt: null, entry: 'product_page' },
      true,
    );
    expect((await t.sale(adaeze, order.id)).attribution?.source).toBe('tiktok');
  });

  it('a click on another store’s link does not count', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const click = await t.anon.recordLinkClick({
      path: '/studysmartabuja',
      tag: shareTag('x', 'store'),
      platform: 'web',
    });
    const order = await t.buyPhysical(chidi, {
      clickId: click.clickId,
      tag: null,
      taggedAt: null,
      entry: 'home',
    });
    expect((await t.sale(adaeze, order.id)).attribution?.source).toBe('direct_home');
  });

  it('without a posted click the kept tag counts, but never a time in the future', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const now = t.backend.earnings.now();
    const ok = await t.buyPhysical(chidi, {
      clickId: null,
      tag: shareTag('qr', 'store'),
      taggedAt: new Date(now - 3_600_000).toISOString(),
      entry: 'store_page',
    });
    expect((await t.sale(adaeze, ok.id)).attribution?.source).toBe('qr');
    const future = await t.buyPhysical(chidi, {
      clickId: null,
      tag: shareTag('qr', 'store'),
      taggedAt: new Date(now + 86_400_000).toISOString(),
      entry: 'store_page',
    });
    expect((await t.sale(adaeze, future.id)).attribution?.source).toBe('direct_store_page');
  });

  it('a repeat of the same link from the same install within 30 minutes is one click', async () => {
    const t = setup();
    const body = {
      path: '/adaezeprints',
      tag: shareTag('whatsapp', 'store'),
      platform: 'android' as const,
      anonymousId: 'anon-1',
    };
    const a = await t.anon.recordLinkClick(body);
    const b = await t.anon.recordLinkClick(body);
    expect(b.clickId).toBe(a.clickId);
    await expect(
      t.anon.recordLinkClick({ ...body, path: '/not-a-store-xyz' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('digital orders store their source too', async () => {
    const t = setup();
    const chidi = await t.as('+2348077770000'); // Amaka doesn't own it
    const click = await t.anon.recordLinkClick({
      path: '/adaezeprints',
      tag: shareTag('copy_link', 'store'),
      platform: 'android',
    });
    const price = (await t.backend.products.record(DIGITAL))!.price!;
    const order = await chidi.createOrder(
      {
        productId: DIGITAL,
        expectedPrice: price,
        attribution: { clickId: click.clickId, tag: null, taggedAt: null, entry: 'home' },
      },
      t.key(),
    );
    expect((await t.backend.orders.attributionOf(order.id))?.source).toBe('copy_link');
  });
});

describe('tracking links', () => {
  it('create → click → order: exact orders, units and revenue, estimated clicks', async () => {
    const t = setup();
    const adaeze = await t.as(ADAEZE);
    const chidi = await t.as(CHIDI);
    const link = await adaeze.createTrackingLink({ name: 'Instagram bio', productId: null });
    expect(link.url).toContain(`nxl=${link.code}`);
    expect(link.url).toContain('utm_source=link');
    expect(link.qrUrl).toContain('utm_medium=qr');
    const tag = parseLinkTag(link.url)!;
    const click = await t.anon.recordLinkClick({ path: '/adaezeprints', tag, platform: 'web' });
    const order = await t.buyPhysical(chidi, {
      clickId: click.clickId,
      tag,
      taggedAt: null,
      entry: 'store_page',
    });
    expect((await t.sale(adaeze, order.id)).attribution).toMatchObject({
      source: 'link',
      trackingLinkId: link.id,
      trackingLinkName: 'Instagram bio',
    });
    const list = await adaeze.listTrackingLinks({ range: '7d' });
    const row = list.data.find((l) => l.id === link.id)!;
    const total = (await t.backend.orders.attributedOrders('adaezeprints')).find(
      (o) => o.id === order.id,
    )!;
    expect(row.stats).toEqual({
      clicks: 1,
      orders: 1,
      units: 2,
      revenue: { amountKobo: total.priceKobo, currency: 'NGN' },
    });
    const detail = await adaeze.getTrackingLink(link.id, { range: '7d' });
    expect(detail.series.reduce((a, p) => a + p.value, 0)).toBe(1);
  });

  it('names are unique among active links; archiving frees the name and keeps counting', async () => {
    const t = setup();
    const adaeze = await t.as(ADAEZE);
    const a = await adaeze.createTrackingLink({ name: 'Dec sale flyer', productId: TOTE });
    expect(a.target).toMatchObject({ kind: 'product', productId: TOTE });
    await expect(
      adaeze.createTrackingLink({ name: 'dec sale flyer', productId: null }),
    ).rejects.toMatchObject({ code: 'TRACKING_LINK_NAME_TAKEN' });
    const archived = await adaeze.archiveTrackingLink(a.id);
    expect(archived.archivedAt).not.toBeNull();
    await adaeze.createTrackingLink({ name: 'Dec sale flyer', productId: null });
    expect(
      (await adaeze.listTrackingLinks({ range: '7d', archived: true })).data.map((l) => l.id),
    ).toEqual([a.id]);
    await expect(
      adaeze.createTrackingLink({ name: 'Not mine', productId: 'prd_002' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('flag off: no tracking links', async () => {
    const t = setup(['physicalProducts', 'physicalOrders']);
    const adaeze = await t.as(ADAEZE);
    const e = await adaeze.listTrackingLinks({ range: '7d' }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe('VENDOR_ANALYTICS_UNAVAILABLE');
  });
});
