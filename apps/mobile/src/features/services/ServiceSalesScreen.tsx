import type { SellerServiceOrder, ServiceSalesTab } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';

import { Button, Chip, EmptyState, ErrorState, Screen, ScreenHeader, Skeleton } from '@/components';
import { NotAvailableScreen } from '@/features/flags/NotAvailableScreen';
import { OrderCard } from '@/features/orders/OrderCard';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useWorkTab } from '@/lib/use-work-tab';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { SERVICE_STAGE } from './stage';
import { useServiceSales } from './use-services';

const words = copy.sales;
const TABS = Object.keys(words.tabs) as ServiceSalesTab[];
/** Where the seller has something to do first, then what waits for the buyer. */
const WORK: ServiceSalesTab[] = [
  'in_progress',
  'revisions',
  'disputed',
  'needs_requirements',
  'delivered',
  'completed',
];

/** /seller/services: the seller's service orders by tab, in the server's order and counts. */
export function ServiceSalesScreen() {
  const on = useFeatureFlag('services');
  const { tab, choose, settle } = useWorkTab<ServiceSalesTab>('in_progress', WORK);
  const sales = useServiceSales(tab);
  // The counts come with every tab: keep the last ones while another tab loads.
  const fresh = sales.data?.pages[0]?.counts;
  const [counts, setCounts] = useState(fresh);
  if (fresh && fresh !== counts) setCounts(fresh);
  settle(fresh);
  const rows = sales.data?.pages.flatMap((p) => p.data) ?? [];

  useEffect(() => {
    if (sales.isRefetchError) toast.show(words.refreshFailed, 'error');
  }, [sales.isRefetchError]);

  if (!on) return <NotAvailableScreen testID="service-sales-unavailable" />;
  return (
    <Screen testID="service-sales" edges={['top', 'bottom']}>
      <View className="gap-3 pb-3">
        <ScreenHeader
          title={words.title}
          fallback="/store"
          className="-mx-5"
          testID="service-sales-header"
          backTestID="service-sales-back"
        />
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
                onPress={() => choose(t)}
                testID={`service-sales-tab-${t}`}
              />
            ))}
          </ScrollView>
        ) : null}
      </View>
      {sales.isPending ? (
        <View className="gap-3" testID="service-sales-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </View>
      ) : sales.error && rows.length === 0 ? (
        <ErrorState
          className="flex-1"
          error={sales.error}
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
  const info = sale.service;
  return (
    <OrderCard
      title={info.title}
      meta={`${info.buyer.firstName} · ${info.package.name}`}
      amountKobo={info.money.amount.amountKobo}
      status={SERVICE_STAGE[info.stage]}
      line={info.late ? null : sale.nextAction}
      due={info.late ? { label: sale.nextAction, late: true } : null}
      accessibilityLabel={words.rowLabel(info.title, info.buyer.firstName, sale.nextAction)}
      onPress={() => router.push({ pathname: '/seller/services/[id]', params: { id: sale.id } })}
      testID={`service-sales-row-${sale.id}`}
    />
  );
}
