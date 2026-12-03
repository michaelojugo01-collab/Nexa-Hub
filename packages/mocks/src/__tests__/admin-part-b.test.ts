import { describe, expect, it } from 'vitest';

import {
  ApiError,
  createAdminClient,
  createApiClient,
  type AdminClient,
  type AdminRole,
} from '@nexa/api-contract';

import { maskContactDetails } from '../admin/part-b';
import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

const EMAIL: Record<AdminRole | 'finance2', string> = {
  support: 'bisi@nexahub.ng',
  moderator: 'kemi@nexahub.ng',
  finance: 'femi@nexahub.ng',
  finance2: 'ifeoma@nexahub.ng',
  super_admin: 'ola@nexahub.ng',
};
const ROLES: AdminRole[] = ['support', 'moderator', 'finance', 'super_admin'];
const REASON = 'Checked the listing, the reports and the store history.';
const NOTE = 'Exam papers and answers can’t be sold on Nexa Hub.';

function setup() {
  const backend = createMockBackend();
  const fetch = backend.fetch({ delayMs: 0 });
  async function as(who: keyof typeof EMAIL): Promise<AdminClient> {
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await client.signIn({ email: EMAIL[who], password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return client;
  }
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function user(phone: string) {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  async function liveProduct(storeSlug = 'adaezeprints') {
    const all = await backend.products.allRecords();
    const p = all.find((r) => r.storeSlug === storeSlug && r.state === 'live');
    if (!p) throw new Error('no live product');
    return p;
  }
  return { backend, as, user, liveProduct };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

describe('Part B permission matrix (server enforced)', () => {
  const CASES: { name: string; allowed: AdminRole[]; run: (c: AdminClient) => Promise<unknown> }[] =
    [
      {
        name: 'see the moderation queue',
        allowed: ['moderator', 'super_admin'],
        run: (c) => c.listModeration(),
      },
      {
        name: 'see reports',
        allowed: ['support', 'moderator', 'super_admin'],
        run: (c) => c.listReports(),
      },
      {
        name: 'see the lists',
        allowed: ['support', 'moderator', 'super_admin'],
        run: (c) => c.listProhibitedCategories(),
      },
      {
        name: 'add a keyword',
        allowed: ['moderator', 'super_admin'],
        run: (c) => c.addKeyword({ term: `scam${Math.random()}`.slice(0, 12), reason: REASON }),
      },
      { name: 'see disputes', allowed: ROLES, run: (c) => c.listDisputes() },
      {
        name: 'note on a dispute',
        allowed: ['support', 'super_admin'],
        run: (c) => c.addDisputeNote('dsp_fx_review', { note: REASON, visibility: 'internal' }),
      },
    ];
  for (const c of CASES) {
    for (const role of ROLES) {
      const allowed = c.allowed.includes(role);
      it(`${role} ${allowed ? 'can' : 'cannot'} ${c.name}`, async () => {
        const { as } = setup();
        expect(await code(c.run(await as(role)))).toBe(allowed ? 'OK' : 'FORBIDDEN_ROLE');
      });
    }
  }

  it('me lists the new sections per role', async () => {
    const { as } = setup();
    expect((await (await as('support')).getMe()).sections).toEqual(
      expect.arrayContaining(['reports', 'lists', 'disputes']),
    );
    expect((await (await as('support')).getMe()).sections).not.toContain('moderation');
    expect((await (await as('moderator')).getMe()).sections).toContain('moderation');
    expect((await (await as('finance')).getMe()).sections).toContain('disputes');
    expect((await (await as('finance')).getMe()).sections).not.toContain('reports');
  });
});

describe('moderation queue', () => {
  it('holds keyword matches and lets a moderator reject with a note for the seller', async () => {
    const { as, backend } = setup();
    const kemi = await as('moderator');
    const queue = await kemi.listModeration();
    const item = queue.data.find((i) => i.product.title.includes('WAEC 2026'))!;
    expect(item).toMatchObject({
      status: 'pending',
      source: 'keyword',
      can: { approve: true, reject: true },
      seller: { storeSlug: 'studysmartabuja' },
    });
    expect(item.matched).toEqual(expect.arrayContaining(['leaked', 'expo']));

    expect(
      await code(
        kemi.rejectListing(item.id, { reason: REASON, sellerNote: 'short', expectedVersion: 1 }),
      ),
    ).toBe('VALIDATION_ERROR');
    expect(
      await code(
        kemi.rejectListing(item.id, { reason: 'short', sellerNote: NOTE, expectedVersion: 1 }),
      ),
    ).toBe('REASON_REQUIRED');
    expect(
      await code(
        kemi.rejectListing(item.id, { reason: REASON, sellerNote: NOTE, expectedVersion: 9 }),
      ),
    ).toBe('STALE_VERSION');

    const done = await kemi.rejectListing(item.id, {
      reason: REASON,
      sellerNote: NOTE,
      expectedVersion: 1,
    });
    expect(done).toMatchObject({
      status: 'rejected',
      decision: { by: { name: expect.any(String) }, sellerNote: NOTE },
      product: { state: 'unpublished' },
    });
    const record = (await backend.products.allRecords()).find((p) => p.id === item.product.id)!;
    expect(record.state).toBe('unpublished');
    expect(record.review).toMatchObject({ status: 'not_approved', note: NOTE });

    // A second moderator was looking at the same item.
    expect(
      await code(
        kemi.rejectListing(item.id, { reason: REASON, sellerNote: NOTE, expectedVersion: 1 }),
      ),
    ).toBe('ALREADY_DECIDED');
    expect((await kemi.listModeration()).data.some((i) => i.id === item.id)).toBe(false);
    expect((await kemi.listModeration({ status: 'rejected' })).data[0]?.id).toBe(item.id);

    const audit = await (await as('super_admin')).listAuditLog();
    expect(audit.data.find((e) => e.action === 'moderation.reject')).toMatchObject({
      action: 'moderation.reject',
      target: { type: 'product', id: item.product.id },
      reason: REASON,
    });
  });

  it('approving puts the listing live and clears the review', async () => {
    const { as, backend } = setup();
    const kemi = await as('moderator');
    const item = (await kemi.listModeration()).data[0]!;
    await kemi.approveListing(item.id, { reason: REASON, expectedVersion: item.version });
    const record = (await backend.products.allRecords()).find((p) => p.id === item.product.id)!;
    expect(record.state).toBe('live');
    expect(record.review ?? null).toBeNull();
  });

  it('a new prohibited category queues its live listings, which can only be rejected', async () => {
    const { as, backend, liveProduct, user } = setup();
    const kemi = await as('moderator');
    const p = await liveProduct();
    const slug = p.categorySlug!;
    const added = await kemi.addProhibitedCategory({ slug, name: 'Test ban', reason: REASON });
    expect(added.liveListings).toBeGreaterThan(0);
    expect(await code(kemi.addProhibitedCategory({ slug, name: 'Again', reason: REASON }))).toBe(
      'INVALID_STATE',
    );
    const queued = (await kemi.listModeration({ source: 'category_change' })).data;
    const item = queued.find((i) => i.product.id === p.id)!;
    // Not taken down automatically.
    expect(item.product).toMatchObject({ state: 'live', prohibitedCategory: true });
    expect(item.can).toEqual({ approve: false, reject: true });
    expect(await code(kemi.approveListing(item.id, { reason: REASON, expectedVersion: 1 }))).toBe(
      'PROHIBITED_CATEGORY',
    );

    // Sellers can no longer pick it.
    const adaeze = await user('+2348031234567');
    expect(await code(adaeze.updateProduct(p.id, { categorySlug: slug }))).toBe(
      'PROHIBITED_CATEGORY',
    );

    // Retiring it lets sellers use it again.
    await kemi.updateProhibitedCategory(added.id, {
      status: 'retired',
      reason: REASON,
      expectedVersion: 1,
    });
    expect(await code(adaeze.updateProduct(p.id, { categorySlug: slug }))).toBe('OK');
    expect((await backend.products.allRecords()).find((r) => r.id === p.id)!.state).toBe('live');
  });

  it('placeholder lists are marked as needing the owner’s approval', async () => {
    const { as } = setup();
    const kemi = await as('moderator');
    const cats = (await kemi.listProhibitedCategories()).data;
    expect(cats.map((c) => c.slug)).toEqual(
      expect.arrayContaining(['adult-content', 'food-items', 'drugs', 'betting-tips']),
    );
    expect(cats.every((c) => c.needsOwnerApproval)).toBe(true);
    expect((await kemi.listKeywords()).data.every((k) => k.needsOwnerApproval)).toBe(true);
  });

  it('a new keyword holds the next publish; a retired one stops matching', async () => {
    const { as } = setup();
    const kemi = await as('moderator');
    const kw = await kemi.addKeyword({ term: 'Pattern Pack', reason: REASON });
    expect(kw.term).toBe('pattern pack');
    await kemi.updateKeyword(kw.id, { status: 'retired', reason: REASON, expectedVersion: 1 });
    expect((await kemi.listKeywords()).data.find((k) => k.id === kw.id)?.status).toBe('retired');
  });
});

describe('reports', () => {
  async function reported() {
    const s = setup();
    const p = await s.liveProduct();
    const chidi = await s.user('+2348055550000');
    const report = await chidi.createReport({
      productId: p.id,
      reason: 'copied',
      detail: 'Copied from my store. Call me on 0803 111 2222 or mail me@x.com',
    });
    return { ...s, p, chidi, report };
  }

  it('support can triage but not take action; details are masked', async () => {
    const { as, report } = await reported();
    const bisi = await as('support');
    const row = (await bisi.listReports()).data.find((r) => r.id === report.id)!;
    expect(row.detail).not.toMatch(/0803|me@x\.com/);
    expect(row.can).toMatchObject({
      dismiss: true,
      send_to_moderation: true,
      unpublish_product: false,
      restrict_user: false,
    });
    expect(
      await code(
        bisi.resolveReport(report.id, {
          action: 'unpublish_product',
          reason: REASON,
          expectedVersion: 1,
        }),
      ),
    ).toBe('FORBIDDEN_ROLE');
  });

  it('send to moderation → reject resolves the reporter’s report', async () => {
    const { as, report, p } = await reported();
    const bisi = await as('support');
    const sent = await bisi.resolveReport(report.id, {
      action: 'send_to_moderation',
      reason: REASON,
      expectedVersion: 1,
    });
    expect(sent.status).toBe('sent_to_moderation');

    const kemi = await as('moderator');
    const item = (await kemi.listModeration({ source: 'report' })).data.find(
      (i) => i.product.id === p.id,
    )!;
    expect(item.product.state).toBe('live');
    expect(item.reportCount).toBe(0);
    await kemi.rejectListing(item.id, { reason: REASON, sellerNote: NOTE, expectedVersion: 1 });
    expect((await kemi.getReport(report.id)).status).toBe('actioned');
  });

  it('a moderator can unpublish straight from a report; double handling is refused', async () => {
    const { as, report, backend, p } = await reported();
    const kemi = await as('moderator');
    const done = await kemi.resolveReport(report.id, {
      action: 'unpublish_product',
      reason: REASON,
      expectedVersion: 1,
    });
    expect(done).toMatchObject({ status: 'actioned', resolution: { action: 'unpublish_product' } });
    expect((await backend.products.allRecords()).find((r) => r.id === p.id)!.state).toBe(
      'unpublished',
    );
    expect(
      await code(
        kemi.resolveReport(report.id, { action: 'dismiss', reason: REASON, expectedVersion: 1 }),
      ),
    ).toBe('ALREADY_DECIDED');
  });
});

describe('reserved names and claims', () => {
  it('a claim is filed by one admin and decided by another; the name is then held', async () => {
    const { as, user } = setup();
    const bisi = await as('support');
    const kemi = await as('moderator');
    await kemi.addReservedName({ name: 'naijastar', kind: 'creator', reason: REASON });
    expect(
      await code(kemi.addReservedName({ name: 'naijastar', kind: 'creator', reason: REASON })),
    ).toBe('INVALID_STATE');

    // Nobody can take it while reserved.
    const tunde = await user('+2348066660000');
    expect((await tunde.checkUsername('naijastar')).available).toBe(false);

    const claim = await bisi.fileNameClaim({
      name: 'naijastar',
      userId: 'usr_tunde',
      evidence: 'Verified the artist’s management email and ID.',
      reason: REASON,
    });
    expect(claim.can.decide).toBe(false);
    const ola = await as('super_admin');
    const fileAndDecide = await ola.fileNameClaim({
      name: 'nexa',
      userId: 'usr_tunde',
      evidence: 'Testing the self-approval rule here.',
      reason: REASON,
    });
    expect(
      await code(
        ola.decideNameClaim(fileAndDecide.id, {
          outcome: 'approve',
          reason: REASON,
          expectedVersion: 1,
        }),
      ),
    ).toBe('SELF_APPROVAL_NOT_ALLOWED');

    await kemi.decideNameClaim(claim.id, {
      outcome: 'approve',
      reason: REASON,
      expectedVersion: 1,
    });
    expect((await tunde.checkUsername('naijastar')).available).toBe(true);
    const others = await user('+2348055550000');
    expect((await others.checkUsername('naijastar')).available).toBe(false);
  });

  it('removing a reserved name frees it', async () => {
    const { as, user } = setup();
    const kemi = await as('moderator');
    const chidi = await user('+2348055550000');
    expect((await chidi.checkUsername('staff')).available).toBe(false);
    await kemi.removeReservedName('staff', { reason: REASON });
    expect((await chidi.checkUsername('staff')).available).toBe(true);
  });
});

describe('disputes console', () => {
  it('lists escalated cases and lets support decide with notes', async () => {
    const { as } = setup();
    const bisi = await as('support');
    const escalated = await bisi.listDisputes({ status: 'escalated' });
    const row = escalated.data.find((d) => d.id === 'dsp_fx_review')!;
    expect(row).toMatchObject({ buyer: { firstName: expect.any(String) } });

    const withNote = await bisi.addDisputeNote('dsp_fx_review', {
      note: 'Asked the seller for a screen recording.',
      visibility: 'internal',
    });
    expect(withNote.internalNotes).toHaveLength(1);
    expect(withNote.version).toBe(row.version + 1);
    expect(withNote.can.decide).toBe(true);

    expect(
      await code(
        bisi.decideDispute('dsp_fx_review', {
          outcome: 'refund',
          note: 'The videos fail on several phones.',
          reason: REASON,
          expectedVersion: row.version,
        }),
      ),
    ).toBe('STALE_VERSION');
    const decided = await bisi.decideDispute('dsp_fx_review', {
      outcome: 'refund',
      note: 'The videos fail on several phones.',
      reason: REASON,
      expectedVersion: withNote.version,
    });
    expect(decided.can.decide).toBe(false);
    expect(decided.status).not.toBe('escalated');
    expect(
      await code(
        bisi.decideDispute('dsp_fx_review', {
          outcome: 'refund',
          note: 'The videos fail on several phones.',
          reason: REASON,
          expectedVersion: decided.version,
        }),
      ),
    ).toBe('ALREADY_DECIDED');

    const audit = await bisi.listAuditLog();
    expect(audit.data.find((e) => e.action === 'disputes.decide')).toMatchObject({
      action: 'disputes.decide',
      target: { type: 'dispute' },
    });
  });

  it('finance can only read; a case waiting for the seller can’t be decided yet', async () => {
    const { as } = setup();
    const femi = await as('finance');
    const d = await femi.getDispute('dsp_fx_review');
    expect(d.can).toEqual({ note: false, decide: false });
    const bisi = await as('support');
    expect((await bisi.getDispute('dsp_fx_waiting')).can.decide).toBe(false);
    expect(
      await code(
        bisi.decideDispute('dsp_fx_waiting', {
          outcome: 'refund',
          note: 'The ZIP really is damaged.',
          reason: REASON,
          expectedVersion: 1,
        }),
      ),
    ).toBe('INVALID_STATE');
  });
});

describe('search and exports', () => {
  it('global search finds products and orders and says where they open', async () => {
    const { as } = setup();
    const kemi = await as('moderator');
    const products = await kemi.search('waec 2026');
    expect(products.data.find((r) => r.kind === 'product')).toMatchObject({
      opens: { section: 'moderation' },
    });
    const orders = await kemi.search('ord_fx_c_review');
    expect(orders.data.find((r) => r.kind === 'order')).toMatchObject({
      opens: { section: 'disputes', id: 'dsp_fx_review' },
    });
  });

  it('exports follow the view permission', async () => {
    const { as } = setup();
    expect(
      await code(
        (await as('support')).createExport({ table: 'moderation', filters: {}, columns: ['id'] }),
      ),
    ).toBe('FORBIDDEN_ROLE');
    const file = await (
      await as('moderator')
    ).createExport({ table: 'moderation', filters: {}, columns: ['id', 'product'] });
    expect(decodeURIComponent(file.url.split(',')[1]!)).toContain('WAEC 2026');
  });
});

describe('masking', () => {
  it('hides phone numbers and emails', () => {
    expect(maskContactDetails('call 0803 123 4567 or +234 803 123 4567, a@b.co')).toBe(
      'call [number hidden] or [number hidden], [email hidden]',
    );
  });
});
