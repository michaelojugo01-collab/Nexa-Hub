import type { OwnStore } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Badge, Button, RefreshControl, Screen, Text } from '@/components';
import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';
import { useGuideScreen, useTipWhen } from '@/features/guidance/guide';
import { GuideTarget } from '@/features/guidance/GuideTarget';
import { useAttention } from '@/features/guidance/use-attention';
import { SetupChecklist } from '@/features/launch/SetupChecklist';
import { StoreDashboard, StoreGroups } from '@/features/stores/StoreDashboard';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

import { ProductListState, useProductRows } from './product-list-state';
import { ProductTabs } from './product-tabs';
import { useMyProducts, type ProductTab } from './use-my-products';

/** Rows on the tab itself; the rest are one tap away. */
const SHOWN = 3;

/**
 * Store tab for a seller with a store: the seller hub. What needs them first, then their
 * products, then the other tools in short groups (audit, section 7).
 */
export function SellerStoreHome({ store }: { store: OwnStore }) {
  const [tab, setTab] = useState<ProductTab>('live');
  const [pulling, setPulling] = useState(false);
  const attention = useAttention();
  const list = useMyProducts(tab);
  const products = list.data?.pages.flatMap((p) => p.data) ?? [];
  const { row, sheets } = useProductRows(store);
  // Guidance: "Add your first product here" (spotlight) on a first visit with no products.
  const visit = useGuideScreen('store_tab');
  useTipWhen(
    visit,
    'store-first-product',
    tab === 'live' && !list.isPending && !list.isError && products.length === 0,
  );

  async function refresh() {
    setPulling(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.myStore }),
        list.refetch(),
      ]);
    } finally {
      setPulling(false);
    }
  }

  return (
    <Screen testID="store-screen" padded={false}>
      <ScrollView
        contentContainerClassName="gap-5 px-5 pb-8 pt-4"
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void refresh()} />}>
        <View className="flex-row items-center gap-2">
          <Text accessibilityRole="header" className="text-2xl font-display text-text">
            Your store
          </Text>
          <Badge label="Seller" variant="chrome" testID="store-seller-badge" />
        </View>
        <SetupChecklist className="-mx-5" testID="store-checklist" />
        <AnnouncementCard screen="store_tab" hold={attention !== null} />
        <StoreDashboard store={store} />

        <View testID="products-list">
          <View className="flex-row items-center justify-between">
            <Text accessibilityRole="header" className="text-lg font-display text-text">
              Products
            </Text>
            <GuideTarget name="store-add-product">
              <Button
                label="Add product"
                size="sm"
                onPress={() => router.push('/seller/products/new')}
                testID="products-add"
              />
            </GuideTarget>
          </View>
          <ProductTabs tab={tab} onChange={setTab} />
          {products.length ? (
            products.slice(0, SHOWN).map(row)
          ) : (
            <ProductListState tab={tab} list={list} noProducts={store.productCount === 0} />
          )}
          {products.length > SHOWN ? (
            <Button
              label="See all"
              variant="ghost"
              onPress={() => router.push({ pathname: '/seller/products', params: { tab } })}
              testID="products-see-all"
            />
          ) : null}
        </View>

        <StoreGroups store={store} />
      </ScrollView>
      {sheets}
    </Screen>
  );
}
