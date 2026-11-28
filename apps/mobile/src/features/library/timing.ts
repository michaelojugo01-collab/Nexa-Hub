import { create } from 'zustand';

import { logger } from '@/lib/logger';

/**
 * Dev-only timer for the spec's "purchase to content open in under 3 seconds": from the tap
 * (Simulate purchase, or opening an item) to the first page or video frame on screen.
 * Logged as `[timing] …` and listed in Dev settings.
 */

export type Timing = { label: string; ms: number; at: string };

type TimingState = {
  startedAt: number | null;
  startLabel: string | null;
  results: Timing[];
};

export const useTimingStore = create<TimingState>(() => ({
  startedAt: null,
  startLabel: null,
  results: [],
}));

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Call on the tap. A later tap restarts the clock. */
export function startTiming(label: string) {
  if (!__DEV__) return;
  useTimingStore.setState({ startedAt: now(), startLabel: label });
}

/** Call when the first page or frame is visible. Only the first call after a tap counts. */
export function stopTiming(what: string) {
  if (!__DEV__) return;
  const { startedAt, startLabel, results } = useTimingStore.getState();
  if (startedAt === null) return;
  const ms = Math.round(now() - startedAt);
  const label = `${startLabel} → ${what}`;
  logger.info(`[timing] ${label}: ${ms} ms`);
  useTimingStore.setState({
    startedAt: null,
    startLabel: null,
    results: [{ label, ms, at: new Date().toISOString() }, ...results].slice(0, 20),
  });
}
