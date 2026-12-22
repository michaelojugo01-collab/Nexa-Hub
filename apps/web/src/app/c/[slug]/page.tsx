import Image from 'next/image';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { AppActions } from '@/components/AppActions';
import { JsonLd } from '@/components/JsonLd';
import { PageShell } from '@/components/PageShell';
import { ProductCard } from '@/components/ProductCard';
import { RefCodeBox } from '@/components/RefCodeBox';
import { getCollectionPage } from '@/lib/data';
import { collectionJsonLd, collectionMetadata, collectionPath } from '@/lib/seo';

/**
 * R10 featured collection page (read-only). Title, note, dates and items (only live, public
 * ones, in the server's order) are the server's. 404 while collections are off, before a
 * collection starts, after it ends, or for an unknown slug (so ended pages drop out of search).
 */

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return [];
}

async function load(params: Props['params']) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{3,60}$/.test(slug)) notFound();
  const result = await getCollectionPage(slug);
  if (result.kind !== 'found') notFound();
  return result.data;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return collectionMetadata(await load(params));
}

export default async function CollectionPage({ params }: Props) {
  const collection = await load(params);
  const path = collectionPath(collection);

  return (
    <PageShell path={path} type="collection">
      <JsonLd data={collectionJsonLd(collection)} />
      {collection.coverUrl ? (
        <div className="relative aspect-4/3 w-full overflow-hidden bg-surface-muted sm:rounded-lg">
          <Image
            src={collection.coverUrl}
            alt=""
            fill
            priority
            sizes="(max-width: 640px) 100vw, 640px"
            className="object-cover"
          />
        </div>
      ) : null}
      <section className="flex flex-col gap-3 px-5 pt-5">
        <span
          className="font-display text-overline uppercase text-text-muted"
          data-testid="collection-meta">
          {collection.itemCount} items · {collection.scheduleLabel}
        </span>
        <h1 className="font-display text-title uppercase text-text">{collection.title}</h1>
        <p className="text-base text-text">{collection.description}</p>
        {collection.curatorNote ? (
          <div className="rounded-md bg-surface-muted p-3" data-testid="collection-note">
            <span className="block font-display text-overline uppercase text-text-muted">
              Picked by {collection.curator}
            </span>
            <p className="pt-1 text-sm text-text">{collection.curatorNote}</p>
          </div>
        ) : null}
        <RefCodeBox path={path} />
        <AppActions path={path} primaryLabel="Open in the app" />
      </section>

      <section className="px-5 pt-8" aria-labelledby="items-heading">
        <h2 id="items-heading" className="pb-3 font-display text-heading uppercase text-text">
          In this collection
        </h2>
        <div className="grid grid-cols-2 gap-3" data-testid="collection-items">
          {collection.items.map((product, i) => (
            <ProductCard key={product.id} product={product} priority={i < 2} />
          ))}
        </div>
      </section>
    </PageShell>
  );
}
