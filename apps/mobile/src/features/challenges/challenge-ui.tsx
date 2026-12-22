import type { ChallengeProgress, ChallengeSummary, RewardType } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { Badge, Text } from '@/components';
import { shortDate } from '@/features/earnings/earnings-ui';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { cn } from '@/lib/cn';
import { timeLeftWords, useCountdown } from '@/lib/use-countdown';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';

type IconName = ComponentProps<typeof Ionicons>['name'];

export const rewardIcon: Record<RewardType, IconName> = {
  badge: 'ribbon-outline',
  hoodie: 'shirt-outline',
  airdrop: 'gift-outline',
  featured_slot: 'star-outline',
};

/** "Ends in 3 days", ticking. The dates are the server's. */
export function TimeLeft({
  challenge: c,
  testID,
}: {
  challenge: ChallengeSummary;
  testID: string;
}) {
  const seconds = useCountdown(
    c.status === 'upcoming' ? c.startsAt : c.status === 'active' ? c.endsAt : null,
  );
  const words =
    c.status === 'ended'
      ? copy.endedOn(shortDate(c.endsAt))
      : c.status === 'upcoming'
        ? copy.startsIn(timeLeftWords(seconds))
        : copy.endsIn(timeLeftWords(seconds));
  return (
    <Text className="text-body-sm text-text-muted" testID={testID}>
      {words}
    </Text>
  );
}

/** On now, coming soon, ended, joined or won, always with its icon. */
export function ChallengeBadge({
  challenge: c,
  testID,
}: {
  challenge: ChallengeSummary;
  testID: string;
}) {
  if (c.result?.state === 'won') {
    return <Badge label={copy.won} variant="success" icon="trophy" testID={testID} />;
  }
  if (c.joined && c.status !== 'ended') {
    return <Badge label={copy.joined} variant="success" testID={testID} />;
  }
  const icon: IconName =
    c.status === 'active' ? 'flash' : c.status === 'upcoming' ? 'calendar' : 'flag';
  return <Badge label={copy.status[c.status]} icon={icon} testID={testID} />;
}

/**
 * The bar, its marks and the server's words ("7 of 10 sales"). Nothing here is worked out: the
 * percentage and each mark's `reached` arrive ready. "Hide amounts" uses the server's other line.
 */
export function ProgressBar({
  progress: p,
  marks = false,
  testID,
}: {
  progress: ChallengeProgress;
  /** Show the 50% and 90% marks with their words (the challenge screen). */
  marks?: boolean;
  testID: string;
}) {
  const { colors } = useTheme();
  const hidden = useHideAmounts((s) => s.hidden);
  const label = hidden ? p.hiddenLabel : p.label;
  return (
    <View className="gap-2">
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${copy.progress}, ${label}`}
        accessibilityValue={{ min: 0, max: 100, now: p.percent }}
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
        testID={`${testID}-bar`}>
        <View className="h-full rounded-full bg-primary" style={{ width: `${p.percent}%` }} />
      </View>
      <Text className="text-body-sm text-text" testID={`${testID}-label`}>
        {label}
      </Text>
      {marks ? (
        <View className="flex-row gap-4">
          {p.milestones.map((m) => (
            <View
              key={m.percent}
              accessible
              accessibilityLabel={
                m.reached ? copy.milestoneReached(m.percent) : copy.milestone(m.percent)
              }
              className="flex-row items-center gap-1"
              testID={`${testID}-milestone-${m.percent}`}>
              <Ionicons
                name={m.reached ? 'checkmark-circle' : 'ellipse-outline'}
                size={16}
                color={m.reached ? colors.text : colors.textMuted}
              />
              <Text className={cn('text-caption', m.reached ? 'text-text' : 'text-text-muted')}>
                {m.reached ? copy.milestoneReached(m.percent) : copy.milestone(m.percent)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
