import type { BundleSummary } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import Link from 'next/link';

import { bundlePath } from '@/lib/seo';

import { BundleCover } from './BundleCover';

/** One bundle in a list (R1). Worth and savings are the server's words. */
export function BundleRow({ bundle }: { bundle: BundleSummary }) {
  return (
    <Link
      href={bundlePath(bundle)}
      prefetch={false}
      className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3"
      data-testid={`bundle-row-${bundle.slug}`}>
      <BundleCover cover={bundle.cover} sizes="64px" className="w-16 flex-none rounded-md" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="line-clamp-2 font-display text-label uppercase text-text">
          {bundle.title}
        </span>
        <span className="text-sm text-text-muted">
          {bundle.itemCount} items · {bundle.worthLabel}
        </span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className="font-display text-subheading text-text">
          {formatKobo(bundle.price.amountKobo)}
        </span>
        {bundle.savingsLabel ? (
          <span className="rounded-full bg-success-bg px-2 py-0.5 font-display text-overline uppercase text-success">
            {bundle.savingsLabel}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
