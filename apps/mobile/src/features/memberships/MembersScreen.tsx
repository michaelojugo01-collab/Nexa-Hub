import type { Subscriber, SubscriberFilter } from '@nexa/api-contract';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { longDate, statusBadge } from './membership-ui';
import { useSubscriberSummary, useSubscribers } from './use-posts';

const FILTERS: { value: SubscriberFilter | null; label: string }[] = [
  { value: null, label: copy.members.filterAll },
  { value: 'active', label: copy.members.filterActive },
  { value: 'past_due', label: copy.members.filterPastDue },
  { value: 'cancelled', label: copy.members.filterCancelled },
  { value: 'ended', label: copy.members.filterEnded },
];

/**
 * /seller/memberships/members (R3): who supports the creator. Counts come from the server's
 * summary (never added up here); names are first names or usernames only.
 */
export function MembersScreen() {
  const [status, setStatus] = useState<SubscriberFilter | null>(null);
  const [tierId, setTierId] = useState<string | null>(null);
  const summary = useSubscriberSummary();
  const list = useSubscribers(status, tierId);
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const filtered = status !== null || tierId !== null;

  let body;
  if (summary.isPending || list.isPending) {
    body = (
      <View className="gap-4" testID="members-loading">
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
      </View>
    );
  } else if (!summary.data || !list.data) {
    const error = summary.error ?? list.error;
    body = (
      <ErrorState
        variant={isOfflineError(error) ? 'offline' : 'error'}
        message={errorMessage(error)}
        onRetry={() => {
          void summary.refetch();
          void list.refetch();
        }}
        retrying={summary.isFetching || list.isFetching}
        testID="members-error"
      />
    );
  } else {
    const s = summary.data;
    body = (
      <View className="gap-5">
        <Card className="gap-3" testID="members-summary">
          <Text className="font-display text-heading text-text" testID="members-total">
            {copy.members.total(s.total)}
          </Text>
          {s.byTier.length > 0 ? (
            <View className="gap-1">
              <Text variant="overline" className="text-text-muted">
                {copy.members.byTier}
              </Text>
              {s.byTier.map((row) => (
                <View
                  key={row.tier.id}
                  className="flex-row justify-between"
                  testID={`members-tier-${row.tier.id}`}>
                  <Text className="text-body text-text">{row.tier.name}</Text>
                  <Text className="text-body text-text">{row.count}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </Card>
        <View className="flex-row flex-wrap gap-2" testID="members-filters">
          {FILTERS.map((f) => (
            <Chip
              key={f.label}
              label={f.value ? `${f.label} · ${s.byStatus[f.value]}` : f.label}
              selected={status === f.value}
              onPress={() => setStatus(f.value)}
              testID={`members-filter-${f.value ?? 'all'}`}
            />
          ))}
        </View>
        {s.byTier.length > 1 ? (
          <View className="flex-row flex-wrap gap-2" testID="members-tier-filters">
            <Chip
              label={copy.members.allTiers}
              selected={tierId === null}
              onPress={() => setTierId(null)}
              testID="members-tier-filter-all"
            />
            {s.byTier.map((row) => (
              <Chip
                key={row.tier.id}
                label={row.tier.name}
                selected={tierId === row.tier.id}
                onPress={() => setTierId(row.tier.id)}
                testID={`members-tier-filter-${row.tier.id}`}
              />
            ))}
          </View>
        ) : null}
        {rows.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={filtered ? copy.members.emptyFiltered : copy.members.empty}
            description={filtered ? copy.members.emptyFilteredBody : copy.members.emptyBody}
            testID="members-empty"
          />
        ) : (
          <View className="gap-3" testID="members-list">
            {rows.map((m) => (
              <MemberRow key={m.subscriptionId} member={m} />
            ))}
            {list.hasNextPage ? (
              <Button
                label="Show more"
                variant="ghost"
                onPress={() => void list.fetchNextPage()}
                loading={list.isFetchingNextPage}
                testID="members-more"
              />
            ) : null}
          </View>
        )}
        <Text className="text-caption text-text-muted">{copy.members.privacy}</Text>
      </View>
    );
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll testID="members">
      <ItemHeader title={copy.members.title} testID="members-header" />
      <View className="px-5 py-4">{body}</View>
    </Screen>
  );
}

function MemberRow({ member }: { member: Subscriber }) {
  const badge = statusBadge(member.status);
  return (
    <View
      className="flex-row items-center gap-3 border-b border-border pb-3"
      testID={`member-${member.subscriptionId}`}>
      <Avatar name={member.name} uri={member.avatarUrl} size="sm" />
      <View className="flex-1 gap-1">
        <Text className="text-body text-text">{member.name}</Text>
        <Text className="text-caption text-text-muted">
          {member.tier.name} · {copy.members.since(longDate(member.since))}
        </Text>
      </View>
      <Badge label={badge.label} variant={badge.variant} icon={badge.icon} />
    </View>
  );
}
