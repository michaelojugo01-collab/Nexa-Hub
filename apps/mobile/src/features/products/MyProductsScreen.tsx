import { spacing } from '@nexa/ui';
import type { OwnStore } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, ErrorState, RefreshControl, Screen, ScreenHeader, Skeleton } from '@/components';
import { useMyStore } from '@/features/stores/use-my-store';
import { errorMessage } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { ProductListState, useProductRows } from './product-list-state';
import { PRODUCT_TABS, ProductTabs } from './product-tabs';
import { useMyProducts, type ProductTab } from './use-my-products';

function Products({ store }: { store: OwnStore }) {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<ProductTab>(
    PRODUCT_TABS.find((t) => t.key === params.tab)?.key ?? 'live',
  );
  const list = useMyProducts(tab);
  const products = list.data?.pages.flatMap((p) => p.data) ?? [];
  const { row, sheets } = useProductRows(store);
  return (
    <>
      <View className="px-5">
        <ProductTabs tab={tab} onChange={setTab} />
      </View>
      <FlashList
        testID="my-products-list"
        data={products}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <View className="px-5">{row(item)}</View>}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={list.isRefetching && !list.isFetchingNextPage}
            onRefresh={() => void list.refetch()}
          />
        }
        contentContainerStyle={{ paddingBottom: spacing[8] }}
        ListEmptyComponent={
          <View className="px-5">
            <ProductListState tab={tab} list={list} noProducts={store.productCount === 0} />
          </View>
        }
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <View className="items-center py-4">
              <ActivityIndicator color={colors.textMuted} />
            </View>
          ) : null
        }
      />
      {sheets}
    </>
  );
}

/** /seller/products: every product of the seller, by tab, 20 at a time. */
export function MyProductsScreen() {
  const store = useMyStore(true);
  return (
    <Screen
      testID="my-products"
      padded={false}
      edges={['top', 'bottom']}
      footer={
        <Button
          label="Add product"
          fullWidth
          onPress={() => router.push('/seller/products/new')}
          testID="my-products-add"
        />
      }>
      <ScreenHeader title="Products" fallback="/store" testID="my-products-header" />
      {store.data ? (
        <Products store={store.data} />
      ) : store.isError ? (
        <ErrorState
          className="flex-1"
          error={store.error}
          message={errorMessage(store.error)}
          onRetry={() => void store.refetch()}
          testID="my-products-error"
        />
      ) : (
        <View className="gap-3 px-5 pt-3" testID="my-products-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </View>
      )}
    </Screen>
  );
}
