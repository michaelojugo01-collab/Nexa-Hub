import type { LeaderboardEntry, LeaderboardHub, LeaderboardPage } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  RefreshControl,
  Screen,
  SegmentedControl,
  Skeleton,
  Text,
} from '@/components';
import { openStore } from '@/features/discover/navigation';
import { Amount } from '@/features/earnings/Amount';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { track } from '@/lib/analytics';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

import { copy } from './copy';
import { LeaderboardRow } from './LeaderboardRow';
import { useEarnerLeaderboard, useLeaderboardHub } from './use-leaderboards';

const ROWS = [0, 1, 2, 3, 4, 5];

function BoardSkeleton() {
  return (
    <View className="gap-3 px-5 py-2" testID="leaderboards-loading">
      <Skeleton className="h-24 w-full rounded-lg" />
      {ROWS.map((i) => (
        <Skeleton key={i} className="h-14 w-full rounded-md" />
      ))}
    </View>
  );
}

/** One row of filter chips (months, categories). */
function Filters({
  label,
  options,
  value,
  onChange,
  testID,
}: {
  label: string;
  options: { key: string | null; label: string }[];
  value: string | null;
  onChange: (key: string | null) => void;
  testID: string;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2 px-5"
      accessibilityLabel={label}
      testID={testID}>
      {options.map((o) => (
        <Chip
          key={o.key ?? 'all'}
          label={o.label}
          selected={value === o.key}
          onPress={() => onChange(o.key)}
          testID={`${testID}-${o.key ?? 'all'}`}
        />
      ))}
    </ScrollView>
  );
}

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

function Board({ hub, onRefreshHub }: { hub: LeaderboardHub; onRefreshHub: () => void }) {
  const params = useLocalSearchParams<{ tab?: string; month?: string; category?: string }>();
  const tab = hub.tabs.find((t) => t.key === params.tab) ?? hub.tabs[0];
  const month =
    hub.months.find((m) => m.key === params.month)?.key ??
    hub.months.find((m) => m.current)?.key ??
    null;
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
      {hub.tabs.length > 1 ? (
        <SegmentedControl
          className="mx-5"
          options={hub.tabs.map((t) => ({ value: t.key, label: t.label }))}
          value={tab!.key}
          onChange={(key) => router.setParams({ tab: key })}
          testID="leaderboards-tabs"
        />
      ) : null}
      <View className="gap-2">
        <Filters
          label={copy.month}
          options={hub.months.map((m) => ({ key: m.key, label: m.label }))}
          value={month}
          onChange={(key) => router.setParams({ month: key ?? undefined })}
          testID="leaderboards-month"
        />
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
