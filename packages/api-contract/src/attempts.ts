/**
 * Actions that move money or stock (owner's decision, audit M-02, 2026-12-22): the server requires
 * an `Idempotency-Key` on each. The client sends one by itself, so no screen has to remember it.
 * A test compares this list with the contract.
 *
 * A caller may pass its own key instead (one per buy or pay attempt). Calls that always do
 * (creating an order, imports, broadcasts…) aren't listed: see `idempotencyKey` in client.ts.
 */
export const KEYED_ACTIONS = [
  'POST /v1/orders/{id}/pay',
  'POST /v1/orders/{id}/refund-request',
  'POST /v1/orders/{id}/confirm-received',
  'POST /v1/orders/{id}/return',
  'POST /v1/orders/{id}/return/escalate',
  'POST /v1/orders/{id}/problem',
  'POST /v1/orders/{id}/approve',
  'POST /v1/orders/{id}/revision',
  'POST /v1/orders/{id}/cancel-late',
  'POST /v1/me/sales/physical/{id}/accept',
  'POST /v1/me/sales/physical/{id}/decline',
  'POST /v1/me/sales/physical/{id}/dispatch',
  'POST /v1/me/sales/physical/{id}/mark-delivered',
  'POST /v1/me/sales/physical/{id}/confirm-pickup',
  'POST /v1/me/sales/physical/{id}/return/{action}',
  'POST /v1/me/sales/services/{id}/decline',
  'POST /v1/me/sales/services/{id}/cancel-no-brief',
  'POST /v1/me/subscriptions/{id}/cancel',
  'POST /v1/me/subscriptions/{id}/resume',
  'POST /v1/me/subscriptions/{id}/update-card',
  'POST /v1/disputes/{id}/evidence',
  'POST /v1/disputes/{id}/respond',
  'POST /v1/disputes/{id}/notes',
  'POST /v1/disputes/{id}/escalate',
  'POST /v1/disputes/{id}/cancel',
  'PUT /v1/payout-account',
  'POST /v1/me/rewards/{id}/claim',
  'POST /v1/me/submissions/{id}/dispute',
  'POST /v1/me/tickets/{id}/transfer',
  'POST /v1/me/tickets/{id}/refund',
  'POST /v1/me/events/{id}/cancel',
  'POST /v1/me/events/{id}/early-payout',
  'POST /admin/v1/events/{id}/{action}',
  'POST /admin/v1/early-payouts/{id}/{action}',
  'PUT /admin/v1/event-reserve',
  'POST /v1/ticketing/transfers/{id}/accept',
  'POST /v1/ticketing/transfers/{id}/cancel',
  'POST /admin/v1/referral-reviews/{id}/decision',
  'POST /admin/v1/subscriptions/{id}/cancel',
] as const;

const patterns = KEYED_ACTIONS.map((action) => {
  const [method, path] = action.split(' ') as [string, string];
  return { method, path: new RegExp(`^${path.replace(/\{\w+\}/g, '[^/]+')}$`) };
});

/** Whether this call needs an Idempotency-Key from the client. `path` has no query. */
export function needsAttemptKey(method: string, path: string) {
  return patterns.some((p) => p.method === method && p.path.test(path));
}

/** A short fingerprint, so a body (which may hold an account number) is never kept in memory. */
function fingerprint(text: string) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

const newKey = () => {
  const rand = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `act-${Date.now().toString(36)}-${rand()}${rand()}`;
};

/**
 * One key per attempt. An attempt is the same action with the same answers; it ends when the
 * server answers. With no answer (offline, a timeout, a server fault) the key is kept, so trying
 * again can't do the thing twice.
 */
export function createAttemptKeys() {
  const open = new Map<string, { key: string; owner: string }>();
  const slotOf = (method: string, path: string, body: unknown) =>
    `${method} ${path} ${fingerprint(JSON.stringify(body ?? null))}`;
  /** /v1/me/subscriptions/{id}/cancel → /v1/me/subscriptions/{id} */
  const ownerOf = (path: string) => path.slice(0, path.lastIndexOf('/'));

  return {
    start(method: string, path: string, body: unknown) {
      const slot = slotOf(method, path, body);
      const existing = open.get(slot);
      if (existing) return existing.key;
      const key = newKey();
      open.set(slot, { key, owner: ownerOf(path) });
      return key;
    },
    /** The server refused: the next try is a new attempt. */
    refused(method: string, path: string, body: unknown) {
      open.delete(slotOf(method, path, body));
    },
    /**
     * Done. Other attempts on the same thing end too: after a cancel whose answer was lost and
     * then a resume that worked, cancelling again must not replay the first cancel.
     */
    done(path: string) {
      const owner = ownerOf(path);
      for (const [slot, attempt] of open) if (attempt.owner === owner) open.delete(slot);
    },
  };
}
