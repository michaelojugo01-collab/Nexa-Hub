import type {
  CampaignPlatform,
  CampaignState,
  CampaignSummary,
  SubmissionCheck,
  SubmissionState,
} from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { Badge, ProgressBar, Text } from '@/components';
import { DocumentsTick, Loaded, Notice, PagedList, Section } from '@/features/common/query-ui';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';

export { Loaded, Notice, PagedList, Section };

type IconName = ComponentProps<typeof Ionicons>['name'];
type BadgeVariant = ComponentProps<typeof Badge>['variant'];

/** Neutral marks, not the platforms' logos in colour (brand: black, white and chrome). */
export const platformIcon: Record<CampaignPlatform, IconName> = {
  tiktok: 'logo-tiktok',
  instagram: 'logo-instagram',
  youtube: 'logo-youtube',
  x: 'logo-x',
};

const PLATFORM_NAME: Record<CampaignPlatform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  x: 'X',
};

export function Platforms({
  platforms,
  names = false,
  testID,
}: {
  platforms: CampaignPlatform[];
  names?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={platforms.map((p) => PLATFORM_NAME[p]).join(', ')}
      className="flex-row flex-wrap items-center gap-3"
      testID={testID}>
      {platforms.map((p) => (
        <View key={p} className="flex-row items-center gap-1.5">
          <Ionicons name={platformIcon[p]} size={16} color={colors.text} />
          {names ? <Text className="text-body-sm text-text">{PLATFORM_NAME[p]}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** A bar whose width and words arrive ready from the server. */
export function Bar({
  percent,
  label,
  testID,
}: {
  percent: number;
  label: string;
  testID: string;
}) {
  return (
    <View className="gap-1.5">
      <ProgressBar percent={percent} label={label} testID={`${testID}-bar`} />
      <Text className="text-caption text-text-muted" testID={`${testID}-label`}>
        {label}
      </Text>
    </View>
  );
}

const CAMPAIGN_BADGE: Record<CampaignState, { variant: BadgeVariant; icon?: IconName }> = {
  draft: { variant: 'neutral', icon: 'create' },
  in_review: { variant: 'warning' },
  rejected: { variant: 'error' },
  awaiting_funding: { variant: 'warning', icon: 'wallet' },
  scheduled: { variant: 'info', icon: 'calendar' },
  live: { variant: 'success', icon: 'radio' },
  paused: { variant: 'neutral', icon: 'pause' },
  budget_exhausted: { variant: 'neutral', icon: 'battery-dead' },
  ended: { variant: 'neutral', icon: 'flag' },
  settled: { variant: 'neutral', icon: 'checkmark-done' },
};
export function CampaignBadge({
  state,
  label,
  testID,
}: {
  state: CampaignState;
  label: string;
  testID?: string;
}) {
  return <Badge label={label} {...CAMPAIGN_BADGE[state]} testID={testID} />;
}

const POST_BADGE: Record<SubmissionState, { variant: BadgeVariant; icon?: IconName }> = {
  submitted: { variant: 'warning' },
  pending_owner: { variant: 'warning' },
  approved_tracking: { variant: 'success' },
  rejected: { variant: 'error' },
  escalated: { variant: 'info', icon: 'people' },
  withdrawn: { variant: 'neutral', icon: 'arrow-undo' },
  views_locked: { variant: 'info', icon: 'lock-closed' },
  verified: { variant: 'success' },
  earnings_pending: { variant: 'warning' },
  paid: { variant: 'success' },
  not_qualified: { variant: 'neutral', icon: 'remove-circle' },
  voided: { variant: 'error' },
};
export function PostBadge({
  state,
  label,
  testID,
}: {
  state: SubmissionState;
  label: string;
  testID?: string;
}) {
  return <Badge label={label} {...POST_BADGE[state]} testID={testID} />;
}

/** "Most per post   ₦20,000" */
export function Fact({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View className="flex-row items-start justify-between gap-4">
      <Text className="text-body-sm text-text-muted">{label}</Text>
      <Text className="flex-1 text-right text-body-sm text-text" testID={testID}>
        {value}
      </Text>
    </View>
  );
}

export function Points({ points, icon }: { points: string[]; icon: IconName }) {
  const { colors } = useTheme();
  return (
    <View className="gap-2">
      {points.map((p) => (
        <View key={p} className="flex-row gap-3">
          <Ionicons name={icon} size={18} color={colors.text} accessible={false} />
          <Text className="flex-1 text-body text-text">{p}</Text>
        </View>
      ))}
    </View>
  );
}

const CHECK_ICON: Record<SubmissionCheck['result'], [IconName, string]> = {
  ok: ['checkmark-circle', 'Found'],
  missing: ['close-circle', 'Missing'],
  look: ['eye-outline', 'Look'],
};
/** The server's quick checks on a post. "Look" means a person has to check it on the post. */
export function Checks({ checks }: { checks: SubmissionCheck[] }) {
  const { colors } = useTheme();
  return (
    <View className="gap-3">
      {checks.map((c) => {
        const [icon, word] = CHECK_ICON[c.result];
        return (
          <View
            key={c.key}
            accessible
            accessibilityLabel={[c.label, word, c.detail].filter(Boolean).join(', ')}
            className="flex-row items-start gap-3"
            testID={`check-${c.key}`}>
            <Ionicons
              name={icon}
              size={20}
              color={c.result === 'missing' ? colors.error : colors.text}
            />
            <View className="flex-1">
              <Text className="text-body-sm text-text">{c.label}</Text>
              {c.detail ? <Text className="text-caption text-text-muted">{c.detail}</Text> : null}
            </View>
            <Text variant="overline" className="text-text-muted">
              {word}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** Campaign terms and the content licence: read each, then one tick (never pre-ticked). */
export function CampaignDocuments(
  props: Omit<ComponentProps<typeof DocumentsTick>, 'label' | 'testID'>,
) {
  return <DocumentsTick {...props} label={copy.join.tick} testID="campaign-documents" />;
}

/** Who pays: the creator, brand or Nexa behind a campaign. */
export const ownerLine = (c: Pick<CampaignSummary, 'owner' | 'typeLabel'>) =>
  `${c.owner.name} · ${c.typeLabel}`;
