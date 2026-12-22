import type { Store } from '@nexa/api-contract';

/**
 * The store's badges. R11 (`sellerBadges`): the server's list, at most two, each with its
 * meaning as a title. While that flag is off the server sends no list: the Verified mark.
 */
export function StoreBadges({ store }: { store: Pick<Store, 'verified' | 'badges'> }) {
  const badges =
    store.badges ??
    (store.verified ? [{ code: 'verified', label: 'Verified', explainer: undefined }] : []);
  return badges.map((b) => (
    <span
      key={b.code}
      title={b.explainer}
      className="rounded-full bg-accent-muted px-2 py-0.5 font-display text-overline uppercase text-text"
      data-testid={`store-badge-${b.code}`}>
      {b.label}
    </span>
  ));
}
