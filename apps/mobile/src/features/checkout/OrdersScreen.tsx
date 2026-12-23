import type { Order, OrderFilter } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { spacing } from '@nexa/ui';

import {
  Appear,
  EmptyState,
  ErrorState,
  RefreshControl,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { useEntrance } from '@/lib/motion/use-entrance';
import { isOfflineError } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';
import { ItemHeader } from '@/features/library/ItemHeader';

import { OrderRow } from './OrderRow';
import { useOrders } from './use-orders';

const filters: { key: OrderFilter | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'paid', label: 'Paid' },
  { key: 'pending', label: 'Pending' },
  { key: 'failed', label: 'Failed' },
  { key: 'refunded', label: 'Refunded' },
];

/** Order history (Profile → Orders). */
export function OrdersScreen() {
  const online = useOnline();
  const [filter, setFilter] = useState<OrderFilter | 'all'>('all');
  const orders = useOrders(filter);
  const [refreshing, setRefreshing] = useState(false);
  const items = orders.data?.pages.flatMap((p) => p.data) ?? [];
  const entrance = useEntrance(orders.data !== undefined);

  let empty: ReactElement | null = null;
  if (orders.isPending) {
    empty = (
      <View className="gap-3 px-5 pt-2" testID="orders-loading">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </View>
    );
  } else if (orders.isError && !items.length) {
    const off = !online || isOfflineError(orders.error);
    empty = (
      <ErrorState
        error={orders.error}
        variant={off ? 'offline' : undefined}
        message={off ? undefined : orders.error.message}
        onRetry={() => void orders.refetch()}
        retrying={orders.isRefetching}
        testID="orders-error"
      />
    );
  } else if (!items.length) {
    empty = (
      <EmptyState
        icon="receipt-outline"
        title={filter === 'all' ? 'No orders yet' : 'Nothing here'}
        description={
          filter === 'all' ? 'Things you buy and their receipts show up here.' : undefined
        }
        actionLabel={filter === 'all' ? 'Discover' : undefined}
        onAction={filter === 'all' ? () => router.navigate('/discover') : undefined}
        testID="orders-empty"
      />
    );
  }

  return (
    <Screen padded={false} edges={['top']} testID="orders-screen">
      <ItemHeader title="Orders" testID="orders-header" />
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 px-5 py-2"
          accessibilityRole="tablist">
          {filters.map((f) => (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === f.key }}
              testID={`orders-filter-${f.key}`}
              className={
                filter === f.key
                  ? 'rounded-full bg-primary px-5 py-2'
                  : 'rounded-full bg-surface-muted px-5 py-2'
              }>
              <Text
                className={filter === f.key ? 'text-sm text-text-inverse' : 'text-sm text-text'}>
                {f.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {empty ? (
        <View className="flex-1">{empty}</View>
      ) : (
        <FlashList<Order>
          testID="orders-list"
          data={items}
          keyExtractor={(o) => o.id}
          renderItem={({ item, index }) => (
            <Appear index={entrance(index)}>
              <View className="px-5 pb-3">
                <OrderRow order={item} onPress={() => router.push(`/orders/${item.id}`)} />
              </View>
            </Appear>
          )}
          onEndReached={() => {
            if (orders.hasNextPage && !orders.isFetchingNextPage) void orders.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await orders.refetch();
                setRefreshing(false);
              }}
            />
          }
          contentContainerStyle={{ paddingBottom: spacing[6] }}
        />
      )}
    </Screen>
  );
}
