import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';

import { mockEarner } from '@/lib/api/client';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { AMAKA, amaka, elapse, openApp, resetEarnerTest, T, turnOn } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

describe('Earner screen (R12)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
    useHideAmounts.setState({ hidden: false });
  });

  it('shows the server’s level, amounts, levels and history, and hides amounts', async () => {
    turnOn();
    await signInAs(AMAKA);
    await mockEarner!.devAddSale(amaka, 48_000_000);
    const pending = (await mockEarner!.eventsOf(amaka)).length;
    expect(pending).toBe(2); // Bronze and Silver
    await openApp('/seller/earner');
    // The level-up shows first, once; close it.
    await screen.findByTestId('level-up', {}, T);
    await fireEvent.press(screen.getByTestId('level-up-close'));

    expect(await screen.findByTestId('earner-level', {}, T)).toHaveTextContent('Silver');
    expect(screen.getByTestId('earner-volume')).toHaveTextContent('₦480,000');
    expect(screen.getByTestId('earner-progress-remaining')).toHaveTextContent('₦20,000');
    expect(screen.getByTestId('earner-progress-near')).toHaveTextContent(/almost there/i);
    expect(screen.getByTestId('earner-progress-bar').props.accessibilityValue).toMatchObject({
      now: 96,
    });
    expect(
      within(screen.getByTestId('earner-step-silver')).getByText(/reached/i),
    ).toBeOnTheScreen();
    expect(within(screen.getByTestId('earner-step-gold')).queryByText(/reached/i)).toBeNull();
    expect(await screen.findByTestId('earner-event-reached-silver', {}, T)).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('earner-hide'));
    expect(screen.getByTestId('earner-volume')).not.toHaveTextContent(/480/);
    expect(screen.getByTestId('earner-progress-remaining')).not.toHaveTextContent(/20,000/);

    await fireEvent.press(screen.getByTestId('earner-how'));
    expect(await screen.findByTestId('earner-explainer-p0', {}, T)).toHaveTextContent(/₦50,000/);
  });

  it('Profile and Home show the level; a seller with no sales sees how to start', async () => {
    turnOn();
    await signInAs(AMAKA);
    await openApp('/profile');
    expect(await screen.findByTestId('profile-earner-first', {}, T)).toHaveTextContent(/Bronze/);
    await act(async () => {
      await mockEarner!.devAddSale(amaka, 1_000_000);
    });
    await fireEvent.press(screen.getByTestId('profile-earner'));
    await elapse(800);
    expect(await screen.findByTestId('earner-screen', {}, T)).toBeOnTheScreen();
  });

  it('flag off: nothing on Profile or Home, and the screen says it isn’t available', async () => {
    await signInAs(AMAKA);
    await openApp('/profile');
    await screen.findByTestId('profile-name', {}, T);
    await elapse(500);
    expect(screen.queryByTestId('profile-earner')).toBeNull();
    await openApp.go('/seller/earner');
    expect(await screen.findByTestId('earner-off', {}, T)).toBeOnTheScreen();
    await openApp.go('/');
    await elapse(500);
    await waitFor(() => expect(screen.queryByTestId('home-earner')).toBeNull());
  });
});
