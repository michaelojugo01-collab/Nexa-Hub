import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { useFlagOverrides, type FlagKey } from '@/lib/flags';
import { openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** One Rankings page for every board (audit D-01): each tab follows its own release flag. */
const ADAEZE = '+2348031234567';
const on = (...flags: FlagKey[]) =>
  flags.forEach((f) => useFlagOverrides.getState().setOverride(f, true));
const tabs = () =>
  ['creators', 'products', 'earners', 'clippers', 'referrers'].filter((k) =>
    screen.queryByTestId(`leaderboards-tabs-${k}`),
  );

describe('Rankings', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('has every board that is on, in one order, and moves between them', async () => {
    on('leaderboards', 'earnerLeaderboards', 'campaigns', 'affiliateLeaderboard');
    await signInAs(ADAEZE);
    await openApp('/leaderboards');
    await screen.findByTestId('leaderboards-tabs-clippers', {}, T);
    expect(tabs()).toEqual(['creators', 'products', 'earners', 'clippers', 'referrers']);
    expect(await screen.findByTestId('leaderboard-period', {}, T)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('leaderboards-tabs-referrers'));
    expect(await screen.findByTestId('leaderboard-screen', {}, T)).toBeOnTheScreen();
    expect(screen.queryByTestId('leaderboard-period')).toBeNull();
    await fireEvent.press(screen.getByTestId('leaderboards-tabs-earners'));
    expect(await screen.findByTestId('leaderboards-list', {}, T)).toBeOnTheScreen();
  });

  it('a board whose module is off leaves no trace', async () => {
    on('leaderboards');
    await signInAs(ADAEZE);
    await openApp('/leaderboards?tab=referrers');
    await screen.findByTestId('leaderboards-tabs', {}, T);
    expect(tabs()).toEqual(['creators', 'products']);
  });

  it.each([
    ['/discover/leaderboards', 'leaderboards', 'leaderboard-period'],
    ['/account/leaderboard', 'affiliateLeaderboard', 'leaderboard-screen'],
  ] as const)('the old address %s opens its tab', async (path, flag, id) => {
    on(flag, 'earnerLeaderboards');
    await signInAs(ADAEZE);
    await openApp(path);
    await waitFor(() => expect(screen.getByTestId(id)).toBeOnTheScreen(), T);
    expect(screen.getByTestId('leaderboards-header')).toHaveTextContent(/Rankings/);
  });
});
