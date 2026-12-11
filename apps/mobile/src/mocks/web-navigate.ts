import { router } from 'expo-router';
import { Platform } from 'react-native';

import { config } from '@/lib/config';
import { useFlagOverrides, type FlagKey } from '@/lib/flags';

/**
 * Mock mode on the web only: lets the screenshot script open a screen without reloading the
 * page (a reload would forget the in-memory mock data and the session). Never in a real build.
 */
export function exposeWebNavigation() {
  if (Platform.OS !== 'web' || !config.useMocks) return;
  const g = globalThis as {
    __nexaNavigate?: (path: string) => void;
    __nexaSetFlag?: (key: FlagKey, value: boolean) => void;
  };
  g.__nexaNavigate = (path) => router.push(path as never);
  // Same as the Dev settings switches (which exist only in development builds).
  g.__nexaSetFlag = (key, value) => useFlagOverrides.getState().setOverride(key, value);
}
