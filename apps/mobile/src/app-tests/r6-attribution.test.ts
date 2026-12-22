import {
  attributionInput,
  hydrateAttribution,
  rememberLinkTag,
  resetAttribution,
  setAttributionEntry,
  sitePathOf,
  useAttributionStore,
  withAttribution,
} from '@/features/attribution/attribution-store';
import type { CartItemAdd } from '@nexa/api-contract';

import { mockServer, publicApi } from '@/lib/api/client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { useFlagOverrides } from '@/lib/flags';
import { resetAppState } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));

/*
 * R6: the app keeps the last tagged link (in secure storage, so it survives a restart), posts
 * its click once, and sends it with the entry screen on cart adds and orders. It never decides
 * the source. Off behind `vendorAnalytics`.
 */

const PRODUCT = '/product/kemithreads/ankara-wrap-dress';
const WA = 'utm_source=whatsapp&utm_medium=share&utm_campaign=product';
const IG = 'utm_source=instagram&utm_medium=share&utm_campaign=store';

const flag = (on: boolean) =>
  useFlagOverrides.setState({ overrides: on ? { vendorAnalytics: true } : {} });

async function settle() {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

beforeEach(async () => {
  await resetAppState();
  await mockServer!.reset();
  await resetAttribution();
  useAttributionStore.setState({ hydrated: false });
  flag(true);
});

afterEach(() => jest.restoreAllMocks());
afterAll(() => flag(false));

describe('R6 link tags in the app', () => {
  it('maps app routes back to the public site path the click is recorded for', () => {
    expect(sitePathOf('/store/kemithreads')).toBe('/kemithreads');
    expect(sitePathOf(PRODUCT)).toBe('/kemithreads/ankara-wrap-dress');
    expect(sitePathOf('/orders/ord_1')).toBeNull();
  });

  it('keeps a tagged link, posts its click once and stores the server’s click id', async () => {
    const post = jest.spyOn(publicApi, 'recordLinkClick');
    rememberLinkTag(`${PRODUCT}?${WA}&src=web_link`);
    await settle();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![0]).toMatchObject({
      path: '/kemithreads/ankara-wrap-dress',
      tag: { source: 'whatsapp', medium: 'share', campaign: 'product', linkCode: null },
    });
    // Only the path, the tag, the platform and the random install id: no personal data.
    expect(Object.keys(post.mock.calls[0]![0]).sort()).toEqual([
      'anonymousId',
      'path',
      'platform',
      'tag',
    ]);
    const kept = useAttributionStore.getState().kept;
    expect(kept?.clickId).toMatch(/^clk_/);
    expect(JSON.parse((await secureStorage.getLinkTag())!)).toEqual(kept);
  });

  it('survives an app restart (loaded back from secure storage)', async () => {
    rememberLinkTag(`${PRODUCT}?${WA}`);
    await settle();
    const before = useAttributionStore.getState().kept;
    // A restart: memory is empty, storage is not.
    useAttributionStore.setState({ kept: null, entry: 'other', hydrated: false });
    await hydrateAttribution();
    expect(useAttributionStore.getState().kept).toEqual(before);
    expect(attributionInput()).toMatchObject({ clickId: before!.clickId, tag: before!.tag });
  });

  it('a newer tagged link replaces the older one (last click wins)', async () => {
    rememberLinkTag(`${PRODUCT}?${WA}`);
    await settle();
    rememberLinkTag(`/store/kemithreads?${IG}`);
    await settle();
    expect(useAttributionStore.getState().kept?.tag.source).toBe('instagram');
  });

  it('keeps the web page’s click id (nxc) without counting the click again', async () => {
    const post = jest.spyOn(publicApi, 'recordLinkClick');
    rememberLinkTag(`${PRODUCT}?${WA}&nxc=clk_00a1`);
    await settle();
    expect(post).not.toHaveBeenCalled();
    expect(useAttributionStore.getState().kept).toMatchObject({ clickId: 'clk_00a1' });
  });

  it('ignores untagged links and links that aren’t stores or products', async () => {
    const post = jest.spyOn(publicApi, 'recordLinkClick');
    rememberLinkTag(`${PRODUCT}?src=web_link`);
    rememberLinkTag(`/orders/ord_1?${WA}`);
    await settle();
    expect(post).not.toHaveBeenCalled();
    expect(useAttributionStore.getState().kept).toBeNull();
  });

  it('sends the kept tag and the entry screen with cart adds and orders', async () => {
    rememberLinkTag(`${PRODUCT}?${WA}`);
    await settle();
    setAttributionEntry('search');
    const body = withAttribution<CartItemAdd>({ productId: 'prd_k01', quantity: 1 });
    expect(body.attribution).toMatchObject({
      entry: 'search',
      tag: { source: 'whatsapp' },
      clickId: expect.stringMatching(/^clk_/),
    });
    // Direct / in-app: no tag kept, the entry still goes.
    await resetAttribution();
    setAttributionEntry('home');
    expect(withAttribution<CartItemAdd>({ productId: 'prd_k01', quantity: 1 }).attribution).toEqual(
      {
        clickId: null,
        tag: null,
        taggedAt: null,
        entry: 'home',
      },
    );
  });

  it('with the flag off: nothing is kept, posted or sent', async () => {
    flag(false);
    const post = jest.spyOn(publicApi, 'recordLinkClick');
    rememberLinkTag(`${PRODUCT}?${WA}`);
    await settle();
    expect(post).not.toHaveBeenCalled();
    expect(useAttributionStore.getState().kept).toBeNull();
    expect(attributionInput()).toBeNull();
    expect(withAttribution<CartItemAdd>({ productId: 'prd_k01', quantity: 1 })).toEqual({
      productId: 'prd_k01',
      quantity: 1,
    });
  });
});
