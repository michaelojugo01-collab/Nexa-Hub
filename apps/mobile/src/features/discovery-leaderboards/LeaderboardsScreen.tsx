import type {
  CreatorLeaderboardRow,
  LeaderboardChange,
  LeaderboardMe,
  ProductLeaderboardRow,
} from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import {
  Avatar,
  Badge,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  RefreshControl,
  Screen,
  SegmentedControl,
  Skeleton,
  Text,
  Toggle,
} from '@/components';
import { PressableScale } from '@/components/internal/PressableScale';
import { openProduct, openStore, smallImage } from '@/features/discover/navigation';
import { TopBar } from '@/features/discover/TopBar';
import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';
import { useCategories } from '@/features/onboarding/use-categories';
import { usePagedList } from '@/features/discover/use-paged-products';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';
import { Image } from 'expo-image';

import { leaderboardCopy as copy } from './copy';
import {
  useLeaderboard,
  useLeaderboardOptOut,
  type LeaderboardPeriod,
  type LeaderboardTab,
} from './use-leaderboards';

type Row = CreatorLeaderboardRow | ProductLeaderboardRow;

const CHANGE_ICON = {
  up: 'arrow-up',
  down: 'arrow-down',
  same: 'remove',
  new: 'sparkles-outline',
} as const;

/** Rank change in the server's words, with an icon (never colour alone). */
function Change({ change, testID }: { change: LeaderboardChange; testID: string }) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-1" testID={testID}>
      <Ionicons
        name={CHANGE_ICON[change.direction]}
        size={14}
        color={colors.textMuted}
        accessible={false}
      />
      <Text variant="caption" className="text-text-muted">
        {change.label}
      </Text>
    </View>
  );
}

function RankRow({ row, testID }: { row: Row; testID: string }) {
  const isProduct = 'product' in row;
  const name = isProduct ? row.product.title : row.store.name;
  const sub = isProduct ? row.product.store.name : (row.store.location ?? null);
  const label = `${copy.rank(row.rank)}. ${name}${sub ? `, ${sub}` : ''}. ${row.change.label}${row.badge ? `. ${row.badge.label}` : ''}`;
  return (
    <PressableScale
      onPress={() =>
        isProduct
          ? openProduct(row.product, 'leaderboard')
          : openStore(row.store.slug, 'leaderboard')
      }
      accessibilityRole="button"
      accessibilityLabel={label}
      className="mx-5 flex-row items-center gap-3 border-b border-border py-3"
      testID={testID}>
      <Text variant="subheading" className="w-8 text-center" testID={`${testID}-rank`}>
        {row.rank}
      </Text>
      {isProduct ? (
        <Image
          source={{ uri: smallImage(row.product) ?? undefined }}
          contentFit="cover"
          accessible={false}
          className="h-12 w-12 rounded-md bg-surface-muted"
        />
      ) : (
        <Avatar
          name={row.store.name}
          uri={row.store.avatarUrl}
          size="md"
          ring={row.store.verified}
        />
      )}
      <View className="flex-1 gap-1">
        <Text className="font-display text-sm text-text" numberOfLines={1}>
          {name}
        </Text>
        {sub ? (
          <Text variant="caption" className="text-text-muted" numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
        <Change change={row.change} testID={`${testID}-change`} />
      </View>
      {row.badge ? (
        <Badge
          label={row.badge.label}
          variant="chrome"
          icon="ribbon-outline"
          testID={`${testID}-badge`}
        />
      ) : null}
    </PressableScale>
  );
}

/** The seller's own place (server's message) and the opt-out switch. */
function YourRank({ me }: { me: LeaderboardMe }) {
  const optOut = useLeaderboardOptOut();
  const shown = !(optOut.isPending ? (optOut.variables?.optOut ?? me.optedOut) : me.optedOut);
  return (
    <Card className="mx-5 gap-3" testID="leaderboard-me">
      <Text variant="overline" className="text-text-muted">
        {copy.yourRank}
      </Text>
      <View className="flex-row items-center gap-3">
        {me.rank ? (
          <Text variant="title" testID="leaderboard-me-rank">
            {me.rank}
          </Text>
        ) : null}
        <View className="flex-1 gap-1">
          <Text variant="body" testID="leaderboard-me-message">
            {me.message}
          </Text>
          {me.change ? <Change change={me.change} testID="leaderboard-me-change" /> : null}
        </View>
        {me.badge ? <Badge label={me.badge.label} variant="chrome" icon="ribbon-outline" /> : null}
      </View>
      <View className="flex-row items-center gap-3 border-t border-border pt-3">
        <View className="flex-1 gap-1">
          <Text variant="label">{copy.optOutLabel}</Text>
          <Text variant="caption" className="text-text-muted">
            {copy.optOutHint}
          </Text>
        </View>
        <Toggle
          value={shown}
          onValueChange={(on) => optOut.mutate({ optOut: !on })}
          disabled={optOut.isPending}
          accessibilityLabel={copy.optOutLabel}
          testID="leaderboard-opt-out"
        />
      </View>
    </Card>
  );
}

/**
 * Leaderboards (R10, `leaderboards`): top creators and trending products for the week or
 * month, by category. Everything shown (rows, ranks, changes, Top 1/5/10% badges, "Your rank")
 * is the server's; it ranks by sales count and never shows earnings or counts.
 */
export function LeaderboardsScreen() {
  const online = useOnline();
  const [tab, setTab] = useState<LeaderboardTab>('creators');
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [category, setCategory] = useState<string | null>(null);
  const categories = useCategories();
  const query = useLeaderboard(tab, period, category);
  const list = usePagedList(query);
  const first = query.data?.pages[0];
  const [pulling, setPulling] = useState(false);
  const { colors } = useTheme();

  const header = (
    <View className="gap-3 pb-2">
      <AnnouncementCard screen="leaderboards" className="px-5" />
      <View className="px-5">
        <SegmentedControl
          options={copy.tabs}
          value={tab}
          onChange={setTab}
          testID="leaderboard-tab"
          accessibilityLabel={copy.title}
        />
      </View>
      <View className="px-5">
        <SegmentedControl
          options={copy.periods}
          value={period}
          onChange={setPeriod}
          testID="leaderboard-period"
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: spacing[5], gap: spacing[2] }}
        accessibilityLabel={copy.categoryLabel}
        testID="leaderboard-categories">
        <Chip
          label={copy.allCategories}
          selected={category === null}
          onPress={() => setCategory(null)}
          testID="leaderboard-category-all"
        />
        {(categories.data ?? []).map((c) => (
          <Chip
            key={c.slug}
            label={c.name}
            selected={category === c.slug}
            onPress={() => setCategory(c.slug)}
            testID={`leaderboard-category-${c.slug}`}
          />
        ))}
      </ScrollView>
      {first?.me ? <YourRank me={first.me} /> : null}
      {first ? (
        <Text variant="caption" className="px-5 text-text-muted" testID="leaderboard-updated">
          {copy.updated(first.periodLabel)} {copy.howRanked}
        </Text>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (query.isPending) {
    body = (
      <ScrollView>
        {header}
        <View className="gap-3 px-5" testID="leaderboard-loading">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-md" />
          ))}
        </View>
      </ScrollView>
    );
  } else if (!query.data) {
    body = (
      <ScrollView>
        {header}
        <ErrorState
          testID={online ? 'leaderboard-error' : 'leaderboard-offline'}
          variant={online ? 'error' : 'offline'}
          message={online ? query.error?.message : undefined}
          onRetry={() => void query.refetch()}
          retrying={query.isRefetching}
        />
      </ScrollView>
    );
  } else {
    body = (
      <FlashList<Row>
        data={list.items as Row[]}
        keyExtractor={(r) => ('product' in r ? r.product.id : r.store.id)}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <EmptyState
            icon="podium-outline"
            title={copy.emptyTitle}
            description={copy.emptyBody}
            testID="leaderboard-empty"
          />
        }
        ListFooterComponent={
          list.fetchingNextPage ? (
            <ActivityIndicator className="py-4" color={colors.textMuted} />
          ) : null
        }
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (list.hasNextPage && !list.fetchingNextPage && !list.nextPageError)
            list.fetchNextPage();
        }}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={async () => {
              setPulling(true);
              await query.refetch();
              setPulling(false);
            }}
          />
        }
        contentContainerStyle={{ paddingBottom: spacing[8] }}
        renderItem={({ item }) => (
          <RankRow
            row={item}
            testID={`leaderboard-row-${'product' in item ? item.product.id : item.store.slug}`}
          />
        )}
      />
    );
  }

  return (
    <Screen padded={false} testID="leaderboards-screen">
      <TopBar title={copy.title} testID="leaderboards-top-bar" />
      <View className="flex-1">{body}</View>
    </Screen>
  );
}
