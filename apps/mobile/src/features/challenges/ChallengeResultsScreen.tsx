import type { ChallengeWinner } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Avatar, EmptyState, ErrorState, LevelBadge, Screen, Skeleton, Text } from '@/components';
import { openStore } from '@/features/discover/navigation';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { cn } from '@/lib/cn';
import { useFeatureFlag } from '@/lib/flags';

import { copy } from './copy';
import { useChallenge, useChallengeResults } from './use-challenges';

const words = copy.resultsScreen;

/** /seller/challenges/[id]/results (R12): the winners the server names, in its order. */
export function ChallengeResultsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('challenges');
  const levels = useFeatureFlag('earnerLevels');
  const challenge = useChallenge(id);
  const results = useChallengeResults(id);
  const note = results.data?.pages[0]?.note;

  return (
    <Screen padded={false} edges={['top']} testID="challenge-results-screen">
      <ItemHeader
        title={words.title}
        subtitle={challenge.data?.name}
        testID="challenge-results-header"
      />
      {!on ? (
        <EmptyState icon="trophy-outline" title={copy.off} testID="challenge-results-off" />
      ) : (
        <FlashList<ChallengeWinner>
          testID="challenge-results-list"
          data={results.data?.pages.flatMap((p) => p.data) ?? []}
          keyExtractor={(w) => w.store.id}
          ListHeaderComponent={
            note ? (
              <Text className="px-5 py-4 text-body-sm text-text-muted" testID="results-note">
                {note}
              </Text>
            ) : null
          }
          ListEmptyComponent={
            results.isPending ? (
              <View className="gap-3 px-5 py-4" testID="challenge-results-loading">
                <Skeleton className="h-14 w-full rounded-md" />
                <Skeleton className="h-14 w-full rounded-md" />
                <Skeleton className="h-14 w-full rounded-md" />
              </View>
            ) : results.isError ? (
              <ErrorState
                variant={isOfflineError(results.error) ? 'offline' : 'error'}
                message={errorMessage(results.error)}
                onRetry={() => void results.refetch()}
                retrying={results.isFetching}
                testID="challenge-results-error"
              />
            ) : (
              <EmptyState
                icon="trophy-outline"
                title={words.empty}
                testID="challenge-results-empty"
              />
            )
          }
          renderItem={({ item: w }) => (
            <Pressable
              onPress={() => openStore(w.store.slug, 'other')}
              accessibilityRole="button"
              accessibilityLabel={[words.row(w.place, w.store.name), w.isMe ? words.you : null]
                .filter(Boolean)
                .join(', ')}
              className={cn(
                'min-h-16 flex-row items-center gap-3 px-5 py-2 active:opacity-80',
                w.isMe && 'bg-surface-muted',
              )}
              testID={`winner-${w.store.slug}`}>
              <Text variant="label" className="min-w-8 text-center text-text">
                {w.place}
              </Text>
              <Avatar name={w.store.name} uri={w.store.avatarUrl} size="md" />
              <View className="flex-1 items-start gap-1">
                <Text variant="label" className="text-text" numberOfLines={1}>
                  {w.store.name}
                </Text>
                {levels && w.level ? <LevelBadge level={w.level} /> : null}
              </View>
            </Pressable>
          )}
          onEndReached={() => {
            if (results.hasNextPage && !results.isFetchingNextPage) void results.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          contentContainerStyle={{ paddingBottom: spacing[6] }}
        />
      )}
    </Screen>
  );
}
