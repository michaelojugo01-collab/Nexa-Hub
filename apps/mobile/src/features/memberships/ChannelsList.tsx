import type { Channel } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Appear, Avatar, EmptyState, ErrorState, Skeleton, Text } from '@/components';
import { listTime } from '@/features/chat/chat-ui';
import { isOfflineError } from '@/lib/api/error-message';
import { useEntrance } from '@/lib/motion/use-entrance';

import { copy } from './copy';
import { useChannels } from './use-broadcast';

/**
 * The Messages tab's "Creators" folder (R3, behind `broadcast`): one row per creator whose
 * updates this fan gets, with the server's unread count. Opening one is read only.
 */
export function ChannelsList() {
  const list = useChannels();
  const items = list.data?.pages.flatMap((p) => p.data) ?? [];
  const entrance = useEntrance(list.data !== undefined);

  if (list.isPending) {
    return (
      <View className="gap-3 px-5 pt-2" testID="channels-loading">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </View>
    );
  }
  if (list.isError && items.length === 0) {
    return (
      <ErrorState
        variant={isOfflineError(list.error) ? 'offline' : 'error'}
        message={copy.channels.error}
        onRetry={() => void list.refetch()}
        retrying={list.isRefetching}
        testID="channels-error"
      />
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState
        icon="megaphone-outline"
        title={copy.channels.empty}
        description={copy.channels.emptyBody}
        testID="channels-empty"
      />
    );
  }
  return (
    <FlashList<Channel>
      testID="channels-list"
      data={items}
      keyExtractor={(c) => c.store.slug}
      renderItem={({ item, index }) => (
        <Appear index={entrance(index)}>
          <ChannelRow c={item} />
        </Appear>
      )}
      onEndReached={() => {
        if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
      }}
      contentContainerStyle={{ paddingBottom: spacing[6] }}
    />
  );
}

function ChannelRow({ c }: { c: Channel }) {
  const unread = c.unread > 0;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/channels/[slug]', params: { slug: c.store.slug } })}
      accessibilityRole="button"
      accessibilityLabel={`${c.store.name}${unread ? `, ${copy.channels.unread(c.unread)}` : ''}`}
      className="min-h-12 flex-row items-center gap-3 px-5 py-3"
      testID={`channel-${c.store.slug}`}>
      <Avatar name={c.store.name} uri={c.store.avatarUrl} size="md" />
      <View className="flex-1 gap-1">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="flex-1 font-display text-label text-text" numberOfLines={1}>
            {c.store.name}
          </Text>
          {c.lastMessage ? (
            <Text className="text-caption text-text-muted">{listTime(c.lastMessage.sentAt)}</Text>
          ) : null}
        </View>
        <View className="flex-row items-center justify-between gap-2">
          <Text
            className={
              unread ? 'flex-1 text-body-sm text-text' : 'flex-1 text-body-sm text-text-muted'
            }
            numberOfLines={1}>
            {c.lastMessage?.preview ?? copy.channels.noMessages}
          </Text>
          {unread ? (
            <View
              className="min-w-5 items-center rounded-full bg-primary px-1.5"
              testID={`channel-${c.store.slug}-unread`}>
              <Text className="font-display text-caption text-text-inverse">{c.unread}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
