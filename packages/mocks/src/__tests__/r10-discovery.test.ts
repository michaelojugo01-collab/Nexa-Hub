import {
  ApiError,
  createAdminClient,
  createApiClient,
  type AdminClient,
  type ApiClient,
  type FeedItem,
} from '@nexa/api-contract';
import { describe, expect, it } from 'vitest';

import { createMockBackend } from '../backend';
import { FEED_FEATURED_POSITIONS, FEED_MAX_PER_SELLER, FEED_PAGE_SIZE } from '../discovery/config';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * R10 (proposed): the For You feed, feedback, leaderboards, featured collections and the admin
 * tools on the mock server. Every rule here is the server's; the app only draws the result.
 */

const REASON = 'Planned for the December campaign on Discover.';
const CHIDI = '+2348055550000';
const ADAEZE = '+2348031234567';
const R10 = ['forYouFeed', 'leaderboards', 'featuredCollections'];

function setup(opts: { flags?: string[]; size?: number } = {}) {
  const flags = new Set(opts.flags ?? R10);
  const backend = createMockBackend({
    flagOn: (f) => flags.has(f),
    catalogueSize: opts.size ?? 1500,
  });
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function user(phone: string): Promise<ApiClient> {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  async function admin(email: string): Promise<AdminClient> {
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await client.signIn({ email, password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return client;
  }
  return { backend, anon, user, admin, flags };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

async function allPages(api: ApiClient) {
  const pages: FeedItem[][] = [];
  let cursor: string | undefined;
  do {
    const page = await api.getFeed({ cursor });
    pages.push(page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor && pages.length < 12);
  return pages;
}

const sellerOf = (item: FeedItem) => item.product?.store.slug ?? item.store?.slug ?? null;

describe('flags', () => {
  it('each flag hides only its own part; all off = the F10 Home', async () => {
    const { anon, flags } = setup({ flags: [], size: 0 });
    expect(await code(anon.getFeed())).toBe('FEATURE_OFF');
    expect(await code(anon.listTopCreators())).toBe('FEATURE_OFF');
    expect(await code(anon.listCollections())).toBe('FEATURE_OFF');
    expect(await code(anon.getCollection('back-to-school'))).toBe('FEATURE_OFF');
    const home = await anon.getDiscoverHome();
    expect(home.sections.map((s) => s.type)).not.toContain('featured_collections');

    flags.add('featuredCollections');
    expect((await anon.getDiscoverHome()).sections.map((s) => s.type)).toContain(
      'featured_collections',
    );
    expect(await code(anon.getFeed())).toBe('FEATURE_OFF');
    expect(await code(anon.listTopCreators())).toBe('FEATURE_OFF');

    flags.add('leaderboards');
    expect(await code(anon.listTopCreators())).toBe('OK');
    expect(await code(anon.getFeed())).toBe('FEATURE_OFF');
  });
});

describe('For You feed', () => {
  it('pages of 20, at most 2 per seller per page, featured at fixed positions and labelled', async () => {
    const { anon } = setup();
    const pages = await allPages(anon);
    expect(pages.length).toBeGreaterThan(2);
    pages.slice(0, -1).forEach((page) => expect(page.length).toBe(FEED_PAGE_SIZE));
    for (const page of pages) {
      const counts = new Map<string, number>();
      for (const item of page) {
        const seller = sellerOf(item);
        if (!seller || item.featured) continue;
        counts.set(seller, (counts.get(seller) ?? 0) + 1);
      }
      for (const n of counts.values()) expect(n).toBeLessThanOrEqual(FEED_MAX_PER_SELLER);
    }
    const flat = pages.flat();
    // Fixtures: a collection at 3 and a product at 12 are live; 24 is scheduled.
    expect(flat[2]!.featured).toEqual({ kind: 'editorial', label: 'Featured' });
    expect(flat[2]!.kind).toBe('collection');
    expect(flat[11]!.featured?.label).toBe('Featured');
    expect(flat[23]!.featured).toBeNull();
    // Every featured item is labelled and only at a fixed position.
    flat.forEach((item, i) => {
      if (item.featured) expect(FEED_FEATURED_POSITIONS).toContain(i + 1);
    });
    // Never twice.
    expect(new Set(flat.map((i) => i.id)).size).toBe(flat.length);
    // Every item carries the server's reason.
    for (const item of flat) expect(item.reason.text.length).toBeGreaterThan(3);
  });

  it('scheduled slots start and end on time (Advance time)', async () => {
    const { anon, backend } = setup({ size: 800 });
    expect((await allPages(anon)).flat()[23]!.featured).toBeNull();
    await backend.earnings.advanceDays(3);
    const flat = (await allPages(anon)).flat();
    expect(flat[23]!.featured?.label).toBe('Featured');
    await backend.earnings.advanceDays(10);
    const later = (await allPages(anon)).flat();
    expect(later.some((i) => i.featured)).toBe(false);
  });

  it('admin can feature an item in the feed and remove it at once', async () => {
    const { anon, admin, backend } = setup({ size: 800 });
    const kemi = await admin('kemi@nexahub.ng');
    const page = await kemi.listFeatured({ placement: 'feed' });
    expect(page.feedPositions).toEqual([3, 12, 24]);
    const used = new Set(page.data.map((s) => s.product.id));
    const listed = await backend.products.listedRecords();
    const target = listed.find(
      (p) => p.contentMode !== 'PHYSICAL' && !p.featured && !used.has(p.id),
    )!;
    const start = new Date(backend.earnings.now() + 1_000).toISOString();
    const end = new Date(backend.earnings.now() + 5 * 86_400_000).toISOString();
    const body = {
      placement: 'feed' as const,
      position: 24,
      productId: target.id,
      startsAt: start,
      endsAt: end,
      reason: REASON,
    };
    expect(await code(kemi.createFeatured({ ...body, position: 5 }))).toBe('VALIDATION_ERROR');
    expect(await code(kemi.createFeatured({ ...body, position: 12 }))).toBe('INVALID_STATE');
    // 24 is free until the fixture starts in two days: end before it.
    const slot = await kemi.createFeatured({
      ...body,
      endsAt: new Date(backend.earnings.now() + 86_400_000).toISOString(),
    });
    expect(slot).toMatchObject({ placement: 'feed', itemKind: 'product', position: 24 });
    await backend.earnings.advanceDays(0.001);
    let flat = (await allPages(anon)).flat();
    expect(flat[23]).toMatchObject({ id: `fi_${target.id}`, featured: { label: 'Featured' } });
    expect(flat.filter((i) => i.id === `fi_${target.id}`)).toHaveLength(1);
    await kemi.removeFeatured(slot.id, { reason: REASON, expectedVersion: slot.version });
    flat = (await allPages(anon)).flat();
    expect(flat[23]!.featured).toBeNull();
  });

  it('never shows private, unpublished, sold-out or struck sellers’ items', async () => {
    const { anon, backend, admin } = setup({ flags: [...R10, 'physicalProducts'], size: 600 });
    const ids = () =>
      allPages(anon).then((pages) => new Set(pages.flat().map((i) => i.product?.id ?? i.id)));
    expect((await ids()).has('prd_p04')).toBe(false); // sold out
    const listed = new Set((await backend.products.listedRecords()).map((p) => p.id));
    for (const id of await ids()) {
      if (id.startsWith('prd_') || /^\w+_\d/.test(id)) {
        if (!id.startsWith('fi_')) expect(listed.has(id)).toBe(true);
      }
    }
    // A seller with a strike disappears from the feed, leaderboards and collections.
    const first = (await allPages(anon)).flat().find((i) => i.kind === 'product' && !i.featured)!;
    const store = (await backend.stores.allStoreRecords()).find(
      (s) => s.slug === first.product!.store.slug,
    )!;
    backend.admin.addStrike(store.ownerId);
    const after = (await allPages(anon)).flat();
    expect(after.some((i) => sellerOf(i) === store.slug)).toBe(false);
    const creators = await anon.listTopCreators({ period: 'month' });
    expect(creators.data.some((r) => r.store.slug === store.slug)).toBe(false);
    for (const c of (await anon.listCollections()).data) {
      const detail = await anon.getCollection(c.slug);
      expect(detail.items.some((p) => p.store.slug === store.slug)).toBe(false);
    }
    void admin;
  });

  it('feedback: not interested never returns, show fewer lowers the score, undo restores', async () => {
    const { user, backend } = setup({ size: 600 });
    const chidi = await user(CHIDI);
    const first = (await chidi.getFeed()).data.find((i) => i.kind === 'product' && !i.featured)!;
    expect(first.actions).toEqual(['not_interested', 'fewer_from_seller', 'fewer_like_this']);
    const hidden = await chidi.sendFeedFeedback({ itemId: first.id, action: 'not_interested' });
    expect(hidden.message).toMatch(/won’t see this/);
    let flat = (await allPages(chidi)).flat();
    expect(flat.some((i) => i.id === first.id)).toBe(false);
    await chidi.undoFeedFeedback(hidden.id);
    flat = (await allPages(chidi)).flat();
    expect(flat.some((i) => i.id === first.id)).toBe(true);

    const fewer = await chidi.sendFeedFeedback({ itemId: first.id, action: 'fewer_from_seller' });
    expect(fewer.message).toMatch(/fewer from/);
    const preview = await backend.discovery.preview('usr_chidi', null);
    const own = preview!.items.filter(
      (i) => i.storeName === fewer.message.split('from ')[1]!.replace('.', ''),
    );
    for (const i of own) if (i.breakdown) expect(i.breakdown.multiplier).toBeLessThan(1);
    // Featured and guest items have no feedback actions.
    expect(flat.filter((i) => i.featured).every((i) => i.actions.length === 0)).toBe(true);
    expect(
      await code(chidi.sendFeedFeedback({ itemId: 'fi_nope', action: 'not_interested' })),
    ).toBe('NOT_FOUND');
  });

  it('personalisation: off by default (trending + new), on uses interests and events', async () => {
    const { user, backend } = setup({ size: 600 });
    const chidi = await user(CHIDI);
    await chidi.updateMe({ interests: ['design'] });
    let page = await chidi.getFeed();
    expect(page.personalised).toBe(false);
    expect(page.data.some((i) => i.reason.code === 'because_you_like')).toBe(false);

    await chidi.updateConsents({ consents: { personalisation: true } });
    page = await chidi.getFeed();
    expect(page.personalised).toBe(true);
    expect(page.data.some((i) => i.reason.text === 'Because you like Design & branding')).toBe(
      true,
    );

    // F11 events teach categories only while the consent is on.
    const product = (await backend.products.listedRecords()).find(
      (p) => p.categorySlug === 'music',
    )!;
    await chidi.sendEvents({
      events: [
        {
          type: 'product_view',
          at: new Date().toISOString(),
          anonymousId: 'anon-1',
          productId: product.id,
        },
      ],
    });
    const preview = await backend.discovery.preview('usr_chidi', null);
    expect(preview!.items.some((i) => i.breakdown?.match === 0.6)).toBe(true);

    await chidi.updateConsents({ consents: { personalisation: false } });
    page = await chidi.getFeed();
    expect(page.personalised).toBe(false);
    expect(page.data.some((i) => i.reason.code === 'because_you_like')).toBe(false);
  });

  it('falls back to trending, or says FEED_UNAVAILABLE', async () => {
    const { anon, backend } = setup({ size: 300 });
    backend.discovery.feedMode = 'fallback';
    const page = await anon.getFeed();
    expect(page).toMatchObject({ fallback: 'trending', nextCursor: null });
    expect(page.note).toBeTruthy();
    expect(page.data.every((i) => i.reason.code === 'trending')).toBe(true);
    backend.discovery.feedMode = 'unavailable';
    expect(await code(anon.getFeed())).toBe('FEED_UNAVAILABLE');
  });

  it('serves the first page well under 400 ms p95 with the full catalogue', async () => {
    const { anon, backend } = setup({ size: 5000 });
    await anon.getFeed(); // warm the index
    for (let i = 0; i < 10; i++) await anon.getFeed();
    expect(backend.discovery.feedP95()).toBeLessThan(400);
  }, 60_000);
});

describe('leaderboards', () => {
  it('shares one "don’t show me" choice with the earner leaderboards (R12)', async () => {
    const { user, anon } = setup({ flags: [...R10, 'earnerLeaderboards'] });
    const adaeze = await user(ADAEZE);
    const listed = async () =>
      (await anon.listProductLeaderboard({ period: 'month' })).data.some(
        (r) => r.product.store.slug === 'adaezeprints',
      );
    expect((await adaeze.listTopCreators({ period: 'month' })).me?.optedOut).toBe(false);

    await adaeze.updateLeaderboardPrivacy({ hideFromLeaderboards: true });
    expect((await adaeze.listTopCreators({ period: 'month' })).me?.optedOut).toBe(true);
    expect(await listed()).toBe(false);

    await adaeze.updateLeaderboardSettings({ optOut: false });
    expect((await adaeze.getLeaderboardPrivacy()).hideFromLeaderboards).toBe(false);
    await adaeze.updateLeaderboardSettings({ optOut: true });
    expect(await adaeze.getLeaderboardPrivacy()).toMatchObject({
      hideFromLeaderboards: true,
      hideEarnings: true,
    });
  });

  it('neutral badges, opt-out and admin exclusions', async () => {
    const { user, admin, anon } = setup({ size: 1500 });
    const week = await anon.listTopCreators({ period: 'week' });
    expect(week.periodLabel).toBe('This week');
    expect(week.me).toBeNull();
    for (const row of week.data) {
      expect(row.badge === null || ['Top 1%', 'Top 5%', 'Top 10%'].includes(row.badge.label)).toBe(
        true,
      );
      expect(JSON.stringify(row)).not.toMatch(/₦|amountKobo"?:\s*[1-9]\d{6,}|salesCount/);
    }
    const ranks = week.data.map((r) => r.rank);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(await code(anon.listTopCreators({ period: 'year' as never }))).toBe('VALIDATION_ERROR');

    const adaeze = await user(ADAEZE);
    const month = await adaeze.listTopCreators({ period: 'month' });
    expect(month.me?.rank).toBeGreaterThan(0);
    expect(month.me?.message).toMatch(/^Your store is number \d+ this month\.$/);
    await adaeze.updateLeaderboardSettings({ optOut: true });
    const hidden = await adaeze.listTopCreators({ period: 'month', category: 'fashion' });
    expect(hidden.me).toMatchObject({ optedOut: true, rank: null });
    expect(hidden.data.some((r) => r.store.slug === 'adaezeprints')).toBe(false);
    const products = await anon.listProductLeaderboard({ period: 'month' });
    expect(products.data.some((r) => r.product.store.slug === 'adaezeprints')).toBe(false);
    await adaeze.updateLeaderboardSettings({ optOut: false });

    const kemi = await admin('kemi@nexahub.ng');
    const bisi = await admin('bisi@nexahub.ng');
    expect(
      await code(bisi.createDiscoveryExclusion({ storeSlug: 'adaezeprints', reason: REASON })),
    ).toBe('FORBIDDEN_ROLE');
    const ex = await kemi.createDiscoveryExclusion({ storeSlug: 'adaezeprints', reason: REASON });
    expect((await adaeze.listTopCreators({ period: 'month' })).me?.message).toBe(
      'Your store isn’t on leaderboards right now.',
    );
    await kemi.removeDiscoveryExclusion(ex.id, { reason: REASON, expectedVersion: ex.version });
    expect((await adaeze.listTopCreators({ period: 'month' })).me?.rank).toBeGreaterThan(0);
  });
});

describe('featured collections', () => {
  it('live, scheduled and ended collections; share link; Advance time', async () => {
    const { anon, backend } = setup({ size: 600 });
    const list = await anon.listCollections();
    expect(list.data.map((c) => c.slug)).toEqual(
      expect.arrayContaining(['back-to-school', 'made-in-naija', 'december-gifting']),
    );
    expect(list.data.map((c) => c.slug)).not.toContain('harmattan-glow');
    const school = await anon.getCollection('back-to-school');
    expect(school.items.length).toBeGreaterThan(3);
    expect(school.shareUrl).toBe('https://nexahub.app/c/back-to-school?src=collection');
    expect(school.curatorNote).toBeTruthy();
    expect(await code(anon.getCollection('sallah-specials'))).toBe('COLLECTION_EXPIRED');
    expect(await code(anon.getCollection('harmattan-glow'))).toBe('COLLECTION_NOT_FOUND');
    expect(await code(anon.getCollection('nope'))).toBe('COLLECTION_NOT_FOUND');
    await backend.earnings.advanceDays(4);
    expect((await anon.getCollection('harmattan-glow')).title).toBe('Harmattan glow-up');
    await backend.earnings.advanceDays(30);
    expect(await code(anon.getCollection('back-to-school'))).toBe('COLLECTION_EXPIRED');
  });

  it('admin creates, fills, schedules and publishes a collection; audited', async () => {
    const { anon, admin, backend } = setup({ size: 600 });
    const kemi = await admin('kemi@nexahub.ng');
    const bisi = await admin('bisi@nexahub.ng');
    expect(await code(bisi.createCollection({ title: 'Nope', reason: REASON }))).toBe(
      'FORBIDDEN_ROLE',
    );
    const draft = await kemi.createCollection({ title: 'Wedding season', reason: REASON });
    expect(draft).toMatchObject({ status: 'draft', slug: 'wedding-season' });
    expect(
      await code(
        kemi.collectionAction(draft.id, 'publish', { reason: REASON, expectedVersion: 1 }),
      ),
    ).toBe('INVALID_STATE');
    const ids = (await backend.products.listedRecords()).slice(0, 5).map((p) => p.id);
    const now = backend.earnings.now();
    const edited = await kemi.updateCollection(draft.id, {
      coverUrl: 'https://picsum.photos/seed/wedding/1200/800',
      curatorNote: 'Everything for the big day.',
      productIds: ids,
      startsAt: new Date(now + 60_000).toISOString(),
      endsAt: new Date(now + 7 * 86_400_000).toISOString(),
      reason: REASON,
      expectedVersion: 1,
    });
    expect(edited.items.map((i) => i.id)).toEqual(ids);
    expect(
      await code(
        kemi.updateCollection(draft.id, {
          productIds: ['prd_nope'],
          reason: REASON,
          expectedVersion: 2,
        }),
      ),
    ).toBe('VALIDATION_ERROR');
    const live = await kemi.collectionAction(draft.id, 'publish', {
      reason: REASON,
      expectedVersion: 2,
    });
    expect(live.status).toBe('scheduled');
    await backend.earnings.advanceDays(0.01);
    expect((await anon.getCollection('wedding-season')).items.map((p) => p.id)).toEqual(ids);
    // Reorder.
    await kemi.updateCollection(draft.id, {
      productIds: [...ids].reverse(),
      reason: REASON,
      expectedVersion: 3,
    });
    expect((await anon.getCollection('wedding-season')).items[0]!.id).toBe(ids[4]);
    await kemi.collectionAction(draft.id, 'unpublish', { reason: REASON, expectedVersion: 4 });
    expect(await code(anon.getCollection('wedding-season'))).toBe('COLLECTION_NOT_FOUND');
    const ola = await admin('ola@nexahub.ng');
    const log = await ola.listAuditLog({ targetType: 'collection' } as never);
    expect(log.data.map((e) => e.action)).toEqual(
      expect.arrayContaining([
        'collections.create',
        'collections.update',
        'collections.publish',
        'collections.unpublish',
      ]),
    );
  });
});

describe('feed weights and preview (admin)', () => {
  it('only a super-admin edits the weights; they must add up to 1; audited', async () => {
    const { admin } = setup({ size: 300 });
    const kemi = await admin('kemi@nexahub.ng');
    const ola = await admin('ola@nexahub.ng');
    const w = await kemi.getFeedWeights();
    expect(w.weights).toEqual({
      recency: 0.25,
      velocity: 0.3,
      rating: 0.1,
      trust: 0.15,
      match: 0.2,
    });
    expect(w.can.edit).toBe(false);
    const next = { recency: 0.3, velocity: 0.3, rating: 0.1, trust: 0.1, match: 0.2 };
    expect(
      await code(kemi.updateFeedWeights({ weights: next, reason: REASON, expectedVersion: 1 })),
    ).toBe('FORBIDDEN_ROLE');
    expect(
      await code(
        ola.updateFeedWeights({
          weights: { ...next, match: 0.5 },
          reason: REASON,
          expectedVersion: 1,
        }),
      ),
    ).toBe('VALIDATION_ERROR');
    const saved = await ola.updateFeedWeights({
      weights: next,
      reason: REASON,
      expectedVersion: 1,
    });
    expect(saved).toMatchObject({ weights: next, version: 2 });
    const log = await ola.listAuditLog({ targetType: 'feed_weights' } as never);
    expect(log.data[0]).toMatchObject({ action: 'feed.weights', before: { recency: 0.25 } });
  });

  it('preview shows the score breakdown; the app’s feed never does', async () => {
    const { admin, anon } = setup({ size: 300 });
    const kemi = await admin('kemi@nexahub.ng');
    const preview = await kemi.previewFeed({ userId: 'usr_chidi' });
    expect(preview.userLabel).toMatch(/^Chidi · ••••/);
    const organic = preview.items.find((i) => i.kind === 'product' && !i.featured)!;
    expect(organic.breakdown).toMatchObject({ rating: 0.5 });
    expect(organic.breakdown!.score).toBeGreaterThan(0);
    const page = await anon.getFeed();
    expect(JSON.stringify(page)).not.toMatch(/breakdown|score|velocity/);
  });
});
