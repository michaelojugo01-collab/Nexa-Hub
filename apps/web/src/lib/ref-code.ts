/** Referral codes from `?ref=CODE`: 4–20 letters and numbers (R8, as the server and the app). */
const REF = /^[A-Za-z0-9]{4,20}$/;

export function parseRefCode(search: string): string | null {
  const value = new URLSearchParams(search).get('ref')?.trim();
  return value && REF.test(value) ? value.toUpperCase() : null;
}

/** Adds ?ref=CODE to a site path (keeps the code when people move between pages). */
export function withRef(path: string, ref: string | null) {
  if (!ref) return path;
  return `${path}${path.includes('?') ? '&' : '?'}ref=${encodeURIComponent(ref)}`;
}
