import type { Money } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';

/** Shows what the server sent; no price maths on the web either. */
export function Price({
  price,
  compareAt,
  large = false,
  label = null,
  from = false,
}: {
  price: Money;
  compareAt?: Money | null;
  large?: boolean;
  /** R1: the server's words instead of a price, e.g. "Pay what you want · from ₦500". */
  label?: string | null;
  /** R4: the server says variants differ in price; `price` is the lowest. */
  from?: boolean;
}) {
  if (label) {
    return (
      <span
        className={
          large
            ? 'font-display text-heading uppercase text-text'
            : 'font-display text-label uppercase text-text'
        }
        data-testid="price-label">
        {label}
      </span>
    );
  }
  return (
    <span className="flex items-baseline gap-2">
      {from ? (
        <span className="font-display text-overline uppercase text-text-muted">From</span>
      ) : null}
      <span
        className={
          large ? 'font-display text-title text-text' : 'font-display text-subheading text-text'
        }>
        {formatKobo(price.amountKobo)}
      </span>
      {compareAt ? (
        <s className="text-sm text-text-subtle">{formatKobo(compareAt.amountKobo)}</s>
      ) : null}
    </span>
  );
}
