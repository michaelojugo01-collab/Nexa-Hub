import { create } from 'zustand';

type LaunchState = {
  /** "What will you sell first?": the type and category that preset the first product. */
  typeCode: string | null;
  categorySlug: string | null;
  choose: (typeCode: string, categorySlug: string) => void;
  clear: () => void;
};

/**
 * The seller fast path ("Launch your store in 5 minutes"). Memory only: the answer is also
 * saved on the server (PATCH /v1/me/onboarding answers), and drafts are saved by F4 autosave.
 */
export const useLaunch = create<LaunchState>((set) => ({
  typeCode: null,
  categorySlug: null,
  choose: (typeCode, categorySlug) => set({ typeCode, categorySlug }),
  clear: () => set({ typeCode: null, categorySlug: null }),
}));
