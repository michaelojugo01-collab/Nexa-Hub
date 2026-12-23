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
    ['adaeze', '/v1/payout-account'],
    ['adaeze', '/v1/me/tip-settings'],
    ['guest', '/v1/stores/adaezeprints/bundles'],
    ['adaeze', '/v1/bundles'],
    ['admin', '/admin/v1/campuses'],
    ['guest', '/v1/campaigns/options'],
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

  it('a receipt sent again and an email check', async () => {
    const paid = await first('chidi', '/v1/orders');
    await call('chidi', 'POST', `/v1/orders/${paid.id}/receipt-email`);
    await call('chidi', 'PATCH', '/v1/me', { email: 'chidi.new@example.com' });
    await call('chidi', 'POST', '/v1/me/email/verification');
  });

  it('a case note, a restriction lifted, an ambassador removed', async () => {
    await call('chidi', 'POST', '/v1/disputes/dsp_fx_review/notes', { note: 'Here is more.' });
    const reason = 'Checked with the person and the logs.';
    const at = '/admin/v1/users/usr_kemi';
    let user = await call('admin', 'GET', at);
    await call('admin', 'POST', `${at}/restrict`, { reason, expectedVersion: user.version });
    user = await call('admin', 'GET', at);
    await call('admin', 'POST', `${at}/reinstate`, { reason, expectedVersion: user.version });
    const tolu = await first('admin', '/admin/v1/ambassadors');
    user = await call('admin', 'GET', `/admin/v1/users/${tolu.userId}`);
    await call('admin', 'DELETE', `/admin/v1/users/${tolu.userId}/ambassador`, {
      reason,
      expectedVersion: user.version,
    });
  });

  it('a bundle taken off sale, a tip message kept', async () => {
    const live = ((await call('adaeze', 'GET', '/v1/bundles')).data as Json[]).find(
      (b) => b.state === 'live',
    )!;
    await call('adaeze', 'POST', `/v1/bundles/${live.id}/unpublish`);
    const tip = await first('admin', '/admin/v1/tip-messages');
    await call('admin', 'POST', `/admin/v1/tip-messages/${tip.id}/keep`, {
      reason: 'Friendly, nothing against the rules.',
      expectedVersion: tip.version,
    });
  });

  it('the cart: a line changed and removed; order updates; a back-in-stock alert stopped', async () => {
    const cart = await call('chidi', 'POST', '/v1/cart/items', {
      productId: 'prd_p01',
      variantId: null,
      quantity: 1,
    });
    const line = `/v1/cart/items/${(cart.lines as Json[])[0]!.id}`;
    await call('chidi', 'PATCH', line, { quantity: 2 });
    await call('chidi', 'DELETE', line);
    await call('chidi', 'PUT', '/v1/me/order-updates', { whatsapp: true, phone: PHONES.chidi });
    await call('chidi', 'DELETE', '/v1/products/prd_p01/restock-alerts');
  });

  it('a member changes card', async () => {
    await call('chidi', 'POST', '/v1/me/subscriptions/sub_fx_chidi_ad/update-card');
  });

  it('a campus, a challenge draft, the hoodie stock', async () => {
    const reason = 'Asked for by the campus team.';
    await call('admin', 'POST', '/admin/v1/campuses', {
      reason,
      name: 'Test State University',
      shortName: 'TSU',
      city: 'Ikeja',
      state: 'lagos',
      type: 'university',
      emailDomains: [{ domain: 'student.tsu.edu.ng', confirmed: false }],
    });
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    const draft = {
      name: 'Ten sales in May',
      description: 'Make ten sales before the month ends.',
      metric: 'sales_count',
      target: 10,
      startsAt: day(2),
      endsAt: day(30),
      eligibility: { categorySlugs: [], campusSlugs: [], levels: [] },
      rewardType: 'badge',
      rewardTitle: 'Ten sales badge',
      rewardDescription: 'Shown on your store.',
      winnerLimit: null,
    };
    const made = await call('admin', 'POST', '/admin/v1/challenges', draft);
    await call('admin', 'PATCH', `/admin/v1/challenges/${made.id}`, {
      ...draft,
      target: 12,
      expectedVersion: made.version,
    });
    const stock = await call('admin', 'GET', '/admin/v1/reward-stock');
    await call('admin', 'PUT', '/admin/v1/reward-stock', {
      items: stock.items,
      reason,
      expectedVersion: stock.version,
    });
  });

  it('a campaign draft: a link removed, then the draft; a social account checked and removed', async () => {
    const c = await call('adaeze', 'POST', '/v1/me/campaigns', { type: 'clipping' });
    const at = `/v1/me/campaigns/${c.id}`;
    await call('adaeze', 'POST', `${at}/assets`, {
      kind: 'link',
      title: 'Lesson 1',
      url: 'https://youtube.com/watch?v=abc',
    });
    const asset = (await call('adaeze', 'GET', at)).assets[0] as Json;
    await call('adaeze', 'DELETE', `${at}/assets/${asset.id}`);
    await call('adaeze', 'DELETE', at);

    const account = await call('kemi', 'POST', '/v1/me/social-accounts', {
      platform: 'tiktok',
      handle: '@kemi.sews',
    });
    await call('kemi', 'POST', `/v1/me/social-accounts/${account.id}/check`);
    const waiting = (
      (await call('admin', 'GET', '/admin/v1/campaign-accounts')).data as Json[]
    ).find((a) => a.id === account.id)!;
    await call('admin', 'POST', `/admin/v1/campaign-accounts/${account.id}/verify`, {
      reason: 'The code is in the bio.',
      expectedVersion: waiting.version,
      followers: 1200,
    });
    await call('kemi', 'DELETE', `/v1/me/social-accounts/${account.id}`);
  });

  it('the app: refresh, sign out; the panel: sign out', async () => {
    const s = await call('guest', 'POST', '/v1/auth/refresh', { refreshToken, deviceId: 'd' });
    await call('guest', 'POST', '/v1/auth/logout', { refreshToken: s.refreshToken });
    await call('admin', 'POST', '/admin/v1/auth/sign-out');
  });
});
