import { Redirect } from 'expo-router';
import type { ComponentType } from 'react';

import { useAnyFlag, type FlagKey } from '@/lib/flags';

/**
 * A route that exists only while its release flag is on (R1–R13). Off: the route sends the
 * person Home, so a stale link or notification leaves no trace of the module. With several
 * flags, any of them opens it (a page two modules share).
 */
export function flagRoute<P extends object>(flags: FlagKey | FlagKey[], Screen: ComponentType<P>) {
  const list = Array.isArray(flags) ? flags : [flags];
  function FlaggedRoute(props: P) {
    const on = useAnyFlag(list);
    if (!on) return <Redirect href="/" />;
    return <Screen {...props} />;
  }
  FlaggedRoute.displayName = `FlagRoute(${list.join('|')})`;
  return FlaggedRoute;
}
