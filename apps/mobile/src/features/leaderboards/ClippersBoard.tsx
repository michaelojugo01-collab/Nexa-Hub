import type { ClipperEntry, ClipperRank, LeaderboardHub } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Card,
  EmptyState,
  ErrorState,
  ListItem,
  RefreshControl,
  Text,
  Toggle,
} from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { cn } from '@/lib/cn';
import { toast } from '@/stores/toast-store';

import { BoardSkeleton, BoardTabs, MonthFilter } from './board-parts';
import { copy } from './copy';
import { useClipperPrivacy, useTopClippers } from './use-leaderboards';

const words = copy.clippers;

function Row({ entry: e }: { entry: ClipperEntry }) {
  return (
    <View
      accessible
      accessibilityLabel={[copy.row(e.rank, e.name), e.isMe ? copy.you : null, e.viewsLabel]
        .filter(Boolean)
        .join(', ')}
      className={cn('min-h-16 flex-row items-center gap-3 px-5 py-2', e.isMe && 'bg-surface-muted')}
      testID={`clipper-row-${e.username}`}>
      <Text variant="label" className="min-w-8 text-center text-text" numberOfLines={1}>
        {e.rank}
      </Text>
      <Avatar name={e.name} uri={e.avatarUrl} size="md" />
      <View className="flex-1">
        <Text variant="label" className="text-text" numberOfLines={1}>
          {e.name}
        </Text>
        <Text className="text-body-sm text-text-muted" numberOfLines={1}>
          @{e.username}
        </Text>
      </View>
      <Text className="text-body-sm text-text">{e.viewsLabel}</Text>
    </View>
  );
}

function Me({ me }: { me: ClipperRank }) {
  const privacy = useClipperPrivacy();
  const hidden = privacy.isPending ? privacy.variables : me.hidden;
  return (
    <Card className="gap-3" testID="clippers-me">
      <View className="gap-1">
        <Text variant="overline" className="text-text-muted">
          {copy.yourRank}
        </Text>
        <Text className="font-display text-heading text-text" testID="clippers-me-label">
          {me.label}
        </Text>
        {me.viewsLabel ? (
          <Text className="text-body-sm text-text-muted">{me.viewsLabel}</Text>
        ) : null}
      </View>
      <ListItem
        title={words.hide}
        subtitle={words.hideBody}
        right={
          <Toggle
            value={hidden}
            disabled={privacy.isPending}
            onValueChange={(on) =>
              privacy.mutate(on, { onError: (e) => toast.show(errorMessage(e), 'error') })
            }
            accessibilityLabel={words.hide}
            testID="clippers-hide"
          />
        }
        last
      />
    </Card>
  );
}

/** Top clippers (R14, D18): the server's order by checked views. Money is never shown. */
export function ClippersBoard({
  hub,
  month,
  onRefreshHub,
}: {
  hub: LeaderboardHub;
  month: string | null;
  onRefreshHub: () => void;
}) {
  const board = useTopClippers(month);
  const [pulling, setPulling] = useState(false);
  const head = board.data?.pages[0];
  return (
    <FlashList<ClipperEntry>
      testID="clippers-list"
      data={board.data?.pages.flatMap((p) => p.data) ?? []}
      keyExtractor={(e) => e.username}
      ListHeaderComponent={
        <View className="gap-4 pb-3 pt-4">
          <BoardTabs hub={hub} tab="clippers" />
          <MonthFilter hub={hub} month={month} />
          {head ? (
            <View className="gap-3 px-5">
              {head.me ? <Me me={head.me} /> : null}
              <Text className="text-body-sm text-text-muted" testID="clippers-note">
                {head.note}
              </Text>
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        board.isPending ? (
          <BoardSkeleton />
        ) : board.isError ? (
          <ErrorState
            variant={isOfflineError(board.error) ? 'offline' : 'error'}
            message={errorMessage(board.error)}
            onRetry={() => void board.refetch()}
            retrying={board.isFetching}
            testID="clippers-error"
          />
        ) : (
          <EmptyState
            icon="podium-outline"
            title={copy.empty}
            description={words.emptyBody}
            testID="clippers-empty"
          />
        )
      }
      renderItem={({ item }) => <Row entry={item} />}
      onEndReached={() => {
        if (board.hasNextPage && !board.isFetchingNextPage) void board.fetchNextPage();
      }}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={async () => {
            setPulling(true);
            onRefreshHub();
            await board.refetch();
            setPulling(false);
          }}
        />
      }
      contentContainerStyle={{ paddingBottom: spacing[6] }}
    />
  );
}
