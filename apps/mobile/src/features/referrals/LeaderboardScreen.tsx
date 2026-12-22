import type { ReferralLeaderboardEntry } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Screen,
  SkeletonListItem,
  Text,
} from '@/components';
import { cn } from '@/lib/cn';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { useReferralLeaderboard } from './use-referrals';

/** /account/leaderboard — the server's monthly ranking: counts only, never amounts (R8). */
export function LeaderboardScreen() {
  const [month, setMonth] = useState<string | null>(null);
  const board = useReferralLeaderboard(month);
  const first = board.data?.pages[0];
  const items = board.data?.pages.flatMap((p) => p.data) ?? [];
  // The months stay on screen while another month loads.
  const [months, setMonths] = useState(first?.months ?? []);
  if (first && first.months.length !== months.length) setMonths(first.months);

  return (
    <Screen padded={false} testID="leaderboard-screen">
      <Stack.Screen options={{ title: copy.board.title }} />
      {months.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="grow-0"
          contentContainerClassName="gap-2 px-5 py-3">
          {months.map((m, i) => (
            <Chip
              key={m.month}
              label={m.label}
              selected={month ? month === m.month : i === 0}
              onPress={() => setMonth(m.month)}
              testID={`leaderboard-month-${m.month}`}
            />
          ))}
        </ScrollView>
      ) : null}
      {!first ? (
        board.isError ? (
          <ErrorState
            variant={isOfflineError(board.error) ? 'offline' : 'error'}
            message={
              isOfflineError(board.error) ? undefined : errorMessage(board.error, copy.board.error)
            }
            onRetry={() => void board.refetch()}
            testID="leaderboard-error"
          />
        ) : (
          <View className="px-5" testID="leaderboard-loading">
            <SkeletonListItem />
            <SkeletonListItem />
            <SkeletonListItem />
          </View>
        )
      ) : (
        <FlashList<ReferralLeaderboardEntry>
          testID="leaderboard-list"
          data={items}
          keyExtractor={(r) => `${r.rank}-${r.username}`}
          ListHeaderComponent={
            <View className="px-5 pb-3">
              <Card className="gap-1" testID="leaderboard-me">
                <Text variant="overline" className="text-text-muted">
                  {copy.board.yourRank}
                </Text>
                <Text variant="heading">
                  {first.me.optedOut ? copy.board.hidden : first.me.label}
                </Text>
                {first.me.optedOut ? (
                  <View className="flex-row">
                    <Button
                      label={copy.board.settings}
                      variant="secondary"
                      size="sm"
                      onPress={() => router.push('/account/privacy')}
                      testID="leaderboard-settings"
                    />
                  </View>
                ) : (
                  <Text className="text-body-sm text-text-muted">
                    {copy.board.count(first.me.referredSellers)}
                  </Text>
                )}
              </Card>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon="trophy-outline"
              title={copy.board.empty}
              description={copy.board.emptyBody}
              testID="leaderboard-empty"
            />
          }
          renderItem={({ item }) => <Row item={item} />}
          onEndReached={() => {
            if (board.hasNextPage && !board.isFetchingNextPage) void board.fetchNextPage();
          }}
        />
      )}
    </Screen>
  );
}

function Row({ item }: { item: ReferralLeaderboardEntry }) {
  return (
    <View
      accessible
      accessibilityLabel={`${item.rank}. ${item.displayName}${item.isMe ? `, ${copy.board.you}` : ''}, ${copy.board.count(item.referredSellers)}${item.badge ? `, ${item.badge}` : ''}`}
      className={cn('flex-row items-center gap-3 px-5 py-3', item.isMe && 'bg-surface-muted')}
      testID={`leaderboard-row-${item.username}`}>
      <Text className="w-10 font-display text-heading text-text">{item.rank}</Text>
      <View className="flex-1 gap-1">
        <Text className="text-body text-text" numberOfLines={1}>
          {item.displayName}
        </Text>
        <View className="flex-row gap-2">
          {item.isMe ? <Badge label={copy.board.you} variant="inverse" /> : null}
          {item.badge ? <Badge label={item.badge} variant="chrome" /> : null}
        </View>
      </View>
      <Text className="text-body-sm text-text-muted">{copy.board.count(item.referredSellers)}</Text>
    </View>
  );
}
