import * as Haptics from 'expo-haptics';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { mockEarner } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { AMAKA, amaka, elapse, openApp, resetEarnerTest, T, turnOn } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const refetch = () => act(async () => queryClient.invalidateQueries());

/** The level-up moment (R12): once per level-up, also when it happened while away. */
describe('level-up moment', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('happened while away: shows once on opening, with a success buzz, and never again', async () => {
    turnOn();
    await signInAs(AMAKA);
    await mockEarner!.devAddSale(amaka, 60_000_000);
    (Haptics.notificationAsync as jest.Mock).mockClear();

    const app = await openApp('/profile');
    // One sale crossed three lines: one moment, for the highest.
    expect(await screen.findByTestId('level-up-headline', {}, T)).toHaveTextContent('You’re Gold');
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
    await fireEvent.press(screen.getByTestId('level-up-close'));
    expect(screen.queryByTestId('level-up')).toBeNull();

    // Refund, then cross the same line again: no second moment.
    await act(async () => {
      await mockEarner!.devRefundLast(amaka);
      await mockEarner!.devAddSale(amaka, 60_000_000);
    });
    await refetch();
    await elapse(1500);
    expect(screen.queryByTestId('level-up')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('profile-earner-level')).toBeOnTheScreen());
    await app.unmount();
  });

  it('waits while the seller is somewhere delicate, then shows on a calm screen', async () => {
    turnOn();
    await signInAs(AMAKA);
    await openApp('/seller/verification');
    await elapse(500);
    await act(async () => {
      await mockEarner!.devAddSale(amaka, 6_000_000);
    });
    await refetch();
    await elapse(2000);
    expect(screen.queryByTestId('level-up')).toBeNull();
    await openApp.go('/profile');
    expect(await screen.findByTestId('level-up-headline', {}, T)).toHaveTextContent(
      'You’re Silver',
    );
    await fireEvent.press(screen.getByTestId('level-up-share'));
    expect(await screen.findByTestId('earner-card-preview', {}, T)).toBeOnTheScreen();
  });
});
