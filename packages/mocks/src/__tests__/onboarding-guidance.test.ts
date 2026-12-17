import { describe, expect, it } from 'vitest';

import { createApiClient, type ApiClient } from '@nexa/api-contract';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

function setup() {
  const backend = createMockBackend();
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function user(phone: string): Promise<ApiClient> {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({
      challengeId,
      code: MOCK_OTP_CODE,
      deviceId: 'phone-1',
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

async function becomeSeller(me: ApiClient) {
  await me.becomeSeller({
    acceptances: [
      { documentId: 'seller_agreement', version: 1 },
      { documentId: 'prohibited_items', version: 1 },
    ],
    appVersion: '1.0.0',
  });
}

describe('explainers, guides, trust sheet and tips (proposed)', () => {
  it('are public and carry the server’s own numbers', async () => {
    const { anon } = setup();
    const x = await anon.getExplainers();
    const fee = x.explainers.find((e) => e.id === 'fee')!;
    expect(fee.paragraphs.join(' ')).toContain('5% + ₦10');
    expect(x.explainers.find((e) => e.id === 'payouts')!.paragraphs.join(' ')).toContain('₦1,000');
    expect(x.trustSheet.points.map((p) => p.id)).toEqual(['pay', 'library', 'refund', 'help']);
    expect(x.trustSheet.points.find((p) => p.id === 'refund')!.title).toContain('7 days');
    expect(x.guides.map((g) => g.id)).toEqual([
      'sell_first_product',
      'buying',
      'payouts',
      'refunds',
      'verify',
    ]);
    expect(x.explainers.map((e) => e.id)).toHaveLength(8);
  });

  it('has about ten tips, spotlight for two moments only', async () => {
    const { anon } = setup();
    const { tips } = await anon.getExplainers();
    expect(tips).toHaveLength(10);
    expect(new Set(tips.map((t) => t.id)).size).toBe(10);
    expect(tips.filter((t) => t.kind === 'spotlight').map((t) => t.id)).toEqual([
      'store-first-product',
      'earnings-pending',
    ]);
  });

  it('fixture people are past onboarding: tips dismissed and the trust sheet seen; new people are not', async () => {
    const { user, anon } = setup();
    const { tips } = await anon.getExplainers();
    const chidi = await user('+2348055550000');
    const o = await chidi.getOnboarding();
    for (const t of tips) expect(o.dismissed).toContain(`tip:${t.id}`);
    expect(o.seen).toContain('sheet:how-buying-works');

    const fresh = await (await user('+2348091112233')).getOnboarding();
    expect(fresh.dismissed).toEqual([]);
    expect(fresh.seen).toEqual([]);
  });

  it('tip dismissals and seen sheets are kept on the server (so a new phone does not repeat them)', async () => {
    const { user } = setup();
    const me = await user('+2348091112244');
    await me.updateOnboarding({ dismiss: ['tip:search-filters'], see: ['sheet:how-buying-works'] });
    const again = await (await user('+2348091112244')).getOnboarding();
    expect(again.dismissed).toContain('tip:search-filters');
    expect(again.seen).toContain('sheet:how-buying-works');
    // Replay tips: restore puts them back.
    const replayed = await me.updateOnboarding({ restore: ['tip:search-filters'] });
    expect(replayed.dismissed).not.toContain('tip:search-filters');
  });

  it('Dev settings can start one person’s onboarding over (Phase 5); others keep theirs', async () => {
    const { backend, user } = setup();
    const chidi = await user('+2348055550000');
    const adaeze = await user('+2348031234567');
    const before = await chidi.getOnboarding();
    expect(before.intent).toBe('buy');

    await backend.onboarding.resetUser('usr_chidi');
    const after = await chidi.getOnboarding();
    expect(after).toMatchObject({ intent: null, dismissed: [], seen: [], referralCode: null });
    expect(after.answers).toEqual({ firstProductType: null, category: null });
    expect((await adaeze.getOnboarding()).dismissed).toContain('card:welcome');
  });
});

describe('coming back (proposed)', () => {
  it('the checklist says how many steps are left, in the server’s words', async () => {
    const { user } = setup();
    const me = await user('+2348091112255');
    await me.updateOnboarding({ intent: 'sell' });
    const c = (await me.getOnboarding()).checklist;
    if (c) {
      const left = c.items.filter((i) => !i.done).length;
      expect(c.leftLabel).toBe(`${left} ${left === 1 ? 'step' : 'steps'} left`);
    }
  });

  it('restore also clears a seen sheet (Dev settings: show the buying sheet again)', async () => {
    const { user } = setup();
    const me = await user('+2348091112266');
    await me.updateOnboarding({ see: ['sheet:how-buying-works'] });
    const o = await me.updateOnboarding({ restore: ['sheet:how-buying-works'] });
    expect(o.seen).not.toContain('sheet:how-buying-works');
  });
});

describe('announcements (proposed)', () => {
  it('lists one card per release module with a cursor, each naming its flag and screen', async () => {
    const { user } = setup();
    const me = await user('+2348091112255');
    const first = await me.listAnnouncements({ limit: 2 });
    expect(first.data).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const rest = await me.listAnnouncements({ cursor: first.nextCursor!, limit: 10 });
    const all = [...first.data, ...rest.data];
    expect(rest.nextCursor).toBeNull();
    expect(
      all.every((a) => a.flag && a.screen && (a.action === null || a.action.href.startsWith('/'))),
    ).toBe(true);
  });

  it('needs a signed-in person', async () => {
    const { anon } = setup();
    await expect(anon.listAnnouncements()).rejects.toMatchObject({ status: 401 });
  });
});

describe('onboarding nudges (proposed lifecycle notifications)', () => {
  it('a seller with no store gets "steps left" once; a waiting draft gets two nudges, then they stop', async () => {
    const { user, backend } = setup();
    const me = await user('+2348091112266');
    await becomeSeller(me);
    await backend.onboarding.runNudges();
    await backend.onboarding.runNudges();
    let inbox = (await me.listNotifications()).data;
    expect(inbox.filter((n) => n.event === 'setup_left')).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ title: '2 steps left', target: { type: 'setup', id: null } });

    await me.createStore({
      name: 'Kemi Bakes',
      slug: 'kemibakes',
      categorySlug: 'food',
      bio: null,
      avatarUploadId: null,
      bannerUploadId: null,
      visibility: 'public',
    });
    const draft = await me.createProduct({ typeCode: 'A1' });
    await me.updateProduct(draft.id, { title: 'Jollof secrets' });
    for (let i = 0; i < 3; i++) await backend.onboarding.runNudges();
    inbox = (await me.listNotifications()).data;
    const nudges = inbox.filter((n) => n.event === 'draft_waiting');
    expect(nudges).toHaveLength(2);
    expect(nudges.map((n) => n.title).sort()).toEqual([
      'Your draft is almost ready',
      'Your store is one step from selling',
    ]);
    expect(nudges.find((n) => n.title === 'Your draft is almost ready')!.body).toContain(
      'Jollof secrets',
    );
    expect(nudges[0]!.target).toEqual({ type: 'setup', id: draft.id });
  });

  it('respects the person’s opt-outs (updates off: nothing in the inbox)', async () => {
    const { user, backend } = setup();
    const me = await user('+2348091112277');
    await becomeSeller(me);
    await me.updateNotificationPreferences({
      changes: [
        { category: 'updates', channel: 'in_app', enabled: false },
        { category: 'updates', channel: 'push', enabled: false },
      ],
    });
    await backend.onboarding.runNudges();
    const inbox = (await me.listNotifications()).data;
    expect(inbox.filter((n) => n.event === 'setup_left')).toHaveLength(0);
  });
});
