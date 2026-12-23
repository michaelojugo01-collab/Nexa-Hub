import type { Order } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';

import { Button, Chip, EmptyState, ErrorState, RefreshControl, Skeleton } from '@/components';
import { OrderCard } from '@/features/orders/OrderCard';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { FileRow } from './OrderFiles';
import { SERVICE_STAGE } from './stage';
import { useMyServiceOrders } from './use-services';

const words = copy.library;

/**
 * Library → Services (R9): the buyer's service orders, active or past (the server's split and
 * order), each with where it is and the files of the latest delivery.
 */
export function MyServiceOrders({ testID = 'library-services' }: { testID?: string }) {
  const [state, setState] = useState<'active' | 'past'>('active');
  const orders = useMyServiceOrders(state);
  const [pulling, setPulling] = useState(false);
  const rows = orders.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <View className="flex-1" testID={testID}>
      <View className="flex-row gap-2 px-5 pb-3">
        {(['active', 'past'] as const).map((s) => (
          <Chip
            key={s}
            label={words[s]}
            selected={state === s}
            onPress={() => setState(s)}
            testID={`${testID}-${s}`}
          />
        ))}
      </View>
      {orders.isPending ? (
        <View className="gap-3 px-5" testID={`${testID}-loading`} accessibilityLabel="Loading">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </View>
      ) : orders.isError && !rows.length ? (
        <ErrorState
          variant={isOfflineError(orders.error) ? 'offline' : 'error'}
          message={errorMessage(orders.error)}
          onRetry={() => void orders.refetch()}
          retrying={orders.isRefetching}
          testID={`${testID}-error`}
        />
      ) : !rows.length ? (
        <EmptyState
          icon="briefcase-outline"
          title={state === 'active' ? words.emptyActive : words.emptyPast}
          description={state === 'active' ? words.emptyActiveBody : words.emptyPastBody}
          actionLabel={words.discover}
          onAction={() => router.navigate('/discover')}
          testID="library-empty-services"
        />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(o) => o.id}
          contentContainerClassName="gap-3 px-5 pb-8"
          renderItem={({ item }) => <ServiceOrderRow order={item} />}
          refreshControl={
            <RefreshControl
              refreshing={pulling}
              onRefresh={async () => {
                setPulling(true);
                await orders.refetch();
                setPulling(false);
              }}
            />
          }
          ListFooterComponent={
            orders.hasNextPage ? (
              <Button
                label={words.more}
                variant="ghost"
                loading={orders.isFetchingNextPage}
                onPress={() => void orders.fetchNextPage()}
                testID={`${testID}-more`}
              />
            ) : undefined
          }
        />
      )}
    </View>
  );
}

function ServiceOrderRow({ order }: { order: Order }) {
  const info = order.service;
  if (!info) return null;
  const id = `library-service-${order.id}`;
  const files = info.deliveries.at(-1)?.files ?? [];
  return (
    <OrderCard
      title={info.title}
      meta={`${info.package.name} · ${info.seller.storeName}`}
      extra={
        info.retainer ? copy.order.month(info.retainer.cycle, info.retainer.periodLabel) : null
      }
      status={SERVICE_STAGE[info.stage]}
      line={info.statusLine}
      due={info.dueLabel ? { label: info.dueLabel, late: info.late } : null}
      accessibilityLabel={words.open(info.title, info.statusLine)}
      onPress={() => router.push({ pathname: '/orders/[id]', params: { id: order.id } })}
      testID={id}>
      {files.length
        ? files.map((f, i) => (
            <FileRow key={f.id} orderId={order.id} file={f} testID={`${id}-file-${i}`} />
          ))
        : null}
    </OrderCard>
  );
}
