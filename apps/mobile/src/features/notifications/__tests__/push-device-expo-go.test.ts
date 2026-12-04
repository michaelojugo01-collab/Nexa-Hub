import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { registerPushDevice, watchPushToken } from '../push-device';

jest.mock('expo', () => ({ ...jest.requireActual('expo'), isRunningInExpoGo: () => true }));
jest.mock('expo-device', () => ({ isDevice: true }));

/**
 * Expo Go on Android throws as soon as the push token is used (no remote push since SDK 53).
 * That crashed the app right after sign-in, so push registration is skipped there.
 */
describe('push registration in Expo Go', () => {
  it('skips the push token on Android and never throws', async () => {
    const listen = jest.spyOn(Notifications, 'addPushTokenListener');
    const token = jest.spyOn(Notifications, 'getExpoPushTokenAsync');
    if (Platform.OS === 'android') {
      expect(() => watchPushToken()()).not.toThrow();
      await expect(registerPushDevice()).resolves.toBeNull();
      expect(listen).not.toHaveBeenCalled();
      expect(token).not.toHaveBeenCalled();
    } else {
      // iOS Expo Go keeps push (it only warns), so the listener is still added.
      const stop = watchPushToken();
      expect(listen).toHaveBeenCalled();
      stop();
    }
  });
});
