import type { AppStatus } from '@nexa/api-contract';
import { create } from 'zustand';

/** The server's last word on whether this version may be used now (`AppStatusGate` keeps it). */
type AppStatusState = { status: AppStatus | null; set: (status: AppStatus) => void };

export const useAppStatus = create<AppStatusState>((set) => ({
  status: null,
  set: (status) => set({ status }),
}));

/** Only the two states we know close the app: no answer, or a new word, never does. */
export const isClosed = (s: { status: AppStatus | null }) =>
  s.status?.state === 'maintenance' || s.status?.state === 'update_required';
