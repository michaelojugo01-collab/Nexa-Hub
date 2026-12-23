import { beforeAll, describe, expect, it } from 'vitest';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * Operations no other test calls (audit C-03). Each is asked for once, as someone who may, so its answer
 * is checked against the contract (`contract-setup.ts`). What the rules do is tested elsewhere.
 */
const send = createMockBackend({
  flagOn: () => true,
  seedReferrals: true,
  seedInbox: true,
}).fetch();
const PHONES = {
  adaeze: '+2348031234567',
  chidi: '+2348055550000',
  kemi: '+2348098880000',
  tolu: '+2348022220000',
};
type Who = keyof typeof PHONES | 'admin' | 'guest';
type Json = Record<string, any>;
const tokens: Partial<Record<Who, string>> = {};
let refreshToken = '';

async function call(who: Who, method: string, path: string, body?: unknown): Promise<Json> {
  const res = await send(`https://t${path}`, {
    method,
    headers: {
      ...(tokens[who] ? { Authorization: `Bearer ${tokens[who]}` } : {}),
      'Idempotency-Key': `key-${method}-${path}`,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  if (res.status >= 300) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text ? (JSON.parse(text) as Json) : {};
}
const first = async (who: Who, path: string, key = 'data') =>
  ((await call(who, 'GET', path))[key] as Json[])[0]!;

beforeAll(async () => {
  for (const [who, phone] of Object.entries(PHONES)) {
    const { challengeId } = await call('guest', 'POST', '/v1/auth/otp/request', {
      phone,
      channel: 'sms',
    });
    const s = await call('guest', 'POST', '/v1/auth/otp/verify', {
      challengeId,
      code: MOCK_OTP_CODE,
      deviceId: 'd',
    });
    tokens[who as Who] = s.accessToken;
    if (who === 'tolu') refreshToken = s.refreshToken;
  }
  const { twoStepToken } = await call('guest', 'POST', '/admin/v1/auth/sign-in', {
    email: 'ola@nexahub.ng',
    password: 'nexa-admin',
  });
  const admin = await call('guest', 'POST', '/admin/v1/auth/two-step', {
    twoStepToken,
    code: '123456',
  });
  tokens.admin = admin.accessToken;
});

describe('every other read', () => {
  it.each<[Who, string]>([
    ['chidi', '/v1/legal/acceptances'],
    ['adaeze', '/v1/slugs/availability?slug=my-new-store'],
    ['adaeze', '/v1/tags?q=an'],
    ['adaeze', '/v1/fees/preview?priceKobo=500000'],
    ['guest', '/v1/sitemap'],
    ['chidi', '/v1/disputes/dsp_fx_review/evidence'],
    ['chidi', '/v1/chat/settings'],
    ['adaeze', '/v1/analytics/insights?range=30d'],
    ['adaeze', '/v1/analytics/products/prd_001?range=30d'],
    ['kemi', '/v1/analytics/restock'],
    ['kemi', '/v1/analytics/delivery?range=30d'],
    ['adaeze', '/v1/analytics/reviews?range=30d'],
    ['admin', '/admin/v1/lists/reserved-names'],
    ['admin', '/admin/v1/name-claims'],
    ['admin', '/admin/v1/ambassadors'],
    ['admin', '/admin/v1/ambassador-campuses'],
    ['admin', '/admin/v1/tip-messages'],
    ['admin', '/admin/v1/collections'],
    ['admin', '/admin/v1/leaderboards/exclusions'],
    ['admin', '/admin/v1/leaderboard-exclusions'],
    ['admin', '/admin/v1/challenges'],
    ['admin', '/admin/v1/campaign-accounts'],
    ['guest', '/v1/products/prd_001/bundles'],
    ['adaeze', '/v1/bundles/candidates'],
    ['adaeze', '/v1/imports/templates/products'],
    ['chidi', '/v1/stores/adaezeprints/membership'],
    ['kemi', '/v1/me/store/delivery-defaults'],
    ['chidi', '/v1/me/addresses'],
    ['guest', '/v1/stores/adaezeprints/reviews'],
    ['guest', '/v1/stores/adaezeprints/badges'],
    ['chidi', '/v1/me/submissions'],
  ])('%s GET %s', async (who, path) => {
    expect(await call(who, 'GET', path)).toBeTruthy();
  });

  it.each<[Who, string]>([
    ['tolu', '/v1/referrals/referred'],
    ['tolu', '/v1/ambassador/periods'],
    ['admin', '/admin/v1/moderation'],
    ['admin', '/admin/v1/kyc'],
    ['admin', '/admin/v1/referral-reviews'],
    ['admin', '/admin/v1/student-verifications'],
    ['admin', '/admin/v1/collections'],
    ['admin', '/admin/v1/campaigns'],
    ['admin', '/admin/v1/campaign-posts'],
    ['guest', '/v1/campuses'],
    ['adaeze', '/v1/seller/reviews'],
  ])('%s: one of %s', async (who, list) => {
    const item = await first(who, list);
    expect(await call(who, 'GET', `${list}/${item.id}`)).toBeTruthy();
  });
});

describe('every other action', () => {
  it('the library: access, progress, a download, devices', async () => {
    const lib = await first('chidi', '/v1/library');
    const at = `/v1/library/${lib.entitlementId ?? lib.id}`;
    await call('chidi', 'GET', `${at}/access`);
    await call('chidi', 'POST', `${at}/progress`, {
      page: 2,
      pageCount: 12,
      clientUpdatedAt: new Date().toISOString(),
    });
    await call('chidi', 'POST', `${at}/downloads`, {});
    const devices = (await call('chidi', 'GET', `${at}/devices`)).data as Json[];
    if (devices[0]) await call('chidi', 'DELETE', `${at}/devices/${devices[0].id}`);
  });

  it('a store: change it, a picture, unfollow, a statement, an insight put away', async () => {
    await call('adaeze', 'PATCH', '/v1/stores', { bio: 'Ankara patterns, made in Yaba.' });
    await call('adaeze', 'POST', '/v1/me/store/uploads', {
      kind: 'banner',
      contentType: 'image/jpeg',
      sizeBytes: 1000,
    });
    const store = await call('guest', 'GET', '/v1/stores/adaezeprints');
    await call('chidi', 'DELETE', `/v1/stores/${store.id}/follow`);
    await call('adaeze', 'POST', '/v1/earnings/statements', {
      from: '2026-11-01',
      to: '2026-11-30',
      format: 'pdf',
    });
    const insight = await first('adaeze', '/v1/analytics/insights?range=30d');
    await call('adaeze', 'POST', `/v1/analytics/insights/${insight.id}/dismiss`);
  });

  it('a product upload stopped half-way', async () => {
    const draft = await call('adaeze', 'POST', '/v1/products', { typeCode: 'A1' });
    const up = await call('adaeze', 'POST', `/v1/products/${draft.id}/uploads`, {
      kind: 'main',
      fileName: 'guide.pdf',
      contentType: 'application/pdf',
      sizeBytes: 1000,
    });
    await call('adaeze', 'DELETE', `/v1/products/${draft.id}/uploads/${up.uploadId}`);
  });

  it('a bundle draft: open, delete', async () => {
    const bundle = await call('adaeze', 'POST', '/v1/bundles', { title: 'Two guides' });
    await call('adaeze', 'GET', `/v1/bundles/${bundle.id}`);
    await call('adaeze', 'DELETE', `/v1/bundles/${bundle.id}`);
  });

  it('an address', async () => {
    const address = {
      name: 'Chidi Test',
      phone: '08055550000',
      street: '12 Test Close',
      state: 'lagos',
      lga: 'Ikeja',
    };
    const saved = await call('chidi', 'POST', '/v1/me/addresses', address);
    await call('chidi', 'PATCH', `/v1/me/addresses/${saved.id}`, {
      ...address,
      notes: 'Blue gate',
    });
    await call('chidi', 'DELETE', `/v1/me/addresses/${saved.id}`);
  });

  it('a campaign estimate', async () => {
    const money = (naira: number) => ({ amountKobo: naira * 100, currency: 'NGN' });
    await call('adaeze', 'POST', '/v1/me/campaigns/estimate', {
      type: 'clipping',
      budget: money(100_000),
      ratePerThousand: money(1_000),
      fixedFee: null,
      maxPerSubmission: money(20_000),
      maxPerCreator: null,
    });
  });

  it('the app: refresh, sign out; the panel: sign out', async () => {
    const s = await call('guest', 'POST', '/v1/auth/refresh', { refreshToken, deviceId: 'd' });
    await call('guest', 'POST', '/v1/auth/logout', { refreshToken: s.refreshToken });
    await call('admin', 'POST', '/admin/v1/auth/sign-out');
  });
});
