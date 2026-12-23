import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { EmptyState, ErrorState, Screen, Skeleton } from '@/components';
import { openStore } from '@/features/discover/navigation';
import { SectionHeader } from '@/features/discover/SectionHeader';
import { StoreRail } from '@/features/discover/StoreRail';
import { TopBar } from '@/features/discover/TopBar';
import { useCategories } from '@/features/onboarding/use-categories';
import { ProductResults } from '@/features/search/ProductResults';
import {
  clearedParams,
  emptyFilters,
  parseSearchParams,
  toRouteParams,
  type SearchFilters,
  type SearchRouteParams,
} from '@/features/search/search-params';
import { useStoreSearch } from '@/features/search/use-search';
import { track } from '@/lib/analytics';
import { useOnline } from '@/lib/use-online';

const TOP_STORES = 5;

/** A few top stores in the category (GET /v1/search?kind=stores&category=, the server's order). */
function TopStores({ category }: { category: string }) {
  const filters = useMemo(() => ({ ...emptyFilters, category }), [category]);
  const stores = useStoreSearch(filters, true, TOP_STORES);
  const items = stores.data?.pages[0]?.data ?? [];
  if (stores.isPending) {
    return (
      <View className="flex-row gap-3 px-5 pb-2" testID="category-stores-loading">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 w-40 rounded-lg" />
        ))}
      </View>
    );
  }
  // Stores are extra here: if they fail or there are none, the products still show.
  if (!items.length) return null;
  return (
    <View testID="category-stores">
      <SectionHeader title="Top stores" />
      <StoreRail
        stores={items}
        testID="category-stores-rail"
        onPress={(store, position) => {
          track('result_tapped', { kind: 'category-store', position, id: store.id, query: '' });
          openStore(store.slug, 'discover');
        }}
      />
      <SectionHeader title="Products" />
    </View>
  );
}

/**
 * A category (F10): its products with the same filters and sort as search (the category is
 * fixed), and a few top stores. Filters live in the route: /category/{slug}?type=&min=&max=&sort=
 */
export function CategoryScreen() {
  const online = useOnline();
  const params = useLocalSearchParams<SearchRouteParams & { slug: string }>();
  const slug = String(params.slug ?? '');
  const categories = useCategories();
  const category = categories.data?.find((c) => c.slug === slug);
  const { filters: parsed } = useMemo(() => parseSearchParams(params), [params]);
  const filters: SearchFilters = useMemo(
    () => ({ ...parsed, q: '', category: slug }),
    [parsed, slug],
  );

  const setRoute = (next: SearchFilters) => {
    const { category: _c, q: _q, ...rest } = toRouteParams({ ...next, q: '', category: null });
    const { category: _k, q: _t, kind: _i, ...cleared } = clearedParams;
    router.setParams({ ...cleared, ...rest });
  };

  let body: React.ReactNode;
  if (categories.isPending) {
    body = null;
  } else if (!categories.data) {
    body = (
      <ErrorState
        testID={online ? 'category-error' : 'category-offline'}
        error={categories.error}
        variant={online ? undefined : 'offline'}
        message={online ? categories.error?.message : undefined}
        onRetry={() => void categories.refetch()}
        retrying={categories.isRefetching}
      />
    );
  } else if (!category) {
    body = (
      <EmptyState
        icon="grid-outline"
        title="We couldn’t find that category"
        actionLabel="Browse Discover"
        onAction={() => router.replace('/discover')}
        testID="category-not-found"
      />
    );
  } else {
    body = (
      <ProductResults
        filters={filters}
        onChange={setRoute}
        lockCategory
        header={<TopStores category={slug} />}
        testID="category-products"
      />
    );
  }

  return (
    <Screen padded={false} testID="category-screen">
      <TopBar title={category?.name ?? ''} testID="category-top-bar" />
      <View className="flex-1">{body}</View>
    </Screen>
  );
}
