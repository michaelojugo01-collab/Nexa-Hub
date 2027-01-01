import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

/** Audit B-03 and B-04: a link into a closed module, and a guest on a page that needs an account. */
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(120_000);

const ADAEZE = '+2348031234567';
const T = { timeout: 10_000 };

/** Every page of a release module, opened with all flags off. */
const MODULE_ROUTES = [
  '/cart',
  '/checkout/address',
  '/checkout/physical',
  '/checkout/physical/ord_x',
  '/supporters/adaezeprints',
  '/account/order-updates',
  '/account/student-verification',
  '/account/reviews',
  '/bundle/adaezeprints/a-bundle',
  '/campaigns',
  '/campaigns/cmp_x',
  '/campaigns/cmp_x/join',
  '/campaigns/cmp_x/submit',
  '/campaigns/accounts',
  '/campaigns/brand',
  '/campaigns/posts',
  '/campaigns/posts/sub_x',
  '/channels/adaezeprints',
  '/events',
  '/events/evt_x',
  '/events/evt_x/tickets',
  '/tickets',
  '/tickets/ready',
  '/tickets/checkout/rsv_x',
  '/tickets/tkt_x',
  '/tickets/tkt_x/send',
  '/ticket-transfers/tto_x',
  '/seller/events',
  '/seller/events/new',
  '/seller/events/groups',
  '/seller/events/evt_x',
  '/seller/events/evt_x/edit',
  '/seller/events/evt_x/promo-codes',
  '/collections/something',
  '/discover/leaderboards',
  '/leaderboards',
  '/leaderboards/privacy',
  '/memberships/sub_x',
  '/posts/post_x',
  '/student-marketplace',
  '/student-marketplace/campus',
  '/reviews/product/prd_001',
  '/seller/badges',
  '/seller/bundles',
  '/seller/bundles/new',
  '/seller/bundles/bnd_x',
  '/seller/campaigns',
  '/seller/campaigns/new',
  '/seller/campaigns/cmp_x',
  '/seller/campaigns/cmp_x/edit',
  '/seller/campaigns/cmp_x/pay',
  '/seller/campaigns/cmp_x/review',
  '/seller/campaigns/cmp_x/statement',
  '/seller/challenges',
  '/seller/challenges/chl_x',
  '/seller/challenges/chl_x/results',
  '/seller/earner',
  '/seller/earner/card',
  '/seller/imports',
  '/seller/imports/new',
  '/seller/imports/customers',
  '/seller/imports/imp_x',
  '/seller/imports/imp_x/map',
  '/seller/imports/imp_x/check',
  '/seller/imports/imp_x/finish',
  '/seller/imports/imp_x/invite',
  '/seller/inventory',
  '/seller/inventory/prd_x',
  '/seller/links',
  '/seller/links/lnk_x',
  '/seller/memberships',
  '/seller/memberships/tier',
  '/seller/memberships/members',
  '/seller/memberships/post',
  '/seller/memberships/posts',
  '/seller/memberships/broadcast',
  '/seller/memberships/broadcasts',
  '/seller/orders',
  '/seller/orders/ord_x',
  '/seller/reviews',
  '/seller/reviews/rev_x',
  '/seller/rewards',
  '/seller/rewards/rwd_x',
  '/seller/services',
  '/seller/services/ord_x',
  '/seller/tips',
  '/seller/tips/tip_x',
  '/seller/whatsapp',
];

const elapse = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));

async function openApp() {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await elapse(500);
}

beforeEach(async () => {
  await resetAppState();
  await mockServer!.reset();
  useFlagOverrides.setState({ overrides: {} });
});
afterEach(async () => {
  await act(async () => {});
  useFlagOverrides.setState({ overrides: {} });
});

it('every page of a closed module says something: never loading for ever', async () => {
  await signInAs(ADAEZE);
  await openApp();
  const stuck: string[] = [];
  for (const path of MODULE_ROUTES) {
    await act(async () => appRouter.replace(path as never));
    await elapse(1_500);
    if (screen.queryAllByTestId(/-loading$/).length) stuck.push(path);
  }
  expect(stuck).toEqual([]);
});

it('the shared page goes Home', async () => {
  await signInAs(ADAEZE);
  await openApp();
  await act(async () => appRouter.push('/cart'));
  await fireEvent.press(await screen.findByTestId('not-available-home', {}, T));
  expect(await screen.findByTestId('home-screen', {}, T)).toBeTruthy();
});

it.each([
  ['/campaigns/posts/sub_x', 'guest-post'],
  ['/campaigns/cmp_x/submit', 'guest-submit'],
  ['/campaigns/cmp_x/join', 'guest-join'],
])('B-04: a guest on %s is asked for an account', async (path, testID) => {
  useFlagOverrides.getState().setOverride('campaigns', true);
  await openApp();
  await act(async () => appRouter.push(path as never));
  expect(await screen.findByTestId(testID, {}, T)).toBeTruthy();
});
