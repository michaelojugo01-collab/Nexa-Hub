/**
 * Words for calendar dates the server sends as `YYYY-MM-DD`. Only formatting: which days a
 * range covers is always the server's.
 */

function parseDay(day: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

const fmt = (d: Date, withYear: boolean) =>
  d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  });

/** "12 Oct – 10 Nov 2026"; "28 Dec 2025 – 3 Jan 2026" across years. Unknown input is shown as is. */
export function dayRangeWords(from: string, to: string): string {
  const a = parseDay(from);
  const b = parseDay(to);
  if (!a || !b) return `${from} – ${to}`;
  const sameYear = a.getFullYear() === b.getFullYear();
  return `${fmt(a, !sameYear)} – ${fmt(b, true)}`;
}
