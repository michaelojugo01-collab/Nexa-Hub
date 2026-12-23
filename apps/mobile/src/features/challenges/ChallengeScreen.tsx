import type { Challenge } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { spacing } from '@nexa/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  Skeleton,
  SuccessMark,
  Text,
} from '@/components';
import { shortDate } from '@/features/earnings/earnings-ui';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { track } from '@/lib/analytics';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { ChallengeBadge, ChallengeProgressBar, rewardIcon, TimeLeft } from './challenge-ui';
import { copy } from './copy';
import { useChallenge, useJoinChallenge } from './use-challenges';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" variant="heading" className="text-text">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Result({ challenge: c }: { challenge: Challenge }) {
  const r = c.result;
  if (!r) return null;
  return (
    <Card
      className={r.state === 'won' ? 'items-center gap-3 border-border-strong' : 'gap-1'}
      testID="challenge-result">
      {r.state === 'won' ? <SuccessMark size={spacing[16]} testID="challenge-won-mark" /> : null}
      <Text
        accessibilityRole="header"
        className={
          r.state === 'won'
            ? 'text-center font-display text-title text-text'
            : 'font-display text-subheading text-text'
        }
        testID="challenge-result-title">
        {r.title}
      </Text>
      <Text
        className={
          r.state === 'won'
            ? 'text-center text-body text-text-muted'
            : 'text-body-sm text-text-muted'
        }
        testID="challenge-result-message">
        {r.message}
      </Text>
    </Card>
  );
}

function Details({ challenge: c }: { challenge: Challenge }) {
  const { colors } = useTheme();
  return (
    <View className="gap-6 py-5">
      <View className="items-start gap-2">
        <ChallengeBadge challenge={c} testID="challenge-badge" />
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {c.name}
        </Text>
        <TimeLeft challenge={c} testID="challenge-time" />
        <Text className="text-body text-text">{c.description}</Text>
      </View>

      <Result challenge={c} />

      {c.progress ? (
        <Card className="gap-3" testID="challenge-progress">
          <Text variant="overline" className="text-text-muted">
            {copy.progress}
          </Text>
          <ChallengeProgressBar progress={c.progress} marks testID="challenge-progress" />
        </Card>
      ) : null}

      <Card className="gap-4">
        <View className="gap-1">
          <Text variant="overline" className="text-text-muted">
            {copy.goal}
          </Text>
          <Text className="text-body text-text" testID="challenge-goal">
            {c.goalLabel}
          </Text>
          <Text className="text-body-sm text-text-muted">
            {copy.dates(shortDate(c.startsAt), shortDate(c.endsAt))}
          </Text>
        </View>
        <View className="h-px bg-border" />
        <View className="flex-row items-start gap-3" testID="challenge-reward">
          <Ionicons name={rewardIcon[c.reward.type]} size={24} color={colors.text} />
          <View className="flex-1 gap-1">
            <Text variant="overline" className="text-text-muted">
              {copy.reward}
            </Text>
            <Text variant="label" className="text-text">
              {c.reward.title}
            </Text>
            <Text className="text-body-sm text-text-muted">{c.reward.description}</Text>
          </View>
        </View>
      </Card>

      <Section title={copy.who}>
        {(c.eligibility.length ? c.eligibility : [copy.everyone]).map((line) => (
          <Text key={line} className="text-body text-text">
            {line}
          </Text>
        ))}
        {c.notEligibleReason && c.status !== 'ended' ? (
          <Text className="text-body-sm text-text-muted" testID="challenge-not-eligible">
            {c.notEligibleReason}
          </Text>
        ) : null}
      </Section>

      <Section title={copy.rules}>
        {c.rules.map((rule) => (
          <View key={rule} className="flex-row gap-3">
            <Ionicons name="checkmark" size={18} color={colors.textMuted} />
            <Text className="flex-1 text-body-sm text-text">{rule}</Text>
          </View>
        ))}
      </Section>
    </View>
  );
}

/** The one next step: join, claim what you won, or see the winners. */
function Action({ challenge: c }: { challenge: Challenge }) {
  const join = useJoinChallenge(c.id);
  const rewardId = c.result?.rewardId;
  if (c.canJoin) {
    return (
      <Button
        label={copy.join}
        fullWidth
        loading={join.isPending}
        onPress={() =>
          join.mutate(undefined, {
            onSuccess: () => {
              track('challenge_joined', { challengeId: c.id });
              toast.show(copy.joining, 'success');
            },
            onError: (e) => toast.show(errorMessage(e), 'error'),
          })
        }
        testID="challenge-join"
      />
    );
  }
  const results = c.hasResults ? (
    <Button
      label={copy.results}
      variant={rewardId ? 'ghost' : 'secondary'}
      fullWidth
      onPress={() => router.push(`/seller/challenges/${c.id}/results`)}
      testID="challenge-results"
    />
  ) : null;
  return (
    <View className="gap-2">
      {rewardId ? (
        <Button
          label={copy.seeReward}
          fullWidth
          onPress={() => router.push(`/seller/rewards/${rewardId}`)}
          testID="challenge-claim"
        />
      ) : null}
      {results}
    </View>
  );
}

/** /seller/challenges/[id] (R12): goal, countdown, my progress, reward, rules, and Join. */
export function ChallengeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('challenges');
  const challenge = useChallenge(id);
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  const c = challenge.data;
  const acts = !!c && (c.canJoin || c.hasResults || !!c.result?.rewardId);

  let body;
  if (!on) body = <EmptyState icon="trophy-outline" title={copy.off} testID="challenge-off" />;
  else if (c) body = <Details challenge={c} />;
  else if (challenge.isError) {
    body = (
      <ErrorState
        variant={isOfflineError(challenge.error) ? 'offline' : 'error'}
        message={errorMessage(challenge.error)}
        onRetry={() => void challenge.refetch()}
        retrying={challenge.isFetching}
        testID="challenge-error"
      />
    );
  } else {
    body = (
      <View className="gap-5 py-5" testID="challenge-loading">
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </View>
    );
  }

  return (
    <Screen
      scroll
      padded={false}
      footer={on && acts ? <Action challenge={c} /> : undefined}
      testID="challenge-screen">
      <ItemHeader
        title={copy.title}
        testID="challenge-header"
        right={
          on ? (
            <InfoButton explainer="challenges" className="-mr-3" testID="challenge-info" />
          ) : undefined
        }
      />
      <View className="px-5">{body}</View>
    </Screen>
  );
}
