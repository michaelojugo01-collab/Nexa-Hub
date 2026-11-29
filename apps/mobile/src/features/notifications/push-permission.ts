import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';
import { create } from 'zustand';

import { secureStorage } from '@/lib/auth/secure-storage';
import { track } from '@/lib/analytics';

import { registerPushDevice } from './push-device';

/**
 * Asking for push permission IN CONTEXT (spec: never on first launch; Android 13+ denial risk):
 * our own short card after the first purchase or the first sale, and the OS prompt only after
 * the person says yes. Proposed rule (docs/decisions.md): after "Not now", don't ask again for
 * 30 days, and at most twice in all; after an OS denial, never prompt again: Preferences shows a
 * "Turn on notifications" row that opens system settings.
 */
export const SOFT_ASK_COOLDOWN_DAYS = 30;
export const SOFT_ASK_MAX = 2;

export type AskMoment = 'first_purchase' | 'first_sale';
type History = { count: number; lastAt: number | null };

type PermissionState = {
  /** The card to show now, or null. */
  moment: AskMoment | null;
  /** The OS answer we know of. */
  status: 'unknown' | 'undetermined' | 'granted' | 'denied';
  refresh: () => Promise<void>;
};

export const usePushPermission = create<PermissionState>((set) => ({
  moment: null,
  status: 'unknown',
  refresh: async () => {
    const p = await Notifications.getPermissionsAsync();
    set({
      status: p.granted
        ? 'granted'
        : p.status === 'denied' || !p.canAskAgain
          ? 'denied'
          : 'undetermined',
    });
  },
}));

async function history(): Promise<History> {
  try {
    const raw = await secureStorage.getPushAsk();
    return raw ? (JSON.parse(raw) as History) : { count: 0, lastAt: null };
  } catch {
    return { count: 0, lastAt: null };
  }
}

/**
 * Called at the two moments (F6 success screen, F7 first-sale card). Shows our card only if
 * the OS could still ask and the rule above allows it.
 */
export async function maybeAskForPush(moment: AskMoment) {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) {
    usePushPermission.setState({ status: 'granted' });
    void registerPushDevice();
    return;
  }
  if (p.status === 'denied' || !p.canAskAgain) {
    usePushPermission.setState({ status: 'denied' });
    return;
  }
  const h = await history();
  if (h.count >= SOFT_ASK_MAX) return;
  if (h.lastAt && Date.now() - h.lastAt < SOFT_ASK_COOLDOWN_DAYS * 86_400_000) return;
  if (usePushPermission.getState().moment) return;
  await secureStorage.setPushAsk(JSON.stringify({ count: h.count + 1, lastAt: Date.now() }));
  usePushPermission.setState({ moment, status: 'undetermined' });
  track('push_soft_ask_shown', { moment });
}

/** The answer to our card. Only "yes" shows the OS prompt. */
export async function answerSoftAsk(yes: boolean) {
  const moment = usePushPermission.getState().moment;
  usePushPermission.setState({ moment: null });
  track('push_soft_ask_answered', { moment: moment ?? 'unknown', yes });
  if (!yes) return;
  const p = await Notifications.requestPermissionsAsync();
  usePushPermission.setState({ status: p.granted ? 'granted' : 'denied' });
  if (p.granted) await registerPushDevice();
}

/** Preferences → "Turn on notifications": the OS settings for this app. */
export function openSystemSettings() {
  void Linking.openSettings();
}
