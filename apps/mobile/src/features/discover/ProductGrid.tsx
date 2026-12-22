import type { ProductSummary } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import type { ReactElement, Ref } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Appear, Button, ProductCard, RefreshControl, Skeleton } from '@/components';
import { cn } from '@/lib/cn';
import { gridColumnPadding } from '@/lib/grid';
import { useEntrance } from '@/lib/motion/use-entrance';
import { useTheme } from '@/theme/ThemeProvider';

import { smallImage } from './navigation';

/**
 * Pages are requested when the buyer is about this far from the end (in visible lengths):
 * with 20 items per page, the next page starts loading about 5 rows before the end.
 */
export const PREFETCH_THRESHOLD = 1;

type Props = {
  products: ProductSummary[];
  onPress: (product: ProductSummary, position: number) => void;
  onEndReached?: () => void;
  hasNextPage?: boolean;
  fetchingNextPage?: boolean;
  /** The next page failed: show Retry at the bottom (the loaded items stay). */
  nextPageError?: boolean;
  onRetryNextPage?: () => void;
  refreshing?: boolean;
  onRefresh?: () => void;
  header?: ReactElement | null;
  empty?: ReactElement | null;
  onScrollOffset?: (y: number) => void;
  listRef?: Ref<FlashListRef<ProductSummary>>;
  testID: string;
};

/**
 * A two-column grid of products in the server's order (search, categories, see all). FlashList
 * recycles cells; every card has the same height (two-line title, small 400×300 image) so
 * scrolling stays smooth with hundreds of items.
 */
export function ProductGrid({
  products,
  onPress,
  onEndReached,
  hasNextPage,
  fetchingNextPage,
  nextPageError,
  onRetryNextPage,
  refreshing,
  onRefresh,
  header,
  empty,
  onScrollOffset,
  listRef,
  testID,
}: Props) {
  const entrance = useEntrance();
  const { colors } = useTheme();
  return (
    <FlashList
      ref={listRef}
      testID={testID}
      data={products}
      numColumns={2}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      contentContainerStyle={{ paddingBottom: spacing[8] }}
      onEndReachedThreshold={PREFETCH_THRESHOLD}
      onEndReached={() => {
        if (hasNextPage && !fetchingNextPage && !nextPageError) onEndReached?.();
      }}
      onScroll={onScrollOffset ? (e) => onScrollOffset(e.nativeEvent.contentOffset.y) : undefined}
      scrollEventThrottle={onScrollOffset ? 200 : undefined}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined
      }
      renderItem={({ item, index }) => (
        <Appear index={entrance(index)} className={cn('pb-2', gridColumnPadding(index))}>
          <ProductCard
            title={item.title}
            storeName={item.store.name}
            priceKobo={item.price.amountKobo}
            compareAtKobo={item.compareAtPrice?.amountKobo}
            priceLabel={item.pricing?.mode === 'pwyw' ? item.pricing.label : null}
            imageUrl={smallImage(item)}
            priceFrom={item.priceFrom}
            availability={item.availability}
            rating={item.rating}
            typeLabel={item.typeName}
            studentLabel={item.store.studentBadge?.label}
            featured={item.featured}
            onPress={() => onPress(item, index)}
            testID={`${testID}-item-${item.id}`}
          />
        </Appear>
      )}
      ListFooterComponent={
        nextPageError ? (
          <View className="items-center py-4">
            <Button
              label="Couldn’t load more. Retry"
              variant="secondary"
              size="sm"
              onPress={() => onRetryNextPage?.()}
              testID={`${testID}-retry-more`}
            />
          </View>
        ) : fetchingNextPage ? (
          <View className="py-4" testID={`${testID}-loading-more`}>
            <ActivityIndicator color={colors.textMuted} accessibilityLabel="Loading more" />
          </View>
        ) : null
      }
    />
  );
}

/** Loading placeholder shaped like the grid. */
export function ProductGridSkeleton({ testID }: { testID: string }) {
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel="Loading"
      accessibilityState={{ busy: true }}
      className="gap-4 px-5 pt-2">
      {[0, 1, 2].map((row) => (
        <View key={row} className="flex-row gap-4">
          {[0, 1].map((col) => (
            <View key={col} className="flex-1 gap-2">
              <Skeleton className="aspect-square w-full rounded-lg" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
