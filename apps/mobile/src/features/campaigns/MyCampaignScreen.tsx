import type { MyCampaign } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  ListItem,
  Screen,
  Sheet,
  Text,
} from '@/components';
import { dateTime } from '@/features/checkout/order-ui';
import { Amount } from '@/features/earnings/Amount';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';

import { CampaignBadge, Fact, Loaded, Notice, Platforms, Points, Section } from './campaign-ui';
import { copy as clipperCopy } from './copy';
import { ownerCopy as copy } from './owner-copy';
import {
  useCampaignAction,
  useDeleteCampaign,
  useMyCampaign,
  type PostGroup,
} from './use-my-campaigns';

const words = copy.detail;
const { estimated } = clipperCopy;

function Budget({ money: m }: { money: NonNullable<MyCampaign['money']> }) {
  const row = (label: string, value: typeof m.budget, id: string) => (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="flex-1 text-body-sm text-text-muted">{label}</Text>
      <Amount value={value} size="base" testID={`budget-${id}`} />
    </View>
  );
  return (
    <Card className="gap-4" testID="campaign-money">
      <View className="gap-1">
        <Text variant="overline" className="text-text-muted">
          {words.remaining}
        </Text>
        <Amount value={m.remaining} size="xl" testID="budget-remaining" />
      </View>
      {/* Spent, then kept for approved posts: both widths are the server's. */}
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${words.spent} ${m.spentPercent}%, ${words.committed} ${m.committedPercent}%`}
        className="h-2 flex-row overflow-hidden rounded-full bg-surface-muted">
        <View className="h-full bg-primary" style={{ width: `${m.spentPercent}%` }} />
        <View className="h-full bg-border-strong" style={{ width: `${m.committedPercent}%` }} />
      </View>
      <View className="gap-2">
        {row(words.budget, m.budget, 'total')}
        {row(words.spent, m.spent, 'spent')}
        {row(words.committed, m.committed, 'committed')}
        {row(words.fee, m.fee, 'fee')}
      </View>
    </Card>
  );
}

/** What goes back: an estimate until it's sent. Both parts and the total are the server's. */
function Refund({ refund: r }: { refund: NonNullable<MyCampaign['refund']> }) {
  return (
    <Card className="gap-3" testID="campaign-refund">
      <View className="gap-1">
        <Text variant="overline" className="text-text-muted">
          {r.sentAt ? words.refundSent : words.refund}
        </Text>
        <Amount value={r.total} size="xl" testID="refund-total" />
      </View>
      <View className="gap-2">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-body-sm text-text-muted">{words.refundBudget}</Text>
          <Amount value={r.budget} testID="refund-budget" />
        </View>
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-body-sm text-text-muted">{words.refundFee}</Text>
          <Amount value={r.fee} testID="refund-fee" />
        </View>
      </View>
      <Text className="text-body-sm text-text-muted" testID="refund-note">
        {r.note}
      </Text>
    </Card>
  );
}

/** D17: what the campaign's link brought, for every clipper together. */
function Results({ tracking: t }: { tracking: NonNullable<MyCampaign['tracking']> }) {
  return (
    <Section title={words.results}>
      <Card className="gap-3" testID="campaign-results">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-body-sm text-text-muted">{words.visits}</Text>
          <Badge label={estimated} icon="analytics" />
          <Text variant="label" className="text-text" testID="results-visits">
            {t.visits}
          </Text>
        </View>
        <Fact label={words.orders} value={String(t.orders)} testID="results-orders" />
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-body-sm text-text-muted">{words.sales}</Text>
          <Amount value={t.sales} testID="results-sales" />
        </View>
        <Text className="text-caption text-text-muted">{t.note}</Text>
      </Card>
    </Section>
  );
}

function Details({ campaign: c }: { campaign: MyCampaign }) {
  const act = useCampaignAction(c);
  const remove = useDeleteCampaign(c.id);
  const [deleting, setDeleting] = useState(false);
  const [ending, setEnding] = useState(false);
  const over = c.state === 'ended' || c.state === 'settled';
  const queue = (group: PostGroup) =>
    router.push({ pathname: '/seller/campaigns/[id]/review', params: { id: c.id, group } });
  const run = (action: 'pause' | 'resume', done: string) =>
    act.mutate(action, {
      onSuccess: () => toast.show(done, 'success'),
      onError: (e) => toast.show(errorMessage(e), 'error'),
    });
  const posts: [PostGroup, string, number][] = [
    ['waiting', words.waiting, c.counts.waiting],
    ['approved', words.approved, c.counts.approved],
    ['rejected', words.rejected, c.counts.rejected],
    ['with_nexa', words.withNexa, c.counts.withNexa],
  ];
  return (
    <View className="gap-6 py-5">
      <View className="items-start gap-2">
        <CampaignBadge state={c.state} label={c.stateLabel} testID="campaign-state" />
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {c.input.title || c.typeLabel}
        </Text>
        <Text className="text-body text-text-muted" testID="campaign-state-line">
          {c.stateLine}
        </Text>
      </View>

      {c.reviewNote ? (
        <Notice
          icon="chatbox-ellipses-outline"
          title={words.note}
          body={c.reviewNote}
          testID="campaign-note"
        />
      ) : null}
      {c.nextDecisionBy ? (
        <Notice
          icon="time-outline"
          body={words.decideBy(dateTime(c.nextDecisionBy))}
          testID="campaign-deadline"
        />
      ) : null}

      {over && c.refund ? <Refund refund={c.refund} /> : null}
      {c.money ? <Budget money={c.money} /> : null}

      {c.money ? (
        <Section title={words.posts}>
          <Card flush className="px-4">
            {posts.map(([group, label, n], i) => (
              <ListItem
                key={group}
                title={label}
                right={
                  <Text variant="label" className="text-text">
                    {n}
                  </Text>
                }
                onPress={() => queue(group)}
                testID={`campaign-posts-${group}`}
                last={i === posts.length - 1}
              />
            ))}
          </Card>
        </Section>
      ) : null}

      {c.trackingUrl ? (
        <Card className="flex-row items-center gap-3" testID="campaign-tracking">
          <View className="flex-1">
            <Text className="text-caption text-text-muted">{words.link}</Text>
            <Text className="text-body-sm text-text" numberOfLines={1}>
              {c.trackingUrl}
            </Text>
          </View>
          <CopyButton value={c.trackingUrl} label="Copy" />
        </Card>
      ) : null}

      {c.tracking ? <Results tracking={c.tracking} /> : null}

      {c.input.title ? (
        <Section title={words.brief}>
          <Card className="gap-4">
            <Fact
              label={c.typeLabel}
              value={c.quote.reachLabel ?? c.quote.fullPayoutsLabel ?? ''}
            />
            <Platforms platforms={c.input.platforms} names />
            <Text className="text-body text-text">{c.input.description}</Text>
            <Points points={c.input.brief.dos} icon="checkmark" />
          </Card>
        </Section>
      ) : null}

      <View className="gap-2">
        {c.money ? (
          <Button
            label={words.statement}
            variant="secondary"
            fullWidth
            onPress={() =>
              router.push({ pathname: '/seller/campaigns/[id]/statement', params: { id: c.id } })
            }
            testID="campaign-statement"
          />
        ) : null}
        {c.money ? (
          <Button
            label={words.public}
            variant="secondary"
            fullWidth
            onPress={() => router.push({ pathname: '/campaigns/[id]', params: { id: c.id } })}
            testID="campaign-public"
          />
        ) : null}
        {c.can.pause ? (
          <Button
            label={words.pause}
            variant="ghost"
            fullWidth
            loading={act.isPending}
            onPress={() => run('pause', words.paused)}
            testID="campaign-pause"
          />
        ) : null}
        {c.can.end ? (
          <Button
            label={words.end}
            variant="ghost"
            fullWidth
            onPress={() => setEnding(true)}
            testID="campaign-end"
          />
        ) : null}
        {c.can.delete ? (
          <Button
            label={words.delete}
            variant="ghost"
            fullWidth
            onPress={() => setDeleting(true)}
            testID="campaign-delete"
          />
        ) : null}
      </View>

      <Sheet
        visible={ending}
        onClose={() => setEnding(false)}
        title={words.endTitle}
        testID="campaign-end-sheet">
        <View className="gap-4 pb-2">
          <Text className="text-body text-text-muted">{words.endBody}</Text>
          {c.refund ? (
            <View className="gap-1">
              <View className="flex-row items-center justify-between gap-3">
                <Text className="flex-1 text-body text-text">{words.endRefund}</Text>
                <Amount value={c.refund.total} size="lg" testID="end-refund" />
              </View>
              <Text className="text-body-sm text-text-muted">{c.refund.note}</Text>
            </View>
          ) : null}
          <Button
            label={words.end}
            variant="destructive"
            fullWidth
            loading={act.isPending}
            onPress={() =>
              act.mutate('end', {
                onSuccess: () => toast.show(words.ended, 'success'),
                onError: (e) => toast.show(errorMessage(e), 'error'),
                onSettled: () => setEnding(false),
              })
            }
            testID="campaign-end-confirm"
          />
        </View>
      </Sheet>

      <Sheet
        visible={deleting}
        onClose={() => setDeleting(false)}
        title={words.deleteTitle}
        testID="campaign-delete-sheet">
        <View className="gap-3 pb-2">
          <Text className="text-body text-text-muted">{words.deleteBody}</Text>
          <Button
            label={words.delete}
            variant="destructive"
            fullWidth
            loading={remove.isPending}
            onPress={() =>
              remove.mutate(undefined, {
                onSuccess: () => {
                  setDeleting(false);
                  toast.show(words.deleted, 'success');
                  router.back();
                },
                onError: (e) => toast.show(errorMessage(e), 'error'),
              })
            }
            testID="campaign-delete-confirm"
          />
        </View>
      </Sheet>
    </View>
  );
}

/** The one next step, by what the server allows now. */
function Action({ campaign: c }: { campaign: MyCampaign }) {
  const act = useCampaignAction(c);
  const params = { id: c.id };
  if (c.can.fund) {
    return (
      <View className="gap-2">
        <Button
          label={words.pay}
          fullWidth
          onPress={() => router.push({ pathname: '/seller/campaigns/[id]/pay', params })}
          testID="campaign-fund"
        />
        {c.orderId ? (
          <Button
            label={words.checkPayment}
            variant="ghost"
            fullWidth
            onPress={() =>
              router.push({ pathname: '/orders/[id]/status', params: { id: c.orderId! } })
            }
            testID="campaign-check-payment"
          />
        ) : null}
      </View>
    );
  }
  if (c.can.review) {
    return (
      <Button
        label={words.review(c.counts.waiting)}
        fullWidth
        onPress={() => router.push({ pathname: '/seller/campaigns/[id]/review', params })}
        testID="campaign-review"
      />
    );
  }
  if (c.can.edit) {
    return (
      <Button
        label={words.edit}
        fullWidth
        onPress={() => router.push({ pathname: '/seller/campaigns/[id]/edit', params })}
        testID="campaign-edit"
      />
    );
  }
  return (
    <Button
      label={words.resume}
      fullWidth
      loading={act.isPending}
      onPress={() =>
        act.mutate('resume', {
          onSuccess: () => toast.show(words.resumed, 'success'),
          onError: (e) => toast.show(errorMessage(e), 'error'),
        })
      }
      testID="campaign-resume"
    />
  );
}

/** /seller/campaigns/[id] (R14): where it is, what's left of the budget, and what to do next. */
export function MyCampaignScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('campaigns');
  const campaign = useMyCampaign(id);
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  const c = campaign.data;
  const acts = !!c && (c.can.fund || c.can.review || c.can.edit || c.can.resume);
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      footer={on && acts ? <Action campaign={c} /> : undefined}
      testID="my-campaign-screen">
      <ItemHeader title={words.header} testID="my-campaign-header" />
      <View className="px-5">
        {on ? (
          <Loaded query={campaign} testID="my-campaign">
            {(data) => <Details campaign={data} />}
          </Loaded>
        ) : (
          <EmptyState icon="megaphone-outline" title={copy.off} testID="my-campaign-off" />
        )}
      </View>
    </Screen>
  );
}
