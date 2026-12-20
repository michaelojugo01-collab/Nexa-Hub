import type { OwnBroadcast } from '@nexa/api-contract';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Badge, Button, Card, EmptyState, ErrorState, Screen, Skeleton, Text } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { longDate } from './membership-ui';
import { useMyBroadcasts } from './use-broadcast';

/**
 * The creator's broadcasts (R3): what was sent, to whom and how many read it, all as the
 * server says. One primary action: a new message.
 */
export function BroadcastsScreen() {
  const list = useMyBroadcasts();
  const items = list.data?.pages.flatMap((p) => p.data) ?? [];

  let body;
  if (list.isPending) {
    body = (
      <View className="gap-3" testID="broadcasts-loading" accessibilityLabel="Loading">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </View>
    );
  } else if (list.isError && items.length === 0) {
    body = (
      <ErrorState
        variant={isOfflineError(list.error) ? 'offline' : 'error'}
        message={errorMessage(list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isRefetching}
        testID="broadcasts-error"
      />
    );
  } else if (items.length === 0) {
    body = (
      <EmptyState
        icon="megaphone-outline"
        title={copy.broadcast.empty}
        description={copy.broadcast.emptyBody}
        testID="broadcasts-empty"
      />
    );
  } else {
    body = (
      <View className="gap-3" testID="broadcasts-list">
        {items.map((b) => (
          <SentRow key={b.id} b={b} />
        ))}
        {list.hasNextPage ? (
          <Button
            label="Show more"
            variant="ghost"
            onPress={() => void list.fetchNextPage()}
            loading={list.isFetchingNextPage}
            testID="broadcasts-more"
          />
        ) : null}
      </View>
    );
  }

  return (
    <Screen
      padded={false}
      scroll
      edges={['top', 'bottom']}
      testID="broadcasts"
      footer={
        <Button
          label={copy.broadcast.new}
          onPress={() => router.push('/seller/memberships/broadcast')}
          fullWidth
          testID="broadcasts-new"
        />
      }>
      <ItemHeader title={copy.broadcast.title} testID="broadcasts-header" />
      <View className="gap-5 px-5 py-4">
        <Text className="text-body text-text-muted">{copy.broadcast.intro}</Text>
        {body}
      </View>
    </Screen>
  );
}

function SentRow({ b }: { b: OwnBroadcast }) {
  return (
    <Card className="gap-2" testID={`broadcast-${b.id}`}>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 font-display text-label text-text" numberOfLines={1}>
          {b.audienceLabel}
        </Text>
        {b.removedNote ? <Badge label={copy.posts.removedBadge} variant="error" /> : null}
      </View>
      <Text className="text-body text-text" numberOfLines={4}>
        {b.body}
      </Text>
      {b.link ? (
        <Text className="text-body-sm text-text-muted" numberOfLines={1}>
          {b.link}
        </Text>
      ) : null}
      {b.removedNote ? (
        <Text className="text-body-sm text-text" testID={`broadcast-${b.id}-removed`}>
          {b.removedNote}
        </Text>
      ) : null}
      <Text className="text-caption text-text-muted" testID={`broadcast-${b.id}-reads`}>
        {copy.broadcast.sentOn(longDate(b.sentAt))} · {copy.broadcast.reads(b.reads, b.recipients)}
      </Text>
    </Card>
  );
}
