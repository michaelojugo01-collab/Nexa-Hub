import { createApiClient, type ApiError } from '@nexa/api-contract';
import {
  createMockFetch,
  memoryPersistence,
  MockAuthServer,
  MockLibraryServer,
  MockProductServer,
  MockStoreServer,
  MOCK_OTP_CODE,
} from '@nexa/mocks';

const BASE = 'https://test.nexahub.ng';
const CHIDI = '+2348055550000';

function setup(opts: { ttlSec?: number; stampMs?: number } = {}) {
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
    signedUrlTtlSec: () => opts.ttlSec ?? 300,
    stampMs: () => opts.stampMs ?? 0,
  });
  const fetch = createMockFetch({ server: auth, stores, products, library });
  const anon = createApiClient({ baseUrl: BASE, fetch });
  async function as(phone: string, deviceId = 'dev_phone_a') {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId });
    const client = createApiClient({
      baseUrl: BASE,
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    return { client, authorization: `Bearer ${s.accessToken}` };
  }
  return { as, library, advance: (ms: number) => (now += ms) };
}

const fail = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error('Expected the request to fail');
    },
    (e: ApiError) => e,
  );

describe('mock library server', () => {
  it('lists every access mode and state, newest first, without links or file URLs', async () => {
    const { as } = setup();
    const { client } = await as(CHIDI);
    const page = await client.listLibrary({ limit: 50 });
    // The F8 refund fixtures (ent_f…) are dated relative to now; the F5 ones are fixed.
    expect(page.data.map((i) => i.id).filter((id) => id.startsWith('ent_c'))).toEqual([
      'ent_c01',
      'ent_c02',
      'ent_c03',
      'ent_c04',
      'ent_c05',
      'ent_c06',
      'ent_c07',
      'ent_c08',
      'ent_c09',
      'ent_c10',
    ]);
    const kinds = new Set(page.data.map((i) => i.contentKind));
    expect([...kinds].sort()).toEqual(['audio', 'file', 'link', 'pdf', 'video']);
    expect(page.data.find((i) => i.id === 'ent_c09')!.status).toBe('expired');
    expect(page.data.find((i) => i.id === 'ent_c10')!.status).toBe('revoked');
    expect(page.data.find((i) => i.id === 'ent_c08')!.product.onSale).toBe(false);
    expect(JSON.stringify(page)).not.toMatch(/https?:\/\/(?!picsum)/);
  });

  it('paginates and filters by tab and search', async () => {
    const { as } = setup();
    const { client } = await as(CHIDI);
    const first = await client.listLibrary({ limit: 4 });
    expect(first.data).toHaveLength(4);
    const second = await client.listLibrary({ limit: 4, cursor: first.nextCursor! });
    const all = await client.listLibrary({ limit: 50 });
    expect(second.data[0]!.id).toBe(all.data[4]!.id);
    expect((await client.listLibrary({ tab: 'subscriptions' })).data).toEqual([]);
    expect((await client.listLibrary({ q: 'jamb' })).data.map((i) => i.id)).toEqual([
      'ent_c01',
      'ent_c04',
    ]);
  });

  it('gives a signed URL that only works on this device and stops after its expiry', async () => {
    const { as, library, advance } = setup({ ttlSec: 20 });
    const { client } = await as(CHIDI, 'dev_phone_a');
    const access = await client.getLibraryAccess('ent_c01');
    expect(access.contentKind).toBe('pdf');
    expect(access.watermark).toEqual({
      status: 'ready',
      label: 'Chidi Nwosu · +234 805 *** 0000 · 28 Nov 2026',
    });
    expect(await library.verifySignedUrl(access.url!, 'dev_phone_a')).toMatchObject({ ok: true });
    expect(await library.verifySignedUrl(access.url!, 'dev_phone_b')).toMatchObject({
      code: 'SIGNED_URL_INVALID',
    });
    expect(await library.verifySignedUrl(`${access.url}x`, 'dev_phone_a')).toMatchObject({
      ok: false,
    });
    advance(21_000);
    expect(await library.verifySignedUrl(access.url!, 'dev_phone_a')).toMatchObject({
      code: 'SIGNED_URL_EXPIRED',
    });
    const fresh = await client.getLibraryAccess('ent_c01');
    expect(await library.verifySignedUrl(fresh.url!, 'dev_phone_a')).toMatchObject({ ok: true });
  });

  it('returns WATERMARK_PENDING for a few seconds on the first open of a PDF', async () => {
    const { as, advance } = setup({ stampMs: 3000 });
    const { client } = await as('+2348031234567'); // Adaeze: ent_a01 is a PDF, not stamped yet
    const first = await fail(client.getLibraryAccess('ent_a01'));
    expect([first.status, first.code]).toEqual([409, 'WATERMARK_PENDING']);
    advance(1500);
    expect((await fail(client.getLibraryAccess('ent_a01'))).code).toBe('WATERMARK_PENDING');
    advance(1600);
    expect((await client.getLibraryAccess('ent_a01')).watermark.status).toBe('ready');
    // Cached: later opens are instant.
    expect((await client.getLibraryAccess('ent_a01')).url).toBeTruthy();
  });

  it('refuses a third device', async () => {
    const { as } = setup();
    const { client } = await as(CHIDI, 'dev_phone_a');
    const e = await fail(client.getLibraryAccess('ent_c06'));
    expect([e.status, e.code]).toEqual([409, 'DEVICE_LIMIT_REACHED']);
    // Two devices on another item: the second one is fine, the third is refused.
    await client.getLibraryAccess('ent_c02');
    const b = (await as(CHIDI, 'dev_phone_b')).client;
    await b.getLibraryAccess('ent_c02');
    const c = (await as(CHIDI, 'dev_phone_c')).client;
    expect((await fail(c.getLibraryAccess('ent_c02'))).code).toBe('DEVICE_LIMIT_REACHED');
  });

  it('removes a device once every 30 days', async () => {
    const { as, advance } = setup();
    const { client } = await as(CHIDI, 'dev_phone_a');
    const before = await client.listLibraryDevices('ent_c06');
    expect(before.data.map((d) => d.name)).toEqual(['Tecno Spark 20', 'iPhone 12']);
    expect(before).toMatchObject({ limit: 2, removalAvailableAt: null });
    const after = await client.removeLibraryDevice('ent_c06', 'dev_fixture_tecno');
    expect(after.data).toHaveLength(1);
    expect(after.removalAvailableAt).toBe('2026-12-28T10:00:00.000Z');
    await client.getLibraryAccess('ent_c06'); // this phone takes the free place
    const e = await fail(client.removeLibraryDevice('ent_c06', 'dev_fixture_iphone'));
    expect([e.code, e.message]).toEqual([
      'DEVICE_REMOVAL_LIMITED',
      'You can remove another device on 28 December.',
    ]);
    advance(30 * 86_400_000);
    await client.removeLibraryDevice('ent_c06', 'dev_fixture_iphone');
  });

  it('counts downloads, refuses over the limit, and resumes a download uncounted', async () => {
    const { as } = setup();
    const { client } = await as(CHIDI);
    const first = await client.requestLibraryDownload('ent_c05'); // 1 of 3 used before
    expect(first).toMatchObject({ counted: true, downloads: { used: 2, limit: 3 } });
    const resumed = await client.requestLibraryDownload('ent_c05', {
      downloadId: first.downloadId,
    });
    expect(resumed).toMatchObject({ counted: false, downloads: { used: 2, limit: 3 } });
    await client.requestLibraryDownload('ent_c05');
    const e = await fail(client.requestLibraryDownload('ent_c05'));
    expect([e.status, e.code]).toEqual([409, 'DOWNLOAD_LIMIT_REACHED']);
    expect((await fail(client.requestLibraryDownload('ent_c02'))).code).toBe('NOT_DOWNLOADABLE');
    // Opening in the app still works with no downloads left.
    expect((await client.getLibraryAccess('ent_c07')).url).toBeTruthy();
  });

  it('blocks revoked and expired items, and keeps unpublished products open', async () => {
    const { as } = setup();
    const { client } = await as(CHIDI);
    const revoked = await fail(client.getLibraryAccess('ent_c10'));
    expect([revoked.status, revoked.code]).toEqual([410, 'ENTITLEMENT_REVOKED']);
    const expired = await fail(client.getLibraryAccess('ent_c09'));
    expect([expired.status, expired.code, expired.message]).toEqual([
      403,
      'ENTITLEMENT_EXPIRED',
      'Your access to this item ended on 1 November.',
    ]);
    expect((await client.getLibraryAccess('ent_c08')).url).toBeTruthy();
    expect((await fail(client.getLibraryAccess('ent_nope'))).code).toBe('ENTITLEMENT_NOT_FOUND');
    // Someone else's entitlement looks the same as a missing one.
    expect((await fail(client.getLibraryAccess('ent_a01'))).code).toBe('ENTITLEMENT_NOT_FOUND');
  });

  it('returns the link only from the access endpoint', async () => {
    const { as } = setup();
    const { client } = await as(CHIDI);
    const list = await client.listLibrary({ limit: 50 });
    expect(JSON.stringify(list)).not.toContain('notion.so');
    const access = await client.getLibraryAccess('ent_c04');
    expect(access).toMatchObject({ contentKind: 'link', url: null, expiresAt: null });
    expect(access.link).toContain('notion.so');
  });

  it('keeps the newest progress (an old offline update does not win)', async () => {
    const { as } = setup();
    const { client } = await as(CHIDI);
    const saved = await client.saveLibraryProgress('ent_c01', {
      page: 9,
      pageCount: 12,
      clientUpdatedAt: '2026-11-28T09:00:00Z',
    });
    expect(saved.page).toBe(9);
    const stale = await client.saveLibraryProgress('ent_c01', {
      page: 2,
      pageCount: 12,
      clientUpdatedAt: '2026-11-27T09:00:00Z',
    });
    expect(stale.page).toBe(9);
    const media = await client.saveLibraryProgress('ent_c02', {
      positionSec: 7.5,
      durationSec: 10,
      clientUpdatedAt: '2026-11-28T09:00:00Z',
    });
    expect(media).toMatchObject({ positionSec: 7.5, page: null });
    const bad = await fail(
      client.saveLibraryProgress('ent_c01', { page: 40, pageCount: 12, clientUpdatedAt: 'x' }),
    );
    expect(bad.code).toBe('VALIDATION_ERROR');
  });

  it('records a report and shows its status on the item', async () => {
    const { as } = setup();
    const { client } = await as(CHIDI);
    const report = await client.createReport({
      productId: 'prd_002',
      entitlementId: 'ent_c01',
      reason: 'broken',
    });
    expect(report.status).toBe('received');
    const item = (await client.listLibrary({ q: 'physics' })).data[0]!;
    expect(item.report).toMatchObject({ id: report.id, status: 'received', reason: 'broken' });
  });

  it('simulates a purchase: newest first, with the stamp already started', async () => {
    const { as, library, advance } = setup({ stampMs: 1000 });
    const { client, authorization } = await as(CHIDI);
    const res = await library.simulatePurchase(authorization, 'prd_006');
    expect(res.status).toBe(200);
    const top = (await client.listLibrary({ limit: 1 })).data[0]!;
    expect(top.product.id).toBe('prd_006');
    advance(1000);
    expect((await client.getLibraryAccess(top.id)).watermark.status).toBe('ready');
  });
});
