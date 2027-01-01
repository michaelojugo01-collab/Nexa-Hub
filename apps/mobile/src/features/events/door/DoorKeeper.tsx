import { onlineManager } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { tidyDoors } from './door-store';

/**
 * Mounted once while signed in (R15): deletes guest lists whose time is up and sends scans that
 * are still on the phone, at start, when the network is back and when the app is opened again.
 */
export function DoorKeeper() {
  useEffect(() => {
    void tidyDoors();
    const online = onlineManager.subscribe((on) => void (on && tidyDoors()));
    const app = AppState.addEventListener('change', (s) => void (s === 'active' && tidyDoors()));
    return () => {
      online();
      app.remove();
    };
  }, []);
  return null;
}
