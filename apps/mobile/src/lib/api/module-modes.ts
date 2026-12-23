import {
  API_MODULES,
  DEV_USER_HEADER,
  realModules,
  switchedFetch,
  type ApiMode,
  type ApiModes,
  type ApiModule,
  type FetchLike,
} from '@nexa/api-contract';
import { create } from 'zustand';

import { config } from '@/lib/config';
import { useAuthStore } from '@/stores/auth-store';

/** Where "real" is. Production is never offered here: only a production build uses it. */
export type ApiServer = 'local' | 'staging';

type State = {
  server: ApiServer;
  modes: ApiModes;
  setServer: (server: ApiServer) => void;
  setMode: (module: ApiModule, mode: ApiMode) => void;
  setAll: (mode: ApiMode) => void;
};

/**
 * Dev settings → Mock or real. Used in mock mode only: without mocks every request goes to the real API
 * and nothing here is read. Forgotten when the app closes; EXPO_PUBLIC_REAL_MODULES sets the start.
 */
export const useModuleModes = create<State>((set) => ({
  server: 'local',
  modes: config.useMocks ? realModules(config.realModules) : {},
  setServer: (server) => set({ server }),
  setMode: (module, mode) => set((s) => ({ modes: { ...s.modes, [module]: mode } })),
  setAll: (mode) =>
    set({ modes: Object.fromEntries(API_MODULES.map((m) => [m.key, mode])) as ApiModes }),
}));

export const serverUrl = (server: ApiServer) =>
  (server === 'local' ? config.localApiUrl : config.apiUrl).replace(/\/+$/, '');

const isReal = (module: ApiModule) => useModuleModes.getState().modes[module] === 'real';

/** The sample person the mock answers for while the account itself is on the real API. */
const STAND_IN = 'usr_adaeze';

/** The client's headers are a plain object, and the mock reads their names as written. */
function withHeaders(init: RequestInit, change: (h: Record<string, string>) => void): RequestInit {
  const headers = { ...(init.headers as Record<string, string>) };
  change(headers);
  return { ...init, headers };
}

/** Mock mode: sends the parts switched to "real" to the real API, and the rest to the mock. */
export function withRealModules(mock: FetchLike): FetchLike {
  return switchedFetch({
    modes: () => useModuleModes.getState().modes,
    mock,
    real: (url, init) => fetch(url, init),
    realUrl: () => serverUrl(useModuleModes.getState().server),
    // The mock's own tokens name the person, so one can be made for it.
    forMock: (init) =>
      isReal('accounts')
        ? withHeaders(init, (h) => {
            const until = Date.now() + 60_000;
            if (h.Authorization) h.Authorization = `Bearer at.${STAND_IN}.${until}.bridge`;
          })
        : init,
    // A mock token means nothing to the real API, so it is never sent. On this machine it gets a name.
    forReal: (init) =>
      isReal('accounts')
        ? init
        : withHeaders(init, (h) => {
            delete h.Authorization;
            const user = useAuthStore.getState().user;
            if (user && useModuleModes.getState().server === 'local') h[DEV_USER_HEADER] = user.id;
          }),
  });
}
