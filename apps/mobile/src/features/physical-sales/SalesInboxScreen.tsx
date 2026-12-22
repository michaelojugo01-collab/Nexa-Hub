import Ionicons from '@expo/vector-icons/Ionicons';
import type { SellerOrder, SellerOrderTab } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  IconButton,
  PriceText,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { STAGE } from '@/features/physical-checkout/stage';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { salesCopy as words } from './copy';
import { usePhysicalSales } from './use-physical-sales';

const TABS: SellerOrderTab[] = [
  'to_accept',
  'to_pack',
  'to_dispatch',
  'in_transit',
  'delivered',
  'returns',
  'done',
];

/** /seller/orders: the seller's physical orders by tab, in the server's order, with its counts. */
export function SalesInboxScreen() {
  const on = useFeatureFlag('physicalOrders');
  const [tab, setTab] = useState<SellerOrderTab>('to_accept');
  const sales = usePhysicalSales(tab);
  const counts = sales.data?.pages[0]?.counts;
  const rows = sales.data?.pages.flatMap((p) => p.data) ?? [];

  useEffect(() => {
    if (sales.isRefetchError) toast.show(words.refreshFailed, 'error');
  }, [sales.isRefetchError]);

  const header = (
    <View className="gap-3 pb-3">
      <View className="flex-row items-center gap-2 py-2">
        <IconButton
          icon="arrow-back"
          accessibilityLabel={words.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/store'))}
          className="-ml-3"
          testID="sales-back"
        />
        <Text
          className="flex-1 font-display text-title uppercase text-text"
          accessibilityRole="header">
          {words.title}
        </Text>
      </View>
      {on ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="-mx-5"
          contentContainerClassName="gap-2 px-5"
          testID="sales-tabs">
          {TABS.map((t) => (
            <Chip
              key={t}
              label={words.tabCount(words.tabs[t], counts?.[t] ?? 0)}
              selected={tab === t}
              onPress={() => setTab(t)}
              testID={`sales-tab-${t}`}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  if (!on) {
    return (
      <Screen testID="sales" edges={['top', 'bottom']}>
        {header}
        <EmptyState
          className="flex-1"
          icon="cube-outline"
          title={words.unavailable}
          testID="sales-unavailable"
        />
      </Screen>
    );
  }

  return (
    <Screen testID="sales" edges={['top', 'bottom']}>
      {header}
      {sales.isPending ? (
        <View className="gap-3" testID="sales-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </View>
      ) : sales.error && rows.length === 0 ? (
        <ErrorState
          className="flex-1"
          variant={isOfflineError(sales.error) ? 'offline' : 'error'}
          message={errorMessage(sales.error)}
          onRetry={() => void sales.refetch()}
          testID="sales-error"
        />
      ) : rows.length === 0 ? (
        <EmptyState
          className="flex-1"
          icon="receipt-outline"
          title={words.empty[tab]}
          testID="sales-empty"
        />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(s) => s.id}
          contentContainerClassName="gap-3 pb-8"
          renderItem={({ item }) => <SaleRow sale={item} />}
          onRefresh={() => void sales.refetch()}
          refreshing={sales.isRefetching && !sales.isFetchingNextPage}
          ListFooterComponent={
            sales.hasNextPage ? (
              <Button
                label={words.loadMore}
                variant="ghost"
                loading={sales.isFetchingNextPage}
                onPress={() => void sales.fetchNextPage()}
                testID="sales-more"
              />
            ) : undefined
          }
          testID="sales-list"
        />
      )}
    </Screen>
  );
}

function SaleRow({ sale }: { sale: SellerOrder }) {
  const { colors } = useTheme();
  const stage = STAGE[sale.stage];
  const first = sale.lines[0];
  const others = sale.lines.length - 1;
  const id = `sales-row-${sale.id}`;
  return (
    <Card
      onPress={() => router.push({ pathname: '/seller/orders/[id]', params: { id: sale.id } })}
      accessibilityLabel={words.rowLabel(sale.number, sale.buyerFirstName, sale.statusLine)}
      testID={id}>
      <View className="flex-row items-start gap-3">
        <View className="flex-1 gap-1">
          <View className="flex-row items-center justify-between gap-2">
            <Text className="font-display text-label uppercase text-text-muted">{sale.number}</Text>
            <PriceText amountKobo={sale.total.amountKobo} size="sm" testID={`${id}-total`} />
          </View>
          <Text className="text-body text-text" numberOfLines={1}>
            {first ? `${first.quantity} × ${first.title}` : ''}
          </Text>
          {others > 0 ? (
            <Text className="text-caption text-text-muted">{words.moreItems(others)}</Text>
          ) : null}
          <Text className="text-caption text-text-muted">
            {sale.buyerArea ? `${sale.buyerFirstName} · ${sale.buyerArea}` : sale.buyerFirstName}
          </Text>
          <View className="flex-row">
            <Badge
              label={stage.label}
              variant={stage.variant}
              icon={stage.icon}
              testID={`${id}-stage`}
            />
          </View>
          <Text className="text-body-sm text-text" testID={`${id}-line`}>
            {sale.statusLine}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Card>
  );
}
