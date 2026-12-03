import { create } from 'zustand';

export type ToastVariant = 'info' | 'success' | 'error';

export type ToastMessage = {
  id: number;
  message: string;
  variant: ToastVariant;
  /** Tapping the toast does this (e.g. open a notification's screen) instead of dismissing. */
  onPress?: () => void;
};

type ToastState = {
  current: ToastMessage | null;
  /** Waiting their turn, oldest first (at most MAX_QUEUED) */
  queue: ToastMessage[];
  show: (message: string, variant?: ToastVariant, onPress?: () => void) => void;
  /** Dismisses the current toast; the next queued one (if any) comes in */
  hide: () => void;
};

const MAX_QUEUED = 3;
let nextId = 1;

export const useToastStore = create<ToastState>((set) => ({
  current: null,
  queue: [],
  show: (message, variant = 'info', onPress) =>
    set((s) => {
      const toast = { id: nextId++, message, variant, onPress };
      if (!s.current) return { current: toast };
      // Same text already showing or waiting: don't repeat it.
      if (s.current.message === message || s.queue.some((t) => t.message === message)) return s;
      return { queue: [...s.queue, toast].slice(-MAX_QUEUED) };
    }),
  hide: () => set((s) => ({ current: s.queue[0] ?? null, queue: s.queue.slice(1) })),
}));

/** Call from anywhere (including outside React): toast.show('Saved', 'success'). */
export const toast = {
  show: (message: string, variant?: ToastVariant, onPress?: () => void) =>
    useToastStore.getState().show(message, variant, onPress),
  hide: () => useToastStore.getState().hide(),
};
