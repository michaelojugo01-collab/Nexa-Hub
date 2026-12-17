import { create } from 'zustand';

/**
 * Onboarding Phase 5: the last onboarding events on this phone, kept in memory only, so Dev
 * settings can show their times while someone times the targets on a real phone. Never sent
 * anywhere and never used to decide anything.
 */
export const FUNNEL_EVENTS: ReadonlySet<string> = new Set([
  'onboarding_step_viewed',
  'account_verified',
  'onboarding_finished',
  'product_published',
  'explainer_opened',
  'tip_shown',
  'tip_dismissed',
  'report_problem_started',
  'report_problem_sent',
]);

export const FUNNEL_LOG_MAX = 60;

export type FunnelEntry = { id: number; event: string; props: Record<string, unknown>; at: number };

type FunnelLogState = { entries: FunnelEntry[]; clear: () => void };

export const useFunnelLog = create<FunnelLogState>((set) => ({
  entries: [],
  clear: () => set({ entries: [] }),
}));

let seq = 0;

export function noteFunnelEvent(event: string, props: Record<string, unknown>, at = Date.now()) {
  if (!FUNNEL_EVENTS.has(event)) return;
  useFunnelLog.setState((s) => ({
    entries: [...s.entries, { id: ++seq, event, props, at }].slice(-FUNNEL_LOG_MAX),
  }));
}
