import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { platformFeeKobo, tipFeeKobo } from '../orders/fees';

/**
 * R1 money rules in the mock server: tips are orders through the normal checkout; the fee is on
 * the amount actually paid; pay what you want charges the buyer's amount; a bundle grants every
 * item and a refund revokes every item; private tips never reach Top Supporters.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';
const TUNDE = '+2348066660000';

function setup(on: string[] = ['tips', 'payWhatYouWant', 'bundles']) {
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
  let n = 0;
  const key = () => `r1-test-key-${(n++).toString().padStart(8, '0')}`;
  async function pay(
    api: Awaited<ReturnType<typeof as>>,
    orderId: string,
    outcome = 'card_success',
  ) {
    const { paymentId } = await api.payOrder(orderId, 'card');
    await backend.orders.simulateCheckout(paymentId, outcome as never);
    return api.getOrder(orderId);
  }
  return { backend, flags, anon, as, key, pay };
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

describe('tips (R1)', () => {
  it('a tip is an order of type tip, paid through the normal checkout, fee on the amount', async () => {
    const { as, key, pay } = setup();
    const chidi = await as(CHIDI);
    const order = await chidi.createOrder(
      {
        type: 'tip',
        amount: ngn(150_000),
        tip: { storeSlug: 'adaezeprints', message: 'Thank you!', visibility: 'public' },
      },
      key(),
    );
    expect(order.type).toBe('tip');
    expect(order.item).toBeNull();
    expect(order.price.amountKobo).toBe(150_000);
    expect(order.fee.amountKobo).toBe(tipFeeKobo(150_000));
    expect(order.sellerNet.amountKobo).toBe(150_000 - tipFeeKobo(150_000));
    expect(order.tip?.thankYouNote).toBeNull();
    const paid = await pay(chidi, order.id);
    expect(paid.status).toBe('fulfilled');
    expect(paid.tip?.thankYouNote).toContain('Thank you');

    // Earnings: one tip entry with the fee on the amount paid.
    const adaeze = await as(ADAEZE);
    const tips = await adaeze.listEarningsTransactions({ type: 'tip' });
    const entry = tips.data.find((t) => t.tip?.orderId === order.id)!;
    expect(entry.type).toBe('tip');
    expect(entry.gross.amountKobo).toBe(150_000);
    expect(entry.fee.amountKobo).toBe(tipFeeKobo(150_000));
    expect(entry.feeLabel).toBe('5% + ₦10 per tip');
    expect(entry.order).toBeNull();
    // The seller's tip detail.
    const detail = await adaeze.getReceivedTip(order.id);
    expect(detail).toMatchObject({
      message: 'Thank you!',
      visibility: 'public',
      supporterName: 'Chidi',
    });
    expect(detail.earningsEntryId).toBe(entry.id);
  });

  it('duplicate taps (same key) create one order; failed and pending outcomes work', async () => {
    const { backend, as, key, pay } = setup();
    const chidi = await as(CHIDI);
    const k = key();
    const body = { type: 'tip' as const, amount: ngn(50_000), tip: { storeSlug: 'adaezeprints' } };
    const [a, b] = await Promise.all([chidi.createOrder(body, k), chidi.createOrder(body, k)]);
    expect(a.id).toBe(b.id);
    const failed = await pay(chidi, a.id, 'card_insufficient_funds');
    expect(failed.status).toBe('pending');
    expect(failed.payment?.status).toBe('failed');
    const pending = await pay(chidi, a.id, 'transfer_never_confirms');
    expect(pending.payment?.status).toBe('pending');
    expect(await backend.orders.fulfilmentCount(a.id)).toBe(0);
  });

  it('cannot tip yourself; tips off and the flag off refuse; minimum and cap enforced', async () => {
    const { as, key, flags } = setup();
    const adaeze = await as(ADAEZE);
    const chidi = await as(CHIDI);
    const tipTo = (api: typeof chidi, storeSlug: string, amountKobo: number) =>
      api.createOrder({ type: 'tip', amount: ngn(amountKobo), tip: { storeSlug } }, key());
    expect(await code(tipTo(adaeze, 'adaezeprints', 50_000))).toBe('CANNOT_TIP_SELF');
    expect(await code(tipTo(chidi, 'studysmartabuja', 50_000))).toBe('TIPS_DISABLED');
    expect(await code(tipTo(chidi, 'adaezeprints', 9_999))).toBe('AMOUNT_BELOW_MINIMUM');
    expect(await code(tipTo(chidi, 'adaezeprints', 50_000_001))).toBe('AMOUNT_TOO_HIGH');
    expect(await code(tipTo(chidi, 'adaezeprints', 10_000))).toBe('OK');
    flags.delete('tips');
    expect(await code(tipTo(chidi, 'adaezeprints', 50_000))).toBe('FEATURE_OFF');
    const settings = await chidi.getStoreTipSettings('adaezeprints');
    expect(settings.enabled).toBe(false);
  });

  it('tip settings come from the server; the owner sees isOwnStore', async () => {
    const { as, anon } = setup();
    const pub = await anon.getStoreTipSettings('adaezeprints');
    expect(pub.enabled).toBe(true);
    expect(pub.presets.map((p) => p.amountKobo)).toEqual([50_000, 100_000, 200_000, 500_000]);
    expect(pub.minimum.amountKobo).toBe(10_000);
    const adaeze = await as(ADAEZE);
    expect((await adaeze.getStoreTipSettings('adaezeprints')).isOwnStore).toBe(true);
    // Turning tips off (seller) and back on, with a note.
    const amaka = await as(AMAKA);
    expect((await amaka.updateMyTipSettings({ enabled: false })).enabled).toBe(false);
    expect((await anon.getStoreTipSettings('amakaskincare')).enabled).toBe(false);
    const saved = await amaka.updateMyTipSettings({ enabled: true, thankYouNote: 'Thanks!' });
    expect(saved).toMatchObject({ enabled: true, thankYouNote: 'Thanks!' });
  });

  it('Top Supporters: public paid tips only, ranks and names, no amounts', async () => {
    const { as, key, pay, anon } = setup();
    const page = await anon.listTopSupporters('adaezeprints');
    const names = page.data.map((s) => s.name);
    // Ngozi and Segun only tipped privately: never listed.
    expect(names).not.toContain('Ngozi');
    expect(names).not.toContain('Segun');
    expect(page.data[0]).toEqual({
      rank: 1,
      name: expect.any(String),
      avatarUrl: null,
      isYou: false,
    });
    expect(JSON.stringify(page)).not.toMatch(/amount|Kobo/i);
    expect(page.months[0]!.value).toBe(page.month.value);
    // A new private tip from Tunde never shows; a public one does.
    const tunde = await as(TUNDE);
    const priv = await tunde.createOrder(
      {
        type: 'tip',
        amount: ngn(10_000_000),
        tip: { storeSlug: 'adaezeprints', visibility: 'private' },
      },
      key(),
    );
    await pay(tunde, priv.id);
    expect((await anon.listTopSupporters('adaezeprints')).data.map((s) => s.name)).not.toContain(
      'Tunde',
    );
    const pub = await tunde.createOrder(
      {
        type: 'tip',
        amount: ngn(10_000_000),
        tip: { storeSlug: 'adaezeprints', visibility: 'public' },
      },
      key(),
    );
    await pay(tunde, pub.id);
    const after = await tunde.listTopSupporters('adaezeprints');
    expect(after.data[0]).toMatchObject({ rank: 1, name: 'Tunde', isYou: true });
  });

  it('screened words in a message answer MESSAGE_NOT_ALLOWED; a reported message reaches the admin queue', async () => {
    const { as, key, backend } = setup();
    const chidi = await as(CHIDI);
    expect(
      await code(
        chidi.createOrder(
          {
            type: 'tip',
            amount: ngn(50_000),
            tip: { storeSlug: 'adaezeprints', message: 'Buy leaked exam answers' },
          },
          key(),
        ),
      ),
    ).toBe('MESSAGE_NOT_ALLOWED');
    const adaeze = await as(ADAEZE);
    const report = await adaeze.createReport({
      target: { type: 'tip', id: 'ord_fx_tip_09' },
      reason: 'offensive',
    });
    expect(report.status).toBe('received');
    const queue = await backend.tips.adminList('open');
    expect(queue.map((q) => q.orderId)).toEqual(
      expect.arrayContaining(['ord_fx_tip_06', 'ord_fx_tip_09']),
    );
  });

  it('tips appear in analytics (Tips section) from the earnings entries', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const summary = await adaeze.getAnalyticsSummary(['tips_received', 'tippers'], {
      range: '30d',
    });
    const tips = summary.metrics.find((m) => m.key === 'tips_received');
    expect(tips?.value).toBeGreaterThan(0);
  });
});

describe('pay what you want (R1)', () => {
  it('the server enforces the minimum and charges the buyer’s amount; the fee is on it', async () => {
    const { as, key, pay, anon } = setup();
    const product = await anon.getPublicProduct('adaezeprints', 'adire-colouring-pages');
    expect(product.pricing).toMatchObject({ mode: 'pwyw', label: 'Pay what you want · from ₦500' });
    expect(product.price.amountKobo).toBe(50_000);
    const chidi = await as(CHIDI);
    const buy = (amountKobo: number) =>
      chidi.createOrder(
        { productId: product.id, expectedPrice: product.price, amount: ngn(amountKobo) },
        key(),
      );
    expect(await code(buy(49_999))).toBe('AMOUNT_BELOW_MINIMUM');
    expect(
      await code(chidi.createOrder({ productId: product.id, expectedPrice: product.price }, key())),
    ).toBe('VALIDATION_ERROR');
    const order = await buy(275_000);
    expect(order.price.amountKobo).toBe(275_000);
    expect(order.fee.amountKobo).toBe(platformFeeKobo(275_000));
    const paid = await pay(chidi, order.id);
    expect(paid.payment?.amount.amountKobo).toBe(275_000);
    const adaeze = await as(ADAEZE);
    const sale = (await adaeze.listEarningsTransactions({ type: 'sale' })).data.find(
      (t) => t.order?.id === order.id,
    )!;
    expect(sale.gross.amountKobo).toBe(275_000);
    expect(sale.fee.amountKobo).toBe(platformFeeKobo(275_000));
  });

  it('refunds use the amount paid', async () => {
    const { backend, as, key, pay, anon } = setup();
    const product = await anon.getPublicProduct('adaezeprints', 'adire-colouring-pages');
    const chidi = await as(CHIDI);
    const order = await chidi.createOrder(
      { productId: product.id, expectedPrice: product.price, amount: ngn(120_000) },
      key(),
    );
    await pay(chidi, order.id);
    const dispute = await chidi.createRefundRequest(order.id, {
      reason: 'cant_open',
      details: 'The file won’t open at all on my phone.',
    });
    await backend.disputes.adminDecide(dispute.id, 'refund', 'Broken file.');
    expect((await chidi.getOrder(order.id)).status).toBe('refunded');
    const facts = await backend.orders.refundFacts(order.id);
    expect(facts?.priceKobo).toBe(120_000);
  });

  it('with the flag off, a pwyw product sells as fixed at its suggested price', async () => {
    const { anon } = setup(['tips', 'bundles']);
    const product = await anon.getPublicProduct('adaezeprints', 'adire-colouring-pages');
    expect(product.pricing).toBeUndefined();
    expect(product.price.amountKobo).toBe(150_000);
  });

  it('a seller sets pay what you want: minimum ≥ ₦100, suggested ≥ minimum', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const draft = await adaeze.createProduct({ typeCode: 'A1', title: 'PWYW test' });
    expect(
      await code(adaeze.updateProduct(draft.id, { pricingMode: 'pwyw', minimumPrice: ngn(5_000) })),
    ).toBe('AMOUNT_BELOW_MINIMUM');
    expect(
      await code(
        adaeze.updateProduct(draft.id, {
          pricingMode: 'pwyw',
          minimumPrice: ngn(50_000),
          suggestedPrice: ngn(20_000),
        }),
      ),
    ).toBe('VALIDATION_ERROR');
    const saved = await adaeze.updateProduct(draft.id, {
      pricingMode: 'pwyw',
      minimumPrice: ngn(50_000),
      suggestedPrice: ngn(100_000),
    });
    expect(saved.pricing?.mode).toBe('pwyw');
    expect(saved.price?.amountKobo).toBe(50_000);
  });
});

describe('bundles (R1)', () => {
  it('buying a bundle unlocks every item; refunding it revokes every item', async () => {
    const { backend, as, key, pay, anon } = setup();
    const bundle = await anon.getPublicBundle('kolacreates', 'brand-in-a-box');
    expect(bundle.items).toHaveLength(5);
    expect(bundle.worth.amountKobo).toBe(bundle.items.reduce((t, i) => t + i.price.amountKobo, 0));
    expect(bundle.savingsLabel).toMatch(/^Save \d+%$/);
    const amaka = await as(AMAKA);
    const order = await amaka.createOrder(
      { type: 'bundle', bundleId: bundle.id, expectedPrice: bundle.price },
      key(),
    );
    expect(order.type).toBe('bundle');
    const paid = await pay(amaka, order.id);
    expect(paid.status).toBe('fulfilled');
    expect(paid.bundle?.items.every((i) => i.entitlementId)).toBe(true);
    const library = await amaka.listLibrary({ limit: 50 } as never);
    const fromBundle = library.data.filter((i) => i.bundle?.orderId === order.id);
    expect(fromBundle).toHaveLength(5);
    expect(await backend.orders.fulfilmentCount(order.id)).toBe(1);

    // Refund (the server's admin decision) revokes every item.
    const dispute = await amaka.createRefundRequest(order.id, {
      reason: 'cant_open',
      details: 'None of the files will open for me.',
    });
    await backend.disputes.adminDecide(dispute.id, 'refund', 'Files broken.');
    // A request goes to the seller first; the admin decides only after escalation in real
    // life, the mock's Dev tool decides directly.
    const after = await amaka.listLibrary({ limit: 50 } as never);
    const statuses = after.data.filter((i) => i.bundle?.orderId === order.id).map((i) => i.status);
    expect(statuses.every((s) => s === 'revoked')).toBe(true);
  });

  it('a buyer who owns part of a bundle sees it and pays the same price; owning all is refused', async () => {
    const { as, key } = setup();
    const chidi = await as(CHIDI);
    const kit = await chidi.getPublicBundle('adaezeprints', 'fashion-business-kit');
    expect(kit.viewer).toMatchObject({
      ownedCount: 2,
      itemCount: 3,
      ownershipLabel: 'You own 2 of 3',
    });
    expect(kit.viewer?.priceNote).toContain('stays the same');
    const starter = await chidi.getPublicBundle('adaezeprints', 'pattern-starter-pack');
    expect(starter.viewer?.ownsAll).toBe(true);
    expect(
      await code(
        chidi.createOrder(
          { type: 'bundle', bundleId: starter.id, expectedPrice: starter.price },
          key(),
        ),
      ),
    ).toBe('ALREADY_OWN_ALL');
    const order = await chidi.createOrder(
      { type: 'bundle', bundleId: kit.id, expectedPrice: kit.price },
      key(),
    );
    expect(order.price.amountKobo).toBe(kit.price.amountKobo);
    expect(order.bundle?.items.filter((i) => i.alreadyOwned)).toHaveLength(2);
  });

  it('builder rules: 2+ items, own live products only, no bundles or pwyw inside', async () => {
    const { as } = setup();
    const adaeze = await as(ADAEZE);
    const draft = await adaeze.createBundle({ title: 'Test bundle' });
    expect(await code(adaeze.updateBundle(draft.id, { productIds: ['prd_003'] }))).toBe(
      'BUNDLE_ITEM_NOT_OWNED_BY_SELLER',
    );
    expect(await code(adaeze.updateBundle(draft.id, { productIds: ['prd_036'] }))).toBe(
      'BUNDLE_ITEM_NOT_LIVE',
    );
    expect(await code(adaeze.updateBundle(draft.id, { productIds: ['bdl_002'] }))).toBe(
      'BUNDLE_CANNOT_CONTAIN_BUNDLE',
    );
    expect(await code(adaeze.updateBundle(draft.id, { productIds: ['prd_040'] }))).toBe(
      'BUNDLE_ITEM_PAY_WHAT_YOU_WANT',
    );
    await adaeze.updateBundle(draft.id, { productIds: ['prd_013'], price: ngn(300_000) });
    expect(await code(adaeze.publishBundle(draft.id))).toBe('BUNDLE_TOO_FEW_ITEMS');
    const saved = await adaeze.updateBundle(draft.id, { productIds: ['prd_013', 'prd_025'] });
    expect(saved.worth?.amountKobo).toBe(200_000 + 99_900);
    expect(saved.savingsLabel).toBeNull();
    const priced = await adaeze.updateBundle(draft.id, { price: ngn(200_000) });
    expect(priced.savingsLabel).toBe('Buyers save 33%');
    expect(priced.youReceive?.youReceive.amountKobo).toBe(200_000 - platformFeeKobo(200_000));
    expect((await adaeze.publishBundle(draft.id)).state).toBe('live');
  });

  it('flag off: every bundle endpoint answers 404', async () => {
    const { anon } = setup(['tips']);
    expect(await code(anon.getPublicBundle('kolacreates', 'brand-in-a-box'))).toBe('FEATURE_OFF');
    expect(await code(anon.listStoreBundles('kolacreates'))).toBe('FEATURE_OFF');
  });
});
