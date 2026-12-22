import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

const ADAEZE = '+2348031234567';

/** R8 Refer and earn: behind `referrals`, terms before the first share, the server's statuses. */
describe('Refer and earn', () => {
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
    await renderRouter('./src/app', { initialUrl: '/profile' });
    expect(await screen.findByTestId('profile-seller-row')).toBeOnTheScreen();
    expect(screen.queryByTestId('profile-refer')).not.toBeOnTheScreen();
    await act(async () => appRouter.push('/account/refer'));
    await waitFor(() => expect(screen.queryByTestId('refer-screen')).not.toBeOnTheScreen());
  });
});
