import Ionicons from '@expo/vector-icons/Ionicons';
import type { SellerServiceOrder, ServiceSalesTab } from '@nexa/api-contract';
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
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { SERVICE_STAGE } from './stage';
import { useServiceSales } from './use-services';

const words = copy.sales;
const TABS = Object.keys(words.tabs) as ServiceSalesTab[];

/** /seller/services: the seller's service orders by tab, in the server's order and counts. */
export function ServiceSalesScreen() {
  const on = useFeatureFlag('services');
  const [tab, setTab] = useState<ServiceSalesTab>('in_progress');
  const sales = useServiceSales(tab);
  // The counts come with every tab: keep the last ones while another tab loads.
  const fresh = sales.data?.pages[0]?.counts;
  const [counts, setCounts] = useState(fresh);
  if (fresh && fresh !== counts) setCounts(fresh);
  const rows = sales.data?.pages.flatMap((p) => p.data) ?? [];

  useEffect(() => {
    if (sales.isRefetchError) toast.show(words.refreshFailed, 'error');
  }, [sales.isRefetchError]);

  return (
    <Screen testID="service-sales" edges={['top', 'bottom']}>
      <View className="gap-3 pb-3">
        <View className="flex-row items-center gap-2 py-2">
          <IconButton
            icon="arrow-back"
            accessibilityLabel={words.back}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/store'))}
            className="-ml-3"
            testID="service-sales-back"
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
            testID="service-sales-tabs">
            {TABS.map((t) => (
              <Chip
                key={t}
                label={words.tabCount(words.tabs[t], counts?.[t] ?? 0)}
                selected={tab === t}
                onPress={() => setTab(t)}
                testID={`service-sales-tab-${t}`}
              />
            ))}
          </ScrollView>
        ) : null}
      </View>
      {!on ? (
        <EmptyState
          className="flex-1"
          icon="briefcase-outline"
          title={words.unavailable}
          testID="service-sales-unavailable"
        />
      ) : sales.isPending ? (
        <View className="gap-3" testID="service-sales-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </View>
      ) : sales.error && rows.length === 0 ? (
        <ErrorState
          className="flex-1"
          variant={isOfflineError(sales.error) ? 'offline' : 'error'}
          message={errorMessage(sales.error)}
          onRetry={() => void sales.refetch()}
          testID="service-sales-error"
        />
      ) : rows.length === 0 ? (
        <EmptyState
          className="flex-1"
          icon="briefcase-outline"
          title={words.empty[tab]}
          actionLabel={words.offer}
          onAction={() => router.push('/seller/products/new?q=service')}
          testID="service-sales-empty"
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
                testID="service-sales-more"
              />
            ) : undefined
          }
          testID="service-sales-list"
        />
      )}
    </Screen>
  );
}

function SaleRow({ sale }: { sale: SellerServiceOrder }) {
  const { colors } = useTheme();
  const info = sale.service;
  const stage = SERVICE_STAGE[info.stage];
  const id = `service-sales-row-${sale.id}`;
  return (
    <Card
      onPress={() => router.push({ pathname: '/seller/services/[id]', params: { id: sale.id } })}
      accessibilityLabel={words.rowLabel(info.title, info.buyer.firstName, sale.nextAction)}
      testID={id}>
      <View className="flex-row items-center gap-3">
        <View className="flex-1 gap-2">
          <View className="flex-row items-start justify-between gap-3">
            <Text className="flex-1 font-display text-label text-text" numberOfLines={2}>
              {info.title}
            </Text>
            <PriceText
              amountKobo={info.money.amount.amountKobo}
              size="sm"
              testID={`${id}-amount`}
            />
          </View>
          <Text className="text-caption text-text-muted">
            {`${info.buyer.firstName} · ${info.package.name}`}
          </Text>
          <View className="flex-row">
            <Badge
              label={stage.label}
              variant={stage.variant}
              icon={stage.icon}
              testID={`${id}-stage`}
            />
          </View>
          <Text
            className={info.late ? 'text-body-sm text-error' : 'text-body-sm text-text'}
            testID={`${id}-next`}>
            {sale.nextAction}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} accessible={false} />
      </View>
    </Card>
  );
}
