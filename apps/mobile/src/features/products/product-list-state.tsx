import type { OwnProduct, OwnStore } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { EmptyState, ErrorState, Skeleton, Text } from '@/components';
import { ShareStoreSheet } from '@/features/stores/ShareStoreSheet';
import { errorMessage } from '@/lib/api/error-message';

import { ProductActionsSheet } from './ProductActionsSheet';
import { ProductRow } from './ProductRow';
import { PRODUCT_TABS } from './product-tabs';
import type { ProductTab, useMyProducts } from './use-my-products';

/** What a tab of the seller's products shows when it has no rows: loading, error or empty. */
export function ProductListState({
  tab,
  list,
  noProducts,
}: {
  tab: ProductTab;
  list: ReturnType<typeof useMyProducts>;
  /** The store has nothing live yet (the server's count) */
  noProducts: boolean;
}) {
  if (list.isPending) {
    return (
      <View className="gap-3 pt-3" testID="products-loading">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </View>
    );
  }
  if (list.isError) {
    return (
      <ErrorState
        error={list.error}
        message={errorMessage(list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
        testID="products-error"
      />
    );
  }
  return tab === 'live' && noProducts ? (
    <EmptyState
      icon="pricetag-outline"
      title="Add your first product"
      description="Ebooks, templates, beats, video lessons, Notion systems and more."
      actionLabel="Add product"
      onAction={() => router.push('/seller/products/new')}
      testID="dashboard-products-empty"
    />
  ) : (
    <Text className="py-8 text-center text-sm text-text-muted" testID={`products-empty-${tab}`}>
      {PRODUCT_TABS.find((t) => t.key === tab)?.empty}
    </Text>
  );
}

/** One product row, its actions sheet and the share sheet, for both product lists. */
export function useProductRows(store: OwnStore): {
  row: (product: OwnProduct) => ReactNode;
  sheets: ReactNode;
} {
  const [acting, setActing] = useState<OwnProduct | null>(null);
  const [sharing, setSharing] = useState<OwnProduct | null>(null);
  return {
    row: (product) => (
      <ProductRow
        key={product.id}
        product={product}
        onPress={() =>
          router.push({ pathname: '/seller/products/[id]', params: { id: product.id } })
        }
        onMore={() => setActing(product)}
      />
    ),
    sheets: (
      <>
        <ProductActionsSheet
          product={acting}
          onClose={() => setActing(null)}
          onShare={setSharing}
        />
        {sharing ? (
          <ShareStoreSheet
            visible
            onClose={() => setSharing(null)}
            store={store}
            product={{ slug: sharing.slug, title: sharing.title }}
          />
        ) : null}
      </>
    ),
  };
}
