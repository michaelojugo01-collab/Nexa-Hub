/**
 * R9 service orders: the timers and words (proposed; docs/decisions.md 2026-12-21, R9).
 * Every value here is the server's; the app only shows what comes back.
 */

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** Spec Part 5: a delivery approves itself 72 hours later if the buyer says nothing (R9-D1: each new delivery restarts it). */
export const AUTO_RELEASE_MS = 72 * HOUR;
/** The buyer is reminded this long before the automatic approval. */
export const AUTO_RELEASE_NOTICE_MS = 24 * HOUR;
/** R9-D4: the buyer may cancel for a full refund this long after a missed due date. */
export const LATE_CANCEL_AFTER_MS = 24 * HOUR;
/** R9-D5: the seller may decline within this long of payment. */
export const DECLINE_WINDOW_MS = 24 * HOUR;
/** R9-D6: a revision is due in 3 days, or the package's delivery time if shorter. */
export const REVISION_DAYS = 3;
/** R9-D9: no brief this long after payment and the seller may cancel (full refund). */
export const NO_BRIEF_CANCEL_MS = 7 * DAY;
/** The buyer is reminded to send the brief this long after payment. */
export const BRIEF_REMINDER_MS = 24 * HOUR;
/** R9-D2: signed links to order files last 10 minutes. */
export const FILE_LINK_TTL_MS = 10 * 60_000;

export const BUYER_PROTECTION =
  'Your money is held until you approve the work. If you don’t respond, it’s released 72 hours after delivery.';

const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Africa/Lagos',
});
const DATE = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Africa/Lagos',
});

function parts(f: Intl.DateTimeFormat, ms: number) {
  return Object.fromEntries(f.formatToParts(ms).map((p) => [p.type, p.value]));
}

/** "Tue 30 Dec, 2:00 pm" in Lagos time. */
export function whenLabel(ms: number) {
  const p = parts(DATE_TIME, ms);
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute} ${String(p.dayPeriod).toLowerCase()}`;
}

/** "Tue 30 Dec" in Lagos time. */
export function dayLabel(ms: number) {
  const p = parts(DATE, ms);
  return `${p.weekday} ${p.day} ${p.month}`;
}

export function naira(kobo: number) {
  return `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
}

const ALLOWED_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'video/mp4',
  'video/quicktime',
  'audio/mpeg',
  'audio/wav',
  'text/plain',
];

/** Files buyers and sellers can attach to an order (no programs or scripts). */
export function serviceFileTypeAllowed(contentType: string) {
  return ALLOWED_TYPES.includes(contentType);
}

export function isHttpsLink(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 500) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !!u.hostname && u.hostname.includes('.');
  } catch {
    return false;
  }
}
