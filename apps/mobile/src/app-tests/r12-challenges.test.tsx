import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { mockChallenges, mockEarner } from '@/lib/api/client';
import { useFlagOverrides, type FlagKey } from '@/lib/flags';
import { AMAKA, amaka, elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const on = (...flags: FlagKey[]) =>
  flags.forEach((f) => useFlagOverrides.getState().setOverride(f, true));

describe('challenges (R12 Part B)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
    useHideAmounts.setState({ hidden: false });
  });

  it('join, then progress and milestones exactly as the server says', async () => {
    on('challenges');
    await signInAs(AMAKA);
    await mockEarner!.devAddSale(amaka, 12_000_000);
    await openApp('/seller/challenges');
    await fireEvent.press(await screen.findByTestId('challenge-chl_fx_first200', {}, T));
    await fireEvent.press(await screen.findByTestId('challenge-join', {}, T));
    expect(await screen.findByTestId('challenge-progress-label', {}, T)).toHaveTextContent(
      '₦120,000 of ₦200,000',
    );
    expect(screen.getByTestId('challenge-progress-bar').props.accessibilityValue.now).toBe(60);
    expect(screen.getByTestId('challenge-progress-milestone-50')).toHaveTextContent(/reached/);
    expect(screen.getByTestId('challenge-progress-milestone-90')).not.toHaveTextContent(/reached/);
    expect(screen.queryByTestId('challenge-join')).toBeNull();
    // Hide amounts: the server's other line.
    await act(async () => useHideAmounts.setState({ hidden: true }));
    expect(screen.getByTestId('challenge-progress-label')).toHaveTextContent('60% of the goal');
  });

  it('not eligible: says why, no Join', async () => {
    on('challenges', 'earnerLevels');
    await signInAs(AMAKA);
    await openApp('/seller/challenges/chl_fx_gold');
    expect(await screen.findByTestId('challenge-not-eligible', {}, T)).toHaveTextContent(/Gold/);
    expect(screen.queryByTestId('challenge-join')).toBeNull();
  });

  it('won: the result and the winners', async () => {
    on('challenges');
    await signInAs(AMAKA);
    await openApp('/seller/challenges/chl_fx_first200');
    await fireEvent.press(await screen.findByTestId('challenge-join', {}, T));
    await waitFor(() => expect(screen.queryByTestId('challenge-join')).toBeNull(), T);
    await mockEarner!.devAddSale(amaka, 25_000_000);
    await elapse(1000);
    await mockChallenges!.devEndMine(amaka);
    await openApp.go('/seller/challenges/chl_fx_first200/results');
    expect(await screen.findByTestId('winner-amakaskincare', {}, T)).toBeOnTheScreen();
  });

  it('flag off: nothing on the dashboard, and the screen says so', async () => {
    await signInAs(AMAKA);
    await openApp('/seller/challenges');
    expect(await screen.findByTestId('challenges-off', {}, T)).toBeOnTheScreen();
  });
});
