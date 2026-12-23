import type { StockMovement } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';

import { useRule } from '@/features/guidance/use-explainers';
import { Button, EmptyState, ErrorState, IconButton, Screen, Skeleton, Text } from '@/components';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

import { AdjustStockSheet } from './AdjustStockSheet';
import { copy } from './copy';
import { StockBadge } from './InventoryScreen';
import { useInventory, useStockMovements } from './use-physical';

const words = copy.stock;

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** "+3" / "−2": the server's change, with its sign written out (no maths). */
const signed = (delta: number) => (delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '0');

/** /seller/inventory/[id]: one stock row, its history and Change stock. */
export function StockItemScreen() {
  const hold = useRule('stock_hold');
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('physicalProducts');
  // There is no single-row endpoint: the row comes from the inventory pages (opened from a
  // notification, the pages load until it's found).
  const inventory = useInventory('all');
  const item = inventory.data?.pages.flatMap((p) => p.data).find((i) => i.id === id);
  const movements = useStockMovements(on ? id : '');
  const [adjusting, setAdjusting] = useState(false);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = inventory;

  useEffect(() => {
    if (!item && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [item, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const header = (
    <View className="flex-row items-center gap-2 py-2">
      <IconButton
        icon="arrow-back"
        accessibilityLabel={copy.editor.back}
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace('/seller/inventory' as never)
        }
        className="-ml-3"
        testID="stock-back"
      />
      <Text
        className="flex-1 font-display text-title uppercase text-text"
        accessibilityRole="header">
        {words.title}
      </Text>
    </View>
  );

  if (!on) {
    return (
      <Screen testID="stock-item" edges={['top', 'bottom']}>
        {header}
        <EmptyState
          className="flex-1"
          icon="cube-outline"
          title={copy.inventory.unavailable}
          testID="stock-unavailable"
        />
      </Screen>
    );
  }
  if (inventory.isPending || (!item && (hasNextPage || isFetchingNextPage))) {
    return (
      <Screen testID="stock-item" edges={['top', 'bottom']}>
        {header}
        <View className="gap-3" testID="stock-loading">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </View>
      </Screen>
    );
  }
  if (inventory.error && !item) {
    return (
      <Screen testID="stock-item" edges={['top', 'bottom']}>
        {header}
        <ErrorState
          className="flex-1"
          error={inventory.error}
          message={errorMessage(inventory.error)}
          onRetry={() => void inventory.refetch()}
          testID="stock-error"
        />
      </Screen>
    );
  }
  if (!item) {
    return (
      <Screen testID="stock-item" edges={['top', 'bottom']}>
        {header}
        <EmptyState
          className="flex-1"
          icon="cube-outline"
          title={words.notFound}
          testID="stock-not-found"
        />
      </Screen>
    );
  }

  const list = movements.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen
      testID="stock-item"
      edges={['top', 'bottom']}
      footer={
        <Button
          label={words.adjust}
          onPress={() => setAdjusting(true)}
          fullWidth
          testID="stock-adjust"
        />
      }>
      {header}
      <View className="gap-2 pb-4">
        <Text className="text-body-lg text-text" testID="stock-title">
          {item.variantLabel ? `${item.title}, ${item.variantLabel}` : item.title}
        </Text>
        <View className="flex-row flex-wrap items-center gap-2">
          <StockBadge status={item.status} testID="stock-status" />
          <Text className="text-body text-text" testID="stock-count">
            {copy.inventory.inStock(item.stock)}
          </Text>
        </View>
        {item.reserved > 0 ? (
          <View className="gap-1">
            <Text className="text-caption text-text" testID="stock-held">
              {copy.inventory.held(item.reserved)}
            </Text>
            <Text className="text-caption text-text-muted">
              {[words.heldNote, hold].filter(Boolean).join(' ')}
            </Text>
          </View>
        ) : null}
      </View>
      <Text className="font-display text-subheading uppercase text-text" accessibilityRole="header">
        {words.history}
      </Text>
      {movements.isPending ? (
        <View className="gap-3 pt-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </View>
      ) : movements.error && list.length === 0 ? (
        <ErrorState
          error={movements.error}
          message={errorMessage(movements.error)}
          onRetry={() => void movements.refetch()}
          testID="stock-history-error"
        />
      ) : list.length === 0 ? (
        <Text className="pt-3 text-body-sm text-text-muted" testID="stock-history-empty">
          {words.historyEmpty}
        </Text>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(m) => m.id}
          renderItem={({ item: m }) => <MovementRow movement={m} />}
          contentContainerClassName="pb-8"
          ListFooterComponent={
            movements.hasNextPage ? (
              <Button
                label={copy.inventory.loadMore}
                variant="ghost"
                loading={movements.isFetchingNextPage}
                onPress={() => void movements.fetchNextPage()}
                testID="stock-history-more"
              />
            ) : undefined
          }
          testID="stock-history"
        />
      )}
      <AdjustStockSheet
        key={item.id}
        item={item}
        visible={adjusting}
        onClose={() => setAdjusting(false)}
      />
    </Screen>
  );
}

function MovementRow({ movement }: { movement: StockMovement }) {
  return (
    <View
      className="flex-row items-center gap-3 border-b border-border py-3"
      testID={`stock-move-${movement.id}`}>
      <Text className="w-12 font-display text-subheading text-text">{signed(movement.delta)}</Text>
      <View className="flex-1 gap-1">
        <Text className="text-body text-text">{copy.reasons[movement.reason]}</Text>
        {movement.note ? (
          <Text className="text-caption text-text-muted">{movement.note}</Text>
        ) : null}
        <Text className="text-caption text-text-muted">
          {words.by(movement.by, when(movement.createdAt))}
        </Text>
      </View>
      <Text className="text-caption text-text-muted">{words.after(movement.stockAfter)}</Text>
    </View>
  );
}
