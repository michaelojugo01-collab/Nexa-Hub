import type { ProductPricing } from '@nexa/api-contract';
import { R1_MAX_AMOUNT_KOBO } from '@nexa/api-contract';

import type { ProductRecord } from '../fixtures';

/**
 * R1 (A14, proposed): what a product costs, decided by the server only. With the
 * `payWhatYouWant` flag off, a pay-what-you-want product sells as a fixed-price product at its
 * suggested price, so nothing about the feature shows (built dark).
 */
export type EffectivePricing = {
  /** The price lists show and the fixed price charged; for pwyw, the minimum ("from"). */
  priceKobo: number;
  pwyw: { minimumKobo: number; suggestedKobo: number; maximumKobo: number } | null;
};

const naira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });

export function effectivePricing(record: ProductRecord, pwywOn: boolean): EffectivePricing {
  const base = record.price?.amountKobo ?? 0;
  if (record.pricingMode !== 'pwyw' || !record.minimumPriceKobo) {
    return { priceKobo: base, pwyw: null };
  }
  const suggested = record.suggestedPriceKobo ?? record.minimumPriceKobo;
  if (!pwywOn) return { priceKobo: suggested, pwyw: null };
  return {
    priceKobo: record.minimumPriceKobo,
    pwyw: {
      minimumKobo: record.minimumPriceKobo,
      suggestedKobo: suggested,
      maximumKobo: R1_MAX_AMOUNT_KOBO,
    },
  };
}

/** The server's quick picks: the minimum, the suggestion and twice the suggestion, capped. */
export function quickPicksKobo(minimum: number, suggested: number): number[] {
  return [...new Set([minimum, suggested, suggested * 2])]
    .filter((k) => k >= minimum && k <= R1_MAX_AMOUNT_KOBO)
    .sort((a, b) => a - b);
}

/** `pricing` on product responses (absent for fixed-price products). */
export function pricingView(p: EffectivePricing): ProductPricing | undefined {
  if (!p.pwyw) return undefined;
  return {
    mode: 'pwyw',
    minimum: money(p.pwyw.minimumKobo),
    suggested: money(p.pwyw.suggestedKobo),
    maximum: money(p.pwyw.maximumKobo),
    quickPicks: quickPicksKobo(p.pwyw.minimumKobo, p.pwyw.suggestedKobo).map(money),
    label: `Pay what you want · from ${naira(p.pwyw.minimumKobo)}`,
  };
}

/** The seller's own view: what they stored, whatever the flag. */
export function ownPricingView(record: ProductRecord, pwywOn: boolean): ProductPricing | undefined {
  if (!pwywOn) return undefined;
  if (record.pricingMode !== 'pwyw') {
    return {
      mode: 'fixed',
      minimum: null,
      suggested: null,
      maximum: null,
      quickPicks: [],
      label: '',
    };
  }
  return pricingView(effectivePricing(record, true));
}
