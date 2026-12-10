import { create } from 'zustand';

/**
 * "Look around first": a signed-out person browsing Home, Discover, search, stores and
 * products. Memory only: every cold start while signed out shows Welcome again.
 */
type GuestState = {
  browsing: boolean;
  setBrowsing: (browsing: boolean) => void;
};

export const useGuestStore = create<GuestState>((set) => ({
  browsing: false,
  setBrowsing: (browsing) => set({ browsing }),
}));
