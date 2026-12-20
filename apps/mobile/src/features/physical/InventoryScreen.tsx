import Ionicons from '@expo/vector-icons/Ionicons';
import type { InventoryItem, StockStatus } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  IconButton,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useInventory, type InventoryFilter } from './use-physical';

const words = copy.inventory;
const FILTERS: InventoryFilter[] = ['all', 'low', 'out'];

export const STOCK_BADGE: Record<
  StockStatus,
  {
    variant: 'success' | 'warning' | 'error';
    icon: 'checkmark-circle-outline' | 'alert-circle-outline' | 'close-circle-outline';
  }
> = {
  in_stock: { variant: 'success', icon: 'checkmark-circle-outline' },
  low_stock: { variant: 'warning', icon: 'alert-circle-outline' },
  out_of_stock: { variant: 'error', icon: 'close-circle-outline' },
};

export function StockBadge({ status, testID }: { status: StockStatus; testID?: string }) {
  const b = STOCK_BADGE[status];
  return <Badge label={words.status[status]} variant={b.variant} icon={b.icon} testID={testID} />;
}

/** /seller/inventory: every stock row, in the server's order, with its filter counts. */
export function InventoryScreen() {
  const on = useFeatureFlag('physicalProducts');
  const [filter, setFilter] = useState<InventoryFilter>('all');
  const inventory = useInventory(filter);
  const counts = inventory.data?.pages[0]?.counts;
  const items = inventory.data?.pages.flatMap((p) => p.data) ?? [];

  // A failed background refresh keeps the rows and says so.
  useEffect(() => {
    if (inventory.isRefetchError) toast.show(words.refreshFailed, 'error');
  }, [inventory.isRefetchError]);

  const header = (
    <View className="gap-3 pb-3">
      <View className="flex-row items-center gap-2 py-2">
        <IconButton
          icon="arrow-back"
          accessibilityLabel={copy.editor.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/store'))}
          className="-ml-3"
          testID="inventory-back"
        />
        <Text
          className="flex-1 font-display text-title uppercase text-text"
          accessibilityRole="header">
          {words.title}
        </Text>
      </View>
      {on ? (
        <View className="flex-row gap-2" testID="inventory-filters">
          {FILTERS.map((f) => (
            <Chip
              key={f}
              label={counts ? words.filterCount(words.filters[f], counts[f]) : words.filters[f]}
              selected={filter === f}
              onPress={() => setFilter(f)}
              testID={`inventory-filter-${f}`}
            />
          ))}
        </View>
      ) : null}
    </View>
  );

  if (!on) {
    return (
      <Screen testID="inventory" edges={['top', 'bottom']}>
        {header}
        <EmptyState
          className="flex-1"
          icon="cube-outline"
          title={words.unavailable}
          testID="inventory-unavailable"
        />
      </Screen>
    );
  }

  return (
    <Screen testID="inventory" edges={['top', 'bottom']}>
      {header}
      {inventory.isPending ? (
        <View className="gap-3" testID="inventory-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </View>
      ) : inventory.error && items.length === 0 ? (
        <ErrorState
          className="flex-1"
          variant={isOfflineError(inventory.error) ? 'offline' : 'error'}
          message={errorMessage(inventory.error)}
          onRetry={() => void inventory.refetch()}
          testID="inventory-error"
        />
      ) : items.length === 0 ? (
        <EmptyState
          className="flex-1"
          icon="cube-outline"
          title={words.empty[filter]}
          testID="inventory-empty"
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerClassName="gap-3 pb-8"
          renderItem={({ item }) => <InventoryRow item={item} />}
          onRefresh={() => void inventory.refetch()}
          refreshing={inventory.isRefetching && !inventory.isFetchingNextPage}
          ListFooterComponent={
            inventory.hasNextPage ? (
              <Button
                label={words.loadMore}
                variant="ghost"
                loading={inventory.isFetchingNextPage}
                onPress={() => void inventory.fetchNextPage()}
                testID="inventory-more"
              />
            ) : undefined
          }
          testID="inventory-list"
        />
      )}
    </Screen>
  );
}

function InventoryRow({ item }: { item: InventoryItem }) {
  const { colors } = useTheme();
  const name = item.variantLabel ? `${item.title}, ${item.variantLabel}` : item.title;
  return (
    <Card
      onPress={() => router.push({ pathname: '/seller/inventory/[id]', params: { id: item.id } })}
      accessibilityLabel={`${name}: ${words.status[item.status]}, ${words.inStock(item.stock)}`}
      testID={`inventory-row-${item.id}`}>
      <View className="flex-row items-center gap-3">
        <View className="h-14 w-14 overflow-hidden rounded-md bg-surface-muted">
          {item.image ? (
            <Image
              source={{ uri: item.image.small }}
              contentFit="cover"
              className="h-full w-full"
              accessible={false}
            />
          ) : null}
        </View>
        <View className="flex-1 gap-1">
          <Text className="text-body text-text" numberOfLines={1}>
            {item.title}
          </Text>
          {item.variantLabel ? (
            <Text className="text-caption text-text-muted">{item.variantLabel}</Text>
          ) : null}
          <View className="flex-row flex-wrap items-center gap-2">
            <StockBadge status={item.status} testID={`inventory-row-${item.id}-status`} />
            <Text className="text-caption text-text" testID={`inventory-row-${item.id}-stock`}>
              {words.inStock(item.stock)}
            </Text>
          </View>
          {item.reserved > 0 ? (
            <Text className="text-caption text-text-muted">{words.held(item.reserved)}</Text>
          ) : null}
          {!item.published ? (
            <Text className="text-caption text-text-muted">{words.notPublished}</Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Card>
  );
}
