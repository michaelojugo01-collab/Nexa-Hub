import type { NotificationCategory } from '@nexa/api-contract';
import { AndroidImportance, setNotificationChannelAsync } from 'expo-notifications';
import { Platform } from 'react-native';

import { copy } from './copy';

/** Android notification channels, one per category (the server sends the category). */
export const ANDROID_CHANNELS: Record<NotificationCategory, AndroidImportance> = {
  sales: AndroidImportance.HIGH,
  orders: AndroidImportance.HIGH,
  payouts: AndroidImportance.HIGH,
  disputes: AndroidImportance.HIGH,
  security: AndroidImportance.MAX,
  updates: AndroidImportance.DEFAULT,
  messages: AndroidImportance.HIGH,
};

/**
 * Creates the channels (Android only; iOS has none). Must run before asking for permission:
 * Android 13+ only shows the prompt once a channel exists.
 */
export async function setUpChannels() {
  if (Platform.OS !== 'android') return;
  await Promise.all(
    (Object.keys(ANDROID_CHANNELS) as NotificationCategory[]).map((id) =>
      setNotificationChannelAsync(id, {
        name: copy.categories[id].title,
        description: copy.categories[id].body,
        importance: ANDROID_CHANNELS[id],
      }),
    ),
  );
}
