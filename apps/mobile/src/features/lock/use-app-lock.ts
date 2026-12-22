import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuthStore } from '@/stores/auth-store';
import { useLockStore } from '@/stores/lock-store';

/**
 * Re-locks after the app was away too long. `restoreSession` reads the lock settings before any
 * screen shows; signing out clears them.
 */
export function useAppLock() {
  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    if (status === 'signedOut') useLockStore.getState().reset();
  }, [status]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const lock = useLockStore.getState();
      if (state === 'active') lock.onForeground();
      else lock.onBackground();
    });
    return () => sub.remove();
  }, []);
}
