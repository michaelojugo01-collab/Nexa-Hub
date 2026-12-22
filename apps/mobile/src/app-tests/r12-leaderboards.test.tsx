import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { mockEarner, mockLeaderboards } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { AMAKA, amaka, elapse, openApp, resetEarnerTest, T, turnOn } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const on = () => useFlagOverrides.getState().setOverride('earnerLeaderboards', true);
const switched = (id: string) => {
  const { value, on: isOn } = screen.getByTestId(id).props;
  return value ?? isOn;
};

describe('leaderboards (R12 Part B)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
    useHideAmounts.setState({ hidden: false });
  });

  it('Discover opens the hub: my rank, my amount only for me, no tab bar with one tab', async () => {
    on();
    turnOn();
    await signInAs(AMAKA);
    await mockEarner!.devAddSale(amaka, 7_654_300);
    await openApp('/discover');
    await fireEvent.press(await screen.findByTestId('discover-leaderboards', {}, T));
    expect(await screen.findByTestId('leaderboards-me-label', {}, T)).toHaveTextContent(/You’re/);
    expect(screen.queryByTestId('leaderboards-tabs')).toBeNull();
    expect(screen.getByTestId('leaderboards-me-amount')).toHaveTextContent('₦76,543');
    expect(screen.getByTestId('leaderboards-me-visibility')).toHaveTextContent(/Only you/);
    // Hidden by default: my own public line has no amount.
    await screen.findByTestId('leaderboard-row-amakaskincare', {}, T);
    expect(screen.queryByTestId('leaderboard-row-amakaskincare-amount')).toBeNull();
  });

  it('privacy: the preview is the server’s, and opting out takes me off the board', async () => {
    on();
    await signInAs(AMAKA);
    await mockEarner!.devAddSale(amaka, 7_654_300);
    await openApp('/leaderboards/privacy');
    await screen.findByTestId('lb-privacy-preview-row', {}, T);
    expect(switched('lb-privacy-hide-earnings')).toBe(true);
    expect(screen.queryByTestId('lb-privacy-preview-row-amount')).toBeNull();

    await fireEvent(screen.getByTestId('lb-privacy-hide-earnings'), 'valueChange', false);
    await waitFor(
      () =>
        expect(screen.getByTestId('lb-privacy-preview-row-amount')).toHaveTextContent('₦76,543'),
      T,
    );
    await fireEvent(screen.getByTestId('lb-privacy-hide-me'), 'valueChange', true);
    expect(await screen.findByTestId('lb-privacy-preview-hidden', {}, T)).toBeOnTheScreen();
    expect(await mockLeaderboards!.hiddenByChoice(amaka)).toBe(true);

    await openApp.go('/leaderboards');
    expect(await screen.findByTestId('leaderboards-me-label', {}, T)).toHaveTextContent(/hidden/);
    await elapse(300);
    expect(screen.queryByTestId('leaderboard-row-amakaskincare')).toBeNull();
  });

  it('flag off: no way in, and the screen says so', async () => {
    await signInAs(AMAKA);
    await openApp('/discover');
    await screen.findByTestId('discover-search', {}, T);
    await elapse(300);
    expect(screen.queryByTestId('discover-leaderboards')).toBeNull();
    await openApp.go('/leaderboards');
    expect(await screen.findByTestId('leaderboards-off', {}, T)).toBeOnTheScreen();
  });
});
