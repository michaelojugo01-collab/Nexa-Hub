import { PRODUCT_MIN_PRICE_KOBO, R1_MAX_AMOUNT_KOBO } from '@nexa/api-contract';

/**
 * R3 membership rules (docs/decisions.md 2026-12-19). Server-side only: the app never works
 * any of these out. Every value marked "default, not final" waits for the owner's decision.
 */

export const DAY_MS = 86_400_000;

/** R3-5: days of grace after a renewal fails or falls due. Default, not final (spec: 3–7). */
export const GRACE_DAYS = 5;
/** R3-5: card retries, in days after the renewal date. Default, not final. */
export const CARD_RETRY_DAYS = [1, 3] as const;
/** R3-5: renewal reminder, days before the renewal date. Default, not final. */
export const REMINDER_DAYS_BEFORE = 3;
/** R3-5: bank transfer and USSD reminder in grace, days after the renewal date. */
export const TRANSFER_GRACE_REMINDER_DAY = 3;
/** R3-5: "grace ending" notice, days after the renewal date. */
export const GRACE_ENDING_DAY = 4;
/** R3-9: live tiers per creator. Default, not final. */
export const MAX_LIVE_TIERS = 3;
/** R3-11: the lowest monthly price (the same minimum as products, ₦100). */
export const TIER_MIN_PRICE_KOBO = PRODUCT_MIN_PRICE_KOBO;
/** The highest monthly price (the same cap as one payment, ₦500,000). */
export const TIER_MAX_PRICE_KOBO = R1_MAX_AMOUNT_KOBO;
/** A "bank was slow" saved-card charge settles after this long in the mock. */
export const SLOW_CHARGE_MS = 3_600_000;
/** Lapsed memberships stay in the fan's alerts (Re-join) for this long. */
export const LAPSED_ALERT_DAYS = 14;

/** One calendar month later (UTC), clamped to the month's last day (31 Jan → 28/29 Feb). */
export function addMonths(ms: number, months: number) {
  const d = new Date(ms);
  const day = d.getUTCDate();
  const target = new Date(
    Date.UTC(
      d.getUTCFullYear(),
      d.getUTCMonth() + months,
      1,
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      d.getUTCMilliseconds(),
    ),
  );
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.getTime();
}

/**
 * R3-4: what an upgrade costs now. The price difference for the part of the paid period that
 * is left, rounded to the kobo; never below zero. Server rule only (default, not final).
 */
export function upgradeChargeKobo(input: {
  currentPriceKobo: number;
  newPriceKobo: number;
  periodStart: number;
  periodEnd: number;
  now: number;
}) {
  const diff = input.newPriceKobo - input.currentPriceKobo;
  const length = input.periodEnd - input.periodStart;
  if (diff <= 0 || length <= 0) return 0;
  const left = Math.min(1, Math.max(0, (input.periodEnd - input.now) / length));
  return Math.round(diff * left);
}

const DAY_MONTH = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Africa/Lagos',
});

/** "20 Dec" in Lagos time: the server's words for dates in notices and notifications. */
export const shortDay = (ms: number) => DAY_MONTH.format(ms);

export const naira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
