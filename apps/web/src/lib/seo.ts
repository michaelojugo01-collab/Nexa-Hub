import type {
  Bundle,
  Collection,
  HostedEvent,
  Product,
  ProductSummary,
  PublicProfile,
  ReviewPage,
  Store,
} from '@nexa/api-contract';
import { site, siteUrl } from '@nexa/config/site';
import { formatKobo } from '@nexa/ui';
import type { Metadata } from 'next';

/**
 * Per-page metadata and JSON-LD, as pure functions so they can be tested.
 * Link previews (WhatsApp, Instagram, TikTok, X) read Open Graph; WhatsApp shows the
 * og:title, og:description and og:image, so the price goes into the title and description.
 */

export const DEFAULT_OG_IMAGE = `${siteUrl}/og-default.png`;
/** Pixel size of the default share image (Open Graph metadata, not a style). */
// eslint-disable-next-line no-restricted-syntax
export const DEFAULT_OG_SIZE = { width: 1200, height: 630 } as const;

export function canonicalUrl(path: string) {
  return `${siteUrl}${path === '/' ? '' : path}`;
}

/** Kobo → schema.org price string in naira, with no floating point: 450050 → "4500.50". */
export function nairaPrice(amountKobo: number) {
  if (!Number.isSafeInteger(amountKobo) || amountKobo < 0) throw new TypeError('Bad kobo amount');
  return `${Math.floor(amountKobo / 100)}.${String(amountKobo % 100).padStart(2, '0')}`;
}

function clip(text: string, max = 200) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** Smart App Banner on iOS Safari; app-argument is the page link the app maps. */
function itunes(path: string): Metadata['itunes'] {
  return { appId: site.ios.appStoreId, appArgument: canonicalUrl(path) };
}

function shared(
  path: string,
  title: string,
  description: string,
  image: { url: string; width?: number; height?: number; alt: string },
  ogType: 'website' | 'profile' = 'website',
): Metadata {
  return {
    title,
    description,
    alternates: { canonical: canonicalUrl(path) },
    openGraph: {
      type: ogType,
      url: canonicalUrl(path),
      siteName: site.name,
      title,
      description,
      locale: 'en_NG',
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image.url],
    },
    itunes: itunes(path),
  };
}

export function storePath(store: Pick<Store, 'slug'>) {
  return `/${store.slug}`;
}

export function productPath(product: Pick<ProductSummary, 'slug' | 'store'>) {
  return `/${product.store.slug}/${product.slug}`;
}

/** R1: the same path as the app's route, so the link opens the bundle in the app. */
export function bundlePath(bundle: Pick<Bundle, 'slug' | 'store'>) {
  return `/bundle/${bundle.store.slug}/${bundle.slug}`;
}

/**
 * The price words for a product: the formatted price, or (R1, pay what you want) the server's
 * label, e.g. "Pay what you want · from ₦500". Never worked out here.
 */
export function priceText(product: Pick<ProductSummary, 'price' | 'pricing'>) {
  return product.pricing?.mode === 'pwyw' && product.pricing.label
    ? product.pricing.label
    : formatKobo(product.price.amountKobo);
}

export function profilePath(profile: Pick<PublicProfile, 'username'>) {
  return `/@${profile.username}`;
}

export function storeMetadata(store: Store): Metadata {
  const title = `${store.name} on ${site.name}`;
  const parts = [
    store.bio,
    store.category?.name,
    store.location,
    `${store.followerCount.toLocaleString('en-NG')} followers`,
  ].filter(Boolean);
  const image = store.banner?.large ?? store.avatar?.large ?? store.coverUrl ?? store.avatarUrl;
  return shared(
    storePath(store),
    title,
    clip(parts.join(' · ')),
    image
      ? { url: image, alt: store.name }
      : { url: DEFAULT_OG_IMAGE, ...DEFAULT_OG_SIZE, alt: site.name },
  );
}

export function productMetadata(product: Product): Metadata {
  const meta = productMetadataBase(product);
  // Unlisted products open by link but are never indexed (F4).
  return product.visibility === 'unlisted'
    ? { ...meta, robots: { index: false, follow: false } }
    : meta;
}

function productMetadataBase(product: Product): Metadata {
  const price = priceText(product);
  const title = `${product.title} – ${price}`;
  const description = clip(
    `${price} · by ${product.storeInfo.name} on ${site.name}.${product.description ? ` ${product.description}` : ''}`,
  );
  const image = product.images[0] ?? product.imageUrl;
  return shared(
    productPath(product),
    title,
    description,
    image
      ? { url: image, alt: product.title }
      : { url: DEFAULT_OG_IMAGE, ...DEFAULT_OG_SIZE, alt: site.name },
  );
}

/** Extra Open Graph product tags (rendered as <meta property> in the page). */
export function productPriceTags(product: Product) {
  return [
    { property: 'product:price:amount', content: nairaPrice(product.price.amountKobo) },
    { property: 'product:price:currency', content: product.price.currency },
    { property: 'og:price:amount', content: nairaPrice(product.price.amountKobo) },
    { property: 'og:price:currency', content: product.price.currency },
  ];
}

export function profileMetadata(profile: PublicProfile): Metadata {
  const name = profile.displayName ?? `@${profile.username}`;
  const title = `${name} (@${profile.username}) on ${site.name}`;
  const description = clip(
    [profile.bio, profile.store ? `Shop: ${profile.store.name}` : null]
      .filter(Boolean)
      .join(' · ') || `${name} is on ${site.name}.`,
  );
  return shared(
    profilePath(profile),
    title,
    description,
    profile.avatarUrl
      ? { url: profile.avatarUrl, alt: name }
      : { url: DEFAULT_OG_IMAGE, ...DEFAULT_OG_SIZE, alt: site.name },
    'profile',
  );
}

// ── JSON-LD (schema.org) ─────────────────────────────────────────────────────

function offer(product: ProductSummary, sellerName: string) {
  const pwyw = product.pricing?.mode === 'pwyw' ? product.pricing : null;
  // Pay what you want (R1): the offer's price is the server's minimum, and a
  // PriceSpecification says it is a minimum (buyers may pay more).
  const amount = pwyw?.minimum ?? product.price;
  return {
    '@type': 'Offer',
    url: canonicalUrl(productPath(product)),
    price: nairaPrice(amount.amountKobo),
    priceCurrency: amount.currency,
    ...(pwyw?.minimum
      ? {
          priceSpecification: {
            '@type': 'PriceSpecification',
            minPrice: nairaPrice(pwyw.minimum.amountKobo),
            price: nairaPrice(pwyw.minimum.amountKobo),
            priceCurrency: pwyw.minimum.currency,
          },
        }
      : {}),
    // R4: physical items carry the server's availability; digital products are always in stock.
    // R7: a campus service can't be bought until the server says booking is open (R9).
    availability:
      product.availability?.state === 'sold_out' || product.booking?.open === false
        ? 'https://schema.org/OutOfStock'
        : product.availability?.state === 'low_stock'
          ? 'https://schema.org/LimitedAvailability'
          : 'https://schema.org/InStock',
    seller: { '@type': 'Organization', name: sellerName },
  };
}

/**
 * R11: AggregateRating and Review only from real, published reviews: the server's average once
 * it has enough of them, and the reviews shown on the page. Nothing otherwise.
 */
function ratingJsonLd(reviews: ReviewPage | null | undefined) {
  if (!reviews?.data.length || reviews.summary.average === null) return {};
  return {
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: reviews.summary.average,
      reviewCount: reviews.summary.count,
      bestRating: 5,
      worstRating: 1,
    },
    review: reviews.data.map((r) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: r.reviewerName },
      datePublished: r.createdAt.slice(0, 10),
      reviewBody: r.text ?? undefined,
      reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
    })),
  };
}

export function productJsonLd(product: Product, reviews?: ReviewPage | null) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.description ?? undefined,
    image: product.physical?.photos.length
      ? product.physical.photos.map((p) => p.large)
      : product.images.length
        ? product.images
        : product.imageUrl
          ? [product.imageUrl]
          : [],
    sku: product.id,
    url: canonicalUrl(productPath(product)),
    brand: { '@type': 'Brand', name: product.storeInfo.name },
    category: product.category?.name ?? product.typeName,
    offers: offer(product, product.storeInfo.name),
    ...ratingJsonLd(reviews),
  };
}

export function storeJsonLd(store: Store, products: ProductSummary[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: store.name,
    url: canonicalUrl(storePath(store)),
    numberOfItems: products.length,
    itemListElement: products.map((product, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Product',
        name: product.title,
        image: product.imageUrl ?? undefined,
        url: canonicalUrl(productPath(product)),
        offers: offer(product, store.name),
      },
    })),
  };
}

export function profileJsonLd(profile: PublicProfile) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: canonicalUrl(profilePath(profile)),
    dateCreated: profile.createdAt,
    mainEntity: {
      '@type': 'Person',
      name: profile.displayName ?? profile.username,
      alternateName: `@${profile.username}`,
      description: profile.bio ?? undefined,
      image: profile.avatarUrl ?? undefined,
    },
  };
}

// ── R1 bundles ───────────────────────────────────────────────────────────────

export function bundleMetadata(bundle: Bundle): Metadata {
  const price = formatKobo(bundle.price.amountKobo);
  const title = `${bundle.title} – ${price}`;
  const description = clip(
    [
      `${price} · ${bundle.worthLabel}${bundle.savingsLabel ? ` · ${bundle.savingsLabel}` : ''}`,
      `by ${bundle.store.name} on ${site.name}.`,
      bundle.description,
    ]
      .filter(Boolean)
      .join(' '),
  );
  const image = bundle.cover.imageUrls[0];
  return shared(
    bundlePath(bundle),
    title,
    description,
    image
      ? { url: image, alt: bundle.title }
      : { url: DEFAULT_OG_IMAGE, ...DEFAULT_OG_SIZE, alt: site.name },
  );
}

/** Bundle prices for link previews (like productPriceTags). */
export function bundlePriceTags(bundle: Bundle) {
  return [
    { property: 'product:price:amount', content: nairaPrice(bundle.price.amountKobo) },
    { property: 'product:price:currency', content: bundle.price.currency },
    { property: 'og:price:amount', content: nairaPrice(bundle.price.amountKobo) },
    { property: 'og:price:currency', content: bundle.price.currency },
  ];
}

/** schema.org ProductCollection: one offer at the bundle price, the items as parts. */
export function bundleJsonLd(bundle: Bundle) {
  const url = canonicalUrl(bundlePath(bundle));
  return {
    '@context': 'https://schema.org',
    '@type': 'ProductCollection',
    name: bundle.title,
    description: bundle.description ?? undefined,
    image: bundle.cover.imageUrls,
    sku: bundle.id,
    url,
    brand: { '@type': 'Brand', name: bundle.store.name },
    includesObject: bundle.items.map((item) => ({
      '@type': 'TypeAndQuantityNode',
      amountOfThisGood: 1,
      typeOfGood: {
        '@type': 'Product',
        name: item.title,
        url: canonicalUrl(productPath({ slug: item.slug, store: bundle.store })),
        image: item.imageUrl ?? undefined,
      },
    })),
    offers: {
      '@type': 'Offer',
      url,
      price: nairaPrice(bundle.price.amountKobo),
      priceCurrency: bundle.price.currency,
      availability: 'https://schema.org/InStock',
      seller: { '@type': 'Organization', name: bundle.store.name },
    },
  };
}

// ── R10 featured collections ─────────────────────────────────────────────────

/** R10: the collection's public path (the app maps /c/{slug} to its collection screen). */
export function collectionPath(collection: Pick<Collection, 'slug'>) {
  return `/c/${collection.slug}`;
}

export function collectionMetadata(collection: Collection): Metadata {
  const title = `${collection.title} – picked by ${collection.curator}`;
  const description = clip(
    `${collection.description} ${collection.itemCount} items on ${site.name}. ${collection.scheduleLabel}.`,
  );
  return shared(
    collectionPath(collection),
    title,
    description,
    collection.coverUrl
      ? { url: collection.coverUrl, alt: collection.title }
      : { url: DEFAULT_OG_IMAGE, ...DEFAULT_OG_SIZE, alt: site.name },
  );
}

/** schema.org CollectionPage with the items as an ItemList, in the server's order. */
export function collectionJsonLd(collection: Collection) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: collection.title,
    description: collection.description,
    url: canonicalUrl(collectionPath(collection)),
    image: collection.coverUrl ?? undefined,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: collection.items.length,
      itemListElement: collection.items.map((product, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'Product',
          name: product.title,
          image: product.imageUrl ?? undefined,
          url: canonicalUrl(productPath(product)),
          offers: offer(product, product.store.name),
        },
      })),
    },
  };
}

// ── R15 events ───────────────────────────────────────────────────────────────

/** R15: the same path as the app's route, so the link opens the event in the app. */
export const eventPath = (event: Pick<HostedEvent, 'slug'>) => `/events/${event.slug}`;

const OVER: HostedEvent['state'][] = ['ended', 'settled', 'cancelled'];

export function eventMetadata(event: HostedEvent): Metadata {
  const title = `${event.stateLabel ? `${event.stateLabel}: ` : ''}${event.title}`;
  const description = clip(
    `${event.whenLabel} · ${event.place.label} · ${event.priceLabel} · by ${event.organiser.name}. ${event.description}`,
  );
  const meta = shared(
    eventPath(event),
    title,
    description,
    event.coverUrl
      ? { url: event.coverUrl, alt: event.title }
      : { url: DEFAULT_OG_IMAGE, ...DEFAULT_OG_SIZE, alt: site.name },
  );
  // A shared link still opens, but search engines drop an event nobody can go to.
  return OVER.includes(event.state) ? { ...meta, robots: { index: false, follow: true } } : meta;
}

const TICKETS_LEFT: Record<HostedEvent['availability'], string> = {
  on_sale: 'InStock',
  few_left: 'LimitedAvailability',
  sold_out: 'SoldOut',
  not_started: 'PreOrder',
  ended: 'Discontinued',
  paused: 'OutOfStock',
};

/**
 * schema.org Event. An online event's location is this page: the join link is never public, and
 * only ticket holders get it, in the app, shortly before the start.
 */
export function eventJsonLd(event: HostedEvent) {
  const url = canonicalUrl(eventPath(event));
  const online = event.kind === 'online';
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    description: clip(event.description, 500),
    url,
    image: event.coverUrl ? [event.coverUrl, ...event.gallery] : undefined,
    startDate: event.startsAt,
    endDate: event.endsAt,
    doorTime: event.doorsAt ?? undefined,
    eventStatus: `https://schema.org/${
      event.state === 'cancelled'
        ? 'EventCancelled'
        : event.state === 'postponed'
          ? 'EventPostponed'
          : 'EventScheduled'
    }`,
    eventAttendanceMode: `https://schema.org/${online ? 'Online' : 'Offline'}EventAttendanceMode`,
    location:
      event.venue && !online
        ? {
            '@type': 'Place',
            name: event.venue.name,
            address: {
              '@type': 'PostalAddress',
              streetAddress: event.venue.address,
              addressLocality: event.venue.city,
              addressRegion: event.venue.stateName,
              addressCountry: 'NG',
            },
          }
        : { '@type': 'VirtualLocation', url },
    organizer: {
      '@type': 'Organization',
      name: event.organiser.name,
      url: event.organiser.storeSlug ? canonicalUrl(`/${event.organiser.storeSlug}`) : undefined,
    },
    performer: event.lineup.length
      ? event.lineup.map((p) => ({ '@type': 'Person', name: p.name }))
      : undefined,
    offers: event.ticketTypes.map((t) => ({
      '@type': 'Offer',
      name: t.name,
      url,
      price: nairaPrice(t.price?.amountKobo ?? 0),
      priceCurrency: 'NGN',
      availability: `https://schema.org/${TICKETS_LEFT[t.availability]}`,
    })),
  };
}

/** R15: a ticket sent by link. Nothing about it is public, so the page names nobody. */
export function transferMetadata(id: string): Metadata {
  return {
    ...shared(
      `/ticket-transfers/${id}`,
      `You’ve been sent a ticket on ${site.name}`,
      'Open the app to see it and accept it.',
      { url: DEFAULT_OG_IMAGE, ...DEFAULT_OG_SIZE, alt: site.name },
    ),
    robots: { index: false, follow: false },
  };
}

/** Safe to put inside <script type="application/ld+json"> (no "</script>" breakouts). */
export function jsonLdString(data: unknown) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
