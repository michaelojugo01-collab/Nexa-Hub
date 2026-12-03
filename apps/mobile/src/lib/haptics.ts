import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { jsonFile } from '@/lib/json-file';

/**
 * Vibration feedback, through this helper only, with a user setting to turn it off
 * (Profile → Vibration). Only for moments that matter:
 * - tap: primary button press
 * - selection: tab, segment, toggle or chip change
 * - success: payment success, publish, first sale
 * - error: failed validation
 * Never on scroll or on every tap.
 */
const file = jsonFile<{ haptics?: boolean }>('display-prefs.json');

type HapticsPreferenceState = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
};

export const useHapticsPreference = create<HapticsPreferenceState>((set) => ({
  enabled: file.read()?.haptics !== false,
  setEnabled: (enabled) => {
    file.write({ ...file.read(), haptics: enabled });
    set({ enabled });
  },
}));

function run(effect: () => Promise<void>) {
  if (Platform.OS === 'web' || !useHapticsPreference.getState().enabled) return;
  // Best effort: some phones have no vibration motor, or it is off in system settings.
  effect().catch(() => undefined);
}

export const haptics = {
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  selection: () => run(() => Haptics.selectionAsync()),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
