import { readFileSync } from 'node:fs';

import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides, type FlagKey } from '@/lib/flags';
import { useGuidance } from '@/lib/guidance/store';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** Audit section 7 and O-01 to O-04: the seller hub, Profile's groups, one thing at a time. */
const ADAEZE = '+2348031234567';
const CHIDI = '+2348055550000';
const T = { timeout: 10_000 };

const flags = (...keys: FlagKey[]) =>
  useFlagOverrides.setState({ overrides: Object.fromEntries(keys.map((k) => [k, true])) });

async function openApp(url: string) {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await go(url);
}
async function go(url: string) {
  await act(async () => appRouter.push(url as never));
}

describe('navigation (Stage 4)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useGuidance.getState().resetLocal();
    flags();
  });
  afterEach(async () => {
    await act(async () => {});
    flags();
  });

  it('Store tab: products first, then only the groups that have something', async () => {
    flags('tips', 'bundles');
    await signInAs(ADAEZE);
    await openApp('/store');
    await screen.findByTestId('products-see-all', {}, T);
    const drawn = screen
      .getAllByTestId(/^(products-add|store-group-.*)$/)
      .map((e) => e.props.testID as string);
    expect([...new Set(drawn)]).toEqual([
      'products-add',
      'store-group-sell',
      'store-group-fans',
      'store-group-money',
    ]);
    expect(screen.queryByTestId('store-group-grow')).toBeNull();
    expect(screen.getByTestId('dashboard-tips')).toBeOnTheScreen();
    expect(screen.queryByTestId('dashboard-memberships')).toBeNull();
    await fireEvent.press(screen.getByTestId('products-see-all'));
    expect(await screen.findByTestId('my-products-list', {}, T)).toBeOnTheScreen();
  });

  it('Profile: five short groups, then Log out', async () => {
    await signInAs(CHIDI);
    await openApp('/profile');
    await screen.findByTestId('profile-orders', {}, T);
    for (const title of ['Buying', 'Earning', 'You', 'Settings', 'Help and legal']) {
      expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
    }
    expect(screen.getByTestId('profile-logout')).toBeOnTheScreen();
  });

  it('Discover: earning and rankings share one row', async () => {
    flags('campaigns', 'leaderboards');
    await signInAs(CHIDI);
    await openApp('/discover');
    const row = await screen.findByTestId('discover-earn-row', {}, T);
    expect(row).toHaveTextContent(/Get paid to post.*Rankings/);
  });

  it('a payment problem: the full card on Home, one line in the Library, no announcement', async () => {
    flags('memberships', 'broadcast');
    await signInAs(CHIDI);
    await openApp('/');
    await screen.findByTestId('home-membership-alerts-sub_fx_chidi_ad-action', {}, T);
    expect(screen.queryByTestId(/^announcement-/)).toBeNull();
    await go('/library');
    const line = await screen.findByTestId('library-membership-alerts-sub_fx_chidi_ad', {}, T);
    expect(line).toHaveTextContent(/Adaeze/);
    expect(screen.queryByTestId('library-membership-alerts-sub_fx_chidi_ad-action')).toBeNull();
    await fireEvent.press(line);
    expect(await screen.findByTestId('manage', {}, T)).toBeOnTheScreen();
  });

  it('one new announcement a day across the app', async () => {
    flags('memberships', 'broadcast');
    useGuidance.getState().claimAnnouncement('another-one', new Date().toDateString());
    await signInAs(CHIDI);
    await openApp('/messages');
    await screen.findByTestId('messages-screen', {}, T);
    await act(async () => jest.advanceTimersByTimeAsync(600));
    expect(screen.queryByTestId('announcement-ann-broadcast')).toBeNull();
    // The next day it may show.
    await act(async () => useGuidance.setState({ announcement: { id: 'another-one', day: 'x' } }));
    expect(await screen.findByTestId('announcement-ann-broadcast', {}, T)).toBeOnTheScreen();
  });

  it('answers saved before a module was switched on are asked for again (U-04)', async () => {
    await signInAs(ADAEZE);
    await openApp('/store');
    await screen.findByTestId('dashboard-header', {}, T);
    expect(screen.getByLabelText(/followers, 7 products/)).toBeOnTheScreen();
    await act(async () => flags('physicalProducts', 'services', 'studentMarketplace'));
    await waitFor(() => expect(screen.queryByLabelText(/followers, 7 products/)).toBeNull(), T);
  });

  it('lists with the newest on top show it, instead of holding the old rows in place', async () => {
    await signInAs(ADAEZE);
    await openApp('/');
    for (const [url, id] of [
      ['/', 'home-list'],
      ['/messages', 'chats-list'],
    ] as const) {
      await go(url);
      const list = await screen.findByTestId(id, {}, T);
      expect(list.props.maintainVisibleContentPosition).toBeUndefined();
    }
    // Notifications are empty in tests: check the list's own setting.
    const inbox = readFileSync('src/features/notifications/InboxScreen.tsx', 'utf8');
    expect(inbox).toContain('maintainVisibleContentPosition={NEWEST_FIRST}');
  });
});
