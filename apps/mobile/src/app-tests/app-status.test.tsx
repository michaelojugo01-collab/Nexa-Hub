import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Linking, Platform } from 'react-native';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useMockControl } from '@/mocks/mock-control';
import { useAppStatus } from '@/stores/app-status-store';
import { useAuthStore } from '@/stores/auth-store';
import { useLockStore } from '@/stores/lock-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

/** Addition 3: maintenance and forced updates. The server decides; the app shows its words. */
const T = { timeout: 10_000 };
const askAgain = () =>
  act(async () => void queryClient.invalidateQueries({ queryKey: queryKeys.appStatus }));

/** Signs in, then changes the server, then starts the app. */
async function open(server: Partial<ReturnType<typeof useMockControl.getState>> = {}) {
  await signInAs('+2348055550000');
  useMockControl.setState(server);
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
}

describe('app status', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useAppStatus.setState({ status: null });
  });
  afterEach(async () => {
    await act(async () => {});
    useMockControl.setState({ maintenance: false, minimumVersion: null });
    useAppStatus.setState({ status: null });
    useLockStore.setState({ locked: false, mode: 'off' });
    jest.restoreAllMocks();
  });

  it('a request that meets maintenance brings up the page, and Try again opens the app', async () => {
    await open();
    await screen.findByTestId('home-screen', {}, T);
    expect(screen.queryByTestId('app-closed')).toBeNull();

    useMockControl.setState({ maintenance: true });
    // The answer from the start-up check is old by now.
    queryClient.setQueryData(queryKeys.appStatus, useAppStatus.getState().status!, {
      updatedAt: Date.now() - 60_000,
    });
    await act(async () => void (await api.getMe().catch(() => null)));
    expect(await screen.findByTestId('app-closed', {}, T)).toHaveTextContent(/We’ll be back soon/);
    expect(screen.queryByTestId('app-closed-update')).toBeNull();
    expect(useAuthStore.getState().status).toBe('signedIn');

    useMockControl.setState({ maintenance: false });
    await fireEvent.press(screen.getByTestId('app-closed-retry'));
    await waitFor(() => expect(screen.queryByTestId('app-closed')).toBeNull(), T);
    expect(screen.getByTestId('home-screen')).toBeOnTheScreen();
  });

  it('an old version is sent to its own store', async () => {
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await open({ minimumVersion: '999.0.0' });
    await fireEvent.press(await screen.findByTestId('app-closed-update', {}, T));
    expect(openUrl).toHaveBeenCalledWith(
      expect.stringContaining(Platform.OS === 'ios' ? 'apps.apple.com' : 'play.google.com'),
    );
  });

  it('covers the lock instead of asking for a PIN behind it', async () => {
    await open({ maintenance: true });
    await screen.findByTestId('app-closed', {}, T);
    await act(async () => useLockStore.setState({ locked: true, mode: 'pin' }));
    expect(screen.queryByTestId('lock-screen')).toBeNull();
    useMockControl.setState({ maintenance: false });
    await askAgain();
    expect(await screen.findByTestId('lock-screen', {}, T)).toBeOnTheScreen();
  });

  it('a check that fails, or a word we don’t know, never closes the app', async () => {
    await open({ offline: true });
    await askAgain();
    expect(screen.queryByTestId('app-closed')).toBeNull();
    await act(async () =>
      useAppStatus.setState({
        status: { state: 'party' as 'ok', title: 'x', message: 'x', checkAgainSec: 60 },
      }),
    );
    expect(screen.queryByTestId('app-closed')).toBeNull();
    useMockControl.setState({ offline: false });
  });
});
