import { isValidSlug } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { AppActions } from '@/components/AppActions';
import { Avatar } from '@/components/Avatar';
import { BundleCover } from '@/components/BundleCover';
import { JsonLd } from '@/components/JsonLd';
import { PageShell } from '@/components/PageShell';
import { RefCodeBox } from '@/components/RefCodeBox';
import { getBundlePage } from '@/lib/data';
import {
  bundleJsonLd,
  bundleMetadata,
  bundlePath,
  bundlePriceTags,
  productPath,
  storePath,
} from '@/lib/seo';

/**
 * R1 bundle page (read-only, like the product page). Worth, savings and item prices are the
 * server's; buying happens in the app. 404 while bundles are off or the bundle isn't live.
 */

type Props = { params: Promise<{ store: string; bundle: string }> };

export async function generateStaticParams() {
  return [];
}

async function load(params: Props['params']) {
  const { store, bundle } = await params;
  if (!isValidSlug(store) || !/^[a-z0-9-]{3,60}$/.test(bundle)) notFound();
  const result = await getBundlePage(store, bundle);
  if (result.kind !== 'found') notFound();
  return result.data;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return bundleMetadata(await load(params));
}

export default async function BundlePage({ params }: Props) {
  const bundle = await load(params);
  const path = bundlePath(bundle);
  const seller = bundle.seller;

  return (
    <PageShell path={path} type="bundle">
      {bundlePriceTags(bundle).map((tag) => (
        <meta key={tag.property} property={tag.property} content={tag.content} />
      ))}
      <JsonLd data={bundleJsonLd(bundle)} />
      <BundleCover
        cover={bundle.cover}
        sizes="(max-width: 640px) 50vw, 320px"
        priority
        className="w-full sm:rounded-lg"
      />
      <section className="flex flex-col gap-3 px-5 pt-5">
        <span
          className="font-display text-overline uppercase text-text-muted"
          data-testid="bundle-count">
          {bundle.itemCount} items
        </span>
        <h1 className="font-display text-title uppercase text-text">{bundle.title}</h1>
        <span className="font-display text-title text-text" data-testid="bundle-price">
          {formatKobo(bundle.price.amountKobo)}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-text-muted" data-testid="bundle-worth">
            {bundle.worthLabel}
          </span>
          {bundle.savingsLabel ? (
            <span
              className="rounded-full bg-success-bg px-2 py-0.5 font-display text-overline uppercase text-success"
              data-testid="bundle-savings">
              {bundle.savingsLabel}
            </span>
          ) : null}
        </span>
        {bundle.description ? <p className="text-base text-text">{bundle.description}</p> : null}
        <RefCodeBox path={path} />
        <AppActions path={path} primaryLabel="Buy in the app" />
        <p className="text-xs text-text-subtle">
          Payment happens securely in the Nexa Hub app. This page never asks for card details.
        </p>
      </section>

      <section className="px-5 pt-6" aria-labelledby="items-heading">
        <h2 id="items-heading" className="pb-3 font-display text-heading uppercase text-text">
          What’s inside
        </h2>
        <ul className="flex flex-col divide-y divide-border" data-testid="bundle-items">
          {bundle.items.map((item) => {
            const body = (
              <>
                <span className="relative h-14 w-14 flex-none overflow-hidden rounded-md bg-surface-muted">
                  {item.imageUrl ? (
                    <Image src={item.imageUrl} alt="" fill sizes="56px" className="object-cover" />
                  ) : null}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="line-clamp-2 font-display text-label uppercase text-text">
                    {item.title}
                  </span>
                  <span className="text-sm text-text-muted">{item.typeName}</span>
                </span>
                <span className="font-display text-label text-text">
                  {formatKobo(item.price.amountKobo)}
                </span>
              </>
            );
            return (
              <li key={item.productId} data-testid={`bundle-item-${item.slug}`}>
                {item.live ? (
                  <Link
                    href={productPath({ slug: item.slug, store: bundle.store })}
                    prefetch={false}
                    className="flex items-center gap-3 py-3">
                    {body}
                  </Link>
                ) : (
                  <span className="flex items-center gap-3 py-3">{body}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="px-5 pt-6" aria-label="Sold by">
        <Link
          href={storePath(seller)}
          prefetch={false}
          className="flex items-center gap-3 rounded-lg border border-border p-3"
          data-testid="bundle-store-card">
          <Avatar name={seller.name} src={seller.avatarUrl} ring={seller.verified} />
          <span className="block flex-1 font-display text-subheading uppercase text-text">
            {seller.name}
          </span>
          <span className="font-display text-label uppercase text-text">Visit store</span>
        </Link>
      </section>
    </PageShell>
  );
}
