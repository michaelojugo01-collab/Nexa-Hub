import type { ComponentType } from 'react';

import { useAnyFlag, type FlagKey } from '@/lib/flags';

import { NotAvailableScreen } from './NotAvailableScreen';

/**
 * A route that exists only while its release flag is on (R1–R13). Off: a page that
 * says it isn't available without naming the module, and no request is sent. With several
 * flags, any of them opens it (a page two modules share).
 */
export function flagRoute<P extends object>(flags: FlagKey | FlagKey[], Screen: ComponentType<P>) {
  const list = Array.isArray(flags) ? flags : [flags];
  function FlaggedRoute(props: P) {
    const on = useAnyFlag(list);
    if (!on) return <NotAvailableScreen />;
    return <Screen {...props} />;
  }
  FlaggedRoute.displayName = `FlagRoute(${list.join('|')})`;
  return FlaggedRoute;
}
