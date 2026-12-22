import type { Order } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  RefreshControl,
  Skeleton,
  Text,
} from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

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
  const { colors } = useTheme();
  const info = order.service;
  if (!info) return null;
  const stage = SERVICE_STAGE[info.stage];
  const id = `library-service-${order.id}`;
  const files = info.deliveries.at(-1)?.files ?? [];
  return (
    <Card className="gap-3" testID={id}>
      <Pressable
        onPress={() => router.push({ pathname: '/orders/[id]', params: { id: order.id } })}
        accessibilityRole="button"
        accessibilityLabel={words.open(info.title, info.statusLine)}
        className="min-h-12 flex-row items-center gap-3 active:opacity-80"
        testID={`${id}-open`}>
        <View className="flex-1 gap-2">
          <View className="gap-0.5">
            <Text className="font-display text-label text-text" numberOfLines={2}>
              {info.title}
            </Text>
            <Text className="text-body-sm text-text-muted" numberOfLines={1}>
              {`${info.package.name} · ${info.seller.storeName}`}
            </Text>
            {info.retainer ? (
              <Text className="text-body-sm text-text-muted">
                {copy.order.month(info.retainer.cycle, info.retainer.periodLabel)}
              </Text>
            ) : null}
          </View>
          <Badge
            className="self-start"
            label={stage.label}
            variant={stage.variant}
            icon={stage.icon}
            testID={`${id}-stage`}
          />
          <Text className="text-body-sm text-text">{info.statusLine}</Text>
          {info.dueLabel ? (
            <Text
              className={info.late ? 'text-body-sm text-error' : 'text-body-sm text-text-muted'}>
              {info.dueLabel}
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textMuted} accessible={false} />
      </Pressable>
      {files.map((f, i) => (
        <FileRow key={f.id} orderId={order.id} file={f} testID={`${id}-file-${i}`} />
      ))}
    </Card>
  );
}
