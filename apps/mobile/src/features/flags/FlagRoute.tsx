import { Redirect } from 'expo-router';
import type { ComponentType } from 'react';

import { useFeatureFlag, type FlagKey } from '@/lib/flags';

/**
 * A route that exists only while its release flag is on (R1–R13). Off: the route sends the
 * person Home, so a stale link or notification leaves no trace of the module.
 */
export function flagRoute<P extends object>(flag: FlagKey, Screen: ComponentType<P>) {
  function FlaggedRoute(props: P) {
    const on = useFeatureFlag(flag);
    if (!on) return <Redirect href="/" />;
    return <Screen {...props} />;
  }
  FlaggedRoute.displayName = `FlagRoute(${flag})`;
  return FlaggedRoute;
}
