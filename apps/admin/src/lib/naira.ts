/**
 * The amount as typed (naira, up to 2 decimals) → whole kobo, by moving the decimal point in
 * the text. Not arithmetic on money: the server checks and posts the amount.
 */
export function nairaTextToKobo(text: string): number | null {
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(text.replace(/[,\s₦]/g, ''));
  if (!m) return null;
  return Number(`${m[1]}${(m[2] ?? '').padEnd(2, '0')}`);
}

/** The same the other way, to fill a form with an amount the server sent. */
export function koboToNairaText(kobo: number): string {
  const digits = String(kobo).padStart(3, '0');
  const decimals = digits.slice(-2);
  return digits.slice(0, -2) + (decimals === '00' ? '' : `.${decimals}`);
}
