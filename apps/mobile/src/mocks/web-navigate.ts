import { router } from 'expo-router';
import { Platform } from 'react-native';

import { mockProducts } from '@/lib/api/client';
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
    __nexaSetCover?: (productId: string, uri: string) => void;
  };
  g.__nexaNavigate = (path) => router.push(path as never);
  // Same as the Dev settings switches (which exist only in development builds).
  g.__nexaSetFlag = (key, value) => useFlagOverrides.getState().setOverride(key, value);
  // The cover upload needs a phone's file system, which the browser doesn't have.
  g.__nexaSetCover = (productId, uri) =>
    void mockProducts?.record(productId).then((p) => {
      if (p) p.coverUrl = uri;
    });
}
