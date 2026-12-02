import type { AnalyticsRangeKey, AnalyticsRangeQuery } from '@nexa/api-contract';
import { create } from 'zustand';

/**
 * The range and compare switch, shared by every analytics screen (F11). Africa/Lagos dates;
 * the server resolves the range and the previous period.
 */
export const RANGE_OPTIONS: { key: Exclude<AnalyticsRangeKey, 'custom'>; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
  { key: '12m', label: '12 months' },
  { key: 'all', label: 'All time' },
];

type RangeState = {
  key: AnalyticsRangeKey;
  from: string | null;
  to: string | null;
  compare: boolean;
  setRange: (key: Exclude<AnalyticsRangeKey, 'custom'>) => void;
  setCustom: (from: string, to: string) => void;
  setCompare: (compare: boolean) => void;
};

export const useAnalyticsRange = create<RangeState>((set) => ({
  key: '30d',
  from: null,
  to: null,
  compare: true,
  setRange: (key) => set({ key, from: null, to: null }),
  setCustom: (from, to) => set({ key: 'custom', from, to }),
  setCompare: (compare) => set({ compare }),
}));

/** The query every analytics read sends (all time has no previous period). */
export function toRangeQuery(
  s: Pick<RangeState, 'key' | 'from' | 'to' | 'compare'>,
): AnalyticsRangeQuery {
  return s.key === 'custom'
    ? { range: 'custom', from: s.from ?? undefined, to: s.to ?? undefined, compare: s.compare }
    : { range: s.key, compare: s.key === 'all' ? false : s.compare };
}

/** The current range query (stable object while the store doesn't change). */
export function useRangeQuery(): AnalyticsRangeQuery {
  const key = useAnalyticsRange((s) => s.key);
  const from = useAnalyticsRange((s) => s.from);
  const to = useAnalyticsRange((s) => s.to);
  const compare = useAnalyticsRange((s) => s.compare);
  return key === 'custom'
    ? { range: 'custom', from: from ?? undefined, to: to ?? undefined, compare }
    : { range: key, compare: key === 'all' ? false : compare };
}
