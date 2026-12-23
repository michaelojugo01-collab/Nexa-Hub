import type { StoreResult } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { useMemo, useState, type ReactElement } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, EmptyState, ErrorState } from '@/components';
import { openStore } from '@/features/discover/navigation';
import { PREFETCH_THRESHOLD } from '@/features/discover/ProductGrid';
import { usePagedList } from '@/features/discover/use-paged-products';
import { useCategories } from '@/features/onboarding/use-categories';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { track } from '@/lib/analytics';
import { useOnline } from '@/lib/use-online';
import { useAuthStore } from '@/stores/auth-store';
import { useTheme } from '@/theme/ThemeProvider';

import { CorrectionBanner } from './CorrectionBanner';
import { FilterSheet } from './FilterSheet';
import { ResultsToolbar } from './ResultsToolbar';
import { activeFilterCount, filterChips, removeChip, type SearchFilters } from './search-params';
import { StoreResultRow } from './StoreResultRow';
import { useFollowResult } from './use-follow-result';
import { useSearchAnalytics } from './use-search-analytics';
import { canSearch, useStoreSearch } from './use-search';

type Props = {
  filters: SearchFilters;
  onChange: (filters: SearchFilters) => void;
  onOpened?: () => void;
  testID: string;
};

/** Store results: rows with avatar, name, category and Follow, in the server's order. */
export function StoreResults({ filters, onChange, onOpened, testID }: Props) {
  const { colors } = useTheme();
  const online = useOnline();
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const query = useStoreSearch(filters);
  const paged = usePagedList(query);
  const follow = useFollowResult();
  const categories = useCategories();
  const [sheet, setSheet] = useState(false);
  const first = query.data?.pages[0];
  const settled = !!first && !query.isPlaceholderData;
  useSearchAnalytics(filters, 'stores', settled ? first.total : null, settled);

  // Stores only take a category and relevance/newest; other filters don't apply here.
  const storeFilters: SearchFilters = useMemo(
    () => ({
      ...filters,
      type: null,
      minKobo: null,
      maxKobo: null,
      productKind: null,
      inStock: false,
      deliveryArea: null,
      campus: null,
      verifiedStudents: false,
      campusDelivery: null,
      sort: filters.sort === 'newest' ? 'newest' : 'relevance',
    }),
    [filters],
  );
  const chips = filterChips(storeFilters, {
    category: (slug) => categories.data?.find((c) => c.slug === slug)?.name,
  });

  const onFollow = (store: StoreResult) => {
    if (!signedIn) {
      // Sign up, then to the store with the follow done (?follow=1).
      promptSignUp('follow', `/store/${store.slug}?follow=1`);
      return;
    }
    follow.mutate({ storeId: store.id, slug: store.slug, follow: !store.isFollowing });
  };

  if (!canSearch(filters, 'stores')) {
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
    body = (
      <View className="py-8" testID={`${testID}-loading`}>
        <ActivityIndicator color={colors.textMuted} accessibilityLabel="Loading stores" />
      </View>
    );
  } else if (!query.data) {
    body = (
      <ErrorState
        testID={online ? `${testID}-error` : `${testID}-offline`}
        error={query.error}
        variant={online ? undefined : 'offline'}
        message={online ? query.error?.message : undefined}
        onRetry={() => void query.refetch()}
        retrying={query.isRefetching}
      />
    );
  } else {
    body = (
      <FlashList
        testID={`${testID}-list`}
        data={paged.items}
        keyExtractor={(s) => s.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onEndReachedThreshold={PREFETCH_THRESHOLD}
        onEndReached={() => {
          if (paged.hasNextPage && !paged.fetchingNextPage && !paged.nextPageError) {
            paged.fetchNextPage();
          }
        }}
        ListHeaderComponent={
          <View>
            {first?.correctedQuery && !query.isPlaceholderData ? (
              <CorrectionBanner
                corrected={first.correctedQuery}
                original={filters.q}
                onSearchOriginal={() => onChange({ ...filters, exact: true })}
              />
            ) : null}
            <ResultsToolbar
              chips={chips}
              onRemove={(key) => {
                track('filter_applied', { filter: `remove:${key}`, value: null, source: testID });
                onChange(removeChip(filters, key));
              }}
              onOpenFilters={() => setSheet(true)}
              activeCount={activeFilterCount(storeFilters)}
              total={first?.total ?? null}
              updating={query.isPlaceholderData}
              testID={`${testID}-toolbar`}
            />
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="storefront-outline"
            title={filters.q ? `No stores for “${filters.q}”` : 'No stores here yet'}
            description="Try the Products tab, or a shorter search."
            testID={`${testID}-empty`}
          />
        }
        ListFooterComponent={
          paged.nextPageError ? (
            <View className="items-center py-4">
              <Button
                label="Couldn’t load more. Retry"
                variant="secondary"
                size="sm"
                onPress={paged.fetchNextPage}
                testID={`${testID}-retry-more`}
              />
            </View>
          ) : paged.fetchingNextPage ? (
            <View className="py-4">
              <ActivityIndicator color={colors.textMuted} accessibilityLabel="Loading more" />
            </View>
          ) : null
        }
        renderItem={({ item, index }) => (
          <StoreResultRow
            store={item}
            testID={`${testID}-store-${item.slug}`}
            onPress={() => {
              track('result_tapped', {
                kind: 'store',
                position: index,
                id: item.id,
                query: filters.q,
              });
              onOpened?.();
              openStore(item.slug, 'search');
            }}
            onFollow={() => onFollow(item)}
          />
        )}
      />
    );
  }

  return (
    <View className="flex-1">
      {body}
      <FilterSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        filters={storeFilters}
        kind="stores"
        facets={
          // Stores get no facets from the server: offer the category list it gave us.
          categories.data
            ? {
                types: [],
                priceRanges: [],
                categories: categories.data.map((c) => ({
                  value: c.slug,
                  label: c.name,
                  count: 0,
                })),
              }
            : undefined
        }
        onApply={(next) => onChange({ ...filters, category: next.category, sort: next.sort })}
      />
    </View>
  );
}
