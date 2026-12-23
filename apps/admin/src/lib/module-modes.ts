import {
  API_MODULES,
  DEV_USER_HEADER,
  switchedFetch,
  type ApiMode,
  type ApiModes,
  type ApiModule,
  type FetchLike,
} from '@nexa/api-contract';
import { useSyncExternalStore } from 'react';

import { config } from './config';

/**
 * Mock or real, per part of the API (development only). Kept for this tab, like the session.
 * Admin sign-in lives in one place at a time: with `accounts` on the real API everything is real,
 * because the mock can't know a real admin's session.
 */
const KEY = 'nexa-admin-api-modes';

function read(): ApiModes {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as ApiModes;
  } catch {
    return {};
  }
}

// Nothing to read in a build: the line, and with it the whole file, drops out.
let modes: ApiModes = import.meta.env.DEV ? read() : {};
const listeners = /* @__PURE__ */ new Set<() => void>();

export const moduleModes = {
  get: () => modes,
  set(module: ApiModule, mode: ApiMode) {
    const all = module === 'accounts' && mode === 'real';
    this.replace(
      all
        ? (Object.fromEntries(API_MODULES.map((m) => [m.key, 'real'])) as ApiModes)
        : { ...modes, [module]: mode },
    );
  },
  replace(next: ApiModes) {
    modes = next;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage blocked: memory only
    }
    for (const l of listeners) l();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export const useModuleModes = () => useSyncExternalStore(moduleModes.subscribe, moduleModes.get);

/** What the badge says while some parts are real, e.g. "MOCK + 2 REAL". */
export function useRealCount() {
  return Object.values(useModuleModes()).filter((m) => m === 'real').length;
}

/** Sends the parts switched to "real" to the real API, and the rest to the shared mock server. */
export const withRealModules = (mock: FetchLike): FetchLike =>
  switchedFetch({
    modes: moduleModes.get,
    mock,
    real: (url, init) => fetch(url, init),
    realUrl: () => config.localApiUrl,
    forReal: (init) => {
      if (modes.accounts === 'real') return init;
      // The mock's token means nothing there, so it is never sent.
      const headers = { ...(init.headers as Record<string, string>) };
      if (headers.Authorization) headers[DEV_USER_HEADER] = 'admin';
      delete headers.Authorization;
      return { ...init, headers };
    },
  });
