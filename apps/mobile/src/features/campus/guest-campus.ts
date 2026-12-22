import type { Campus } from '@nexa/api-contract';
import { create } from 'zustand';

/**
 * The campus a guest browses (no account to save it to). In memory only; the server keeps the
 * choice for signed-in people.
 */
export const useGuestCampus = create<{
  campus: Campus | null;
  setCampus: (campus: Campus | null) => void;
}>((set) => ({ campus: null, setCampus: (campus) => set({ campus }) }));
