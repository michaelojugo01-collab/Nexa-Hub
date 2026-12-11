import { create } from 'zustand';

import { useReturnTo } from '@/features/stores/return-to';

import type { SignUpReason } from './copy';

type PromptState = {
  reason: SignUpReason | null;
  close: () => void;
};

export const useSignUpPrompt = create<PromptState>((set) => ({
  reason: null,
  close: () => set({ reason: null }),
}));

/**
 * A guest tapped something that needs an account (Buy, Follow, Sell, Library…): remember where
 * to come back to (with the action, e.g. `?buy=1`) and open the sign-up sheet.
 */
export function promptSignUp(reason: SignUpReason, returnTo: string | null) {
  useReturnTo.getState().set(returnTo);
  useSignUpPrompt.setState({ reason });
}
