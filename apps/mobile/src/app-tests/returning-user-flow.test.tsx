import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));

/** Split from new-user-flow: router state leaks between renderRouter calls in one file. */
describe('returning user flow', () => {
  beforeEach(async () => {
    await resetAppState();
    useAuthStore.setState({ status: 'restoring' });
    await mockServer!.reset();
  });

  it('sends a returning user straight from the code to Home', async () => {
    await renderRouter('./src/app', { initialUrl: '/' });

    await fireEvent.press(await screen.findByTestId('welcome-sign-in'));
    await fireEvent.changeText(await screen.findByTestId('phone-input-field'), '08031234567');
    await fireEvent.press(screen.getByTestId('phone-submit'));
    await fireEvent.changeText(await screen.findByTestId('otp-input'), '123456');

    expect(await screen.findByTestId('home-screen', {}, { timeout: 3000 })).toBeOnTheScreen();
    expect(useAuthStore.getState().user?.username).toBe('adaeze');
  });
});
