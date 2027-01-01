import { MOCK_OTP_CODE, createMockBackend } from '..';
import { createApiClient } from '@nexa/api-contract';
import { describe, expect, it } from 'vitest';

/** Audit C-02: a module whose release flag is off has one answer, 404 FEATURE_OFF. */
// Not here yet: referrals and ambassadors, which still answer while off (docs/audit/progress.md).
const CALLS: [module: string, method: string, path: string, body?: unknown][] = [
  ['tips', 'GET', '/v1/me/tip-settings'],
  ['tips', 'GET', '/v1/stores/adaezeprints/supporters'],
  ['bundles', 'GET', '/v1/bundles'],
  ['bundles', 'GET', '/v1/stores/adaezeprints/bundles'],
  ['imports', 'GET', '/v1/imports'],
  ['memberships', 'GET', '/v1/stores/adaezeprints/tiers'],
  ['memberships', 'GET', '/v1/me/subscriptions'],
  ['posts', 'GET', '/v1/stores/adaezeprints/posts'],
  ['broadcast', 'GET', '/v1/me/channels'],
  ['physicalProducts', 'GET', '/v1/me/inventory'],
  ['physicalProducts', 'POST', '/v1/products', { typeCode: 'H1' }],
  ['physicalOrders', 'GET', '/v1/cart'],
  ['whatsappOrderMessages', 'GET', '/v1/me/order-updates'],
  ['vendorAnalytics', 'GET', '/v1/tracking-links'],
  ['studentMarketplace', 'GET', '/v1/campuses'],
  ['services', 'GET', '/v1/service-categories'],
  ['services', 'POST', '/v1/products', { typeCode: 'S1' }],
  ['services', 'GET', '/v1/me/sales/services'],
  ['reviews', 'GET', '/v1/me/reviews'],
  ['forYouFeed', 'GET', '/v1/feed'],
  ['leaderboards', 'GET', '/v1/leaderboards/creators'],
  ['featuredCollections', 'GET', '/v1/collections'],
  ['earnerLevels', 'GET', '/v1/me/earner'],
  ['earnerLeaderboards', 'GET', '/v1/leaderboards/earners'],
  ['challenges', 'GET', '/v1/challenges'],
  ['rewards', 'GET', '/v1/me/rewards'],
  ['campaigns', 'GET', '/v1/campaigns'],
  ['events', 'GET', '/v1/ticketing/events'],
  ['events', 'GET', '/v1/ticketing/options'],
  ['events', 'GET', '/v1/me/tickets'],
  ['events', 'GET', '/v1/me/events'],
  ['events', 'GET', '/v1/me/campus-groups'],
  ['eventTransfers', 'GET', '/v1/ticketing/transfers'],
];

async function setup() {
  const backend = createMockBackend({ flagOn: () => false });
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  const phone = '+2348031234567';
  const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
  const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
  return async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`https://t${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${s.accessToken}`,
        'Idempotency-Key': 'feature-off-0000001',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = JSON.parse((await res.text()) || 'null') as { code?: string } | null;
    return [res.status, json?.code];
  };
}

describe('a module that is off', () => {
  it('answers 404 FEATURE_OFF on every one of its endpoints', async () => {
    const call = await setup();
    const answers: Record<string, unknown> = {};
    for (const [module, method, path, body] of CALLS) {
      answers[`${module} ${method} ${path}`] = await call(method, path, body);
    }
    const expected = Object.fromEntries(Object.keys(answers).map((k) => [k, [404, 'FEATURE_OFF']]));
    expect(answers).toEqual(expected);
  });
});
