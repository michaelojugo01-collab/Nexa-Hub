import { describe, expect, it } from 'vitest';

import { ApiError, createApiClient, type ApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

function setup() {
  const backend = createMockBackend();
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
  return { backend, user };
}

const NEW = '+2348091112233';

async function failure(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error('expected the call to fail');
}

describe('onboarding (proposed)', () => {
  it('a new account starts blank; the fixture people are past it', async () => {
    const { user } = setup();
    const fresh = await (await user(NEW)).getOnboarding();
    expect(fresh).toMatchObject({ intent: null, student: false, referralCode: null });
    expect(fresh.welcome.show).toBe(false); // no intent yet
    const chidi = await (await user('+2348055550000')).getOnboarding();
    expect(chidi.intent).toBe('buy');
    expect(chidi.welcome.show).toBe(false);
  });

  it('saves intent and student; the Welcome card shows for buyers and both, not sellers', async () => {
    const { user } = setup();
    const me = await user(NEW);
    const buy = await me.updateOnboarding({ intent: 'buy', student: true });
    expect(buy).toMatchObject({ intent: 'buy', student: true });
    expect(buy.welcome.show).toBe(true);
    expect(buy.welcome.items.map((i) => i.done)).toEqual([false, false, false]);
    expect((await me.updateOnboarding({ intent: 'sell' })).welcome.show).toBe(false);
    expect((await me.updateOnboarding({ intent: 'both' })).welcome.show).toBe(true);
    const bad = await failure(me.updateOnboarding({ intent: 'browse' as never }));
    expect(bad.code).toBe('VALIDATION_ERROR');
  });

  it('Welcome items complete from what the server sees, then the card goes away', async () => {
    const { user } = setup();
    const me = await user(NEW);
    await me.updateOnboarding({ intent: 'buy' });

    await me.searchProducts({ q: 'ankara' });
    await me.sendEvents({
      events: [
        // A product opened from a store page doesn't count; from Home it does.
        {
          type: 'product_view',
          at: new Date().toISOString(),
          anonymousId: 'a',
          source: 'store_page',
        },
      ],
    });
    let s = await me.getOnboarding();
    expect(s.welcome.items).toEqual([
      { id: 'search', done: true },
      { id: 'follow_store', done: false },
      { id: 'open_product', done: false },
    ]);

    await me.sendEvents({
      events: [
        { type: 'product_view', at: new Date().toISOString(), anonymousId: 'a', source: 'home' },
      ],
    });
    await me.followStore('str_adaeze');
    s = await me.getOnboarding();
    expect(s.welcome.items.every((i) => i.done)).toBe(true);
    expect(s.welcome.show).toBe(false);
  });

  it('the app cannot tick Welcome items; dismissals and seen ids only add, and survive a new phone', async () => {
    const { user } = setup();
    const me = await user(NEW);
    await me.updateOnboarding({ intent: 'buy' });
    const s = await me.updateOnboarding({
      welcome: { show: false },
      dismiss: ['card:welcome', 'tip:search-filters'],
      see: ['sheet:how-buying-works'],
    } as never);
    expect(s.welcome.show).toBe(false); // because of the dismissal, not the ignored field
    expect(s.welcome.items.some((i) => i.done)).toBe(false);
    await me.updateOnboarding({ dismiss: ['tip:search-filters'] });

    const otherPhone = await user(NEW, 'phone-2');
    const again = await otherPhone.getOnboarding();
    expect(again.dismissed).toEqual(['card:welcome', 'tip:search-filters']);
    expect(again.seen).toEqual(['sheet:how-buying-works']);
    const bad = await failure(me.updateOnboarding({ dismiss: ['not an id'] }));
    expect(bad.code).toBe('VALIDATION_ERROR');
  });

  it('keeps a known referral code (a username or store link) and refuses others', async () => {
    const { user } = setup();
    const me = await user(NEW);
    expect((await me.updateOnboarding({ referralCode: 'adaezeprints' })).referralCode).toBe(
      'ADAEZEPRINTS',
    );
    const unknown = await failure(me.updateOnboarding({ referralCode: 'NOSUCHCODE9' }));
    expect(unknown.code).toBe('REFERRAL_CODE_INVALID');
    const badShape = await failure(me.updateOnboarding({ referralCode: 'a b' }));
    expect(badShape.code).toBe('REFERRAL_CODE_INVALID');
    expect((await me.getOnboarding()).referralCode).toBe('ADAEZEPRINTS');
    expect((await me.updateOnboarding({ referralCode: null })).referralCode).toBeNull();
  });

  it('needs a session', async () => {
    const { backend } = setup();
    const anon = createApiClient({ baseUrl: 'https://t', fetch: backend.fetch({ delayMs: 0 }) });
    expect((await failure(anon.getOnboarding())).status).toBe(401);
  });
});
