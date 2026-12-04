import { useSyncExternalStore } from 'react';

/**
 * The admin session token. Mock and development only: kept in memory and in this tab's
 * sessionStorage (gone when the tab closes), never in localStorage or a cookie we can read.
 * Production uses an httpOnly cookie and this stays empty.
 */
const KEY = 'nexa-admin-session';

export type EndReason = 'signed_out' | 'expired' | 'idle';

type State = { token: string | null; ended: EndReason | null };

let state: State = { token: read(), ended: null };
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function set(next: State) {
  state = next;
  try {
    if (next.token) sessionStorage.setItem(KEY, next.token);
    else sessionStorage.removeItem(KEY);
  } catch {
    // storage blocked: memory only
  }
  for (const l of listeners) l();
}

export const session = {
  get token() {
    return state.token;
  },
  get ended() {
    return state.ended;
  },
  start(token: string) {
    set({ token, ended: null });
  },
  end(reason: EndReason) {
    if (!state.token && state.ended === reason) return;
    set({ token: null, ended: reason });
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Tests only. */
  reset() {
    set({ token: null, ended: null });
  },
};

export function useSession() {
  return useSyncExternalStore(session.subscribe, () => state);
}
