/**
 * THE platform fee rule (spec F6): 5% of the price, rounded to the nearest kobo, plus ₦10.
 * Mock server code only: the real backend owns this rule, and the app never calculates fees,
 * prices or totals (a test checks the app's source).
 */
export const PLATFORM_FEE_PERCENT = 5;
export const PLATFORM_FEE_FIXED_KOBO = 1000;

export function platformFeeKobo(priceKobo: number): number {
  if (priceKobo <= 0) return 0;
  return Math.round((priceKobo * PLATFORM_FEE_PERCENT) / 100) + PLATFORM_FEE_FIXED_KOBO;
}
