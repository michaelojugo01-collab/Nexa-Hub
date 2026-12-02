import type { MetricDef, MetricUnit } from '@nexa/api-contract';
import { formatKobo, koboToNairaInput, speakKobo } from '@nexa/ui';

import { copy as earningsCopy } from '@/features/earnings/copy';

/**
 * Formatting for analytics (F11). Formatting only: every value, change and percentage comes
 * from the server already worked out. Money is masked when "Hide amounts" is on (F7).
 */
export const HIDDEN = earningsCopy.earnings.hidden;

const count = (n: number) => n.toLocaleString('en-NG');

function duration(sec: number) {
  if (sec < 60) return `${sec} s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

export function formatValue(value: number, unit: MetricUnit, hidden = false): string {
  switch (unit) {
    case 'kobo':
      return hidden ? HIDDEN : formatKobo(value);
    case 'percent':
      return `${value.toLocaleString('en-NG')}%`;
    case 'seconds':
      return duration(value);
    default:
      return count(value);
  }
}

/** What a screen reader says for a value. */
export function speakValue(value: number, unit: MetricUnit, hidden = false): string {
  if (unit === 'kobo') return hidden ? 'Amount hidden' : speakKobo(value);
  if (unit === 'percent') return `${value} percent`;
  return formatValue(value, unit);
}

/** Short axis labels ("₦12K", "1.2K"): Intl's compact notation, no rounding of our own. */
export function formatAxis(value: number, unit: MetricUnit, hidden = false): string {
  const compact = new Intl.NumberFormat('en-NG', { notation: 'compact', maximumFractionDigits: 1 });
  if (unit === 'kobo') return hidden ? '' : `₦${compact.format(Number(koboToNairaInput(value)))}`;
  if (unit === 'percent') return `${compact.format(value)}%`;
  return compact.format(value);
}

/** "Estimated" label for behaviour metrics; money and records have none. */
export const isEstimated = (def: Pick<MetricDef, 'kind'>) => def.kind === 'estimated';

export const KIND_LABEL: Record<MetricDef['kind'], string> = {
  money: 'Money · matches Earnings',
  record: 'Counted',
  estimated: 'Estimated',
};
