import type { LeaderboardMonth } from '@nexa/api-contract';

import { lagosMonthStart } from '../earnings/server';

const HOUR = 3_600_000;

/** Lagos calendar months (WAT = UTC+1, no daylight saving) as `YYYY-MM`. */
export const monthKey = (ms: number) =>
  new Date(lagosMonthStart(ms) + HOUR).toISOString().slice(0, 7);

export function monthRange(key: string) {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return { start: Date.UTC(y, m - 1, 1) - HOUR, end: Date.UTC(y, m, 1) - HOUR };
}

export const monthView = (key: string, now: number): LeaderboardMonth => ({
  key,
  label: new Date(`${key}-15T12:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }),
  current: key === monthKey(now),
});

/** This month and the ones before it, newest first. */
export function recentMonths(now: number, count: number) {
  const keys = [monthKey(now)];
  while (keys.length < count) keys.push(monthKey(monthRange(keys.at(-1)!).start - 1));
  return keys;
}
