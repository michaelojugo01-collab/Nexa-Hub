import type {
  CampaignPlatform,
  CampaignState,
  CampaignSummary,
  LegalDocumentSummary,
  SubmissionCheck,
  SubmissionState,
} from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import type { InfiniteData, UseInfiniteQueryResult, UseQueryResult } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';

import { Badge, Card, ErrorState, ListItem, RefreshControl, Skeleton, Text } from '@/components';
import { DraftBanner } from '@/features/legal/DraftBanner';
import { TickBox } from '@/features/legal/TickBox';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';

type IconName = ComponentProps<typeof Ionicons>['name'];
type BadgeVariant = ComponentProps<typeof Badge>['variant'];

/** Neutral marks, not the platforms' logos in colour (brand: black, white and chrome). */
export const platformIcon: Record<CampaignPlatform, IconName> = {
  tiktok: 'logo-tiktok',
  instagram: 'logo-instagram',
  youtube: 'logo-youtube',
  x: 'logo-twitter',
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
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
        testID={`${testID}-bar`}>
        <View className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </View>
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

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" variant="heading" className="text-text">
        {title}
      </Text>
      {children}
    </View>
  );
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

/** Something to notice: a refusal, a note from Nexa, a deadline. */
export function Notice({
  title,
  body,
  icon = 'information-circle-outline',
  testID,
}: {
  title?: string;
  body: string;
  icon?: IconName;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="flex-row gap-3 rounded-md bg-surface-muted p-4" testID={testID}>
      <Ionicons name={icon} size={20} color={colors.text} accessible={false} />
      <View className="flex-1 gap-1">
        {title ? (
          <Text variant="label" className="text-text">
            {title}
          </Text>
        ) : null}
        <Text className="text-body-sm text-text">{body}</Text>
      </View>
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
export function CampaignDocuments({
  documents,
  ticked,
  onTick,
}: {
  documents: LegalDocumentSummary[];
  ticked: boolean;
  onTick: (ticked: boolean) => void;
}) {
  return (
    <View className="gap-4" testID="campaign-documents">
      {documents.some((d) => d.draft) ? <DraftBanner testID="campaign-documents-draft" /> : null}
      <Card flush className="px-4">
        {documents.map((d, i) => (
          <ListItem
            key={d.id}
            icon="document-text-outline"
            title={d.title}
            subtitle={copy.join.read(d.version)}
            onPress={() =>
              router.push({
                pathname: '/legal/[id]',
                params: { id: d.id, version: String(d.version) },
              })
            }
            testID={`campaign-document-${d.id}`}
            last={i === documents.length - 1}
          />
        ))}
      </Card>
      <TickBox
        checked={ticked}
        onChange={onTick}
        label={copy.join.tick}
        testID="campaign-documents-tick"
      />
    </View>
  );
}

function Failed({ query, testID }: { query: UseQueryResult<unknown>; testID: string }) {
  const offline = isOfflineError(query.error);
  return (
    <ErrorState
      variant={offline ? 'offline' : 'error'}
      message={errorMessage(query.error)}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
      testID={offline ? `${testID}-offline` : `${testID}-error`}
    />
  );
}

/** One thing from the server: its loading shape, error and offline states, then the content. */
export function Loaded<T>({
  query,
  testID,
  children,
}: {
  query: UseQueryResult<T>;
  testID: string;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) return <Failed query={query} testID={testID} />;
  return (
    <View className="gap-5 py-5" testID={`${testID}-loading`} accessibilityLabel="Loading">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-32 w-full rounded-lg" />
      <Skeleton className="h-40 w-full rounded-lg" />
    </View>
  );
}

type Page<T> = { data: T[]; nextCursor: string | null };

/** A paged list with every state. The server's order is kept as it is. */
export function PagedList<T extends { id: string }>({
  query,
  header,
  empty,
  renderItem,
  testID,
}: {
  query: UseInfiniteQueryResult<InfiniteData<Page<T>>, Error>;
  header?: ReactElement;
  empty: ReactElement;
  renderItem: (item: T) => ReactElement;
  testID: string;
}) {
  const [pulling, setPulling] = useState(false);
  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <FlashList<T>
      testID={`${testID}-list`}
      data={items}
      keyExtractor={(i) => i.id}
      ListHeaderComponent={header}
      ListEmptyComponent={
        query.isPending ? (
          <View className="gap-3 px-5" testID={`${testID}-loading`} accessibilityLabel="Loading">
            <Skeleton className="h-40 w-full rounded-lg" />
            <Skeleton className="h-40 w-full rounded-lg" />
          </View>
        ) : query.isError ? (
          <Failed query={query as unknown as UseQueryResult<unknown>} testID={testID} />
        ) : (
          empty
        )
      }
      renderItem={({ item }) => renderItem(item)}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      onEndReachedThreshold={0.5}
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
      contentContainerStyle={{ paddingBottom: spacing[6] }}
    />
  );
}

/** Who pays: the creator, brand or Nexa behind a campaign. */
export const ownerLine = (c: Pick<CampaignSummary, 'owner' | 'typeLabel'>) =>
  `${c.owner.name} · ${c.typeLabel}`;
