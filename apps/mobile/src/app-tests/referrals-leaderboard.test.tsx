import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockReferrals, mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

const lagosMonth = (back: number) => {
  const d = new Date(Date.now() + 3_600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1))
    .toISOString()
    .slice(0, 7);
};

/** R8 leaderboard: counts only, "Hide me" in Privacy, the badge on the store page. */
describe('Top referrers', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: { affiliateLeaderboard: true } });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('shows my rank, hides me when I opt out, and explains the store badge', async () => {
    await signInAs('+2348031234567');
    await mockReferrals!.getProgramme(undefined); // load before seeding
    mockReferrals!.seedBoard([
      { personId: 'usr_adaeze', month: lagosMonth(0), count: 2 },
      { personId: 'usr_adaeze', month: lagosMonth(1), count: 3 },
    ]);
    await renderRouter('./src/app', { initialUrl: '/store/adaezeprints' });
    await fireEvent.press(await screen.findByTestId('store-affiliate-badge'));
    expect(await screen.findByTestId('affiliate-badge-explainer')).toHaveTextContent(/top 10/);

    await act(async () => appRouter.push('/account/leaderboard'));
    expect(await screen.findByTestId('leaderboard-me')).toHaveTextContent(/1st/);
    expect(screen.getByTestId('leaderboard-list')).not.toHaveTextContent(/₦/);

    await act(async () => appRouter.push('/account/privacy'));
    await fireEvent(await screen.findByTestId('privacy-leaderboard-opt-out'), 'valueChange', true);
    await waitFor(async () =>
      expect((await mockReferrals!.badgeFor('usr_adaeze')) ?? null).toBeNull(),
    );
    await act(async () => appRouter.back());
    await waitFor(() =>
      expect(screen.getByTestId('leaderboard-me')).toHaveTextContent(/hidden from this list/),
    );
  });
});
