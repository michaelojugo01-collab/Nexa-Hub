import { create } from 'zustand';

import type { WhyNot } from './rules';

/**
 * Onboarding Phase 5 (Dev settings → Onboarding): what the guidance engine last thought on a
 * screen, so testers can see why a tip did or didn't show. Written by GuidanceHost in mock
 * mode only; it never decides anything.
 */
export type GuidanceCheck = {
  screen: string;
  at: number;
  blockedFlow: boolean;
  covered: boolean;
  /** The tips whose trigger the screen said is met, with the first rule holding each back. */
  tips: { id: string; kind: string; why: WhyNot | 'showing' | null }[];
};

type DebugState = { last: GuidanceCheck | null; set: (c: GuidanceCheck) => void };

const same = (a: GuidanceCheck | null, b: GuidanceCheck) =>
  !!a &&
  a.screen === b.screen &&
  a.blockedFlow === b.blockedFlow &&
  a.covered === b.covered &&
  JSON.stringify(a.tips) === JSON.stringify(b.tips);

export const useGuidanceDebug = create<DebugState>((set, get) => ({
  last: null,
  set: (c) => {
    if (!same(get().last, c)) set({ last: c });
  },
}));

/** Why a tip is held back, in words for the Dev panel. */
export const WHY_WORDS: Record<WhyNot | 'showing', string> = {
  showing: 'Showing now',
  dismissed: 'Dismissed (Got it)',
  audience: 'Not for this person',
  flag_off: 'Its flag is off',
  blocked: 'Blocked flow (sign-in, checkout, upload…)',
  covered: 'A sheet, toast or keyboard is up',
  settling: 'Screen still settling',
  visit_used: 'This visit already had a tip',
  session_full: 'Two tips this session already',
  cooldown: 'Waiting for the cooldown',
  no_target: 'Its element isn’t on screen',
};
