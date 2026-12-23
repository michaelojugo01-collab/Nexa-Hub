import { createAdminClient, createApiClient } from '@nexa/api-contract';
import { describe, expect, it } from 'vitest';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

/** Stage 4 of the final front-end pass: server answers the screens lean on. */
const ADAEZE = '+2348031234567';
const KEMI = '+2348098880000';
const CHIDI = '+2348055550000';

function setup(on: string[]) {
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
  return { flags, fetch, anon, as };
}

describe('analytics: the first dashboard leads with what the seller mostly sells (U-03)', () => {
  const physical = ['physicalProducts', 'physicalOrders', 'vendorAnalytics'];
  it('a digital seller with a few physical items keeps the money layout', async () => {
    const api = await setup(physical).as(ADAEZE);
    const d = await api.getAnalyticsDashboard();
    expect(d.widgets[0]!.metric).toBe('net_earnings');
  });
  it('a physical seller gets the physical one', async () => {
    const api = await setup(physical).as(KEMI);
    expect((await api.getAnalyticsDashboard()).widgets[0]!.metric).toBe('px_gross_sales');
  });
});

describe('Legal and Consents name only what is open (U-10)', () => {
  const lists = async (on: string[]) => {
    const t = setup(on);
    const api = await t.as(CHIDI);
    return {
      api,
      flags: t.flags,
      docs: (await api.listLegalDocuments()).data.map((d) => d.id as string),
      consents: (await api.getConsents()).data.map((c) => c.key as string),
    };
  };
  it('modules off: no referral terms, no For You consent', async () => {
    const off = await lists([]);
    expect(off.docs).not.toContain('referral_terms');
    expect(off.consents).toEqual(['marketing']);
  });
  it('modules on: both are listed', async () => {
    const on = await lists(['referrals', 'forYouFeed']);
    expect(on.docs).toContain('referral_terms');
    expect(on.consents).toEqual(['marketing', 'personalisation']);
  });
  it('someone who said yes can still say no after the module closes', async () => {
    const t = await lists(['forYouFeed']);
    await t.api.updateConsents({ consents: { personalisation: true } });
    t.flags.clear();
    expect((await t.api.getConsents()).data.map((c) => c.key)).toContain('personalisation');
  });
});

describe('admin rule texts (M-03)', () => {
  it('come with the signed-in admin, with the server’s numbers in them', async () => {
    const t = setup([]);
    const anon = createAdminClient({
      baseUrl: 'https://t',
      fetch: t.fetch,
      getToken: () => null,
      onSessionEnded() {},
    });
    const { twoStepToken } = await anon.signIn({
      email: 'ola@nexahub.ng',
      password: 'nexa-admin',
    });
    const { admin } = await anon.twoStep({ twoStepToken, code: '123456' });
    const text = Object.fromEntries(admin.rules.map((r) => [r.id, r.text]));
    expect(text.admin_adjustment_approval).toContain('₦500,000');
    expect(text.admin_escrow_release).toContain('72 hours');
  });
});
