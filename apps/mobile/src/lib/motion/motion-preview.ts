import { create } from 'zustand';

/**
 * Dev-only preview switch for the Components screen: show components as if the phone's
 * Reduce Motion were on or off. 'system' (the default) follows the phone. Not saved.
 */
export type MotionPreview = 'system' | 'reduce' | 'full';

export const useMotionPreview = create<{
  preview: MotionPreview;
  setPreview: (preview: MotionPreview) => void;
}>((set) => ({
  preview: 'system',
  setPreview: (preview) => set({ preview }),
}));
