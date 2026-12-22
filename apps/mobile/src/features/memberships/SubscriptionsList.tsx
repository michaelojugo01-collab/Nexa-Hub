import Ionicons from '@expo/vector-icons/Ionicons';
import type { Subscription } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { spacing } from '@nexa/ui';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  Appear,
  Avatar,
  Badge,
  EmptyState,
  ErrorState,
  RefreshControl,
  Skeleton,
  Text,
} from '@/components';
import { isOfflineError } from '@/lib/api/error-message';
import { useEntrance } from '@/lib/motion/use-entrance';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { longDate, statusBadge } from './membership-ui';
import { useMySubscriptions } from './use-memberships';

/**
 * Library → Subscriptions (R3): the fan's memberships in the server's order, each with its
 * state, the server's notice and the one date that matters now. Tapping opens Manage.
 */
export function SubscriptionsList({ testID = 'library-subscriptions' }: { testID?: string }) {
  const subs = useMySubscriptions();
  const items = useMemo(() => subs.data?.pages.flatMap((p) => p.data) ?? [], [subs.data]);
  const entrance = useEntrance(subs.data !== undefined);
  const [refreshing, setRefreshing] = useState(false);

  if (subs.isPending) {
    return (
      <View className="gap-3 px-5 pt-2" testID={`${testID}-loading`} accessibilityLabel="Loading">
        {[0, 1, 2].map((i) => (
          <View key={i} className="flex-row gap-3">
            <Skeleton className="h-12 w-12 rounded-full" />
            <View className="flex-1 gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </View>
          </View>
        ))}
      </View>
    );
  }
  if (subs.isError && !items.length) {
    return (
      <ErrorState
        variant={isOfflineError(subs.error) ? 'offline' : 'error'}
        onRetry={() => void subs.refetch()}
        retrying={subs.isRefetching}
        testID={`${testID}-error`}
      />
    );
  }
  if (!items.length) {
    return (
      <EmptyState
        icon="repeat-outline"
        title={copy.library.emptyTitle}
        description={copy.library.emptyBody}
        testID="library-empty-subscriptions"
      />
    );
  }
  return (
    <FlashList<Subscription>
      testID={testID}
      data={items}
      keyExtractor={(s) => s.id}
      renderItem={({ item, index }) => (
        <Appear index={entrance(index)}>
          <SubscriptionRow sub={item} />
        </Appear>
      )}
      onEndReached={() => {
        if (subs.hasNextPage && !subs.isFetchingNextPage) void subs.fetchNextPage();
      }}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await subs.refetch();
            setRefreshing(false);
          }}
        />
      }
      contentContainerStyle={{ paddingBottom: spacing[6] }}
    />
  );
}

/** The one date a fan needs now: when to pay, when access ends, or when it renews. */
function dateLine(s: Subscription): string | null {
  if (s.status === 'past_due' && s.notice?.payBy)
    return copy.library.payBy(longDate(s.notice.payBy));
  if (s.status === 'cancelled_active' && s.accessEndsAt)
    return copy.library.accessUntil(longDate(s.accessEndsAt));
  if (s.nextRenewalAt && (s.status === 'active' || s.status === 'renewing'))
    return copy.library.renews(longDate(s.nextRenewalAt));
  return null;
}

function SubscriptionRow({ sub }: { sub: Subscription }) {
  const { colors } = useTheme();
  const date = dateLine(sub);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/memberships/[id]', params: { id: sub.id } })}
      accessibilityRole="button"
      accessibilityLabel={
        sub.service ? copy.retainer.open(sub.service.title) : copy.library.open(sub.store.name)
      }
      testID={`subscription-row-${sub.id}`}
      className="min-h-12 flex-row items-center gap-3 px-5 py-3 active:bg-surface-muted">
      <Avatar uri={sub.store.avatarUrl} name={sub.store.name} size="md" />
      <View className="flex-1 gap-1">
        <Text className="font-display text-label text-text" numberOfLines={1}>
          {sub.service?.title ?? sub.store.name}
        </Text>
        <Text className="text-body-sm text-text-muted" numberOfLines={1}>
          {sub.tier.name}
          {date ? ` · ${date}` : ''}
        </Text>
        <Badge {...statusBadge(sub.status)} testID={`subscription-row-${sub.id}-status`} />
        {sub.notice && sub.notice.tone === 'warning' ? (
          <Text
            className="text-body-sm text-text"
            numberOfLines={2}
            testID={`subscription-row-${sub.id}-notice`}>
            {sub.notice.message}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}
