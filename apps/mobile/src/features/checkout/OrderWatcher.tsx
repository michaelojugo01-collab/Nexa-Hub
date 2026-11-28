import { useEffect } from 'react';
import { AppState } from 'react-native';

import { onSignOut } from '@/lib/auth/sign-out';

import { checkOpenOrders, resetOpenOrders, useOpenOrders } from './open-orders';

const EVERY_MS = 30_000;

// Sign-out forgets the open orders on this phone (the server keeps them).
onSignOut(() => resetOpenOrders());

/**
 * Mounted once while signed in: checks open orders on start, when the app returns to the
 * foreground, and every 30 s while any are open and the app is in front.
 */
export function OrderWatcher() {
  const hasOpen = useOpenOrders((s) => s.ids.length > 0);

  useEffect(() => {
    void checkOpenOrders();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkOpenOrders();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!hasOpen) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void checkOpenOrders();
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [hasOpen]);

  return null;
}
