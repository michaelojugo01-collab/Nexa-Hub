import type { AnalyticsBucket, AnalyticsRange, AnalyticsRangeKey } from '@nexa/api-contract';

/**
 * Ranges and buckets for the analytics mock (F11). Everything is in Africa/Lagos (UTC+1 all
 * year, no daylight saving). A range is [start, end) in ms; `to` dates are inclusive.
 */
export const DAY = 86_400_000;
export const HOUR = 3_600_000;
const OFFSET = HOUR;
export const MAX_RANGE_DAYS = 731;
export const MAX_POINTS = 100;

export const lagosDayStart = (ms: number) => Math.floor((ms + OFFSET) / DAY) * DAY - OFFSET;
export const lagosDate = (ms: number) => new Date(ms + OFFSET).toISOString().slice(0, 10);
/** 0 = Monday … 6 = Sunday. */
export const lagosWeekday = (ms: number) => (new Date(ms + OFFSET).getUTCDay() + 6) % 7;
export const lagosHour = (ms: number) => new Date(ms + OFFSET).getUTCHours();
const parseDate = (d: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(`${d}T00:00:00Z`) - OFFSET : NaN;

export type Window = { start: number; end: number };
export type ResolvedRange = {
  range: AnalyticsRange;
  window: Window;
  previous: { range: AnalyticsRange; window: Window } | null;
  compareLabel: string;
};

const LABELS: Record<Exclude<AnalyticsRangeKey, 'custom'>, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  '12m': 'Last 12 months',
  all: 'All time',
};

const DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90, '12m': 365 };

function rangeOf(key: AnalyticsRangeKey, window: Window, label: string): AnalyticsRange {
  return {
    key,
    from: lagosDate(window.start),
    to: lagosDate(window.end - 1),
    label,
    timezone: 'Africa/Lagos',
  };
}

export type RangeError = { code: 'VALIDATION_ERROR' | 'RANGE_TOO_LARGE'; message: string };

/**
 * Works out a range for `now`. `firstActivity` bounds "all time". Previous period: the same
 * length just before (today → yesterday up to the same time).
 */
export function resolveRange(
  query: Map<string, string>,
  now: number,
  firstActivity: number,
): ResolvedRange | RangeError {
  const key = (query.get('range') ?? '') as AnalyticsRangeKey;
  const today = lagosDayStart(now);
  let window: Window;
  let label: string;
  let previous: Window | null;
  let compareLabel: string;
  switch (key) {
    case 'today':
      window = { start: today, end: now + 1 };
      previous = { start: today - DAY, end: now + 1 - DAY };
      label = LABELS.today;
      compareLabel = 'vs yesterday at this time';
      break;
    case 'yesterday':
      window = { start: today - DAY, end: today };
      previous = { start: today - 2 * DAY, end: today - DAY };
      label = LABELS.yesterday;
      compareLabel = 'vs the day before';
      break;
    case '7d':
    case '30d':
    case '90d':
    case '12m': {
      const n = DAYS[key]!;
      window = { start: today - (n - 1) * DAY, end: now + 1 };
      previous = { start: window.start - n * DAY, end: window.start };
      label = LABELS[key];
      compareLabel = `vs previous ${key === '12m' ? '12 months' : `${n} days`}`;
      break;
    }
    case 'all':
      window = { start: lagosDayStart(Math.min(firstActivity, now)), end: now + 1 };
      previous = null;
      label = LABELS.all;
      compareLabel = '';
      break;
    case 'custom': {
      const from = parseDate(query.get('from') ?? '');
      const to = parseDate(query.get('to') ?? '');
      if (Number.isNaN(from) || Number.isNaN(to)) {
        return { code: 'VALIDATION_ERROR', message: 'Choose a start and an end date.' };
      }
      if (from > to) {
        return {
          code: 'VALIDATION_ERROR',
          message: 'The start date must be on or before the end date.',
        };
      }
      if (to > today) {
        return { code: 'VALIDATION_ERROR', message: 'The end date can’t be in the future.' };
      }
      const days = (to - from) / DAY + 1;
      if (days > MAX_RANGE_DAYS) {
        return {
          code: 'RANGE_TOO_LARGE',
          message: 'Choose a range of up to 2 years, or a weekly or monthly view.',
        };
      }
      window = { start: from, end: Math.min(to + DAY, now + 1) };
      previous = { start: from - days * DAY, end: from };
      label = `${lagosDate(from)} – ${lagosDate(to)}`;
      compareLabel = `vs the ${days} days before`;
      break;
    }
    default:
      return { code: 'VALIDATION_ERROR', message: 'Choose a range.' };
  }
  const compare = query.get('compare') !== 'false' && previous !== null;
  return {
    range: rangeOf(key, window, label),
    window,
    previous:
      compare && previous
        ? {
            range: rangeOf('custom', previous, compareLabel.replace(/^vs /, 'The ')),
            window: previous,
          }
        : null,
    compareLabel,
  };
}

/** The bucket the server picks: ≤ 2 days → hour, ≤ 90 → day, ≤ 12 months → week, else month. */
export function autoBucket(window: Window): AnalyticsBucket {
  const days = (window.end - window.start) / DAY;
  if (days <= 2) return 'hour';
  if (days <= 92) return 'day';
  if (days <= 371) return 'week';
  return 'month';
}

/** Bucket windows covering `window` (aligned to Lagos midnight / Monday / 1st of the month). */
export function buckets(window: Window, bucket: AnalyticsBucket): Window[] {
  const out: Window[] = [];
  let start =
    bucket === 'hour'
      ? Math.floor((window.start + OFFSET) / HOUR) * HOUR - OFFSET
      : lagosDayStart(window.start);
  if (bucket === 'week') start -= lagosWeekday(start) * DAY;
  if (bucket === 'month') {
    const d = new Date(start + OFFSET);
    start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - OFFSET;
  }
  while (start < window.end && out.length <= MAX_POINTS * 8) {
    let end: number;
    if (bucket === 'hour') end = start + HOUR;
    else if (bucket === 'day') end = start + DAY;
    else if (bucket === 'week') end = start + 7 * DAY;
    else {
      const d = new Date(start + OFFSET);
      end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - OFFSET;
    }
    out.push({ start: Math.max(start, window.start), end: Math.min(end, window.end) });
    start = end;
  }
  return out;
}

const fmt = (ms: number, opts: Intl.DateTimeFormatOptions) =>
  new Date(ms).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', ...opts });

export function bucketLabel(start: number, bucket: AnalyticsBucket) {
  switch (bucket) {
    case 'hour': {
      const h = lagosHour(start);
      return h === 0 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 pm' : `${h - 12} pm`;
    }
    case 'day':
      return fmt(start, { weekday: 'short', day: 'numeric', month: 'short' });
    case 'week':
      return `w/c ${fmt(lagosDayStart(start) - lagosWeekday(start) * DAY, { day: 'numeric', month: 'short' })}`;
    case 'month':
      return fmt(start, { month: 'short', year: 'numeric' });
  }
}
