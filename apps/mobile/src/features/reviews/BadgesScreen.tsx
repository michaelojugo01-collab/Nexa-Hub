import Ionicons from '@expo/vector-icons/Ionicons';
import type { BadgeStatus, MyBadge } from '@nexa/api-contract';
import { Stack } from 'expo-router';
import { View } from 'react-native';

import { Badge, Card, EmptyState, ErrorState, Screen, Skeleton, Text } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useMyBadges } from './use-reviews';

const STATUS: Record<
  BadgeStatus,
  { variant: 'success' | 'warning' | 'neutral' | 'error'; icon?: 'time-outline' | 'trending-up' }
> = {
  earned: { variant: 'success' },
  pending_approval: { variant: 'warning' },
  in_progress: { variant: 'neutral', icon: 'trending-up' },
  removed: { variant: 'error' },
};

/**
 * /seller/badges (`sellerBadges`): each badge's status, the server's criteria with met/not met
 * and its progress words, and the server's notice (never an admin's reason). The app ticks
 * nothing itself; the nightly job and an admin decide.
 */
export function BadgesScreen() {
  const on = useFeatureFlag('sellerBadges');
  const q = useMyBadges();

  let body;
  if (!on) {
    body = (
      <EmptyState icon="ribbon-outline" title={copy.badges.title} description={copy.badges.empty} />
    );
  } else if (q.isPending) {
    body = (
      <View className="gap-3" testID="badges-loading">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
      </View>
    );
  } else if (q.isError) {
    body = (
      <ErrorState
        variant={isOfflineError(q.error) ? 'offline' : 'error'}
        message={errorMessage(q.error)}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
        testID="badges-error"
      />
    );
  } else {
    const nextCheck = new Date(q.data.nextCheckAt).toLocaleString('en-GB', {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
    body = (
      <View className="gap-4">
        <View className="flex-row items-start gap-2">
          <Text className="flex-1 text-body text-text-muted">{copy.badges.intro}</Text>
          <InfoButton explainer="verified_badge" testID="badges-info" />
        </View>
        {q.data.badges.map((b) => (
          <BadgeCard key={b.code} badge={b} />
        ))}
        <Text className="text-caption text-text-muted" testID="badges-next-check">
          {copy.badges.nextCheck(nextCheck)}
        </Text>
      </View>
    );
  }

  return (
    <Screen edges={['bottom']} scroll className="pt-4" testID="badges">
      <Stack.Screen options={{ title: copy.badges.title }} />
      {body}
    </Screen>
  );
}

function BadgeCard({ badge }: { badge: MyBadge }) {
  const { colors } = useTheme();
  const s = STATUS[badge.status];
  return (
    <Card className="gap-3" testID={`badge-${badge.code}`}>
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Ionicons
            name={badge.code === 'verified' ? 'shield-checkmark-outline' : 'ribbon-outline'}
            size={20}
            color={colors.text}
          />
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            {badge.label}
          </Text>
        </View>
        <Badge
          label={copy.badges.status[badge.status]}
          variant={s.variant}
          icon={s.icon}
          testID={`badge-${badge.code}-status`}
        />
      </View>
      <Text className="text-body-sm text-text-muted">{badge.explainer}</Text>
      {badge.notice ? (
        <Text
          className="rounded-md bg-surface-muted p-3 text-body-sm text-text"
          testID={`badge-${badge.code}-notice`}>
          {badge.notice}
        </Text>
      ) : null}
      <View className="gap-2">
        {badge.criteria.map((c) => (
          <View
            key={c.code}
            className="flex-row items-start gap-3"
            accessible
            accessibilityLabel={`${c.label}. ${c.met ? copy.badges.met : copy.badges.notMet}. ${c.progress}`}
            testID={`badge-${badge.code}-criterion-${c.code}`}>
            <Ionicons
              name={c.met ? 'checkmark-circle' : 'ellipse-outline'}
              size={20}
              color={c.met ? colors.success : colors.textMuted}
            />
            <View className="flex-1">
              <Text className="text-body text-text">{c.label}</Text>
              <Text className="text-caption text-text-muted">{c.progress}</Text>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}
