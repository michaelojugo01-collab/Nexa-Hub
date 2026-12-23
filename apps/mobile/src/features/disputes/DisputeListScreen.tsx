import type { Dispute, DisputeListStatus } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { Pressable, View } from 'react-native';
import { spacing } from '@nexa/ui';

import { EmptyState, ErrorState, RefreshControl, Screen, Skeleton, Text } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { isOfflineError } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';

import { copy } from './copy';
import { DisputeRow } from './DisputeRow';
import { useDisputes } from './use-disputes';

const TABS: DisputeListStatus[] = ['open', 'escalated', 'closed'];

/** /disputes — Profile → My requests (buyer). */
export function MyRequestsScreen() {
  return <DisputeList role="buyer" />;
}

/** /seller/requests — refund requests and bank disputes on the seller's sales. */
export function SellerRequestsScreen() {
  return <DisputeList role="seller" />;
}

function DisputeList({ role }: { role: 'buyer' | 'seller' }) {
  const online = useOnline();
  const [tab, setTab] = useState<DisputeListStatus>('open');
  const status = role === 'seller' ? tab : undefined;
  const list = useDisputes(role, status);
  const [refreshing, setRefreshing] = useState(false);
  const items = list.data?.pages.flatMap((p) => p.data) ?? [];
  const testID = role === 'seller' ? 'seller-requests' : 'my-requests';

  let empty: ReactElement | null = null;
  if (list.isPending) {
    empty = (
      <View className="gap-3 px-5 pt-2" testID={`${testID}-loading`}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </View>
    );
  } else if (list.isError && !items.length) {
    const off = !online || isOfflineError(list.error);
    empty = (
      <ErrorState
        error={list.error}
        variant={off ? 'offline' : undefined}
        message={off ? undefined : role === 'seller' ? copy.seller.error : copy.myRequests.error}
        onRetry={() => void list.refetch()}
        retrying={list.isRefetching}
        testID={`${testID}-error`}
      />
    );
  } else if (!items.length) {
    empty = (
      <EmptyState
        icon="flag-outline"
        title={role === 'seller' ? copy.seller.emptyTitle[tab] : copy.myRequests.emptyTitle}
        description={role === 'seller' ? copy.seller.emptyBody : copy.myRequests.emptyBody}
        testID={`${testID}-empty`}
      />
    );
  }

  return (
    <Screen padded={false} edges={['top']} testID={testID}>
      <ItemHeader
        title={role === 'seller' ? copy.seller.listTitle : copy.myRequests.title}
        testID={`${testID}-header`}
      />
      {role === 'seller' ? (
        <View className="flex-row gap-2 px-5 py-2" accessibilityRole="tablist">
          {TABS.map((t) => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
              testID={`${testID}-tab-${t}`}
              className={
                tab === t
                  ? 'rounded-full bg-primary px-5 py-2'
                  : 'rounded-full bg-surface-muted px-5 py-2'
              }>
              <Text className={tab === t ? 'text-sm text-text-inverse' : 'text-sm text-text'}>
                {copy.seller.tabs[t]}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {empty ? (
        <View className="flex-1">{empty}</View>
      ) : (
        <FlashList<Dispute>
          testID={`${testID}-list`}
          data={items}
          keyExtractor={(d) => d.id}
          renderItem={({ item }) => (
            <DisputeRow
              dispute={item}
              onPress={() => router.push({ pathname: '/disputes/[id]', params: { id: item.id } })}
            />
          )}
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await list.refetch();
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
