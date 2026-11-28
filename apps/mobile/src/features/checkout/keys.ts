/**
 * Idempotency keys. Not secrets: they only stop a retry or a double tap from creating a second
 * order or payment. One key per buy attempt (and expected price), one per Pay tap.
 */
export function newIdempotencyKey(prefix: string) {
  const rand = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `${prefix}-${Date.now().toString(36)}-${rand()}${rand()}`;
}
