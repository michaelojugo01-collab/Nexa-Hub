/**
 * Nexa addresses are lower case only, but people type "/AdaezePrints" from a poster (audit W-01).
 * The lower-case address to send them to, or null when nothing has to change. Files ("/a.PNG") and
 * encoded characters are left alone.
 */
export function lowerCasePath(pathname: string): string | null {
  if (!/[A-Z]/.test(pathname) || /[.%]/.test(pathname)) return null;
  return pathname.toLowerCase();
}
