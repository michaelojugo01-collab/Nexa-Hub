import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';

import { ErrorState, Screen } from '@/components';
import { SalesBoard } from '@/features/discovery-leaderboards/SalesBoard';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { NotAvailableScreen } from '@/features/flags/NotAvailableScreen';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { ReferrersBoard } from '@/features/referrals/ReferrersBoard';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

import { BoardSkeleton, Filters } from './board-parts';
import { ClippersBoard } from './ClippersBoard';
import { copy } from './copy';
import { EarnersBoard } from './EarnersBoard';
import { useLeaderboardHub } from './use-leaderboards';

const EARNER_TABS = ['earners', 'clippers'];

/**
 * /leaderboards: every ranking on one page. Each tab keeps its own module, release flag, rules
 * and privacy choice, and shows only while that module is on: Top creators and Trending products
 * (`leaderboards`), Top earners and Top clippers (the server's tabs, `earnerLeaderboards`) and Top
 * referrers (`affiliateLeaderboard`, with an account).
 */
export function RankingsScreen() {
  const sales = useFeatureFlag('leaderboards');
  const earners = useFeatureFlag('earnerLeaderboards');
  const referrers = useFeatureFlag('affiliateLeaderboard');
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const params = useLocalSearchParams<{ tab?: string; month?: string }>();
  const hub = useLeaderboardHub();
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);

  const tabs: { key: string; label: string }[] = [
    ...(sales
      ? [
          { key: 'creators', label: copy.tabs.creators },
          { key: 'products', label: copy.tabs.products },
        ]
      : []),
    ...(earners ? (hub.data?.tabs ?? []) : []),
    ...(referrers && signedIn ? [{ key: 'referrers', label: copy.tabs.referrers }] : []),
  ];
  // The earner tabs come from the server: wait for them only when one was asked for.
  const waiting =
    earners && !hub.data && (!tabs.length || EARNER_TABS.includes(params.tab ?? ''));
  const tab = tabs.find((t) => t.key === params.tab)?.key ?? tabs[0]?.key;

  if (!waiting && !tab) return <NotAvailableScreen />;

  let board: ReactNode;
  if (waiting) {
    board = hub.isError ? (
      <ErrorState
        variant={isOfflineError(hub.error) ? 'offline' : 'error'}
        message={errorMessage(hub.error)}
        onRetry={() => void hub.refetch()}
        retrying={hub.isFetching}
        testID="leaderboards-hub-error"
      />
    ) : (
      <BoardSkeleton />
    );
  } else if (tab === 'creators' || tab === 'products') {
    board = <SalesBoard tab={tab} />;
  } else if (tab === 'referrers') {
    board = <ReferrersBoard />;
  } else if (hub.data) {
    const month =
      hub.data.months.find((m) => m.key === params.month)?.key ??
      hub.data.months.find((m) => m.current)?.key ??
      null;
    const Board = tab === 'clippers' ? ClippersBoard : EarnersBoard;
    board = <Board hub={hub.data} month={month} onRefreshHub={() => void hub.refetch()} />;
  }

  return (
    <Screen padded={false} edges={['top']} testID="leaderboards-screen">
      <ItemHeader
        title={copy.title}
        testID="leaderboards-header"
        right={
          EARNER_TABS.includes(tab ?? '') ? (
            <InfoButton
              explainer="leaderboard_privacy"
              className="-mr-3"
              testID="leaderboards-info"
            />
          ) : undefined
        }
      />
      {tabs.length > 1 ? (
        <View className="py-3">
          <Filters
            label={copy.title}
            options={tabs}
            value={waiting ? (params.tab ?? null) : (tab ?? null)}
            onChange={(key) => router.setParams({ tab: key ?? undefined })}
            testID="leaderboards-tabs"
          />
        </View>
      ) : (
        <View className="pt-3" />
      )}
      <View className="flex-1">{board}</View>
    </Screen>
  );
}
