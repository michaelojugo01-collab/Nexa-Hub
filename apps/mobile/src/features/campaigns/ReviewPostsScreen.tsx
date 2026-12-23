import type { OwnerSubmission, SubmissionRejectReason } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, Chip, EmptyState, Input, Screen, Sheet, Text } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { timeLeftWords, useCountdown } from '@/lib/use-countdown';
import { openExternal } from '@/lib/open-external';
import { toast } from '@/stores/toast-store';

import { Checks, Loaded, Notice, PagedList, PostBadge, Section } from './campaign-ui';
import { ownerCopy as copy } from './owner-copy';
import { useCampaignOptions } from './use-campaigns';
import { useCampaignPosts, useDecidePost, type Decision, type PostGroup } from './use-my-campaigns';

const words = copy.queue;
const GROUPS: PostGroup[] = ['waiting', 'approved', 'rejected', 'with_nexa'];

function Post({ post: p, compact = false }: { post: OwnerSubmission; compact?: boolean }) {
  const seconds = useCountdown(p.decideBy);
  return (
    <View className="gap-5">
      <View className="items-start gap-2">
        {p.decideBy ? (
          <Badge
            label={words.left(timeLeftWords(seconds))}
            variant={p.deadlineNear ? 'warning' : 'neutral'}
            icon="time"
            testID={`post-${p.id}-deadline`}
          />
        ) : (
          <PostBadge state={p.state} label={p.stateLabel} testID={`post-${p.id}-state`} />
        )}
        <Text accessibilityRole="header" variant="heading" className="text-text">
          {words.from(p.account.handle, p.account.platformLabel)}
        </Text>
        {p.account.followers !== null ? (
          <Text className="text-body-sm text-text-muted">
            {words.followers(p.account.followers.toLocaleString('en-NG'))}
          </Text>
        ) : null}
        {p.views ? (
          <Text className="text-body-sm text-text">
            {p.views.label}
            {p.views.estimated ? ' · Estimated' : ''}
          </Text>
        ) : null}
      </View>
      {p.rejection ? (
        <Text className="text-body-sm text-text">{p.rejection.message ?? p.rejection.label}</Text>
      ) : null}
      <Button
        label={words.open}
        variant="secondary"
        fullWidth
        onPress={() => void openExternal(p.url)}
        accessibilityLabel={`${words.open}, @${p.account.handle}`}
        testID={`post-${p.id}-open`}
      />
      {compact ? null : (
        <>
          {p.caption ? (
            <View className="gap-1">
              <Text className="text-caption text-text-muted">{words.caption}</Text>
              <Text className="text-body text-text">{p.caption}</Text>
            </View>
          ) : null}
          <Section title={words.checks}>
            <Checks checks={p.checks} />
          </Section>
          {p.approveBlock ? <Notice body={p.approveBlock.message} testID="review-block" /> : null}
        </>
      )}
    </View>
  );
}

function RejectForm({
  busy,
  onSend,
}: { busy: boolean; onSend: (d: Decision) => void } & {
  busy: boolean;
}) {
  const reasons = useCampaignOptions().data?.rejectReasons ?? [];
  const [reason, setReason] = useState<SubmissionRejectReason | null>(null);
  const [message, setMessage] = useState('');
  return (
    <View className="gap-4 pb-2">
      <Text className="text-body text-text-muted">{words.rejectBody}</Text>
      <View className="flex-row flex-wrap gap-2">
        {reasons.map((r) => (
          <Chip
            key={r.code}
            label={r.label}
            selected={reason === r.code}
            onPress={() => setReason(r.code)}
            testID={`reject-${r.code}`}
          />
        ))}
      </View>
      <Input
        label={words.message}
        value={message}
        onChangeText={setMessage}
        helper={reason === 'other' ? words.otherHelper : words.messageHelper}
        multiline
        maxLength={300}
        testID="reject-message"
      />
      <Button
        label={words.reject}
        fullWidth
        disabled={!reason}
        loading={busy}
        onPress={() =>
          reason &&
          onSend({
            kind: 'reject',
            body: { expectedVersion: 0, reason, message: message.trim() || null },
          })
        }
        testID="reject-confirm"
      />
    </View>
  );
}

function NexaForm({ busy, onSend }: { busy: boolean; onSend: (d: Decision) => void }) {
  const [message, setMessage] = useState('');
  return (
    <View className="gap-4 pb-2">
      <Text className="text-body text-text-muted">{words.nexaBody}</Text>
      <Input
        label={words.message}
        value={message}
        onChangeText={setMessage}
        helper={words.otherHelper}
        multiline
        maxLength={300}
        testID="escalate-message"
      />
      <Button
        label={words.nexaConfirm}
        fullWidth
        disabled={!message.trim()}
        loading={busy}
        onPress={() =>
          onSend({ kind: 'escalate', body: { expectedVersion: 0, message: message.trim() } })
        }
        testID="escalate-confirm"
      />
    </View>
  );
}

/** One post at a time, with big Approve and Reject buttons (never a swipe). */
function Waiting({ campaignId, tabs }: { campaignId: string; tabs: React.ReactElement }) {
  const posts = useCampaignPosts(campaignId, 'waiting');
  const decide = useDecidePost(campaignId);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [sheet, setSheet] = useState<'reject' | 'nexa' | null>(null);
  const all = posts.data?.pages.flatMap((p) => p.data) ?? [];
  // Skipped ones come round again, after the rest.
  const p =
    all.find((x) => !skipped.includes(x.id)) ?? all.find((x) => x.id === skipped[0]) ?? all[0];

  function send(d: Decision) {
    if (!p || decide.isPending) return;
    const decision: Decision =
      d.kind === 'approve'
        ? d
        : ({ ...d, body: { ...d.body, expectedVersion: p.version } } as Decision);
    decide.mutate(
      { postId: p.id, decision },
      {
        onSuccess: () => {
          setSheet(null);
          toast.show(
            { approve: words.approved, reject: words.rejected, escalate: words.sentToNexa }[d.kind],
            'success',
          );
        },
        onError: (e) => toast.show(errorMessage(e), 'error'),
      },
    );
  }

  return (
    <Screen
      scroll
      padded={false}
      edges={['bottom']}
      footer={
        p ? (
          <View className="gap-3">
            {p.approveBlock ? null : (
              <Text className="text-center text-caption text-text-muted" testID="review-reserve">
                {words.reserve(formatKobo(p.reserve.amountKobo))}
              </Text>
            )}
            <View className="flex-row gap-3">
              <Button
                label={words.reject}
                variant="secondary"
                size="lg"
                className="flex-1"
                disabled={!p.can.reject || decide.isPending}
                onPress={() => setSheet('reject')}
                testID="review-reject"
              />
              <Button
                label={words.approve}
                size="lg"
                className="flex-1"
                disabled={!p.can.approve}
                loading={decide.isPending && decide.variables.decision.kind === 'approve'}
                onPress={() => send({ kind: 'approve', version: p.version })}
                testID="review-approve"
              />
            </View>
          </View>
        ) : undefined
      }
      testID="review-waiting">
      {tabs}
      <View className="px-5">
        {p ? (
          <View className="gap-5" testID={`review-${p.id}`}>
            <Post key={p.id} post={p} />
            <View className="gap-2">
              {p.can.escalate ? (
                <Button
                  label={words.nexa}
                  variant="ghost"
                  fullWidth
                  onPress={() => setSheet('nexa')}
                  testID="review-nexa"
                />
              ) : null}
              {all.length > 1 ? (
                <Button
                  label={words.skip}
                  variant="ghost"
                  fullWidth
                  onPress={() => setSkipped((s) => [...s.filter((x) => x !== p.id), p.id])}
                  testID="review-skip"
                />
              ) : null}
            </View>
          </View>
        ) : (
          <Loaded<unknown> query={posts as never} testID="review">
            {() => (
              <EmptyState
                icon="checkmark-done-outline"
                title={words.doneTitle}
                description={words.doneBody}
                testID="review-empty"
              />
            )}
          </Loaded>
        )}
      </View>
      <Sheet
        visible={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet === 'nexa' ? words.nexaTitle : words.rejectTitle}
        testID="review-sheet">
        {sheet === 'reject' ? <RejectForm busy={decide.isPending} onSend={send} /> : null}
        {sheet === 'nexa' ? <NexaForm busy={decide.isPending} onSend={send} /> : null}
      </Sheet>
    </Screen>
  );
}

function Decided({
  campaignId,
  group,
  tabs,
}: {
  campaignId: string;
  group: PostGroup;
  tabs: React.ReactElement;
}) {
  const posts = useCampaignPosts(campaignId, group);
  return (
    <PagedList
      query={posts}
      testID="review"
      header={tabs}
      empty={<EmptyState icon="film-outline" title={words.emptyTitle} testID="review-none" />}
      renderItem={(p) => (
        <Card className="mx-5 mb-3" testID={`review-${p.id}`}>
          <Post post={p} compact />
        </Card>
      )}
    />
  );
}

/** /seller/campaigns/[id]/review (R14): decide on posts, and look back at decided ones. */
export function ReviewPostsScreen() {
  const { id = '', group: first } = useLocalSearchParams<{ id: string; group?: string }>();
  const on = useFeatureFlag('campaigns');
  const [group, setGroup] = useState<PostGroup>(
    GROUPS.includes(first as PostGroup) ? (first as PostGroup) : 'waiting',
  );
  const tabs = (
    <View className="flex-row flex-wrap gap-2 px-5 py-4">
      {GROUPS.map((g) => (
        <Chip
          key={g}
          label={words.groups[g]}
          selected={group === g}
          onPress={() => setGroup(g)}
          testID={`review-tab-${g}`}
        />
      ))}
    </View>
  );
  return (
    <Screen padded={false} edges={['top']} testID="review-screen">
      <ItemHeader
        title={words.title}
        testID="review-header"
        right={
          on ? (
            <InfoButton explainer="campaign_payments" className="-mr-3" testID="review-info" />
          ) : undefined
        }
      />
      {!on ? (
        <EmptyState icon="megaphone-outline" title={copy.off} testID="review-off" />
      ) : group === 'waiting' ? (
        <Waiting campaignId={id} tabs={tabs} />
      ) : (
        <Decided key={group} campaignId={id} group={group} tabs={tabs} />
      )}
    </Screen>
  );
}
