import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as LocalAuthentication from 'expo-local-authentication';

import { mockServer } from '@/lib/api/client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { useAuthStore } from '@/stores/auth-store';
import { useLockStore } from '@/stores/lock-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

/** Audit T-03: the lock itself, by PIN and by face or fingerprint. */
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-local-authentication', () => ({
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 },
  hasHardwareAsync: jest.fn(async () => true),
  isEnrolledAsync: jest.fn(async () => true),
  supportedAuthenticationTypesAsync: jest.fn(async () => [1]),
  authenticateAsync: jest.fn(async () => ({ success: true })),
}));
jest.setTimeout(60_000);

const T = { timeout: 10_000 };
const prompt = jest.mocked(LocalAuthentication.authenticateAsync);
const refuse = { success: false, error: 'user_cancel' } as const;

/** The app is closed and opened again with this lock on. */
async function reopen(mode: 'pin' | 'biometric') {
  await signInAs('+2348055550000');
  await useLockStore.getState().setMode(mode, mode === 'pin' ? '4321' : undefined);
  useLockStore.getState().reset();
  useAuthStore.setState({ status: 'restoring', user: null });
  await renderRouter('./src/app', { initialUrl: '/' });
  await screen.findByTestId('lock-screen', {}, T);
}
const type = async (pin: string) => {
  await act(async () => void fireEvent.changeText(screen.getByTestId('lock-pin'), pin));
};

beforeEach(async () => {
  await resetAppState();
  await mockServer!.reset();
  useLockStore.getState().reset();
  prompt.mockReset().mockResolvedValue({ success: true });
});
afterEach(async () => {
  await act(async () => {});
});

describe('the lock screen', () => {
  it('opens with the right PIN, and forgets earlier mistakes', async () => {
    await reopen('pin');
    await type('1111');
    expect(await screen.findByTestId('lock-message', {}, T)).toHaveTextContent(/4 attempts left/);
    await type('4321');
    await waitFor(() => expect(screen.queryByTestId('lock-screen')).toBeNull(), T);
    expect((await secureStorage.getLock()).failures).toBe(0);
  });

  it('five wrong PINs sign out; closing the app in between doesn’t start the count again', async () => {
    await reopen('pin');
    for (const pin of ['1111', '2222', '3333']) {
      await type(pin);
      await screen.findByTestId('lock-message', {}, T);
    }
    await act(async () => {
      useLockStore.getState().reset();
      await useLockStore.getState().load();
    });
    expect(useLockStore.getState()).toMatchObject({ locked: true, failures: 3 });
    await type('4444');
    await waitFor(() => expect(useLockStore.getState().failures).toBe(4), T);
    await type('5555');
    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedOut'), T);
    expect(useAuthStore.getState().lastSignOutReason).toBe('locked');
    expect(await secureStorage.getLock()).toEqual({ mode: 'off', failures: 0 });
  });

  it('a forgotten PIN: log out from the lock', async () => {
    await reopen('pin');
    await fireEvent.press(screen.getByTestId('lock-logout'));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedOut'), T);
    expect(screen.queryByTestId('lock-screen')).toBeNull();
  });

  it('asks for the face or fingerprint by itself; refused, it stays locked and can ask again', async () => {
    prompt.mockResolvedValue(refuse);
    await reopen('biometric');
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1), T);
    expect(screen.getByTestId('lock-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('lock-pin')).toBeNull();
    prompt.mockResolvedValue({ success: true });
    await fireEvent.press(screen.getByTestId('lock-biometric'));
    await waitFor(() => expect(screen.queryByTestId('lock-screen')).toBeNull(), T);
  });

  it('a sensor that breaks never opens the app', async () => {
    prompt.mockRejectedValue(new Error('sensor'));
    await reopen('biometric');
    await waitFor(() => expect(prompt).toHaveBeenCalled(), T);
    expect(useLockStore.getState().locked).toBe(true);
  });
});
