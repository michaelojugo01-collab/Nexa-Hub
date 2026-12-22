import type { ProductSummary } from '@nexa/api-contract';
import Image from 'next/image';
import Link from 'next/link';

import { productPath } from '@/lib/seo';

import { Availability } from './Availability';
import { Price } from './Price';

export function ProductCard({
  product,
  priority = false,
}: {
  product: ProductSummary;
  priority?: boolean;
}) {
  return (
    <Link
      href={productPath(product)}
      prefetch={false}
      className="block overflow-hidden rounded-lg border border-border bg-surface"
      data-testid={`product-card-${product.slug}`}>
      <div className="relative aspect-square w-full bg-surface-muted">
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt=""
            fill
            sizes="(max-width: 640px) 50vw, 300px"
            priority={priority}
            className="object-cover"
          />
        ) : null}
        {product.featured ? (
          <span className="absolute left-2 top-2 rounded-full bg-surface px-2 py-0.5 font-display text-overline uppercase text-text">
            Featured
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-1 p-3">
        <span className="font-display text-overline uppercase text-text-muted">
          {product.typeName}
        </span>
        <span className="line-clamp-2 font-display text-label uppercase text-text">
          {product.title}
        </span>
        {product.rating && product.rating.average !== null ? (
          <span
            className="text-xs text-text-muted"
            aria-label={`Rated ${product.rating.average} out of 5 from ${product.rating.count} reviews`}
            data-testid="card-rating">
            ★ {product.rating.label}
          </span>
        ) : null}
        <Price
          price={product.price}
          compareAt={product.compareAtPrice}
          label={product.pricing?.mode === 'pwyw' ? product.pricing.label : null}
          from={!!product.priceFrom}
        />
        {product.availability && product.availability.state !== 'in_stock' ? (
          <Availability availability={product.availability} />
        ) : null}
      </div>
    </Link>
  );
}
