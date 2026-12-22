import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockReferrals, mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

const ADAEZE = '+2348031234567';

/** R8 with every flag off: no trace, even for an ambassador and top referrer. */
describe('R8 flags off', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('leaves no trace while the flag is off', async () => {
    await signInAs(ADAEZE);
    await mockReferrals!.getProgramme(undefined); // load before seeding
    mockReferrals!.seedAmbassador({
      userId: 'usr_adaeze',
      campusId: 'cmp_unilag',
      since: Date.now() - 40 * 86_400_000,
      active: true,
      version: 1,
    });
    await renderRouter('./src/app', { initialUrl: '/profile' });
    expect(await screen.findByTestId('profile-seller-row')).toBeOnTheScreen();
    for (const row of ['profile-refer', 'profile-ambassador', 'profile-leaderboard']) {
      expect(screen.queryByTestId(row)).not.toBeOnTheScreen();
    }
    expect(screen.queryByTestId('announcement-ann-referrals')).not.toBeOnTheScreen();
    await act(async () => appRouter.push('/account/privacy'));
    expect(await screen.findByTestId('privacy-read-receipts')).toBeOnTheScreen();
    expect(screen.queryByTestId('privacy-leaderboard-opt-out')).not.toBeOnTheScreen();
    for (const [path, id] of [
      ['/account/refer', 'refer-screen'],
      ['/account/ambassador', 'ambassador-screen'],
      ['/account/leaderboard', 'leaderboard-screen'],
    ] as const) {
      await act(async () => appRouter.push(path));
      // The shared page never names the module.
      await waitFor(() => expect(screen.getByTestId('not-available')).toBeOnTheScreen());
      expect(screen.queryByText(/refer|ambassador|leaderboard/i)).not.toBeOnTheScreen();
      await act(async () => appRouter.back());
      expect(screen.queryByTestId(id)).not.toBeOnTheScreen();
    }
  });
});
