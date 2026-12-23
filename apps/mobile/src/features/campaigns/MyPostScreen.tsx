import type { CampaignSubmission } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, EmptyState, Input, Screen, Sheet, Text } from '@/components';
import { dateTime } from '@/features/checkout/order-ui';
import { Amount } from '@/features/earnings/Amount';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { InfoButton } from '@/features/guidance/InfoButton';
import { GuestGate } from '@/features/guest/GuestGate';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { openExternal } from '@/lib/open-external';
import { toast } from '@/stores/toast-store';

import { pickImage } from './asset-upload';
import { Fact, Loaded, Notice, PostBadge, Section } from './campaign-ui';
import { copy } from './copy';
import {
  useAddInsights,
  useDisputePost,
  useMySubmission,
  useWithdrawSubmission,
  useSignedIn,
} from './use-campaigns';

const words = copy.posts;

/** What it earned: the server's figure, once Nexa has checked the views. */
function Earned({ post: p }: { post: CampaignSubmission }) {
  if (!p.earnings) return null;
  return (
    <Card className="gap-2" testID="post-earnings">
      <Text variant="overline" className="text-text-muted">
        {words.earned}
      </Text>
      <Amount value={p.earnings} size="xl" testID="post-earned" />
      {p.heldUntil ? (
        <Text className="text-body-sm text-text-muted" testID="post-held">
          {words.heldUntil(dateTime(p.heldUntil))}
        </Text>
      ) : null}
      {p.payNote ? (
        <Text className="text-body-sm text-text" testID="post-pay-note">
          {p.payNote}
        </Text>
      ) : null}
      {p.transactionId ? (
        <Button
          label={words.seeEarnings}
          variant="secondary"
          size="sm"
          className="self-start"
          onPress={() =>
            router.push({ pathname: '/seller/earnings/[id]', params: { id: p.transactionId! } })
          }
          testID="post-see-earnings"
        />
      ) : null}
    </Card>
  );
}

function Insights({ post: p }: { post: CampaignSubmission }) {
  const add = useAddInsights(p.id);
  if (p.insightsSentAt) {
    return (
      <Notice
        icon="checkmark-circle-outline"
        body={words.insightsAdded(dateTime(p.insightsSentAt))}
        testID="post-insights-added"
      />
    );
  }
  if (!p.can.addInsights || !p.insightsBy) return null;
  const choose = async () => {
    const image = await pickImage();
    if (!image) return;
    add.mutate(image, {
      onSuccess: () => toast.show(words.insightsDone, 'success'),
      onError: (e) => toast.show(errorMessage(e), 'error'),
    });
  };
  return (
    <Card className="gap-3" testID="post-insights">
      <Text className="text-body text-text">{words.insightsBody(dateTime(p.insightsBy))}</Text>
      <Button
        label={words.insights}
        fullWidth
        loading={add.isPending}
        onPress={() => void choose()}
        testID="post-insights-add"
      />
    </Card>
  );
}

function Dispute({ post: p }: { post: CampaignSubmission }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const dispute = useDisputePost(p.id);
  if (!p.can.dispute || !p.disputeBy) return null;
  return (
    <View className="gap-3">
      <Text className="text-body-sm text-text-muted">{words.disputeBy(dateTime(p.disputeBy))}</Text>
      <Button label={words.dispute} fullWidth onPress={() => setOpen(true)} testID="post-dispute" />
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={words.disputeTitle}
        testID="dispute-sheet">
        <View className="gap-4 pb-2">
          <Text className="text-body text-text-muted">{words.disputeBody}</Text>
          <Input
            label={words.disputeLabel}
            helper={words.disputeHelper}
            error={dispute.isError ? errorMessage(dispute.error) : undefined}
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={500}
            testID="dispute-message"
          />
          <Button
            label={words.disputeSend}
            fullWidth
            disabled={!message.trim()}
            loading={dispute.isPending}
            onPress={() =>
              dispute.mutate(message.trim(), {
                onSuccess: () => {
                  setOpen(false);
                  toast.show(words.disputeSent, 'success');
                },
              })
            }
            testID="dispute-send"
          />
        </View>
      </Sheet>
    </View>
  );
}

function Details({ post: p }: { post: CampaignSubmission }) {
  const [asking, setAsking] = useState(false);
  const withdraw = useWithdrawSubmission(p.id);
  return (
    <View className="gap-6 py-5">
      <View className="items-start gap-2">
        <PostBadge state={p.state} label={p.stateLabel} testID="post-state" />
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {p.campaign.title}
        </Text>
        <Text className="text-body text-text-muted" testID="post-state-line">
          {p.stateLine}
        </Text>
      </View>

      {p.rejection ? (
        <Card className="gap-1" testID="post-rejection">
          <Text variant="overline" className="text-text-muted">
            {words.why}
          </Text>
          <Text variant="label" className="text-text">
            {p.rejection.label}
          </Text>
          {p.rejection.message ? (
            <Text className="text-body text-text">{p.rejection.message}</Text>
          ) : null}
        </Card>
      ) : null}

      <Dispute post={p} />
      <Earned post={p} />
      <Insights post={p} />

      {p.views ? (
        <Card className="gap-2" testID="post-views">
          <View className="flex-row items-center justify-between">
            <Text variant="overline" className="text-text-muted">
              {p.views.estimated ? words.views : words.finalViews}
            </Text>
            <InfoButton explainer="views_lock" className="-mr-3 -mt-3" testID="post-views-info" />
          </View>
          <View className="flex-row flex-wrap items-center gap-3">
            <Text className="font-display text-title text-text">{p.views.label}</Text>
            {p.views.estimated ? (
              <Badge label={copy.estimated} icon="analytics" testID="post-views-estimated" />
            ) : null}
          </View>
          <Text className="text-caption text-text-muted">
            {words.updated(dateTime(p.views.updatedAt))}
          </Text>
        </Card>
      ) : null}

      {p.keepUpNote ? (
        <Notice icon="time-outline" body={p.keepUpNote} testID="post-keep-up" />
      ) : null}

      <Card className="gap-2">
        <Fact label={words.from} value={`@${p.account.handle} · ${p.account.platformLabel}`} />
        <Fact label={words.posted} value={dateTime(p.postedAt)} />
        {p.locksAt ? <Fact label={words.locks} value={dateTime(p.locksAt)} /> : null}
        {p.keepUpNote ? (
          <Fact
            label={words.maxEarnings}
            value={formatKobo(p.maxEarnings.amountKobo)}
            testID="post-max"
          />
        ) : null}
      </Card>

      <View className="gap-2">
        <Button
          label={words.open}
          variant="secondary"
          fullWidth
          onPress={() => void openExternal(p.url)}
          testID="post-open"
        />
        <Button
          label={words.campaign}
          variant="ghost"
          fullWidth
          onPress={() =>
            router.push({ pathname: '/campaigns/[id]', params: { id: p.campaign.id } })
          }
          testID="post-campaign"
        />
      </View>

      <Section title={words.history}>
        {p.events.map((e) => (
          <View key={`${e.at}${e.label}`} className="gap-0.5">
            <Text variant="label" className="text-text">
              {e.label}
            </Text>
            {e.detail ? <Text className="text-body-sm text-text">{e.detail}</Text> : null}
            <Text className="text-caption text-text-muted">{dateTime(e.at)}</Text>
          </View>
        ))}
      </Section>

      {p.can.withdraw ? (
        <Button
          label={words.withdraw}
          variant="ghost"
          fullWidth
          onPress={() => setAsking(true)}
          testID="post-withdraw"
        />
      ) : null}
      <Sheet
        visible={asking}
        onClose={() => setAsking(false)}
        title={words.withdrawTitle}
        testID="withdraw-sheet">
        <View className="gap-3 pb-2">
          <Text className="text-body text-text-muted">{words.withdrawBody}</Text>
          <Button
            label={words.withdrawYes}
            variant="destructive"
            fullWidth
            loading={withdraw.isPending}
            onPress={() =>
              withdraw.mutate(undefined, {
                onSuccess: () => toast.show(words.withdrawn, 'success'),
                onError: (e) => toast.show(errorMessage(e), 'error'),
                onSettled: () => setAsking(false),
              })
            }
            testID="withdraw-confirm"
          />
          <Button
            label={words.keep}
            variant="ghost"
            fullWidth
            onPress={() => setAsking(false)}
            testID="withdraw-cancel"
          />
        </View>
      </Sheet>
    </View>
  );
}

/** /campaigns/posts/[id] (R14): one post: its state, estimated views, why, and what happened. */
export function MyPostScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('campaigns');
  const post = useMySubmission(id);
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  const signedIn = useSignedIn();
  if (on && !signedIn) {
    return <GuestGate reason="campaign" returnTo={`/campaigns/posts/${id}`} testID="guest-post" />;
  }
  return (
    <Screen scroll padded={false} edges={['top', 'bottom']} testID="my-post-screen">
      <ItemHeader title={words.header} testID="my-post-header" />
      <View className="px-5">
        {on ? (
          <Loaded query={post} testID="my-post">
            {(data) => <Details post={data} />}
          </Loaded>
        ) : (
          <EmptyState icon="megaphone-outline" title={copy.off} testID="my-post-off" />
        )}
      </View>
    </Screen>
  );
}
