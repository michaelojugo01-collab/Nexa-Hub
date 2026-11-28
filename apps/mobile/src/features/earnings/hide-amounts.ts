import { create } from 'zustand';

import { secureStorage } from '@/lib/auth/secure-storage';

/** "Hide amounts" (eye icon), remembered on the phone, for sellers using the app in public. */
type HideState = {
  hidden: boolean;
  loaded: boolean;
  toggle: () => void;
  load: () => Promise<void>;
};

export const useHideAmounts = create<HideState>((set, get) => ({
  hidden: false,
  loaded: false,
  toggle: () => {
    const hidden = !get().hidden;
    set({ hidden });
    void secureStorage.setHideAmounts(hidden);
  },
  load: async () => {
    if (get().loaded) return;
    set({ hidden: await secureStorage.getHideAmounts(), loaded: true });
  },
}));
