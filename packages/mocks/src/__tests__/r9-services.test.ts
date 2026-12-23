import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient, type ServicePackageInput } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';
import { platformFeeKobo } from '../orders/fees';
import { SAMPLE_SERVICE_ORDER_IDS, seedServiceOrders } from '../services/seed';

/**
 * R9 services and escrow in the mock server (money rules; the owner reviews these): checkout
 * by package at the server's price; the seller's share sits in escrow (`escrow_hold`) from
 * payment; it is released ONLY when the buyer approves a delivery or 72 hours pass after the
 * latest delivery (each delivery restarts the timer); revisions are limited by the package;
 * refunds (decline, late, no brief) are full and only from escrow; the ledger stays equal to
 * Earnings to the kobo.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';

const LOGO = 'prd_s01'; // Basic ₦15,000 3d 1 rev; Standard ₦30,000 5d 2 rev; Premium ₦60,000 7d 3 rev
const CALL = 'prd_s03'; // no brief questions; ₦20,000 5d 0 rev
const BASIC = 'pkg_s01_1';
const STANDARD = 'pkg_s01_2';
const HOUR = 3_600_000;

const BRIEF = [
  { questionId: 'rq_s01_1', text: 'Chidi’s Chops' },
  { questionId: 'rq_s01_2', text: 'Small chops in Surulere. Bold and friendly.' },
];

function setup(on: string[] = ['services']) {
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
  const key = () => `r9-test-key-${(n++).toString().padStart(8, '0')}`;
  const hours = (h: number) => backend.earnings.advanceTime(h * HOUR);

  async function buy(api: Api, productId = LOGO, packageId = BASIC, priceKobo = 1_500_000) {
    const order = await api.createServiceOrder(
      { productId, packageId, expectedPrice: { amountKobo: priceKobo, currency: 'NGN' } },
      key(),
    );
    const { paymentId } = await api.payOrder(order.id, 'card');
    await backend.orders.simulateCheckout(paymentId, 'card_success');
    return api.getOrder(order.id);
  }

  async function deliver(seller: Api, id: string, message = 'Here it is.') {
    return seller.deliverServiceOrder(id, { message, fileIds: [], links: [] }, key());
  }

  async function sale(seller: Api, id: string) {
    const page = await seller.listEarningsTransactions({ limit: 50 });
    return page.data.find((t) => t.order?.id === id && t.type === 'sale');
  }

  return { backend, flags, as, key, hours, buy, deliver, sale };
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

describe('R9 services: listings', () => {
  it('lists service types and categories only while the flag is on', async () => {
    const t = setup([]);
    const adaeze = await t.as(ADAEZE);
    expect((await adaeze.listProductTypes()).data.some((x) => x.kind === 'service')).toBe(false);
    await rejects(adaeze.listServiceCategories(), 'FEATURE_OFF');
    await rejects(adaeze.createProduct({ typeCode: 'S1' }), 'FEATURE_OFF');
    t.flags.add('services');
    expect((await adaeze.listProductTypes()).data.filter((x) => x.kind === 'service')).toHaveLength(
      2,
    );
    const cats = await adaeze.listServiceCategories();
    // Campus categories (R7) come with the student marketplace.
    expect(cats.data.every((c) => c.group === 'general')).toBe(true);
    t.flags.add('studentMarketplace');
    const all = await adaeze.listServiceCategories();
    expect(all.data.some((c) => c.group === 'campus')).toBe(true);
  });

  it('hides services from buyers while the flag is off', async () => {
    const t = setup([]);
    const chidi = await t.as(CHIDI);
    await rejects(chidi.getPublicProduct('adaezeprints', 'custom-logo-design'), 'NOT_FOUND');
    t.flags.add('services');
    const p = await chidi.getPublicProduct('adaezeprints', 'custom-logo-design');
    expect(p.kind).toBe('service');
    expect(p.price.amountKobo).toBe(1_500_000); // the lowest package
    expect(p.priceFrom).toBe(true);
    expect(p.service?.packages).toHaveLength(3);
    expect(p.service?.packages[0]?.youReceive).toBeNull(); // never shown to buyers
    expect(p.images).toHaveLength(3);
  });

  it('builds a service within the limits and publishes it', async () => {
    const t = setup();
    const adaeze = await t.as(ADAEZE);
    const draft = await adaeze.createProduct({ typeCode: 'S2', title: 'Instagram page audit' });
    expect(draft.kind).toBe('service');
    expect(draft.categorySlug).toBeNull();
    const pkg = (over: Partial<ServicePackageInput> = {}): ServicePackageInput => ({
      name: 'Audit',
      price: { amountKobo: 1_000_000, currency: 'NGN' },
      deliveryDays: 3,
      revisions: 1,
      includes: ['A written report'],
      ...over,
    });
    await rejects(
      adaeze.updateProduct(draft.id, {
        service: { packages: [pkg({ price: { amountKobo: 9_000, currency: 'NGN' } })] },
      }),
      'PRICE_TOO_LOW',
    );
    await rejects(
      adaeze.updateProduct(draft.id, {
        service: { packages: [pkg({ price: { amountKobo: 50_000_100, currency: 'NGN' } })] },
      }),
      'PRICE_TOO_HIGH',
    );
    await rejects(
      adaeze.updateProduct(draft.id, { service: { packages: [pkg({ deliveryDays: 31 })] } }),
      'VALIDATION_ERROR',
    );
    await rejects(
      adaeze.updateProduct(draft.id, { service: { packages: [pkg({ revisions: 6 })] } }),
      'VALIDATION_ERROR',
    );
    await rejects(
      adaeze.updateProduct(draft.id, { service: { packages: [pkg({ retainer: true })] } }),
      'FEATURE_OFF',
    );
    await rejects(
      adaeze.updateProduct(draft.id, {
        service: {
          requirements: Array.from({ length: 11 }, () => ({
            kind: 'short_text' as const,
            prompt: 'Your page?',
            required: true,
          })),
        },
      }),
      'VALIDATION_ERROR',
    );
    await rejects(
      adaeze.updateProduct(draft.id, {
        service: {
          requirements: [{ kind: 'choice', prompt: 'Which?', required: true, options: ['One'] }],
        },
      }),
      'VALIDATION_ERROR',
    );
    await rejects(
      adaeze.updateProduct(draft.id, { categorySlug: 'business' }),
      'CATEGORY_NOT_ALLOWED',
    );

    const updated = await adaeze.updateProduct(draft.id, {
      categorySlug: 'social-services',
      service: {
        format: 'files',
        packages: [
          pkg(),
          pkg({ name: 'Audit and plan', price: { amountKobo: 2_500_000, currency: 'NGN' } }),
        ],
        requirements: [{ kind: 'short_text', prompt: 'Your Instagram handle', required: true }],
      },
    });
    expect(updated.service?.packages.map((p) => p.youReceive?.amountKobo)).toEqual([
      1_000_000 - platformFeeKobo(1_000_000),
      2_500_000 - platformFeeKobo(2_500_000),
    ]);
    expect(updated.price?.amountKobo).toBe(1_000_000);
    // No gallery image yet.
    await rejects(adaeze.publishProduct(draft.id, 'public'), 'COVER_REQUIRED');
  });
});

describe('R9 services: checkout and escrow', () => {
  it('charges the package price the server holds, once per key', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    await rejects(
      chidi.createServiceOrder(
        {
          productId: LOGO,
          packageId: BASIC,
          expectedPrice: { amountKobo: 1_000_000, currency: 'NGN' },
        },
        t.key(),
      ),
      'PACKAGE_UNAVAILABLE',
    );
    await rejects(
      chidi.createServiceOrder(
        {
          productId: LOGO,
          packageId: 'pkg_nope',
          expectedPrice: { amountKobo: 1_500_000, currency: 'NGN' },
        },
        t.key(),
      ),
      'PACKAGE_UNAVAILABLE',
    );
    await rejects(
      adaeze.createServiceOrder(
        {
          productId: LOGO,
          packageId: BASIC,
          expectedPrice: { amountKobo: 1_500_000, currency: 'NGN' },
        },
        t.key(),
      ),
      'CANNOT_BUY_OWN_SERVICE',
    );
    await rejects(
      chidi.createOrder(
        { productId: LOGO, expectedPrice: { amountKobo: 1_500_000, currency: 'NGN' } },
        t.key(),
      ),
      'USE_SERVICE_CHECKOUT',
    );

    const key = t.key();
    const body = {
      productId: LOGO,
      packageId: BASIC,
      expectedPrice: { amountKobo: 1_500_000, currency: 'NGN' as const },
    };
    const a = await chidi.createServiceOrder(body, key);
    const b = await chidi.createServiceOrder(body, key);
    expect(b.id).toBe(a.id);
    expect(a.status).toBe('pending_payment');
    expect(a.type).toBe('service');
    expect(a.service?.stage).toBe('awaiting_payment');
    expect(a.service?.can.pay).toBe(true);
    expect(a.price.amountKobo).toBe(1_500_000);
    expect(a.fee.amountKobo).toBe(platformFeeKobo(1_500_000));
    await rejects(
      chidi.createServiceOrder(
        { ...body, packageId: STANDARD, expectedPrice: { amountKobo: 3_000_000, currency: 'NGN' } },
        key,
      ),
      'IDEMPOTENCY_CONFLICT',
    );
  });

  it('holds the seller’s share in escrow from payment, never in pending or available', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const before = await adaeze.getEarningsSummary();
    const o = await t.buy(chidi);
    expect(o.status).toBe('paid_in_escrow');
    expect(o.service?.stage).toBe('needs_requirements');
    expect(o.service?.money.state).toBe('in_escrow');
    expect(o.service?.money.amount.amountKobo).toBe(1_500_000);
    const net = 1_500_000 - platformFeeKobo(1_500_000);
    const s = await adaeze.getEarningsSummary();
    expect(s.inEscrow?.amountKobo).toBe(net);
    expect(s.pending.amountKobo).toBe(before.pending.amountKobo);
    expect(s.available.amountKobo).toBe(before.available.amountKobo);
    const entry = await t.sale(adaeze, o.id);
    expect(entry?.status).toBe('in_escrow');
    expect(entry?.availableAt).toBeNull();
    expect(entry?.releaseLabel).toMatch(/escrow/i);
    // The seller sees their share, the buyer the price.
    const seen = await adaeze.getServiceSale(o.id);
    expect(seen.service.money.amount.amountKobo).toBe(net);
    expect(seen.service.package.youReceive?.amountKobo).toBe(net);
  });

  it('never releases before approval or the timer, however long the work takes', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.buy(chidi);
    await t.hours(24 * 30); // a month with no brief
    expect((await t.sale(adaeze, o.id))?.status).toBe('in_escrow');
    await chidi.saveServiceRequirements(o.id, { answers: BRIEF, submit: true });
    await t.hours(24 * 30); // a month late
    expect((await chidi.getOrder(o.id)).service?.late).toBe(true);
    expect((await t.sale(adaeze, o.id))?.status).toBe('in_escrow');
    await rejects(chidi.approveServiceOrder(o.id), 'NOT_DELIVERED');
  });
});

describe('R9 services: the brief', () => {
  it('saves for later, refuses a submit with required answers missing, then starts the clock', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.buy(chidi);
    expect(o.service?.can.submitRequirements).toBe(true);
    expect(o.service?.dueAt).toBeNull();
    await rejects(t.deliver(adaeze, o.id), 'REQUIREMENTS_MISSING');

    const saved = await chidi.saveServiceRequirements(o.id, {
      answers: [{ questionId: 'rq_s01_1', text: 'Chidi’s Chops' }],
      submit: false,
    });
    expect(saved.service?.requirements.savedAt).not.toBeNull();
    expect(saved.service?.stage).toBe('needs_requirements');
    await rejects(
      chidi.saveServiceRequirements(o.id, {
        answers: [{ questionId: 'rq_s01_1', text: 'x' }],
        submit: true,
      }),
      'REQUIREMENTS_MISSING',
    );
    await rejects(
      chidi.saveServiceRequirements(o.id, {
        answers: [{ questionId: 'rq_s01_3', choices: ['Neon'] }],
        submit: false,
      }),
      'VALIDATION_ERROR',
    );
    const sent = await chidi.saveServiceRequirements(o.id, { answers: BRIEF, submit: true });
    expect(sent.service?.stage).toBe('in_progress');
    const due = Date.parse(sent.service!.dueAt!);
    expect(due - Date.parse(sent.service!.requirements.submittedAt!)).toBe(3 * 24 * HOUR);
    await rejects(
      chidi.saveServiceRequirements(o.id, { answers: BRIEF, submit: true }),
      'REQUIREMENTS_ALREADY_SENT',
    );
    // The seller reads it.
    const r = await adaeze.getServiceRequirements(o.id);
    expect(r.answers.find((a) => a.questionId === 'rq_s01_1')?.text).toBe('Chidi’s Chops');
  });

  it('starts the clock at payment when there are no questions', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const o = await t.buy(chidi, CALL, 'pkg_s03_1', 2_000_000);
    expect(o.service?.stage).toBe('in_progress');
    expect(o.service?.dueAt).not.toBeNull();
  });
});

describe('R9 services: delivery, approval and the 72-hour timer', () => {
  async function delivered() {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.buy(chidi);
    await chidi.saveServiceRequirements(o.id, { answers: BRIEF, submit: true });
    const d = await t.deliver(adaeze, o.id);
    return { t, chidi, adaeze, id: o.id, d };
  }

  it('the buyer approves: released at once, exactly once', async () => {
    const { chidi, adaeze, id, d } = await delivered();
    expect(d.service.stage).toBe('delivered');
    const order = await chidi.getOrder(id);
    expect(order.service?.can.approve).toBe(true);
    expect(
      Date.parse(order.service!.autoReleaseAt!) - Date.parse(d.service.deliveries[0]!.at),
    ).toBe(72 * HOUR);
    const before = await adaeze.getEarningsSummary();
    const approved = await chidi.approveServiceOrder(id);
    expect(approved.status).toBe('released');
    expect(approved.service?.stage).toBe('completed');
    expect(approved.service?.money.state).toBe('released');
    const after = await adaeze.getEarningsSummary();
    const net = 1_500_000 - platformFeeKobo(1_500_000);
    expect(after.available.amountKobo - before.available.amountKobo).toBe(net);
    expect(after.inEscrow?.amountKobo ?? 0).toBe((before.inEscrow?.amountKobo ?? 0) - net);
    await rejects(chidi.approveServiceOrder(id), 'ALREADY_RELEASED');
    await rejects(
      chidi.requestServiceRevision(id, { note: 'Change the colours please.' }),
      'ALREADY_RELEASED',
    );
  });

  it.each(['the buyer approves', 'the 72-hour timer'] as const)(
    'R8: the referral commission is asked for once, on release: %s',
    async (how) => {
      const { t, chidi, id } = await delivered();
      const asked: string[] = [];
      t.backend.earnings.onEvent((e) => {
        if (e.type === 'other_sale') asked.push(e.entryId);
      });
      await t.hours(71.9);
      await chidi.getOrder(id);
      expect(asked).toHaveLength(0);
      if (how === 'the buyer approves') await chidi.approveServiceOrder(id);
      await t.hours(1);
      await chidi.getOrder(id);
      await chidi.getOrder(id);
      expect(asked).toHaveLength(1);
    },
  );

  it('R7: released service money still waits when the seller is under 18', async () => {
    const { t, chidi, id } = await delivered();
    await chidi.approveServiceOrder(id);
    t.flags.add('studentMarketplace');
    const user = await (await t.as(ADAEZE)).getMe();
    await t.backend.compliance.seedTier1(user.id, false);
    const run = await t.backend.earnings.runPayout(user.id, 'paid');
    expect(run.payout).toBeNull();
    expect(run.reason).toBe('adult_details_required');
  });

  it('the buyer stays silent: released automatically after 72 hours, not a minute before', async () => {
    const { t, chidi, adaeze, id } = await delivered();
    await t.hours(71.9);
    expect((await t.sale(adaeze, id))?.status).toBe('in_escrow');
    await t.hours(0.2);
    expect((await t.sale(adaeze, id))?.status).not.toBe('in_escrow');
    const o = await chidi.getOrder(id);
    expect(o.status).toBe('released');
    expect(o.service?.timeline.some((e) => e.type === 'auto_approved')).toBe(true);
    await rejects(chidi.approveServiceOrder(id), 'CONFIRM_WINDOW_CLOSED');
  });

  it('a revision stops the timer and a new delivery restarts it (R9-D1)', async () => {
    const { t, chidi, adaeze, id } = await delivered();
    await t.hours(70);
    const r = await chidi.requestServiceRevision(id, { note: 'Please make the letters bigger.' });
    expect(r.service?.stage).toBe('revision');
    expect(r.service?.autoReleaseAt).toBeNull();
    expect(r.service?.revisions.left).toBe(0);
    // Revision due: 3 days, or the package time if shorter (Basic: 3 days).
    await t.hours(24 * 10); // the old timer would have fired long ago
    expect((await t.sale(adaeze, id))?.status).toBe('in_escrow');
    const again = await t.deliver(adaeze, id, 'Bigger letters.');
    expect(again.service.deliveries).toHaveLength(2);
    await t.hours(71);
    expect((await t.sale(adaeze, id))?.status).toBe('in_escrow');
    await rejects(
      chidi.requestServiceRevision(id, { note: 'One more change please.' }),
      'NO_REVISIONS_LEFT',
    );
    await t.hours(1.1);
    expect((await chidi.getOrder(id)).status).toBe('released');
  });

  it('only the right delivery calls are allowed', async () => {
    const { t, chidi, adaeze, id } = await delivered();
    await rejects(t.deliver(adaeze, id), 'ORDER_NOT_DELIVERABLE'); // already delivered
    await rejects(chidi.requestServiceRevision(id, { note: 'short' }), 'VALIDATION_ERROR');
    const amaka = await t.as(AMAKA);
    await rejects(amaka.getServiceSale(id), 'NOT_FOUND');
    await rejects(amaka.getOrder(id), 'NOT_FOUND');
  });

  it('the same delivery key twice delivers once', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.buy(chidi);
    await chidi.saveServiceRequirements(o.id, { answers: BRIEF, submit: true });
    const key = t.key();
    const body = {
      message: 'Done',
      fileIds: [],
      links: [{ url: 'https://example.com/logo', label: null }],
    };
    await adaeze.deliverServiceOrder(o.id, body, key);
    const again = await adaeze.deliverServiceOrder(o.id, body, key);
    expect(again.service.deliveries).toHaveLength(1);
    await rejects(
      adaeze.deliverServiceOrder(o.id, { ...body, message: 'Other' }, key),
      'IDEMPOTENCY_CONFLICT',
    );
  });
});

describe('R9 services: files', () => {
  it('uploads within the limits; delivered files open for the buyer through a 10-minute link', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.buy(chidi);
    await rejects(
      chidi.requestServiceFileUpload({
        orderId: o.id,
        purpose: 'requirement',
        fileName: 'a.exe',
        contentType: 'application/x-msdownload',
        sizeBytes: 10,
      }),
      'FILE_TYPE_NOT_ALLOWED',
    );
    await rejects(
      chidi.requestServiceFileUpload({
        orderId: o.id,
        purpose: 'requirement',
        fileName: 'a.pdf',
        contentType: 'application/pdf',
        sizeBytes: 51 * 1024 * 1024,
      }),
      'FILE_TOO_LARGE',
    );
    // The buyer can't upload a delivery, the seller can't before the brief.
    await rejects(
      chidi.requestServiceFileUpload({
        orderId: o.id,
        purpose: 'delivery',
        fileName: 'a.pdf',
        contentType: 'application/pdf',
        sizeBytes: 10,
      }),
      'NOT_FOUND',
    );
    await chidi.saveServiceRequirements(o.id, { answers: BRIEF, submit: true });
    const ticket = await adaeze.requestServiceFileUpload({
      orderId: o.id,
      purpose: 'delivery',
      fileName: 'logo.zip',
      contentType: 'application/zip',
      sizeBytes: 1_000,
    });
    await rejects(
      adaeze.deliverServiceOrder(o.id, { message: 'Here', fileIds: [ticket.uploadId] }, t.key()),
      'ASSET_NOT_READY',
    );
    // Not delivered yet: the buyer can't open it.
    await t.backend.services.receiveFile(ticket.uploadId, 'mock://f');
    await rejects(chidi.getServiceFileAccess(o.id, ticket.uploadId), 'NOT_FOUND');
    await adaeze.deliverServiceOrder(
      o.id,
      { message: 'Here', fileIds: [ticket.uploadId] },
      t.key(),
    );
    const access = await chidi.getServiceFileAccess(o.id, ticket.uploadId);
    expect(Math.round((Date.parse(access.expiresAt) - t.backend.earnings.now()) / 1000)).toBe(600);
    expect(access.fileName).toBe('logo.zip');
  });
});

describe('R9 services: refunds from escrow (full, never after release)', () => {
  it('the seller may decline within 24 hours of payment', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const late = await t.buy(chidi);
    await t.hours(25);
    await rejects(
      adaeze.declineServiceOrder(late.id, { reason: 'too_busy' }),
      'DECLINE_WINDOW_CLOSED',
    );
    const o = await t.buy(chidi);
    const before = await adaeze.getEarningsSummary();
    const declined = await adaeze.declineServiceOrder(o.id, { reason: 'too_busy' });
    expect(declined.status).toBe('refunded');
    expect(declined.service.money.state).toBe('refunded');
    const after = await adaeze.getEarningsSummary();
    const net = 1_500_000 - platformFeeKobo(1_500_000);
    expect(after.inEscrow?.amountKobo ?? 0).toBe((before.inEscrow?.amountKobo ?? 0) - net);
    expect(after.available.amountKobo).toBe(before.available.amountKobo); // sale and refund net to 0
  });

  it('the buyer may cancel 24 hours after a missed due date, until the seller delivers', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.buy(chidi);
    await chidi.saveServiceRequirements(o.id, { answers: BRIEF, submit: true });
    await t.hours(3 * 24 + 1); // late by an hour
    const e = await rejects(chidi.cancelLateServiceOrder(o.id), 'SELLER_LATE');
    expect(e.details?.cancelableAt).toBeTruthy();
    await t.hours(24);
    expect((await chidi.getOrder(o.id)).service?.can.cancelLate).toBe(true);
    const cancelled = await chidi.cancelLateServiceOrder(o.id);
    expect(cancelled.status).toBe('refunded');
    await rejects(t.deliver(adaeze, o.id), 'ORDER_NOT_DELIVERABLE');
  });

  it('the seller may cancel when no brief arrives in 7 days', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.buy(chidi);
    await rejects(adaeze.cancelServiceOrderNoBrief(o.id), 'NO_BRIEF_NOT_YET');
    await t.hours(7 * 24);
    expect((await adaeze.cancelServiceOrderNoBrief(o.id)).status).toBe('refunded');
  });

  it('refunds go back the full price (R9-D3, fee returned)', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.buy(chidi);
    await adaeze.declineServiceOrder(o.id, { reason: 'other' });
    const page = await adaeze.listEarningsTransactions({ limit: 50 });
    const refund = page.data.find((x) => x.order?.id === o.id && x.type === 'refund');
    expect(refund?.gross.amountKobo).toBe(-1_500_000);
    expect(refund?.fee.amountKobo).toBe(-platformFeeKobo(1_500_000));
    // A problem can't be reported on a refunded order.
    expect((await chidi.getRefundEligibility(o.id)).allowed).toBe(false);
  });
});

describe('R9 services: seller inbox, notes and notifications', () => {
  it('tabs count by stage and notes go on the timeline', async () => {
    const t = setup();
    const adaeze = await t.as(ADAEZE);
    const chidi = await t.as(CHIDI);
    await seedServiceOrders(t.backend);
    const page = await adaeze.listServiceSales({ tab: 'needs_requirements' });
    expect(page.counts).toMatchObject({
      needs_requirements: 1,
      in_progress: 1,
      delivered: 1,
      revisions: 1,
      completed: 1,
      disputed: 0,
    });
    expect(page.data[0]?.id).toBe('ord_sv_brief');
    const noted = await adaeze.addServiceSaleNote('ord_sv_working', { text: 'Starting today.' });
    expect(noted.service.timeline.at(-1)?.type).toBe('note');
    await rejects(
      chidi.addServiceOrderNote('ord_sv_working', { text: 'x'.repeat(1001) }),
      'VALIDATION_ERROR',
    );
    const asked = await chidi.addServiceOrderNote('ord_sv_working', { text: 'Blue, please.' });
    expect(asked.service!.timeline.at(-1)?.type).toBe('note');
    // No order chat: notes only; no phone numbers or emails in the service part.
    const json = JSON.stringify((await chidi.getOrder('ord_sv_working')).service);
    expect(json).not.toMatch(/\+234|@/);
  });

  it('tells the seller and the buyer at each step', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const o = await t.buy(chidi);
    await chidi.saveServiceRequirements(o.id, { answers: BRIEF, submit: true });
    await t.deliver(adaeze, o.id);
    await t.hours(49);
    await chidi.getOrder(o.id);
    const sellerEvents = (await adaeze.listNotifications({ limit: 50 })).data.map((n) => n.event);
    const buyerEvents = (await chidi.listNotifications({ limit: 50 })).data.map((n) => n.event);
    expect(sellerEvents).toEqual(
      expect.arrayContaining(['service_order_new', 'service_requirements_submitted']),
    );
    expect(buyerEvents).toEqual(
      expect.arrayContaining(['service_delivered', 'service_auto_approve_soon']),
    );
    await t.hours(24);
    await chidi.getOrder(o.id);
    expect((await adaeze.listNotifications({ limit: 50 })).data.map((n) => n.event)).toContain(
      'service_released',
    );
  });

  it('seeds one sample order per stage, once, and hides service orders while the flag is off', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    expect((await seedServiceOrders(t.backend)).added).toBe(5);
    expect((await seedServiceOrders(t.backend)).added).toBe(0);
    const stages = await Promise.all(
      SAMPLE_SERVICE_ORDER_IDS.map(async (id) => (await chidi.getOrder(id)).service?.stage),
    );
    expect(stages).toEqual([
      'needs_requirements',
      'in_progress',
      'delivered',
      'revision',
      'completed',
    ]);
    t.flags.delete('services');
    expect((await chidi.listOrders()).data.some((o) => o.type === 'service')).toBe(false);
  });
});

describe('R9 services: Dev tools', () => {
  it('approve, stay silent and use all revisions', async () => {
    const t = setup();
    await seedServiceOrders(t.backend);
    const s = t.backend.services;
    expect(await s.devUseAllRevisions('ord_sv_delivered')).toBe(true);
    const rec = await s.recordOf('ord_sv_delivered');
    expect(rec?.revisionsUsed).toBe(rec?.pkg.revisions);
    expect(await s.devStaySilent('ord_sv_delivered')).toBe(true);
    expect((await s.recordOf('ord_sv_delivered'))?.money).toBe('released');
    expect(await s.devApprove('ord_sv_brief')).toBe(false); // not delivered: nothing released
  });
});

describe('R9 services: the ledger', () => {
  it('escrow, release and refund keep the journal equal to Earnings to the kobo', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const adaeze = await t.as(ADAEZE);
    const check = async () => {
      const s = await adaeze.getEarningsSummary();
      const j = await t.backend.earnings.ledger();
      expect(j.totals().balanced).toBe(true);
      expect(j.balance('escrow_hold', 'usr_adaeze')).toBe(
        (s.inEscrow?.amountKobo ?? 0) + (s.onHold?.amountKobo ?? 0),
      );
      expect(j.balance('seller_pending', 'usr_adaeze')).toBe(s.pending.amountKobo);
      expect(
        j.balance('seller_available', 'usr_adaeze') + j.balance('payouts_clearing', 'usr_adaeze'),
      ).toBe(s.available.amountKobo);
    };
    await seedServiceOrders(t.backend);
    await check();
    const o = await t.buy(chidi);
    await adaeze.declineServiceOrder(o.id, { reason: 'too_busy' });
    await check();
    await chidi.approveServiceOrder('ord_sv_delivered');
    await check();
    await t.hours(24 * 8); // the revision order is late; nothing releases
    await check();
    await t.backend.earnings.runPayout('usr_adaeze', 'paid');
    await check();
  });
});
