import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { resetCrashReports, sendCrashesTo, type CrashReport } from '@/lib/crash-reports';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

/** Audit B-07: a screen that crashes, and an address that doesn't exist. */
const mockCrash = { on: true };
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('@/features/guidance/HelpScreen', () => ({
  HelpScreen: () => {
    if (mockCrash.on) throw new Error('secret detail');
    const { Text } = jest.requireActual('react-native');
    return <Text testID="help-works">Help</Text>;
  },
}));
jest.setTimeout(60_000);

const T = { timeout: 10_000 };

beforeEach(async () => {
  mockCrash.on = true;
  resetCrashReports();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await resetAppState();
  await mockServer!.reset();
  await signInAs('+2348055550000');
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
});
afterEach(async () => {
  await act(async () => {});
  jest.restoreAllMocks();
});

it('a crashed screen says so without the error, and Try again brings it back', async () => {
  await act(async () => appRouter.push('/account/help'));
  expect(await screen.findByTestId('crash-screen', {}, T)).toBeTruthy();
  expect(screen.queryByText(/secret detail/)).toBeNull();
  // Reported once, with the screen it happened on.
  const reports: CrashReport[] = [];
  sendCrashesTo((r) => reports.push(r));
  await act(async () => void (await jest.advanceTimersByTimeAsync(10)));
  expect(reports).toMatchObject([{ kind: 'screen', route: 'account/help' }]);
  mockCrash.on = false;
  await fireEvent.press(screen.getByTestId('crash-retry'));
  expect(await screen.findByTestId('help-works', {}, T)).toBeTruthy();
});

it('Go to Home leaves the crashed screen', async () => {
  await act(async () => appRouter.push('/account/help'));
  await fireEvent.press(await screen.findByTestId('crash-home', {}, T));
  expect(await screen.findByTestId('home-screen', {}, T)).toBeTruthy();
  expect(screen.queryByTestId('crash-screen')).toBeNull();
});

it('an address that doesn’t exist shows the shared page', async () => {
  await act(async () => appRouter.push('/no/such/page' as never));
  expect(await screen.findByTestId('not-available', {}, T)).toBeTruthy();
});
