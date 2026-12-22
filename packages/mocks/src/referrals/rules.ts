import { PLATFORM_FEE_PERCENT } from '../orders/fees';
import { reservedUsernames } from '../fixtures/users';

/**
 * R8 referral and ambassador rules (PROPOSED, "default, not final": docs/decisions.md). Mock
 * server code only: the app never works out a commission, a bonus or a rank (a source scan
 * checks). Every number here is the owner's approved default and can change.
 */

/** Decision 1: the referrer gets 25% of the percentage part of Nexa's fee (never the ₦10). */
export const REFERRAL_COMMISSION_PERCENT = 25;

/** Whole kobo, rounded down (the platform keeps any fraction). */
export function referralCommissionKobo(priceKobo: number): number {
  if (priceKobo <= 0) return 0;
  const percentPart = Math.round((priceKobo * PLATFORM_FEE_PERCENT) / 100);
  return Math.floor((percentPart * REFERRAL_COMMISSION_PERCENT) / 100);
}

/** Decision 7: a code can be added within 7 days of joining; one referrer, never changed. */
export const REFERRAL_ATTACH_WINDOW_DAYS = 7;

/** Decision 8: custom codes. */
export const REFERRAL_CODE = /^[A-Z0-9]{4,20}$/;
export const CODE_CHANGE_DAYS = 30;
export const OLD_CODE_DAYS = 90;
export const RESERVED_CODES = [
  ...reservedUsernames,
  'nexa',
  'nexahub',
  'refer',
  'referral',
  'referrals',
  'ambassador',
  'promo',
  'free',
  'test',
  'null',
].map((w) => w.toUpperCase());

/** Decision 14: the first 100 referrals programme-wide are reviewed by a person. */
export const REVIEW_FIRST_N = 100;
/** Decision 14: 5 or more sign-ups from one code within 24 hours go to review. */
export const BURST_SIGNUPS = 5;
export const BURST_HOURS = 24;

/** Decision 4: ambassador pay (₦15,000 base with 10+ verified sign-ups; ₦500 per verified). */
export const AMBASSADOR_BASE_KOBO = 1_500_000;
export const AMBASSADOR_MIN_VERIFIED = 10;
export const AMBASSADOR_BONUS_KOBO = 50_000;

/** Decision 15: a second admin approves above these. */
export const AMBASSADOR_SECOND_APPROVAL_ONE_KOBO = 10_000_000;
export const AMBASSADOR_SECOND_APPROVAL_MONTH_KOBO = 100_000_000;

/** Decision 13: the "Top referrer" badge = top 10 of the last finished month. */
export const TOP_REFERRER_COUNT = 10;

/** One ambassador month's pay, from the counts. */
export function ambassadorPay(verified: number) {
  const base = verified >= AMBASSADOR_MIN_VERIFIED ? AMBASSADOR_BASE_KOBO : 0;
  const bonus = verified * AMBASSADOR_BONUS_KOBO;
  return { base, bonus, total: base + bonus };
}

// ── Lagos months (UTC+1 all year) ──────────────────────────────────────────

const HOUR = 3_600_000;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "2026-12" for a time. */
export const monthKey = (ms: number) => new Date(ms + HOUR).toISOString().slice(0, 7);
export const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

export function monthStart(key: string) {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return Date.UTC(y, m - 1, 1) - HOUR;
}

export function monthEnd(key: string) {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return Date.UTC(y, m, 1) - HOUR;
}

export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${y}`;
}

/** The month `n` months before `key` (n may be negative). */
export function shiftMonth(key: string, n: number) {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 - n, 1));
  return d.toISOString().slice(0, 7);
}

export const naira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

/** Why R8 pay waits (decision 16). The same words in Refer and earn, Earnings and the hub. */
export const R8_IDENTITY_NOTE =
  'Verify your identity to receive referral pay. You need to be 18 or older.';
export const R8_AGE_NOTE =
  'Referral pay can be received from age 18. We’ll keep your referral earnings until then.';
