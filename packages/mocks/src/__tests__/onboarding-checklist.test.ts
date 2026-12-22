import { describe, expect, it } from 'vitest';

import { createApiClient, type ApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

function setup(options: Parameters<typeof createMockBackend>[0] = {}) {
  const backend = createMockBackend(options);
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function user(phone: string, deviceId = 'phone-1'): Promise<ApiClient> {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({
      challengeId,
      code: MOCK_OTP_CODE,
      deviceId,
      acceptances: [
        { documentId: 'terms', version: 1 },
        { documentId: 'privacy', version: 1 },
      ],
    });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  return { backend, anon, user };
}

const NEW = '+2348091119900';

describe('seller setup checklist (proposed)', () => {
  it('starts with the account done, ticks items from server state only, and hides the Welcome card', async () => {
    const { user } = setup();
    const me = await user(NEW);
    expect((await me.getOnboarding()).checklist).toBeNull(); // no intent yet

    let o = await me.updateOnboarding({ intent: 'sell' });
    expect(o.checklist).toMatchObject({
      show: true,
      complete: false,
      progressLabel: '1 of 8 done',
      progressPercent: 13,
    });
    expect(o.checklist!.items.map((i) => i.id)).toEqual([
      'account',
      'store',
      'product',
      'share',
      'bank',
      'alerts',
      'verify',
      'first_sale',
    ]);
    // The verify item carries the server's Tier 0 limit.
    expect(o.checklist!.items.find((i) => i.id === 'verify')!.limit).toEqual({
      amountKobo: 5_000_000,
      currency: 'NGN',
    });

    await me.becomeSeller({
      acceptances: [
        { documentId: 'seller_agreement', version: 1 },
        { documentId: 'prohibited_items', version: 1 },
      ],
      appVersion: '1.0.0',
    });
    await me.createStore({
      name: 'Bola Bakes',
      slug: 'bolabakes',
      categorySlug: 'food',
      bio: null,
      avatarUploadId: null,
      bannerUploadId: null,
      visibility: 'public',
    });
    await me.sendEvents({
      events: [{ type: 'share_tapped', at: new Date().toISOString(), anonymousId: 'anon-1' }],
    });
    o = await me.getOnboarding();
    const done = Object.fromEntries(o.checklist!.items.map((i) => [i.id, i.done]));
    expect(done).toMatchObject({ account: true, store: true, share: true, product: false });
    expect(o.checklist!.progressLabel).toBe('3 of 8 done');

    // "Both": the checklist wins over the Welcome card (one card at a time).
    o = await me.updateOnboarding({ intent: 'both' });
    expect(o.checklist!.show).toBe(true);
    expect(o.welcome.show).toBe(false);
  });

  it('can be dismissed and brought back (Show setup guide)', async () => {
    const { user } = setup();
    const me = await user(NEW);
    await me.updateOnboarding({ intent: 'sell' });
    let o = await me.updateOnboarding({ dismiss: ['card:checklist'] });
    expect(o.checklist!.show).toBe(false);
    o = await me.updateOnboarding({ restore: ['card:checklist'] });
    expect(o.checklist!.show).toBe(true);
    expect(o.dismissed).not.toContain('card:checklist');
  });

  it('is gone for a seller who has been paid (Adaeze), even after restoring it', async () => {
    const { user } = setup();
    const adaeze = await user('+2348031234567');
    const o = await adaeze.updateOnboarding({ restore: ['card:checklist'] });
    expect(o.checklist).toBeNull();
  });
});

describe('product ideas and pricing (proposed)', () => {
  it('lists ideas by category with a cursor, each naming a type and category', async () => {
    const { user } = setup();
    const me = await user(NEW);
    const food = await me.listProductIdeas({ category: 'food' });
    expect(food.data.length).toBeGreaterThan(0);
    expect(food.data.every((i) => i.categorySlug === 'food' && i.typeCode)).toBe(true);
    const first = await me.listProductIdeas({ limit: 5 });
    expect(first.data).toHaveLength(5);
    const second = await me.listProductIdeas({ limit: 5, cursor: first.nextCursor! });
    expect(second.data[0]!.id).not.toBe(first.data[0]!.id);
  });

  it('sends the minimum price and the fee label with the product types (D6)', async () => {
    const { anon } = setup();
    const page = await anon.listProductTypes();
    expect(page.pricing).toEqual({
      minPrice: { amountKobo: 10_000, currency: 'NGN' },
      feeLabel: '5% + ₦10 per sale',
    });
  });

  it('adds "Invite a seller" while referrals are on: optional, never counted', async () => {
    const { user } = setup({ flagOn: (flag) => flag === 'referrals' });
    const me = await user('+2348077770000'); // Amaka, a seller
    const before = (await me.getOnboarding()).checklist!;
    expect(before.progressLabel).toMatch(/of 8 done/);
    expect(before.items.at(-1)).toEqual({ id: 'invite', done: false, optional: true, limit: null });

    const friend = await user(NEW, 'phone-2');
    await friend.updateOnboarding({
      intent: 'sell',
      referralCode: (await me.getMyReferrals()).code,
      referralSource: 'link',
    });
    const after = (await me.getOnboarding()).checklist!;
    expect(after.items.at(-1)).toMatchObject({ id: 'invite', done: true });
    expect(after.progressLabel).toBe(before.progressLabel);
    expect(after.progressPercent).toBe(before.progressPercent);

    // The refusal message points to this guide, so it must exist (and only while on).
    expect((await me.getExplainers()).guides.map((g) => g.id)).toContain('refer_and_earn');
    const off = await setup({ flagOn: () => false }).anon.getExplainers();
    expect(off.guides.map((g) => g.id)).not.toContain('refer_and_earn');
  });
});
