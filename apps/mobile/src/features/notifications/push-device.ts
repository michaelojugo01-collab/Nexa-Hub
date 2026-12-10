import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from '@/lib/api/client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { onBeforeSignOut } from '@/lib/auth/sign-out';
import { logger } from '@/lib/logger';

/**
 * This phone's push registration (POST /v1/devices). Only after the user allowed
 * notifications; again whenever the token changes; removed on sign-out so the next person on
 * the phone doesn't get the last person's alerts. The token is never logged.
 */

/**
 * Expo Go on Android has no remote push since SDK 53: expo-notifications throws as soon as the
 * push token is used, which crashed the app right after sign-in. There we skip push
 * registration only; local notifications, the inbox and taps still work. Development and store
 * builds are not affected.
 */
export const pushUnavailable = () => Platform.OS === 'android' && isRunningInExpoGo();

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

async function send(token: string) {
  const previous = await secureStorage.getPushDeviceId();
  const device = await api.registerDevice({
    expoPushToken: token,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    appVersion: Constants.expoConfig?.version ?? 'unknown',
  });
  await secureStorage.setPushDeviceId(device.id);
  // A new token for this phone replaces the old registration.
  if (previous && previous !== device.id) await api.removeDevice(previous).catch(() => undefined);
  return device;
}

/** Registers if notifications are allowed. Returns the device id, or null. */
export async function registerPushDevice(): Promise<string | null> {
  if (!Device.isDevice) return null; // simulators/emulators get no push token
  if (pushUnavailable()) return null;
  const { granted } = await Notifications.getPermissionsAsync();
  if (!granted) return null;
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
    return (await send(data)).id;
  } catch {
    logger.warn('[push] could not register this device');
    return null;
  }
}

/** Keeps the registration current when the OS rotates the token. */
export function watchPushToken() {
  if (pushUnavailable()) return () => undefined;
  const sub = Notifications.addPushTokenListener(() => {
    void registerPushDevice();
  });
  return () => sub.remove();
}

/** DELETE /v1/devices/{id} for this phone, while still signed in. */
export async function removePushDevice() {
  const id = await secureStorage.getPushDeviceId();
  if (!id) return;
  await api.removeDevice(id).catch(() => logger.warn('[push] could not remove this device'));
  await secureStorage.setPushDeviceId(null);
}

onBeforeSignOut(removePushDevice);
