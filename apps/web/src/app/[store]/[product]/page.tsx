import { isValidSlug } from '@nexa/api-contract';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';

import { AppActions } from '@/components/AppActions';
import { Availability } from '@/components/Availability';
import { Avatar } from '@/components/Avatar';
import { JsonLd } from '@/components/JsonLd';
import { PageShell } from '@/components/PageShell';
import { Price } from '@/components/Price';
import { RefCodeBox } from '@/components/RefCodeBox';
import { Reviews } from '@/components/Reviews';
import { getProductPage, getReviews } from '@/lib/data';
import {
  productJsonLd,
  productMetadata,
  productPath,
  productPriceTags,
  storePath,
} from '@/lib/seo';

const SERVICE_FORMATS = {
  in_person: 'In person',
  online: 'Online',
  either: 'In person or online',
} as const;

type Props = { params: Promise<{ store: string; product: string }> };

function productFacts(product: Awaited<ReturnType<typeof load>>) {
  if (product.kind === 'physical' || product.kind === 'service')
    return [product.typeName, product.category?.name].filter(Boolean);
  const mb = product.content.fileSizeBytes ? product.content.fileSizeBytes / (1024 * 1024) : null;
  const minutes = product.content.durationSeconds
    ? Math.round(product.content.durationSeconds / 60)
    : null;
  return [
    product.typeName,
    product.content.fileLabel,
    product.content.pageCount ? `${product.content.pageCount} pages` : null,
    minutes ? `${minutes} min` : null,
    mb ? `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB` : null,
  ].filter(Boolean);
}

/** Every product renders on its first visit, then is cached (ISR). */
export async function generateStaticParams() {
  return [];
}

async function load(params: Props['params']) {
  const { store, product } = await params;
  if (!isValidSlug(store) || !/^[a-z0-9-]{3,60}$/.test(product)) notFound();
  const result = await getProductPage(store, product);
  if (result.kind === 'redirect') permanentRedirect(result.to);
  if (result.kind === 'not-found') notFound();
  return result.data;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return productMetadata(await load(params));
}

export default async function ProductPage({ params }: Props) {
  const product = await load(params);
  const reviews = await getReviews('product', product.id);
  const path = productPath(product);
  const physical = product.kind === 'physical' ? product.physical : undefined;
  const cover = physical?.photos[0]?.large ?? product.images[0] ?? product.imageUrl;
  const store = product.storeInfo;
  // R7: campus services are browsed only until booking opens (R9).
  const service = product.kind === 'service' ? product.service : undefined;

  return (
    <PageShell path={path} type="product" storeId={store.id} productId={product.id}>
      {productPriceTags(product).map((tag) => (
        <meta key={tag.property} property={tag.property} content={tag.content} />
      ))}
      <JsonLd data={productJsonLd(product, reviews)} />
      <div className="relative aspect-square w-full overflow-hidden bg-surface-muted sm:rounded-lg">
        {cover ? (
          <Image
            src={cover}
            alt={product.title}
            fill
            priority
            sizes="(max-width: 640px) 100vw, 640px"
            className="object-cover"
          />
        ) : (
          <div className="chrome-bar h-full w-full" aria-hidden />
        )}
      </div>
      {physical && physical.photos.length > 1 ? (
        <div
          className="flex gap-2 overflow-x-auto px-5 pt-3"
          aria-label="More photos"
          data-testid="product-photos">
          {physical.photos.slice(1).map((photo, i) => (
            <Image
              key={photo.large}
              src={photo.medium}
              alt={`${product.title}, photo ${i + 2}`}
              width={96}
              height={96}
              className="h-24 w-24 flex-none rounded-md border border-border object-cover"
            />
          ))}
        </div>
      ) : null}
      <section className="flex flex-col gap-3 px-5 pt-5">
        <span
          className="font-display text-overline uppercase text-text-muted"
          data-testid="product-facts">
          {productFacts(product).join(' · ')}
        </span>
        <h1 className="font-display text-title uppercase text-text">{product.title}</h1>
        <Price
          price={product.price}
          compareAt={product.compareAtPrice}
          label={product.pricing?.mode === 'pwyw' ? product.pricing.label : null}
          from={!!product.priceFrom}
          large
        />
        {physical ? <Availability availability={physical.availability} /> : null}
        {physical && physical.options.length > 0 ? (
          <dl className="flex flex-col gap-1 text-sm" data-testid="product-options">
            {physical.options.map((o) => (
              <div key={o.name} className="flex gap-2">
                <dt className="font-display text-label uppercase text-text-muted">{o.name}</dt>
                <dd className="text-text">{o.values.join(', ')}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {product.description ? <p className="text-base text-text">{product.description}</p> : null}
        {service ? (
          <div className="flex flex-col gap-3" data-testid="product-packages">
            {product.booking?.message ? (
              <p className="rounded-md bg-surface-muted p-3 text-sm text-text">
                {product.booking.message}
              </p>
            ) : null}
            <span className="font-display text-label uppercase text-text-muted">
              Packages · {SERVICE_FORMATS[service.format]}
            </span>
            {service.packages.map((p) => (
              <div key={p.id} className="flex flex-col gap-1 rounded-lg border border-border p-3">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-display text-label uppercase text-text">{p.name}</span>
                  <Price price={p.price} />
                </span>
                <ul className="list-disc pl-5 text-sm text-text">
                  {p.includes.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <span className="text-xs text-text-muted">
                  {p.deliveryDays === 0
                    ? 'Same day'
                    : `Ready in ${p.deliveryDays} ${p.deliveryDays === 1 ? 'day' : 'days'}`}
                </span>
              </div>
            ))}
          </div>
        ) : null}
        {product.preview.pages.length ? (
          <div className="flex gap-3 overflow-x-auto pb-1" aria-label="Sample pages">
            {product.preview.pages.map((page, i) => (
              <Image
                key={page}
                src={page}
                alt={`Sample page ${i + 1}`}
                width={128}
                height={160}
                className="h-40 w-32 flex-none rounded-md border border-border object-cover"
              />
            ))}
          </div>
        ) : null}
        {physical ? (
          <div className="flex flex-col gap-1" data-testid="product-delivery">
            <span className="font-display text-label uppercase text-text-muted">Delivery</span>
            {physical.delivery.length ? (
              physical.delivery.map((d, i) => (
                <span key={i} className="text-sm text-text">
                  {d.label}
                  {d.note ? <span className="block text-xs text-text-muted">{d.note}</span> : null}
                </span>
              ))
            ) : (
              <span className="text-sm text-text-muted">Ask the seller how to get it.</span>
            )}
          </div>
        ) : null}
        <RefCodeBox path={path} />
        <AppActions
          path={path}
          primaryLabel={
            service
              ? 'Follow the seller in the app'
              : physical
                ? 'Message the seller in the app'
                : 'Buy in the app'
          }
        />
        <p className="text-xs text-text-subtle">
          {service
            ? 'Booking and paying will happen in the Nexa Hub app. Never pay a seller outside it.'
            : physical
              ? 'Ordering physical items in the app comes in a later update. Message the seller to buy it.'
              : 'Payment happens securely in the Nexa Hub app. This page never asks for card details.'}
        </p>
      </section>

      <section className="px-5 pt-6" aria-label="Sold by">
        <Link
          href={storePath(store)}
          prefetch={false}
          className="flex items-center gap-3 rounded-lg border border-border p-3"
          data-testid="product-store-card">
          <Avatar name={store.name} src={store.avatarUrl} ring={store.verified} />
          <span className="flex-1">
            <span className="block font-display text-subheading uppercase text-text">
              {store.name}
            </span>
            <span className="block text-sm text-text-muted">
              {[store.location, `${store.followerCount.toLocaleString('en-NG')} followers`]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
          <span className="font-display text-label uppercase text-text">Visit store</span>
        </Link>
      </section>

      {reviews ? <Reviews page={reviews} /> : null}
    </PageShell>
  );
}
