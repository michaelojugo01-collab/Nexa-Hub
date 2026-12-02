import type { EventSource, ProductSummary } from '@nexa/api-contract';
import { router } from 'expo-router';

import { track } from '@/lib/analytics';

import { toRouteParams, type SearchFilters } from '@/features/search/search-params';

/** `src` is where the visit came from (F11 traffic sources). */
export function openProduct(product: Pick<ProductSummary, 'slug' | 'store'>, src: EventSource) {
  router.push({
    pathname: '/product/[store]/[product]',
    params: { store: product.store.slug, product: product.slug, src },
  });
}

export function openStore(slug: string, src: EventSource) {
  router.push({ pathname: '/store/[slug]', params: { slug, src } });
}

export function openCategory(slug: string, source: string) {
  track('category_opened', { category: slug, source });
  router.push({ pathname: '/category/[slug]', params: { slug } });
}

/** Opens the search screen (empty = recent searches), or results for a query. */
export function openSearch(filters?: Partial<SearchFilters>) {
  router.push({
    pathname: '/search',
    params: filters
      ? toRouteParams({
          q: '',
          type: null,
          category: null,
          minKobo: null,
          maxKobo: null,
          sort: 'relevance',
          ...filters,
        })
      : {},
  });
}

/** Small cover for lists and grids (F10: the server's `image.small`), else the cover. */
export const smallImage = (p: Pick<ProductSummary, 'image' | 'imageUrl'>) =>
  p.image?.small ?? p.imageUrl;
