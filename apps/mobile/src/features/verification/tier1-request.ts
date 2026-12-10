import { ApiError, type Tier1Request, type Verification } from '@nexa/api-contract';

import { api } from '@/lib/api/client';

/**
 * The one place a BVN or NIN leaves the screen: straight into the request body, nowhere else.
 * Deliberately not a TanStack mutation (its cache keeps the variables), not logged, not tracked
 * and not persisted. The caller clears its field as soon as this is called.
 */
export async function sendTier1Request(
  body: Tier1Request,
): Promise<{ ok: true; verification: Verification } | { ok: false; error: ApiError }> {
  try {
    return { ok: true, verification: await api.startTier1Verification(body) };
  } catch (e) {
    const error =
      e instanceof ApiError
        ? e
        : new ApiError(0, { code: 'UNKNOWN', message: 'Something went wrong. Please try again.' });
    return { ok: false, error };
  }
}

/** "12/05/1994" → "1994-05-12"; null when it isn't a real date. Formatting only. */
export function dobToIso(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const d = new Date(`${yyyy}-${mm}-${dd}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(dd)) return null;
  return `${yyyy}-${mm}-${dd}`;
}

/** Types the slashes for the user: "12051994" → "12/05/1994". */
export function formatDobInput(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}
