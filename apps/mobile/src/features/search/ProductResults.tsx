import type { ProductSearchPage, ProductSummary } from '@nexa/api-contract';
import type { FlashListRef } from '@shopify/flash-list';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { View } from 'react-native';

import { EmptyState, ErrorState } from '@/components';
import { openProduct } from '@/features/discover/navigation';
import { ProductGrid, ProductGridSkeleton } from '@/features/discover/ProductGrid';
import { ProductRail } from '@/features/discover/ProductRail';
import { SectionHeader } from '@/features/discover/SectionHeader';
import { useTrending } from '@/features/discover/use-discover-lists';
import { usePagedList } from '@/features/discover/use-paged-products';
import { useCategories } from '@/features/onboarding/use-categories';
import { useProductTypes } from '@/features/products/use-product-types';
import { track } from '@/lib/analytics';
import { useOnline } from '@/lib/use-online';
import { useCampus } from '@/features/campus/use-campus';
import { useTipWhen } from '@/features/guidance/guide';

import { CorrectionBanner } from './CorrectionBanner';
import { FilterSheet } from './FilterSheet';
import { ResultsToolbar } from './ResultsToolbar';
import { scrollMemory } from './scroll-memory';
import {
  activeFilterCount,
  emptyFilters,
  filterChips,
  removeChip,
  searchKey,
  type FilterChip,
  type SearchFilters,
} from './search-params';
import { useSearchAnalytics } from './use-search-analytics';
import { canSearch, useProductSearch } from './use-search';

type Props = {
  filters: SearchFilters;
  /** New filters go into the route (the parent owns them). */
  onChange: (filters: SearchFilters) => void;
  lockCategory?: boolean;
  /** The search screen's guidance visit (the search-filters tip shows there only). */
  guideVisit?: number | null;
  /** Extra content above the results (the category screen's top stores). */
  header?: ReactElement | null;
  /** Called with the query when a result is opened (recent searches). */
  onOpened?: () => void;
  testID: string;
};

/** "No results": suggest removing filters, and show what is trending instead. */
function NoResults({
  filters,
  onClearFilters,
  testID,
}: {
  filters: SearchFilters;
  onClearFilters?: () => void;
  testID: string;
}) {
  const trending = useTrending();
  const items = trending.data?.pages[0]?.data.slice(0, 10) ?? [];
  return (
    <View className="pb-6" testID={`${testID}-empty`}>
      <EmptyState
        icon="search-outline"
        title={filters.q ? `No results for “${filters.q}”` : 'Nothing here yet'}
        description={
          onClearFilters
            ? 'Try removing a filter, or check the spelling.'
            : 'Check the spelling, or try a shorter search.'
        }
        actionLabel={onClearFilters ? 'Remove filters' : undefined}
        onAction={onClearFilters}
        testID={`${testID}-empty-state`}
      />
      {items.length ? (
        <>
          <SectionHeader title="Trending this week" testID={`${testID}-empty-trending`} />
          <ProductRail
            products={items}
            testID={`${testID}-empty-trending-rail`}
            onPress={(product, position) => {
              track('result_tapped', {
                kind: 'trending',
                position,
                id: product.id,
                query: filters.q,
              });
              openProduct(product, testID.startsWith('category') ? 'discover' : 'search');
            }}
          />
        </>
      ) : null}
    </View>
  );
}

/**
 * Product results for a search or a category, in the server's order, with filters, sort,
 * chips, the typo banner and every state. Old results stay visible while new ones load.
 */
export function ProductResults({
  filters,
  onChange,
  lockCategory,
  header,
  onOpened,
  guideVisit,
  testID,
}: Props) {
  const online = useOnline();
  const query = useProductSearch(filters);
  const paged = usePagedList(query);
  const [sheet, setSheet] = useState(false);
  const types = useProductTypes();
  const categories = useCategories();
  const listRef = useRef<FlashListRef<ProductSummary>>(null);
  const key = searchKey(filters, 'products');
  const first: ProductSearchPage | undefined = query.data?.pages[0];
  useTipWhen(guideVisit ?? null, 'search-filters', (first?.total ?? 0) >= 10);
  const settled = !!first && !query.isPlaceholderData;
  useSearchAnalytics(filters, 'products', settled ? first.total : null, settled);

  // Back to where the buyer was in this search (if this screen was opened again).
  const restored = useRef<string | null>(null);
  useEffect(() => {
    if (!settled || restored.current === key) return;
    restored.current = key;
    const offset = scrollMemory.get(key);
    if (offset > 0)
      requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset, animated: false }));
  }, [settled, key]);

  const campus = useCampus(filters.campus ?? null);
  const chips = useMemo(
    () =>
      filterChips(lockCategory ? { ...filters, category: null } : filters, {
        type: (code) =>
          first?.facets.types.find((t) => t.value === code)?.label ??
          types.data?.find((t) => t.code === code)?.name,
        category: (slug) =>
          first?.facets.categories.find((c) => c.value === slug)?.label ??
          categories.data?.find((c) => c.slug === slug)?.name,
        priceRanges: first?.facets.priceRanges,
        campus: campus.data?.shortName,
      }),
    [filters, lockCategory, first, types.data, categories.data, campus.data],
  );

  const change = (next: SearchFilters, filter: string, value: string | null) => {
    track('filter_applied', { filter, value, source: testID });
    onChange(next);
  };
  const removeOne = (chip: FilterChip['key']) =>
    change(removeChip(filters, chip), `remove:${chip}`, null);
  const clearable = activeFilterCount(lockCategory ? { ...filters, category: null } : filters) > 0;
  const clearFilters = () =>
    change(
      { ...emptyFilters, q: filters.q, category: lockCategory ? filters.category : null },
      'clear',
      null,
    );

  const applySheet = (next: SearchFilters) => {
    const fields = [
      'type',
      'category',
      'minKobo',
      'maxKobo',
      'sort',
      'campusScope',
      'verifiedStudents',
      'campusDelivery',
    ] as const;
    for (const f of fields) {
      if (next[f] !== filters[f])
        track('filter_applied', {
          filter: f,
          value: next[f] === null || next[f] === undefined ? null : String(next[f]),
          source: testID,
        });
    }
    onChange(next);
  };

  if (!canSearch(filters)) {
    return (
      <EmptyState
        icon="text-outline"
        title="Keep typing"
        description="Type at least 2 letters to search."
        testID={`${testID}-too-short`}
      />
    );
  }

  let body: ReactElement;
  if (query.isPending) {
    body = <ProductGridSkeleton testID={`${testID}-loading`} />;
  } else if (!query.data) {
    body = online ? (
      <ErrorState
        testID={`${testID}-error`}
        message={query.error?.message}
        onRetry={() => void query.refetch()}
        retrying={query.isRefetching}
      />
    ) : (
      <ErrorState
        testID={`${testID}-offline`}
        variant="offline"
        onRetry={() => void query.refetch()}
        retrying={query.isRefetching}
      />
    );
  } else {
    body = (
      <ProductGrid
        listRef={listRef}
        testID={`${testID}-grid`}
        products={paged.items}
        onPress={(product, position) => {
          track('result_tapped', { kind: 'product', position, id: product.id, query: filters.q });
          onOpened?.();
          openProduct(product, testID.startsWith('category') ? 'discover' : 'search');
        }}
        onEndReached={paged.fetchNextPage}
        hasNextPage={paged.hasNextPage}
        fetchingNextPage={paged.fetchingNextPage}
        nextPageError={paged.nextPageError}
        onRetryNextPage={paged.fetchNextPage}
        onScrollOffset={(y) => scrollMemory.set(key, y)}
        header={
          <View>
            {header}
            {first?.correctedQuery && !query.isPlaceholderData ? (
              <CorrectionBanner
                corrected={first.correctedQuery}
                original={filters.q}
                onSearchOriginal={() => change({ ...filters, exact: true }, 'exact', 'true')}
              />
            ) : null}
            <ResultsToolbar
              chips={chips}
              onRemove={removeOne}
              onOpenFilters={() => setSheet(true)}
              activeCount={activeFilterCount(
                lockCategory ? { ...filters, category: null } : filters,
              )}
              total={first?.total ?? null}
              updating={query.isPlaceholderData || (query.isFetching && !query.isFetchingNextPage)}
              guideTarget={guideVisit !== undefined ? 'search-filters' : undefined}
              testID={`${testID}-toolbar`}
            />
          </View>
        }
        empty={
          <NoResults
            filters={filters}
            onClearFilters={clearable ? clearFilters : undefined}
            testID={testID}
          />
        }
      />
    );
  }

  return (
    <View className="flex-1">
      {body}
      <FilterSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        filters={filters}
        kind="products"
        facets={first?.facets}
        lockCategory={lockCategory}
        onApply={applySheet}
      />
    </View>
  );
}
