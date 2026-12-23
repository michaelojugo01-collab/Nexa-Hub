import type { LeaderboardEntry, LeaderboardHub, LeaderboardPage } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, EmptyState, ErrorState, RefreshControl, Text } from '@/components';
import { openStore } from '@/features/discover/navigation';
import { Amount } from '@/features/earnings/Amount';
import { track } from '@/lib/analytics';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { BoardSkeleton, Filters, MonthFilter } from './board-parts';
import { copy } from './copy';
import { LeaderboardRow } from './LeaderboardRow';
import { useEarnerLeaderboard } from './use-leaderboards';

function MyRankCard({ me }: { me: NonNullable<LeaderboardPage['me']> }) {
  return (
    <Card className="gap-2" testID="leaderboards-me">
      <Text variant="overline" className="text-text-muted">
        {copy.yourRank}
      </Text>
      <View className="flex-row items-center gap-3">
        <Text className="flex-1 font-display text-heading text-text" testID="leaderboards-me-label">
          {me.label}
        </Text>
        {me.amount ? <Amount value={me.amount} testID="leaderboards-me-amount" /> : null}
      </View>
      {me.amount ? (
        <Text className="text-caption text-text-muted" testID="leaderboards-me-visibility">
          {me.amountPublic ? copy.everyoneSees : copy.onlyYou}
        </Text>
      ) : null}
      <Button
        label={copy.privacyLink}
        variant="secondary"
        size="sm"
        className="self-start"
        onPress={() => router.push('/leaderboards/privacy')}
        testID="leaderboards-privacy"
      />
    </Card>
  );
}

/** Top earners (R12): ranks and the amounts people choose to show, in the server’s order. */
export function EarnersBoard({
  hub,
  month,
  onRefreshHub,
}: {
  hub: LeaderboardHub;
  month: string | null;
  onRefreshHub: () => void;
}) {
  const params = useLocalSearchParams<{ category?: string }>();
  const category = hub.categories.find((c) => c.slug === params.category)?.slug ?? null;
  const board = useEarnerLeaderboard(month, category);
  const [pulling, setPulling] = useState(false);
  const head = board.data?.pages[0];
  const rows = board.data?.pages.flatMap((p) => p.data) ?? [];

  useEffect(() => {
    if (month) track('leaderboard_viewed', { month, category });
  }, [month, category]);

  const header = (
    <View className="gap-4 pb-3 pt-1">
      <View className="gap-2">
        <MonthFilter hub={hub} month={month} />
        <Filters
          label={copy.category}
          options={[
            { key: null, label: copy.all },
            ...hub.categories.map((c) => ({ key: c.slug, label: c.name })),
          ]}
          value={category}
          onChange={(key) => router.setParams({ category: key ?? undefined })}
          testID="leaderboards-category"
        />
      </View>
      {head ? (
        <View className="gap-3 px-5">
          {head.me ? <MyRankCard me={head.me} /> : null}
          <Text className="text-body-sm text-text-muted" testID="leaderboards-note">
            {head.note}
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <FlashList<LeaderboardEntry>
      testID="leaderboards-list"
      data={rows}
      keyExtractor={(r) => r.store.id}
      ListHeaderComponent={header}
      ListEmptyComponent={
        board.isPending ? (
          <BoardSkeleton />
        ) : board.isError ? (
          <ErrorState
            variant={isOfflineError(board.error) ? 'offline' : 'error'}
            message={errorMessage(board.error)}
            onRetry={() => void board.refetch()}
            retrying={board.isFetching}
            testID="leaderboards-error"
          />
        ) : (
          <EmptyState
            icon="podium-outline"
            title={copy.empty}
            description={copy.emptyBody}
            testID="leaderboards-empty"
          />
        )
      }
      renderItem={({ item }) => (
        <LeaderboardRow
          entry={item}
          onPress={() => openStore(item.store.slug, 'discover')}
          testID={`leaderboard-row-${item.store.slug}`}
        />
      )}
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
