import {
  PRODUCT_MIN_PRICE_KOBO,
  type ImportOriginalPrice,
  type ImportSuggestedPrice,
} from '@nexa/api-contract';

/**
 * R2: reading a price as another platform (or a spreadsheet) wrote it. Server work only: the
 * app never parses or converts a price. Never converts silently: a foreign price stays foreign
 * (shown as written) and the seller sets the naira price; a suggestion is labelled and never
 * applied by itself (D7).
 */

export type ParsedPrice =
  | { kind: 'none' }
  | { kind: 'unreadable'; text: string }
  | { kind: 'price'; text: string; currency: string; amountMinor: number };

const SYMBOLS: [RegExp, string][] = [
  [/₦/, 'NGN'],
  [/\bNGN\b/i, 'NGN'],
  [/\bnaira\b/i, 'NGN'],
  [/US\$|\bUSD\b|\$/i, 'USD'],
  [/£|\bGBP\b/i, 'GBP'],
  [/€|\bEUR\b/i, 'EUR'],
  [/\bKES\b|\bKSh/i, 'KES'],
  [/\bGHS\b|GH₵|₵/i, 'GHS'],
  [/\bZAR\b/i, 'ZAR'],
  [/\bCAD\b/i, 'CAD'],
];

/** Free-text currency (a currency column): an ISO code or a symbol. */
export function currencyFrom(text: string | undefined | null): string | null {
  const t = (text ?? '').trim();
  if (!t) return null;
  for (const [re, code] of SYMBOLS) if (re.test(t)) return code;
  if (/^N$/i.test(t)) return 'NGN';
  if (/^[A-Z]{3}$/i.test(t)) return t.toUpperCase();
  return null;
}

/**
 * `"₦5,000"`, `"5000"`, `"N5,000"`, `"NGN 5 000"`, `"$12.99"`, `"12,99 €"`, `"5k"`, `"Free"`.
 * `europeanHint` (a `;`-separated file): a lone comma is the decimal mark.
 */
export function parsePrice(
  raw: string | undefined | null,
  options: { currency?: string | null; europeanHint?: boolean } = {},
): ParsedPrice {
  const text = (raw ?? '').trim();
  if (!text) return { kind: 'none' };
  if (/^(free|0)$/i.test(text)) {
    return { kind: 'price', text, currency: options.currency ?? 'NGN', amountMinor: 0 };
  }
  let currency: string | null = null;
  for (const [re, code] of SYMBOLS) {
    if (re.test(text)) {
      currency = code;
      break;
    }
  }
  let rest = text;
  // "N5,000" / "n 5000": N right before the number means naira.
  if (!currency && /^N\s?\d/i.test(rest)) {
    currency = 'NGN';
    rest = rest.replace(/^N/i, '');
  }
  const iso = /\b([A-Z]{3})\b/.exec(rest);
  if (!currency && iso) currency = iso[1]!;
  currency ??= options.currency ?? 'NGN';

  rest = rest
    .replace(/US\$|GH₵|KSh|[₦$£€₵]/gi, '')
    .replace(/\b[A-Z]{3}\b/gi, '')
    .replace(/naira/gi, '')
    .replace(/[\s\u00a0']/g, '');
  let multiplier = 1;
  if (/^\d+(\.\d+)?k$/i.test(rest)) {
    multiplier = 1000;
    rest = rest.slice(0, -1);
  }
  if (!/^\d[\d.,]*$/.test(rest)) return { kind: 'unreadable', text };

  let intPart: string;
  let fracPart = '';
  const lastComma = rest.lastIndexOf(',');
  const lastDot = rest.lastIndexOf('.');
  const splitAt = (i: number, thousands: string) => {
    intPart = rest.slice(0, i).split(thousands).join('');
    fracPart = rest.slice(i + 1);
  };
  if (lastComma >= 0 && lastDot >= 0) {
    // Both: whichever comes last is the decimal mark.
    if (lastDot > lastComma) splitAt(lastDot, ',');
    else splitAt(lastComma, '.');
  } else if (lastComma >= 0) {
    const groups = /^\d{1,3}(,\d{3})+$/.test(rest);
    if (groups) {
      intPart = rest.replace(/,/g, '');
    } else if (rest.split(',').length === 2) {
      splitAt(lastComma, '');
    } else {
      return { kind: 'unreadable', text };
    }
  } else if (lastDot >= 0) {
    const groups =
      /^\d{1,3}(\.\d{3}){2,}$/.test(rest) ||
      (options.europeanHint && /^\d{1,3}\.\d{3}$/.test(rest));
    if (groups) intPart = rest.replace(/\./g, '');
    else if (rest.split('.').length === 2) splitAt(lastDot, '');
    else return { kind: 'unreadable', text };
  } else {
    intPart = rest;
  }
  intPart = intPart!;
  if (!/^\d+$/.test(intPart) || !/^\d{0,2}$/.test(fracPart)) return { kind: 'unreadable', text };
  const amountMinor = (Number(intPart) * 100 + Number(fracPart.padEnd(2, '0'))) * multiplier;
  if (!Number.isSafeInteger(amountMinor)) return { kind: 'unreadable', text };
  return { kind: 'price', text, currency, amountMinor };
}

/**
 * Fixed MOCK rates (naira per unit). Not real exchange rates; the real server will use its
 * provider's rate. Only for a labelled suggestion.
 */
const MOCK_NAIRA_PER_UNIT: Record<string, number> = { USD: 1600, GBP: 2000, EUR: 1750 };

export const SUGGESTION_LABEL = 'Suggested from a recent rate. Check it.';

export function suggestNaira(original: ImportOriginalPrice | null): ImportSuggestedPrice | null {
  if (!original || original.amountMinor === null) return null;
  const rate = MOCK_NAIRA_PER_UNIT[original.currency];
  if (!rate) return null;
  // minor units × naira per unit = kobo; rounded to the nearest ₦100.
  const exact = original.amountMinor * rate;
  if (exact < PRODUCT_MIN_PRICE_KOBO) return null;
  const kobo = Math.round(exact / 10_000) * 10_000;
  return { price: { amountKobo: kobo, currency: 'NGN' }, label: SUGGESTION_LABEL };
}

/** "₦5,000" for the preview (the server's text; the app shows it as is). */
export function nairaText(kobo: number) {
  const naira = Math.floor(kobo / 100);
  const k = kobo % 100;
  return `₦${naira.toLocaleString('en-US')}${k ? `.${String(k).padStart(2, '0')}` : ''}`;
}
