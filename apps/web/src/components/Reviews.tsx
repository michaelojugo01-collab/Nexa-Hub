import type { Review, ReviewPage } from '@nexa/api-contract';

const date = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** A rating as stars. Decoration: the label carries the words. */
export function StarText({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5`} className="text-sm text-text">
      {'★'.repeat(rating)}
      <span className="text-text-subtle">{'☆'.repeat(5 - rating)}</span>
    </span>
  );
}

/**
 * R11: the server's rating summary and the latest reviews (read only: writing and reporting
 * happen in the app). Numbers, words and bar widths are the server's.
 */
export function Reviews({
  page,
  showProduct = false,
}: {
  page: ReviewPage;
  showProduct?: boolean;
}) {
  const { summary, data } = page;
  return (
    <section className="px-5 pt-8" aria-labelledby="reviews-heading" data-testid="reviews">
      <h2 id="reviews-heading" className="pb-3 font-display text-heading uppercase text-text">
        Reviews
      </h2>
      <p className="text-sm text-text-muted" data-testid="reviews-headline">
        {summary.headline}
      </p>
      {summary.minimumReached ? (
        <ul className="flex flex-col gap-1 pt-3" data-testid="reviews-bars">
          {summary.distribution.map((row) => (
            <li key={row.stars} className="flex items-center gap-2 text-xs text-text-muted">
              <span className="w-6">{row.stars}★</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${row.share}%` }}
                />
              </span>
              <span className="w-10 text-right">{row.count.toLocaleString('en-NG')}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {data.length ? (
        <ul className="pt-2">
          {data.map((r) => (
            <ReviewItem key={r.id} review={r} showProduct={showProduct} />
          ))}
        </ul>
      ) : (
        <p className="pt-2 text-sm text-text-muted">Only people who buy can review.</p>
      )}
    </section>
  );
}

function ReviewItem({ review, showProduct }: { review: Review; showProduct: boolean }) {
  return (
    <li className="flex flex-col gap-1 border-b border-border py-4" data-testid="review">
      <span className="flex items-center justify-between gap-2">
        <StarText rating={review.rating} />
        <time dateTime={review.createdAt} className="text-xs text-text-muted">
          {date.format(new Date(review.createdAt))}
        </time>
      </span>
      <span className="text-sm text-text">
        <strong>{review.reviewerName}</strong> · Verified purchase
      </span>
      {showProduct || review.variantLabel ? (
        <span className="text-xs text-text-muted">
          {[showProduct ? review.product.title : null, review.variantLabel]
            .filter(Boolean)
            .join(' · ')}
        </span>
      ) : null}
      {review.text ? <p className="text-base text-text">{review.text}</p> : null}
      {review.reply ? (
        <div className="mt-1 rounded-md bg-surface-muted p-3 text-sm text-text">
          <span className="block font-display text-overline uppercase text-text-muted">
            Reply from {review.reply.storeName}
          </span>
          {review.reply.text}
        </div>
      ) : null}
    </li>
  );
}
