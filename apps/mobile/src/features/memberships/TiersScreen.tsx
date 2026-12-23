import type { OwnTier } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useRule } from '@/features/guidance/use-explainers';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  ListItem,
  PriceText,
  Screen,
  Sheet,
  Skeleton,
  Text,
  Toggle,
} from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useMyStore } from '@/features/stores/use-my-store';
import { useFeatureFlag } from '@/lib/flags';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { formatKobo } from '@/lib/money';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import {
  useArchiveTier,
  useMyTiers,
  useReorderTiers,
  useUpdateMembershipSettings,
} from './use-tiers';

const failed = (error: unknown) =>
  toast.show(isOfflineError(error) ? copy.tiers.offline : errorMessage(error), 'error');

/**
 * /seller/memberships (R3): the creator's tiers. Every price, member count, "you receive" line
 * and price note is the server's; the app only orders, opens and archives.
 */
export function TiersScreen() {
  const limit = useRule('membership_tiers');
  const tiers = useMyTiers();
  const store = useMyStore();
  const reorder = useReorderTiers();
  const settings = useUpdateMembershipSettings();
  const archive = useArchiveTier();
  const broadcastOn = useFeatureFlag('broadcast');
  const [archiving, setArchiving] = useState<OwnTier | null>(null);
  const page = tiers.data;
  const live = page?.data.filter((t) => t.state === 'live') ?? [];
  const archived = page?.data.filter((t) => t.state === 'archived') ?? [];
  const full = page ? live.length >= page.maxLiveTiers : false;

  function move(index: number, by: -1 | 1) {
    const ids = live.map((t) => t.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id!);
    reorder.mutate(ids, {
      onSuccess: () => toast.show(copy.tiers.reordered, 'success'),
      onError: failed,
    });
  }

  function confirmArchive() {
    if (!archiving) return;
    archive.mutate(
      { id: archiving.id, body: { expectedVersion: archiving.version, confirm: true } },
      {
        onSuccess: () => {
          setArchiving(null);
          toast.show(copy.tiers.archived, 'success');
        },
        onError: (error) => {
          setArchiving(null);
          failed(error);
        },
      },
    );
  }

  let body;
  if (tiers.isPending) {
    body = (
      <View className="gap-4" testID="tiers-loading">
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </View>
    );
  } else if (!page) {
    body = (
      <ErrorState
        error={tiers.error}
        message={errorMessage(tiers.error)}
        onRetry={() => void tiers.refetch()}
        retrying={tiers.isFetching}
        testID="tiers-error"
      />
    );
  } else {
    body = (
      <View className="gap-5">
        <Text className="text-body text-text-muted">{copy.tiers.intro}</Text>
        {page ? (
          <Card className="py-1" testID="tiers-hub">
            <ListItem
              title={copy.hub.posts}
              subtitle={copy.hub.postsBody}
              icon="document-text-outline"
              onPress={() => router.push('/seller/memberships/posts')}
              testID="tiers-hub-posts"
            />
            <ListItem
              title={copy.hub.members}
              subtitle={copy.hub.membersBody}
              icon="people-outline"
              onPress={() => router.push('/seller/memberships/members')}
              last={!broadcastOn}
              testID="tiers-hub-members"
            />
            {broadcastOn ? (
              <ListItem
                title={copy.hub.broadcast}
                subtitle={copy.hub.broadcastBody}
                icon="megaphone-outline"
                onPress={() => router.push('/seller/memberships/broadcasts')}
                last
                testID="tiers-hub-broadcast"
              />
            ) : null}
          </Card>
        ) : null}
        {live.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={copy.tiers.empty}
            description={[copy.tiers.emptyBody, limit].filter(Boolean).join(' ')}
            testID="tiers-empty"
          />
        ) : (
          <View className="gap-4" testID="tiers-live">
            {live.map((t, i) => (
              <TierCard
                key={t.id}
                tier={t}
                busy={reorder.isPending}
                onEdit={() =>
                  router.push({ pathname: '/seller/memberships/tier', params: { id: t.id } })
                }
                onArchive={() => setArchiving(t)}
                onUp={i > 0 ? () => move(i, -1) : undefined}
                onDown={i < live.length - 1 ? () => move(i, 1) : undefined}
              />
            ))}
          </View>
        )}
        {full ? (
          <Text className="text-body-sm text-text-muted" testID="tiers-limit">
            {copy.tiers.limit(page.maxLiveTiers)}
          </Text>
        ) : null}
        {live.length > 0 ? (
          <Card className="gap-2">
            <View className="flex-row items-center justify-between gap-3">
              <Text variant="label" className="flex-1 text-text">
                {copy.tiers.showCount}
              </Text>
              <Toggle
                value={page.showSubscriberCount}
                disabled={settings.isPending}
                onValueChange={(showSubscriberCount) =>
                  settings.mutate({ showSubscriberCount }, { onError: failed })
                }
                accessibilityLabel={copy.tiers.showCount}
                testID="tiers-show-count"
              />
            </View>
            <Text className="text-body-sm text-text-muted">
              {page.showSubscriberCount ? copy.tiers.showCountOn : copy.tiers.showCountOff}
            </Text>
          </Card>
        ) : null}
        {live.length > 0 && store.data?.slug ? (
          <Button
            label={copy.tiers.preview}
            variant="ghost"
            onPress={() =>
              router.push({
                pathname: '/store/[slug]',
                params: { slug: store.data!.slug, as: 'buyer' },
              })
            }
            testID="tiers-preview"
          />
        ) : null}
        {archived.length > 0 ? (
          <View className="gap-3" testID="tiers-archived">
            <Text variant="overline" className="text-text-muted" accessibilityRole="header">
              {copy.tiers.archivedHeading}
            </Text>
            <Text className="text-body-sm text-text-muted">{copy.tiers.archivedNote}</Text>
            {archived.map((t) => (
              <TierCard
                key={t.id}
                tier={t}
                onEdit={() =>
                  router.push({ pathname: '/seller/memberships/tier', params: { id: t.id } })
                }
              />
            ))}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        page && !full ? (
          <Button
            label={copy.tiers.add}
            onPress={() => router.push('/seller/memberships/tier')}
            fullWidth
            testID="tiers-add"
          />
        ) : undefined
      }
      testID="tiers">
      <ItemHeader title={copy.tiers.title} testID="tiers-header" />
      <View className="px-5 py-4">{body}</View>
      <Sheet
        visible={archiving !== null}
        onClose={() => setArchiving(null)}
        title={copy.tiers.archiveTitle}
        testID="tiers-archive-sheet">
        <View className="gap-4">
          <Text className="text-body text-text">{copy.tiers.archiveBody}</Text>
          {archiving && archiving.memberCount > 0 ? (
            <Text className="text-body text-text-muted" testID="tiers-archive-members">
              {copy.tiers.keepers(archiving.memberCount)}
            </Text>
          ) : null}
          <Button
            label={copy.tiers.archiveConfirm}
            variant="destructive"
            onPress={confirmArchive}
            loading={archive.isPending}
            fullWidth
            testID="tiers-archive-confirm"
          />
          <Button
            label={copy.tiers.cancel}
            variant="ghost"
            onPress={() => setArchiving(null)}
            fullWidth
            testID="tiers-archive-cancel"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

/** One of the creator's tiers: the server's figures, plus edit, archive and order. */
function TierCard({
  tier,
  busy,
  onEdit,
  onArchive,
  onUp,
  onDown,
}: {
  tier: OwnTier;
  busy?: boolean;
  onEdit: () => void;
  onArchive?: () => void;
  onUp?: () => void;
  onDown?: () => void;
}) {
  const id = `tier-${tier.id}`;
  return (
    <Card className="gap-3" testID={id}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-1">
          <Text className="font-display text-subheading text-text">{tier.name}</Text>
          <View className="flex-row items-baseline gap-1">
            <PriceText amountKobo={tier.price.amountKobo} testID={`${id}-price`} />
            <Text className="text-body-sm text-text-muted">{copy.tiers.perMonth}</Text>
          </View>
        </View>
        {tier.state === 'archived' ? (
          <Badge label={copy.tiers.archivedBadge} variant="neutral" icon="archive-outline" />
        ) : (
          <View className="flex-row">
            <IconButton
              icon="arrow-up"
              accessibilityLabel={copy.tiers.moveUp(tier.name)}
              onPress={onUp}
              disabled={!onUp || busy}
              testID={`${id}-up`}
            />
            <IconButton
              icon="arrow-down"
              accessibilityLabel={copy.tiers.moveDown(tier.name)}
              onPress={onDown}
              disabled={!onDown || busy}
              testID={`${id}-down`}
            />
          </View>
        )}
      </View>
      <Text className="text-body text-text" testID={`${id}-members`}>
        {copy.tiers.members(tier.memberCount)}
      </Text>
      <Text className="text-body-sm text-text-muted" testID={`${id}-receive`}>
        {copy.tiers.youReceive} {formatKobo(tier.youReceive.amountKobo)} ({tier.feeLabel})
      </Text>
      {tier.priceNote ? (
        <Text className="text-body-sm text-text-muted" testID={`${id}-note`}>
          {tier.priceNote}
        </Text>
      ) : null}
      {tier.benefits.length > 0 ? (
        <View className="gap-1">
          {tier.benefits.map((b) => (
            <Text key={b} className="text-body-sm text-text">
              • {b}
            </Text>
          ))}
        </View>
      ) : null}
      <View className="flex-row gap-2">
        <Button
          label={copy.tiers.edit}
          variant="secondary"
          size="sm"
          onPress={onEdit}
          accessibilityLabel={`${copy.tiers.edit} ${tier.name}`}
          testID={`${id}-edit`}
        />
        {onArchive ? (
          <Button
            label={copy.tiers.archive}
            variant="ghost"
            size="sm"
            onPress={onArchive}
            accessibilityLabel={`${copy.tiers.archive} ${tier.name}`}
            testID={`${id}-archive`}
          />
        ) : null}
      </View>
    </Card>
  );
}
