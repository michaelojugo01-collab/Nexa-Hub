import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, createAdminClient, createApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R7 student marketplace in the mock server (proposed, `studentMarketplace`): campus-first
 * order, the badge only while verified, school-email and ID verification, the campus keyword
 * list, the original-work rule, services that can't be booked before R9, campus pickup and
 * hostel delivery at checkout (hostel and room only for the buyer and that seller), the
 * under-18 payout guard, and nothing at all while the flag is off.
 */
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const TEMI = '+2348081110000'; // verified UNILAG student seller
const DAYO = '+2348099990000'; // verified YABATECH student seller, under 18
const AMAKA = '+2348077770000'; // seller, not a student
const TUNDE = '+2348066660000'; // seller, not a student

const R7 = ['studentMarketplace', 'physicalProducts', 'physicalOrders'];
const REASON = 'Checked the student ID photo against the profile name.';

function setup(on: string[] = R7) {
  const flags = new Set(on);
  const backend = createMockBackend({ flagOn: (f) => flags.has(f) });
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });

  async function raw(token: string | null, method: string, path: string, body?: unknown) {
    const res = await fetch(`https://t${path}`, {
      method,
      headers: {
        'Idempotency-Key': key(),
        'content-type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();

    return { status: res.status, body: (text ? JSON.parse(text) : null) as any };
  }

  async function as(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    const api = createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    const call = (method: string, path: string, body?: unknown) =>
      raw(s.accessToken, method, path, body);
    return { api, call, userId: s.user.id };
  }

  async function admin(email: string) {
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await client.signIn({ email, password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    const call = (method: string, path: string, body?: unknown) => raw(token, method, path, body);
    return { client, call };
  }

  let n = 0;
  const key = () => `r7-test-key-${(n++).toString().padStart(8, '0')}`;
  return { backend, flags, raw, as, admin, key };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe('R7 flag off: nothing anywhere', () => {
  it('hides campuses, badges, services, student listings and the Home section', async () => {
    const t = setup(['physicalProducts', 'physicalOrders']);
    const chidi = await t.as(CHIDI);
    expect((await t.raw(null, 'GET', '/v1/campuses')).body.code).toBe(
      'STUDENT_MARKETPLACE_UNAVAILABLE',
    );
    expect((await chidi.call('GET', '/v1/me/student-verification')).status).toBe(404);
    expect((await chidi.call('GET', '/v1/student-marketplace?campusId=cmp_unilag')).status).toBe(
      404,
    );
    const types = await chidi.api.listProductTypes();
    expect(types.data.some((x) => x.kind === 'service')).toBe(false);
    const cats = await t.raw(null, 'GET', '/v1/discover/categories?limit=50');
    expect(JSON.stringify(cats.body)).not.toContain('campus');
    const home = await chidi.api.getDiscoverHome();
    expect(home.sections.some((s) => s.type === 'student_marketplace')).toBe(false);
    const text = JSON.stringify(home);
    expect(text).not.toContain('studentBadge');
    expect(text).not.toContain('temistudyhub');
    const search = await t.raw(null, 'GET', '/v1/search?q=economics%20notes');
    expect(JSON.stringify(search.body)).not.toContain('prd_c01');
    // A student seller still sells as before: no campus fields, no original-work rule.
    const temi = await t.as(TEMI);
    const own = await temi.api.getOwnProduct('prd_c01');
    expect(own.campusId).toBeUndefined();
    expect(own.originalWork).toBeUndefined();
    // Admin: no student sections, the queue answers unavailable.
    const ola = await t.admin('ola@nexahub.ng');
    const me = await ola.client.getMe();
    expect(me.sections).not.toContain('students');
    expect(me.sections).not.toContain('campuses');
    expect((await ola.call('GET', '/admin/v1/student-verifications')).status).toBe(404);
  });

  it('keeps payouts as before for an under-18 seller while the flag is off', async () => {
    const t = setup(['physicalProducts']);
    const dayo = await t.as(DAYO);
    const summary = await dayo.api.getEarningsSummary();
    expect(summary.noPayoutReason).not.toBe('adult_details_required');
    expect(summary.payoutGuard).toBeUndefined();
  });
});

describe('R7 campuses and campus-first order', () => {
  it('finds campuses by name, short name and state', async () => {
    const t = setup();
    const byShort = await t.raw(null, 'GET', '/v1/campuses?q=unilag');
    expect(byShort.body.data[0].id).toBe('cmp_unilag');
    const byState = await t.raw(null, 'GET', '/v1/campuses?state=lagos&limit=50');
    const ids = byState.body.data.map((c: { id: string }) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['cmp_unilag', 'cmp_lasu', 'cmp_yabatech']));
    expect(ids).not.toContain('cmp_ui');
    // Public campus data never includes the email domains.
    expect(JSON.stringify(byShort.body)).not.toContain('edu.ng');
  });

  it('puts UNILAG listings first for a UNILAG viewer, then the same city', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    await chidi.call('PUT', '/v1/me/campus', { campusId: 'cmp_unilag' });
    const mine = await chidi.call('GET', '/v1/me/campus');
    expect(mine.body.campus.id).toBe('cmp_unilag');
    const market = await chidi.call('GET', '/v1/student-marketplace');
    expect(market.status).toBe(200);
    const first = market.body.sections[0];
    expect(first.type).toBe('from_your_campus');
    for (const item of first.items) expect(item.campus.id).toBe('cmp_unilag');
    const nearby = market.body.sections.find((s: { type: string }) => s.type === 'nearby_campuses');
    for (const item of nearby.items) {
      expect(['cmp_lasu', 'cmp_yabatech', 'cmp_fceakoka']).toContain(item.campus.id);
    }
    expect(market.body.safetyTips.length).toBeGreaterThan(0);

    // Search: campus-first ranking (same campus, then same city, then everyone).
    const rank = (campusId: string | undefined) =>
      campusId === 'cmp_unilag'
        ? 0
        : campusId && ['cmp_lasu', 'cmp_yabatech', 'cmp_fceakoka'].includes(campusId)
          ? 1
          : campusId
            ? 2
            : 3;
    const page = await chidi.api.searchProducts({
      q: '',
      category: 'books',
      campus: 'cmp_unilag',
      limit: 50,
    });
    const ranks = page.data.map((p) => rank(p.campus?.id));
    expect(ranks.length).toBeGreaterThan(0);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);

    const onlyHere = await t.raw(
      null,
      'GET',
      '/v1/search?q=&kind=products&campus=cmp_unilag&campusScope=campus&limit=50',
    );
    expect(onlyHere.body.data.length).toBeGreaterThan(0);
    for (const p of onlyHere.body.data) expect(p.campus.id).toBe('cmp_unilag');

    // Home gets the Student marketplace section, UNILAG first.
    const home = await chidi.api.getDiscoverHome();
    const section = home.sections.find((s) => s.type === 'student_marketplace');
    expect(section).toBeDefined();
    expect(JSON.stringify(section)).toContain('UNILAG');
  });

  it('lists campus services under their own group', async () => {
    const t = setup();
    const top = await t.raw(null, 'GET', '/v1/discover/categories?limit=50');
    expect(top.body.data.some((c: { slug: string }) => c.slug === 'campus-services')).toBe(true);
    const group = await t.raw(null, 'GET', '/v1/discover/categories?group=campus-services');
    expect(group.body.data.map((c: { slug: string }) => c.slug)).toContain('campus-tutoring');
    const services = await t.raw(
      null,
      'GET',
      '/v1/search?q=&kind=products&category=campus-services&limit=50',
    );
    expect(services.body.data.length).toBeGreaterThan(0);
    for (const p of services.body.data) expect(p.kind).toBe('service');
  });
});

describe('R7 student badge', () => {
  it('shows only while verified, everywhere', async () => {
    const t = setup();
    const badgeOf = async (slug: string) =>
      (await t.raw(null, 'GET', `/v1/stores/${slug}`)).body.studentBadge ?? null;
    expect(await badgeOf('temistudyhub')).toMatchObject({ campusShortName: 'UNILAG' });
    expect(await badgeOf('seunnotes')).toBeNull(); // pending
    expect(await badgeOf('nnamdierrands')).toBeNull(); // rejected
    expect(await badgeOf('kolabooks')).toBeNull(); // expired
    expect(await badgeOf('adaezeprints')).toBeNull(); // not a student

    const search = await t.raw(null, 'GET', '/v1/search?q=microeconomics&kind=products');
    const notes = search.body.data.find((p: { id: string }) => p.id === 'prd_c01');
    expect(notes.store.studentBadge.label).toBe('UNILAG student');

    // Expiry removes the badge from every response.
    await t.backend.campus.devExpire('usr_temi');
    expect(await badgeOf('temistudyhub')).toBeNull();
    const again = await t.raw(null, 'GET', '/v1/search?q=microeconomics&kind=products');
    const after = again.body.data.find((p: { id: string }) => p.id === 'prd_c01');
    expect(after.store.studentBadge).toBeNull();
    const temi = await t.as(TEMI);
    expect((await temi.call('GET', '/v1/me/student-verification')).body.status).toBe('expired');
  });

  it('filters to verified student sellers', async () => {
    const t = setup();
    const res = await t.raw(
      null,
      'GET',
      '/v1/search?q=&kind=products&verifiedStudents=true&limit=50',
    );
    expect(res.body.data.length).toBeGreaterThan(0);
    for (const p of res.body.data) expect(p.store.studentBadge).not.toBeNull();
  });
});

describe('R7 verification by school email', () => {
  it('recognised domain, wrong code, then verified (email masked, never public)', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const before = await chidi.call('GET', '/v1/me/student-verification');
    expect(before.body.status).toBe('not_started');
    const noAge = await chidi.call('POST', '/v1/me/student-verification/email', {
      email: 'chidi.okafor@live.unilag.edu.ng',
    });
    expect(noAge.body.code).toBe('VALIDATION_ERROR');
    const start = await chidi.call('POST', '/v1/me/student-verification/email', {
      email: 'chidi.okafor@live.unilag.edu.ng',
      adult: true,
    });
    expect(start.status).toBe(200);
    expect(start.body.campus.id).toBe('cmp_unilag');
    const wrong = await chidi.call('POST', '/v1/me/student-verification/email/verify', {
      code: '000000',
    });
    expect(wrong.body.code).toBe('CODE_INVALID');
    const ok = await chidi.call('POST', '/v1/me/student-verification/email/verify', {
      code: MOCK_OTP_CODE,
    });
    expect(ok.body.status).toBe('verified');
    expect(ok.body.badge.label).toBe('UNILAG student');
    const text = JSON.stringify(ok.body);
    expect(text).not.toContain('chidi.okafor@');
    // The school email never appears in public responses.
    const store = await t.raw(null, 'GET', '/v1/search?q=chidi&kind=stores');
    expect(JSON.stringify(store.body)).not.toContain('unilag.edu.ng');
  });

  it('refuses an unrecognised domain', async () => {
    const t = setup();
    const chidi = await t.as(CHIDI);
    const res = await chidi.call('POST', '/v1/me/student-verification/email', {
      email: 'chidi@gmail.com',
      adult: true,
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('EMAIL_DOMAIN_NOT_RECOGNISED');
  });

  it('expires the code after 10 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
    const t = setup();
    const chidi = await t.as(CHIDI);
    await chidi.call('POST', '/v1/me/student-verification/email', {
      email: 'chidi@st.lasu.edu.ng',
      adult: true,
    });
    vi.setSystemTime(new Date('2026-12-21T10:11:00Z'));
    const res = await chidi.call('POST', '/v1/me/student-verification/email/verify', {
      code: MOCK_OTP_CODE,
    });
    expect(res.body.code).toBe('CODE_EXPIRED');
  });
});

describe('R7 verification by student ID (admin review)', () => {
  async function submit(t: ReturnType<typeof setup>, phone: string) {
    const who = await t.as(phone);
    const up = await who.call('POST', '/v1/me/student-verification/uploads', {
      kind: 'student_id_front',
      contentType: 'image/jpeg',
      sizeBytes: 200_000,
    });
    expect(up.status).toBe(201);
    const res = await who.call('POST', '/v1/me/student-verification/id', {
      campusId: 'cmp_unilag',
      frontUploadId: up.body.id,
      admissionLetterUploadId: null,
      adult: true,
    });
    expect(res.body.status).toBe('pending');
    return who;
  }

  it('pending → approved by support, audited, with a signed document link', async () => {
    const t = setup();
    const chidi = await submit(t, CHIDI);
    const bisi = await t.admin('bisi@nexahub.ng'); // support
    const list = await bisi.call('GET', '/admin/v1/student-verifications?status=pending');
    const row = list.body.data.find((v: { user: { id: string } }) => v.user.id === chidi.userId);
    expect(row.can.approve).toBe(true);
    const doc = await bisi.call(
      'POST',
      `/admin/v1/student-verifications/${row.id}/documents/${row.documents[0].id}/url`,
      { reason: REASON },
    );
    expect(doc.body.url).toContain('signature=');
    const noReason = await bisi.call('POST', `/admin/v1/student-verifications/${row.id}/approve`, {
      expectedVersion: row.version,
    });
    expect(noReason.body.code).toBe('REASON_REQUIRED');
    const ok = await bisi.call('POST', `/admin/v1/student-verifications/${row.id}/approve`, {
      reason: REASON,
      expectedVersion: row.version,
    });
    expect(ok.body.status).toBe('verified');
    expect((await chidi.call('GET', '/v1/me/student-verification')).body.status).toBe('verified');
    const audit = await bisi.client.listAuditLog({});
    expect(audit.data.some((a) => a.action === 'students.approve')).toBe(true);
    expect(audit.data.some((a) => a.action === 'students.document_open')).toBe(true);
  });

  it('pending → rejected with a message for the student; moderators can’t review', async () => {
    const t = setup();
    const chidi = await submit(t, CHIDI);
    const kemi = await t.admin('kemi@nexahub.ng'); // moderator
    expect((await kemi.call('GET', '/admin/v1/student-verifications')).body.code).toBe(
      'FORBIDDEN_ROLE',
    );
    const ola = await t.admin('ola@nexahub.ng');
    const list = await ola.call('GET', '/admin/v1/student-verifications?status=pending');
    const row = list.body.data.find((v: { user: { id: string } }) => v.user.id === chidi.userId);
    const res = await ola.call('POST', `/admin/v1/student-verifications/${row.id}/reject`, {
      reason: REASON,
      expectedVersion: row.version,
      studentMessage: 'The photo is cut off. Upload the whole front of your ID.',
    });
    expect(res.body.status).toBe('rejected');
    const mine = await chidi.call('GET', '/v1/me/student-verification');
    expect(mine.body.status).toBe('rejected');
    expect(JSON.stringify(mine.body)).toContain('The photo is cut off');
    expect(mine.body.badge ?? null).toBeNull();
  });
});

describe('R7 listings: original work, academic keywords, services', () => {
  async function draft(t: ReturnType<typeof setup>, title: string, description = '') {
    const temi = await t.as(TEMI);
    const p = await temi.api.createProduct({ typeCode: 'A1', title });
    await temi.api.updateProduct(p.id, {
      description,
      price: { amountKobo: 150_000, currency: 'NGN' },
    });
    // Ready the content the same way the fixtures are (the rule under test is the screening).
    const rec = (await t.backend.products.record(p.id))!;
    const ready = (await t.backend.products.record('prd_c01'))!;
    Object.assign(rec, {
      assets: ready.assets.map((a) => ({ ...a })),
      mainAssetId: ready.mainAssetId,
      coverAssetId: ready.coverAssetId,
      coverUrl: ready.coverUrl,
      rightsDeclaredAt: ready.rightsDeclaredAt,
    });
    return { temi, id: p.id };
  }

  it('requires the original-work tick from student sellers', async () => {
    const t = setup();
    const { temi, id } = await draft(t, 'ECO 202 summary notes');
    const own = await temi.api.getOwnProduct(id);
    expect(own.originalWork?.required).toBe(true);
    expect(await code(temi.api.publishProduct(id, 'public'))).toBe('ORIGINAL_WORK_REQUIRED');
    await temi.api.updateProduct(id, { originalWorkAccepted: true });
    const live = await temi.api.publishProduct(id, 'public');
    expect(live.state).toBe('live');
    // Non-students are not asked.
    const adaeze = await t.as(ADAEZE);
    const p = await adaeze.api.createProduct({ typeCode: 'A1', title: 'Print guide' });
    expect((await adaeze.api.getOwnProduct(p.id)).originalWork).toBeUndefined();
  });

  it('blocks ghostwriting and leaked exams, and flags assignment help for review', async () => {
    const t = setup();
    const { temi, id } = await draft(t, 'Final year project writing service');
    await temi.api.updateProduct(id, { originalWorkAccepted: true });
    const blocked = await temi.api.publishProduct(id, 'public').then(
      () => null,
      (e: ApiError) => e,
    );
    expect(blocked?.code).toBe('LISTING_BLOCKED_ACADEMIC');
    const after = await temi.api.getOwnProduct(id);
    expect(after.state).toBe('draft');
    expect(after.review?.status).toBe('not_approved');

    const leak = await draft(t, 'WAEC expo questions and answers');
    await leak.temi.api.updateProduct(leak.id, { originalWorkAccepted: true });
    expect(await code(leak.temi.api.publishProduct(leak.id, 'public'))).toBe(
      'LISTING_BLOCKED_ACADEMIC',
    );

    const help = await draft(t, 'Assignment help for MTH 101');
    await help.temi.api.updateProduct(help.id, { originalWorkAccepted: true });
    const held = await help.temi.api.publishProduct(help.id, 'public');
    expect(held.state).toBe('pending_review');

    // Both reach the moderation queue with their campus sources.
    const ola = await t.admin('ola@nexahub.ng');
    const queue = await ola.client.listModeration({ status: 'pending', limit: 100 });
    const sourceOf = (pid: string) => queue.data.find((i) => i.product.id === pid)?.source;
    expect(sourceOf(id)).toBe('academic_block');
    expect(sourceOf(help.id)).toBe('academic_flag');
    // Past questions stay allowed.
    const pq = await draft(t, 'ECO 101 past questions with worked solutions');
    await pq.temi.api.updateProduct(pq.id, { originalWorkAccepted: true });
    expect((await pq.temi.api.publishProduct(pq.id, 'public')).state).toBe('live');
  });

  it('lets only verified students create services; they show "Booking opens soon"', async () => {
    const t = setup();
    const amaka = await t.as(AMAKA);
    expect(await code(amaka.api.createProduct({ typeCode: 'E9', title: 'Tutoring' }))).toBe(
      'NOT_A_STUDENT',
    );
    const temi = await t.as(TEMI);
    const p = await temi.api.createProduct({ typeCode: 'E9', title: 'Statistics tutoring' });
    expect(p.kind).toBe('service');
    expect(p.service?.campus).toBe(true);
    expect(p.service?.booking.open).toBe(false);
    // Campus categories only, from the server's list (general ones wait for `services`).
    const cats = (await temi.api.listServiceCategories({ typeCode: 'E9' })).data;
    expect(cats).toHaveLength(7);
    expect(cats.every((c) => c.group === 'campus')).toBe(true);
    for (const slug of ['books', 'design-services']) {
      expect(await code(temi.api.updateProduct(p.id, { categorySlug: slug }))).toBe(
        'CATEGORY_NOT_ALLOWED',
      );
    }
    // Every other kind of service waits for R9.
    expect(await code(temi.api.createProduct({ typeCode: 'S1' }))).toBe('SERVICES_UNAVAILABLE');
    expect(
      await code(
        temi.api.updateProduct(p.id, {
          service: {
            packages: [
              {
                name: 'One',
                price: { amountKobo: 5_000, currency: 'NGN' },
                includes: ['x1'],
                deliveryDays: 1,
                revisions: 1,
              },
            ],
          },
        }),
      ),
    ).toBe('PRICE_TOO_LOW');
    const saved = await temi.api.updateProduct(p.id, {
      service: {
        format: 'in_person',
        area: 'UNILAG main library',
        packages: [
          {
            name: 'One hour',
            price: { amountKobo: 300_000, currency: 'NGN' },
            includes: ['One topic'],
            deliveryDays: 1,
            revisions: 1,
          },
          {
            name: 'Exam prep',
            price: { amountKobo: 1_000_000, currency: 'NGN' },
            includes: ['Four sessions'],
            deliveryDays: 7,
            revisions: 1,
          },
        ],
      },
    });
    expect(saved.service?.packages).toHaveLength(2);

    // Fixture services: browsable, never bookable before R9, no way to pay outside Nexa.
    const page = await t.raw(null, 'GET', '/v1/search?q=tutoring&kind=products');
    const service = page.body.data.find((x: { id: string }) => x.id === 'prd_c03');
    expect(service).toMatchObject({ kind: 'service', priceFrom: true, booking: { open: false } });
    const full = await t.raw(null, 'GET', `/v1/stores/temistudyhub/products/${service.slug}`);
    expect(full.body.service.booking).toEqual({
      open: false,
      message: expect.stringContaining('Booking opens soon'),
    });
    expect(JSON.stringify(service).toLowerCase()).not.toContain('whatsapp');

    // The server refuses to sell one, on its own or inside a bundle.
    const chidi = await t.as(CHIDI);
    expect(
      await code(
        chidi.api.createOrder(
          { productId: 'prd_c03', expectedPrice: service.price },
          'r7-service-order-0001',
        ),
      ),
    ).toBe('SERVICE_BOOKING_UNAVAILABLE');
  });

  it('with services on: campus services open for verified students, the rest for everyone', async () => {
    const t = setup([...R7, 'services']);
    const amaka = await t.as(AMAKA);
    // Not a student: any general service, never a campus one, by type or by category.
    expect(await code(amaka.api.createProduct({ typeCode: 'E9' }))).toBe('NOT_A_STUDENT');
    const design = await amaka.api.createProduct({ typeCode: 'S1', title: 'Flyer design' });
    expect(await code(amaka.api.updateProduct(design.id, { categorySlug: 'campus-hair' }))).toBe(
      'CATEGORY_NOT_ALLOWED',
    );
    expect(
      (await amaka.api.updateProduct(design.id, { categorySlug: 'design-services' })).categorySlug,
    ).toBe('design-services');
    const general = (await amaka.api.listServiceCategories({ typeCode: 'S1' })).data;
    expect(general.length).toBeGreaterThan(0);
    expect(general.every((c) => c.group === 'general')).toBe(true);

    const chidi = await t.as(CHIDI);
    const pay = (productId: string, packageId: string, amountKobo: number) =>
      chidi.api.createServiceOrder(
        { productId, packageId, expectedPrice: { amountKobo, currency: 'NGN' } },
        t.key(),
      );
    // Temi is verified: the R9 checkout takes over, and the order is an escrow order.
    const order = await pay('prd_c03', 'pkg_prd_c03_1', 300_000);
    expect(order.type).toBe('service');
    // Nnamdi was refused: the page stays, but nobody can book.
    const page = await t.raw(
      null,
      'GET',
      '/v1/stores/nnamdierrands/products/campus-errands-and-deliveries',
    );
    expect(page.body.service.booking).toMatchObject({ open: false });
    expect(await code(pay('prd_c13', 'pkg_prd_c13_1', 50_000))).toBe('SERVICE_BOOKING_UNAVAILABLE');
    // Turning the student marketplace off stops campus bookings, not the general ones.
    t.flags.delete('studentMarketplace');
    expect(await code(pay('prd_c03', 'pkg_prd_c03_1', 300_000))).toBe(
      'SERVICE_BOOKING_UNAVAILABLE',
    );
    expect((await pay('prd_s01', 'pkg_s01_1', 1_500_000)).type).toBe('service');
  });

  it('a campus service needs the original-work tick to publish', async () => {
    const t = setup();
    const temi = await t.as(TEMI);
    const p = await temi.api.getOwnProduct('prd_c03');
    await temi.api.unpublishProduct(p.id);
    await temi.api.updateProduct(p.id, { originalWorkAccepted: false });
    expect(await code(temi.api.republishProduct(p.id))).toBe('ORIGINAL_WORK_REQUIRED');
    await temi.api.updateProduct(p.id, { originalWorkAccepted: true });
    expect((await temi.api.republishProduct(p.id)).state).toBe('live');
  });
});

describe('R7 services and bundles', () => {
  it('refuses services and physical items in a bundle (they would sell without booking)', async () => {
    const t = setup([...R7, 'bundles']);
    const temi = await t.as(TEMI);
    const bundle = await temi.api.createBundle({ title: 'Study pack' });
    for (const id of ['prd_c03', 'prd_c02']) {
      expect(await code(temi.api.updateBundle(bundle.id, { productIds: [id] }))).toBe(
        'BUNDLE_ITEM_NOT_DIGITAL',
      );
    }
  });
});

describe('R7 campus pickup and hostel delivery', () => {
  async function cart(t: ReturnType<typeof setup>) {
    const chidi = await t.as(CHIDI);
    await chidi.api.clearCart();
    await chidi.api.addCartItem({ productId: 'prd_c02', quantity: 1 });
    const quotes = await chidi.api.quoteDelivery({ addressId: null });
    return { chidi, quotes };
  }

  it('offers approved pickup points and hostel delivery with the server’s fee', async () => {
    const t = setup();
    const { quotes } = await cart(t);
    const pickups = quotes.data.filter((q) => q.campus?.kind === 'campus_pickup');
    expect(pickups.map((q) => q.campus?.pickupPoint?.id).sort()).toEqual([
      'pp_unilag_library',
      'pp_unilag_main_gate',
    ]);
    for (const q of pickups) expect(q.method).toBe('pickup');
    const hostel = quotes.data.find((q) => q.campus?.kind === 'hostel_delivery')!;
    expect(hostel.method).toBe('seller_delivery');
    expect(hostel.fee).toEqual({ amountKobo: 50_000, currency: 'NGN' });
    expect(hostel.campus?.hostels).toContain('Jaja Hall');
    expect(hostel.campus?.safetyTips.length).toBeGreaterThan(0);
  });

  it('needs the hostel and room, which only the buyer and seller see', async () => {
    const t = setup();
    const { chidi, quotes } = await cart(t);
    const hostel = quotes.data.find((q) => q.campus?.kind === 'hostel_delivery')!;
    const base = { cartVersion: quotes.cartVersion, quoteId: hostel.id, addressId: null };
    expect(await code(chidi.api.createPhysicalOrder(base, t.key()))).toBe('HOSTEL_REQUIRED');
    expect(
      await code(
        chidi.api.createPhysicalOrder(
          { ...base, hostelDelivery: { hostel: 'Somewhere Else', room: 'A1' } },
          t.key(),
        ),
      ),
    ).toBe('HOSTEL_REQUIRED');
    const order = await chidi.api.createPhysicalOrder(
      { ...base, hostelDelivery: { hostel: 'Jaja Hall', room: 'B204' } },
      t.key(),
    );
    const { paymentId } = await chidi.api.payOrder(order.id, 'card');
    await t.backend.orders.simulateCheckout(paymentId, 'card_success');

    const buyer = await chidi.api.getOrder(order.id);
    expect(JSON.stringify(buyer)).toContain('B204');
    const temi = await t.as(TEMI);
    // Like an address: the seller gets it only after accepting.
    const before = await temi.api.getPhysicalSale(order.id);
    expect(JSON.stringify(before)).not.toContain('B204');
    expect(before.fulfilment.campus?.hostelDelivery).toBeNull();
    await temi.api.acceptPhysicalSale(order.id, t.key());
    const sale = await temi.api.getPhysicalSale(order.id);
    expect(sale.fulfilment.campus?.hostelDelivery).toEqual({ hostel: 'Jaja Hall', room: 'B204' });

    // Admins see it masked; public pages, search and notifications never carry it.
    const adminView = await t.backend.physicalOrders.adminView(order.id);
    expect(JSON.stringify(adminView)).not.toContain('B204');
    expect(JSON.stringify(adminView)).not.toContain('Jaja Hall');
    const product = await t.raw(
      null,
      'GET',
      '/v1/stores/temistudyhub/products/used-lipsey-economics-textbook',
    );
    expect(JSON.stringify(product.body)).not.toContain('Jaja Hall');
    const search = await t.raw(null, 'GET', '/v1/search?q=lipsey&kind=products');
    expect(JSON.stringify(search.body)).not.toContain('Jaja Hall');
    const notes = JSON.stringify(await temi.api.listNotifications({}));
    expect(notes).not.toContain('B204');
    expect(notes).not.toContain('Jaja Hall');
  });

  it('refuses campus delivery options from sellers who aren’t verified students', async () => {
    const t = setup();
    const adaeze = await t.as(ADAEZE);
    const p = await adaeze.api.createProduct({ typeCode: 'H1', title: 'Campus tote' });
    const res = await adaeze.api
      .updateProduct(p.id, {
        physical: {
          delivery: {
            useStoreDefaults: false,
            options: [
              {
                kind: 'campus_pickup',
                areas: [],
                fee: null,
                etaDays: null,
                note: null,
                pickupPointIds: ['pp_unilag_main_gate'],
              },
            ],
          },
        },
      })
      .then(
        () => null,
        (e: ApiError) => e,
      );
    expect(res?.code).toBe('NOT_A_STUDENT');
  });
});

describe('R7 under-18 sellers', () => {
  it('can browse and buy, keep earning, and payouts wait for an adult', async () => {
    const t = setup();
    const dayo = await t.as(DAYO);
    expect((await dayo.api.getDiscoverHome()).sections.length).toBeGreaterThan(0);
    await dayo.api.clearCart();
    const cart = await dayo.api.addCartItem({ productId: 'prd_c02', quantity: 1 });
    expect(cart.itemCount).toBe(1);
    const summary = await dayo.api.getEarningsSummary();
    expect(summary.noPayoutReason).toBe('adult_details_required');
    expect(summary.payoutGuard?.code).toBe('PAYOUT_REQUIRES_ADULT');
    expect(summary.nextPayout).toBeNull();
    const put = await dayo.call('PUT', '/v1/payout-account', { resolveId: 'x' });
    expect(put.body.code).toBe('PAYOUT_REQUIRES_ADULT');
    // An adult student is not affected.
    const temi = await t.as(TEMI);
    expect((await temi.api.getEarningsSummary()).payoutGuard).toBeUndefined();
  });
});

describe('R7 admin campuses and keyword lists', () => {
  it('lists campus keywords (block and flag) and manages campuses as super-admin only', async () => {
    const t = setup();
    const ola = await t.admin('ola@nexahub.ng');
    const campusWords = await ola.call('GET', '/admin/v1/lists/keywords?list=campus');
    const terms = campusWords.body.data as { term: string; action: string }[];
    expect(terms.find((k) => k.term === 'ghostwriting')?.action).toBe('block');
    expect(terms.find((k) => k.term === 'assignment help')?.action).toBe('flag');
    expect(terms.some((k) => k.term === 'past questions')).toBe(false);

    const bisi = await t.admin('bisi@nexahub.ng');
    expect((await bisi.call('GET', '/admin/v1/campuses')).body.code).toBe('FORBIDDEN_ROLE');
    const unilag = (await ola.call('GET', '/admin/v1/campuses/cmp_unilag')).body;
    expect(unilag.emailDomains.every((d: { confirmed: boolean }) => !d.confirmed)).toBe(true);
    const hostel = await ola.call('PATCH', '/admin/v1/campuses/cmp_unilag', {
      reason: REASON,
      expectedVersion: unilag.version,
      pickupPoints: [{ name: 'Jaja Hall lobby', kind: 'other_public' }],
    });
    expect(hostel.body.code).toBe('VALIDATION_ERROR');
    const saved = await ola.call('PATCH', '/admin/v1/campuses/cmp_unilag', {
      reason: REASON,
      expectedVersion: unilag.version,
      emailDomains: [{ domain: 'live.unilag.edu.ng', confirmed: true }],
    });
    expect(saved.body.emailDomains).toEqual([{ domain: 'live.unilag.edu.ng', confirmed: true }]);
    const stale = await ola.call('PATCH', '/admin/v1/campuses/cmp_unilag', {
      reason: REASON,
      expectedVersion: unilag.version,
      name: 'University of Lagos, Akoka',
    });
    expect(stale.body.code).toBe('STALE_VERSION');
  });

  it('a suggested pickup point is offered to buyers only once approved', async () => {
    const t = setup();
    const temi = await t.as(TEMI);
    const room = await temi.call('POST', '/v1/campuses/cmp_unilag/pickup-point-suggestions', {
      name: 'Moremi Hall room 12',
      kind: 'other_public',
    });
    expect(room.status).toBe(400);
    const s = await temi.call('POST', '/v1/campuses/cmp_unilag/pickup-point-suggestions', {
      name: 'Faculty of Arts car park',
      kind: 'faculty',
    });
    expect(s.body.status).toBe('suggested');
    const listed = await t.raw(null, 'GET', '/v1/campuses/cmp_unilag/pickup-points');
    expect(listed.body.data.some((p: { id: string }) => p.id === s.body.id)).toBe(false);
    // The seller who suggested it sees it waiting; another signed-in person doesn't.
    const mine = await temi.api.listPickupPoints('cmp_unilag');
    expect(mine.data.find((p) => p.id === s.body.id)?.status).toBe('suggested');
    const chidi = await t.as(CHIDI);
    const theirs = await chidi.api.listPickupPoints('cmp_unilag');
    expect(theirs.data.some((p) => p.id === s.body.id)).toBe(false);
    const ola = await t.admin('ola@nexahub.ng');
    const c = (await ola.call('GET', '/admin/v1/campuses/cmp_unilag')).body;
    await ola.call('PATCH', '/admin/v1/campuses/cmp_unilag', {
      reason: REASON,
      expectedVersion: c.version,
      pickupPoints: [{ id: s.body.id, status: 'approved' }],
    });
    const after = await t.raw(null, 'GET', '/v1/campuses/cmp_unilag/pickup-points');
    expect(after.body.data.some((p: { id: string }) => p.id === s.body.id)).toBe(true);
  });
});

describe('R7 under-18 payouts: a verified date of birth wins (owner, 2026-12-22)', () => {
  const RETRY = 'Trying this payout again after the bank returned it.';

  it('blocks a seller whose verified date of birth is under 18, whatever they said', async () => {
    const t = setup();
    const temi = await t.as(TEMI); // told us 18 or older
    expect((await temi.api.getEarningsSummary()).payoutGuard).toBeUndefined();
    await t.backend.compliance.seedTier1('usr_temi', false);
    const s = await temi.api.getEarningsSummary();
    expect(s.noPayoutReason).toBe('adult_details_required');
    expect(s.payoutGuard?.code).toBe('PAYOUT_REQUIRES_ADULT');
    expect(s.tierLimit).toBeNull();
    // Not only students.
    await t.backend.compliance.seedTier1('usr_tunde', false);
    const tunde = await t.as(TUNDE);
    expect((await tunde.api.getEarningsSummary()).noPayoutReason).toBe('adult_details_required');
  });

  it('lets a verified adult be paid even if they told us they were under 18', async () => {
    const t = setup();
    const dayo = await t.as(DAYO);
    expect((await dayo.api.getEarningsSummary()).payoutGuard).toBeDefined();
    await t.backend.compliance.seedTier1('usr_dayo', true);
    expect((await dayo.api.getEarningsSummary()).payoutGuard).toBeUndefined();
  });

  it('holds a payout that was already scheduled, and releases it for an adult', async () => {
    const t = setup();
    const e = t.backend.earnings;
    await e.addTestAccount('usr_tunde', 'Tunde Bakare');
    await e.addTestSale('usr_tunde', 1_000_000);
    await e.advanceDays(4);
    const planned = await e.scheduleTestPayout('usr_tunde');
    expect(planned).not.toBeNull();
    await t.backend.compliance.seedTier1('usr_tunde', false);
    await e.advanceDays(5);
    const tunde = await t.as(TUNDE);
    const waiting = (await tunde.api.listPayouts()).data.find((p) => p.id === planned!.id)!;
    expect(waiting.status).toBe('scheduled');
    expect(waiting.notice).toMatch(/under 18/);
    expect((await e.runPayout('usr_tunde', 'paid')).payout).toBeNull();
    await t.backend.compliance.seedTier1('usr_tunde', true);
    const paid = (await tunde.api.listPayouts()).data.find((p) => p.id === planned!.id)!;
    expect(paid.status).toBe('paid');
  });

  it('holds a failed payout: no automatic retry and none from the admin panel', async () => {
    const t = setup();
    const e = t.backend.earnings;
    await e.addTestAccount('usr_tunde', 'Tunde Bakare');
    await e.addTestSale('usr_tunde', 1_000_000);
    await e.advanceDays(4);
    const failed = (await e.runPayout('usr_tunde', 'failed_then_paid')).payout!;
    await t.backend.compliance.seedTier1('usr_tunde', false);
    await e.advanceDays(3);
    const by = { id: 'adm_x', name: 'Test' } as never;
    const record = (await e.adminPayout(failed.id))!.record;
    expect(record.status).not.toBe('paid');
    expect(e.payoutActionsFor(record).retry).toBe(false);
    const res = await e.adminPayoutAction(failed.id, 'retry', by, RETRY);
    expect('error' in res && res.error.code).toBe('PAYOUT_REQUIRES_ADULT');
  });

  it('holds back sales and referral pay together, and never asks them to verify', async () => {
    const t = setup([...R7, 'referrals']);
    const e = t.backend.earnings;
    await e.addTestAccount('usr_dayo', 'Dayo');
    await e.addTestSale('usr_dayo', 1_000_000);
    await e.addR8Entry({
      userId: 'usr_dayo',
      type: 'referral',
      amountKobo: 250_000,
      availableAt: 0,
      onHold: false,
      note: 'Referral',
      r8: {},
    } as never);
    await e.advanceDays(4);
    const run = await e.runPayout('usr_dayo', 'paid');
    expect(run).toMatchObject({ payout: null, reason: 'adult_details_required' });
    const dayo = await t.as(DAYO);
    const programme = await dayo.api.getMyReferrals();
    expect(programme.payNote).toMatch(/from age 18/);
    expect(programme.payNoteAction).toBeNull();
    const list = (await dayo.api.getOnboarding()).checklist;
    expect(list?.items.some((i) => i.id === 'verify')).toBe(false);
  });

  it('changes nothing while the flag is off', async () => {
    const t = setup(['physicalProducts']);
    await t.backend.compliance.seedTier1('usr_tunde', false);
    const tunde = await t.as(TUNDE);
    const s = await tunde.api.getEarningsSummary();
    expect(s.payoutGuard).toBeUndefined();
    expect(s.noPayoutReason).not.toBe('adult_details_required');
  });
});

describe('R7 the student hears about their ID', () => {
  it.each(['approve', 'reject'] as const)('sends one private notification: %s', async (outcome) => {
    const t = setup();
    const pending = (await t.backend.campus.devPending())[0]!;
    await t.backend.campus.devDecide(pending.id, outcome);
    const log = (await t.backend.notifications.deliveryLog()).filter(
      (n) => n.event === 'student_id_decided' && n.userId === pending.userId,
    );
    expect(log.filter((n) => n.channel === 'in_app' && n.result === 'sent')).toHaveLength(1);
    expect(log.some((n) => n.channel === 'sms' && n.result === 'sent')).toBe(false);
    const text = JSON.stringify(log);
    expect(text).toMatch(outcome === 'approve' ? /verified student/ : /couldn’t confirm/);
    expect(text).not.toMatch(/blurry|@/); // no reason, no school email
  });
});
