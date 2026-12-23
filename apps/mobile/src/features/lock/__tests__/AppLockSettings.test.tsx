import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as LocalAuthentication from 'expo-local-authentication';

import { secureStorage } from '@/lib/auth/secure-storage';
import { useLockStore } from '@/stores/lock-store';
import { renderWithProviders } from '@/test/render';

import { AppLockSettingsScreen } from '../AppLockSettingsScreen';
import { getBiometricSupport } from '../biometrics';

/** Audit T-03: turning the lock on, changing it and turning it off. */
jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('expo-local-authentication', () => ({
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 },
  hasHardwareAsync: jest.fn(async () => true),
  isEnrolledAsync: jest.fn(async () => true),
  supportedAuthenticationTypesAsync: jest.fn(async () => [1]),
  authenticateAsync: jest.fn(async () => ({ success: true })),
}));
const phone = jest.mocked(LocalAuthentication);

const type = async (pin: string) => {
  await act(async () => void fireEvent.changeText(screen.getByTestId('app-lock-pin-input'), pin));
};

beforeEach(async () => {
  phone.hasHardwareAsync.mockResolvedValue(true);
  phone.isEnrolledAsync.mockResolvedValue(true);
  phone.authenticateAsync.mockReset().mockResolvedValue({ success: true });
  await useLockStore.getState().setMode('off');
});

it('a PIN is typed twice; two different ones start again and save nothing', async () => {
  await renderWithProviders(<AppLockSettingsScreen />);
  await fireEvent.press(screen.getByTestId('app-lock-pin-option'));
  await type('1234');
  await type('9999');
  expect(screen.getByText(/didn’t match/)).toBeOnTheScreen();
  expect((await secureStorage.getLock()).mode).toBe('off');
  await type('1234');
  await type('1234');
  await waitFor(() => expect(useLockStore.getState().mode).toBe('pin'));
  expect(await secureStorage.checkPin('1234')).toBe(true);
});

it('turning it off asks for the current PIN first', async () => {
  await useLockStore.getState().setMode('pin', '4321');
  await renderWithProviders(<AppLockSettingsScreen />);
  await fireEvent.press(screen.getByTestId('app-lock-off'));
  await type('0000');
  expect(await screen.findByText(/That PIN isn’t right/)).toBeOnTheScreen();
  expect(useLockStore.getState().mode).toBe('pin');
  await type('4321');
  await waitFor(() => expect(useLockStore.getState().mode).toBe('off'));
});

it('a refused fingerprint changes nothing', async () => {
  phone.authenticateAsync.mockResolvedValue({ success: false, error: 'user_cancel' });
  await renderWithProviders(<AppLockSettingsScreen />);
  await screen.findByText('Fingerprint');
  await fireEvent.press(screen.getByTestId('app-lock-biometric'));
  await waitFor(() => expect(phone.authenticateAsync).toHaveBeenCalled());
  expect(useLockStore.getState().mode).toBe('off');
});

it('says why face or fingerprint isn’t offered', async () => {
  phone.isEnrolledAsync.mockResolvedValue(false);
  expect(await getBiometricSupport()).toEqual({ available: false, reason: 'not-enrolled' });
  phone.hasHardwareAsync.mockRejectedValue(new Error('no module'));
  expect(await getBiometricSupport()).toEqual({ available: false, reason: 'no-hardware' });
  await renderWithProviders(<AppLockSettingsScreen />);
  expect(await screen.findByText(/no face or fingerprint sensor/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('app-lock-biometric'));
  expect(phone.authenticateAsync).not.toHaveBeenCalled();
});
