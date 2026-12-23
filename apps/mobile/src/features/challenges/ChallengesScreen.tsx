import type { ChallengeStatus, ChallengeSummary } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  Card,
  EmptyState,
  ErrorState,
  ListItem,
  RefreshControl,
  Screen,
  SegmentedControl,
  Skeleton,
  Text,
} from '@/components';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useTheme } from '@/theme/ThemeProvider';

import { ChallengeBadge, ChallengeProgressBar, rewardIcon, TimeLeft } from './challenge-ui';
import { copy } from './copy';
import { useChallenges } from './use-challenges';

const TABS: ChallengeStatus[] = ['active', 'upcoming', 'ended'];

function ChallengeCard({ challenge: c }: { challenge: ChallengeSummary }) {
  const { colors } = useTheme();
  const testID = `challenge-${c.id}`;
  return (
    <Card
      onPress={() => router.push(`/seller/challenges/${c.id}`)}
      accessibilityLabel={`${c.name}, ${c.goalLabel}, ${c.reward.title}`}
      className="mx-5 mb-3 gap-3"
      testID={testID}>
      <View className="flex-row items-start gap-3">
        <View className="flex-1 gap-1">
          <Text variant="subheading" className="text-text">
            {c.name}
          </Text>
          <Text className="text-body-sm text-text-muted">{c.goalLabel}</Text>
        </View>
        <ChallengeBadge challenge={c} testID={`${testID}-badge`} />
      </View>
      {c.progress ? (
        <ChallengeProgressBar progress={c.progress} testID={`${testID}-progress`} />
      ) : null}
      <View className="flex-row items-center gap-2">
        <Ionicons name={rewardIcon[c.reward.type]} size={18} color={colors.text} />
        <Text className="flex-1 text-body-sm text-text" numberOfLines={1}>
          {c.reward.title}
        </Text>
        <TimeLeft challenge={c} testID={`${testID}-time`} />
      </View>
    </Card>
  );
}

/** /seller/challenges (R12): what is on now, coming up and ended. */
export function ChallengesScreen() {
  const on = useFeatureFlag('challenges');
  const rewards = useFeatureFlag('rewards');
  const [tab, setTab] = useState<ChallengeStatus>('active');
  const list = useChallenges(tab);
  const [pulling, setPulling] = useState(false);
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  const items = list.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <Screen padded={false} edges={['top']} testID="challenges-screen">
      <ItemHeader
        title={copy.title}
        testID="challenges-header"
        right={
          on ? (
            <InfoButton explainer="challenges" className="-mr-3" testID="challenges-info" />
          ) : undefined
        }
      />
      {!on ? (
        <EmptyState icon="trophy-outline" title={copy.off} testID="challenges-off" />
      ) : (
        <FlashList<ChallengeSummary>
          testID="challenges-list"
          data={items}
          keyExtractor={(c) => c.id}
          ListHeaderComponent={
            <View className="gap-4 px-5 py-4">
              <AnnouncementCard screen="challenges" />
              {rewards ? (
                <Card flush className="px-5">
                  <ListItem
                    icon="gift-outline"
                    title={copy.rewards.title}
                    subtitle={copy.rewards.dashboardBody}
                    onPress={() => router.push('/seller/rewards')}
                    testID="challenges-rewards"
                    last
                  />
                </Card>
              ) : null}
              <SegmentedControl
                options={TABS.map((t) => ({ value: t, label: copy.tabs[t] }))}
                value={tab}
                onChange={setTab}
                testID="challenges-tabs"
              />
            </View>
          }
          ListEmptyComponent={
            list.isPending ? (
              <View className="gap-3 px-5" testID="challenges-loading">
                <Skeleton className="h-40 w-full rounded-lg" />
                <Skeleton className="h-40 w-full rounded-lg" />
              </View>
            ) : list.isError ? (
              <ErrorState
                variant={isOfflineError(list.error) ? 'offline' : 'error'}
                message={errorMessage(list.error)}
                onRetry={() => void list.refetch()}
                retrying={list.isFetching}
                testID="challenges-error"
              />
            ) : (
              <EmptyState
                icon="trophy-outline"
                title={copy.empty[tab][0]}
                description={copy.empty[tab][1]}
                testID="challenges-empty"
              />
            )
          }
          renderItem={({ item }) => <ChallengeCard challenge={item} />}
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={pulling}
              onRefresh={async () => {
                setPulling(true);
                await list.refetch();
                setPulling(false);
              }}
            />
          }
          contentContainerStyle={{ paddingBottom: spacing[6] }}
        />
      )}
    </Screen>
  );
}
