import type { LeaderboardEntry, LeaderboardHub, LeaderboardPage } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, EmptyState, ErrorState, RefreshControl, Screen, Text } from '@/components';
import { openStore } from '@/features/discover/navigation';
import { Amount } from '@/features/earnings/Amount';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { track } from '@/lib/analytics';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

import { BoardSkeleton, BoardTabs, Filters, MonthFilter } from './board-parts';
import { ClippersBoard } from './ClippersBoard';
import { copy } from './copy';
import { LeaderboardRow } from './LeaderboardRow';
import { useEarnerLeaderboard, useLeaderboardHub } from './use-leaderboards';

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

/** The tab and month in the route; each tab is its own list. */
function Board(props: { hub: LeaderboardHub; onRefreshHub: () => void }) {
  const { hub } = props;
  const params = useLocalSearchParams<{ tab?: string; month?: string }>();
  const tab = hub.tabs.find((t) => t.key === params.tab) ?? hub.tabs[0]!;
  const month =
    hub.months.find((m) => m.key === params.month)?.key ??
    hub.months.find((m) => m.current)?.key ??
    null;
  return tab.key === 'clippers' ? (
    <ClippersBoard {...props} month={month} />
  ) : (
    <EarnersBoard {...props} month={month} />
  );
}

function EarnersBoard({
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
    <View className="gap-4 pb-3 pt-4">
      <BoardTabs hub={hub} tab="earners" />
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

/**
 * /leaderboards (R12, from Discover). The tabs are the server's: each has its own release flag,
 * and with one tab there is no tab bar. Ranks and amounts are shown in the server's order.
 */
export function LeaderboardsScreen() {
  const on = useFeatureFlag('earnerLeaderboards');
  const hub = useLeaderboardHub();
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);

  return (
    <Screen padded={false} edges={['top']} testID="leaderboards-screen">
      <ItemHeader
        title={copy.title}
        testID="leaderboards-header"
        right={
          on ? (
            <InfoButton
              explainer="leaderboard_privacy"
              className="-mr-3"
              testID="leaderboards-info"
            />
          ) : undefined
        }
      />
      {!on || hub.data?.tabs.length === 0 ? (
        <EmptyState icon="podium-outline" title={copy.off} testID="leaderboards-off" />
      ) : hub.data ? (
        <Board hub={hub.data} onRefreshHub={() => void hub.refetch()} />
      ) : hub.isError ? (
        <ErrorState
          variant={isOfflineError(hub.error) ? 'offline' : 'error'}
          message={errorMessage(hub.error)}
          onRetry={() => void hub.refetch()}
          retrying={hub.isFetching}
          testID="leaderboards-hub-error"
        />
      ) : (
        <BoardSkeleton />
      )}
    </Screen>
  );
}
