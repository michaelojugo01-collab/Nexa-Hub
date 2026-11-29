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
  show: (message: string, variant?: ToastVariant, onPress?: () => void) => void;
  hide: () => void;
};

let nextId = 1;

export const useToastStore = create<ToastState>((set) => ({
  current: null,
  show: (message, variant = 'info', onPress) =>
    set({ current: { id: nextId++, message, variant, onPress } }),
  hide: () => set({ current: null }),
}));

/** Call from anywhere (including outside React): toast.show('Saved', 'success'). */
export const toast = {
  show: (message: string, variant?: ToastVariant, onPress?: () => void) =>
    useToastStore.getState().show(message, variant, onPress),
  hide: () => useToastStore.getState().hide(),
};
