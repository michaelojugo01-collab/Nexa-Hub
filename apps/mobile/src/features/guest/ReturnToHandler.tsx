import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useReturnTo } from '@/features/stores/return-to';
import { useAuthStore } from '@/stores/auth-store';

import { useGuestStore } from './guest-store';

/**
 * When someone who signed up or signed in from a guest moment is fully in (after onboarding
 * for a new account), take them back to where they were, with the action (`?buy=1`), once.
 */
export function ReturnToHandler() {
  const ready = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);
  const was = useRef(ready);

  // Already signed in when the app opened: a link opened its page by itself (B-11).
  useEffect(() => {
    if (was.current) useReturnTo.getState().set(null);
  }, []);

  useEffect(() => {
    const becameReady = ready && !was.current;
    was.current = ready;
    if (!ready) return;
    useGuestStore.getState().setBrowsing(false);
    if (!becameReady) return;
    const path = useReturnTo.getState().path;
    if (!path) return;
    useReturnTo.getState().set(null);
    // After the route guards have moved on (the router isn't ready in this render).
    const timer = setTimeout(() => router.push(path as never), 0);
    return () => clearTimeout(timer);
  }, [ready]);

  return null;
}
