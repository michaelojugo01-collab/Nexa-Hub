import type { Campaign } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatKobo } from '@nexa/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import {
  Avatar,
  Button,
  Card,
  CopyButton,
  EmptyState,
  ListItem,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { shortDate } from '@/features/earnings/earnings-ui';
import { InfoButton } from '@/features/guidance/InfoButton';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { openExternal } from '@/lib/open-external';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { Bar, Fact, Loaded, Notice, ownerLine, Platforms, Points, Section } from './campaign-ui';
import { copy } from './copy';
import { useCampaign, useCampaignAssets, useSignedIn } from './use-campaigns';

const open = (url: string) => void openExternal(url);

function Assets({ campaign: c }: { campaign: Campaign }) {
  const assets = useCampaignAssets(c.id, c.joined);
  if (!c.assetCount) return null;
  return (
    <Section title={copy.detail.assets}>
      {!c.joined ? (
        <Notice
          icon="lock-closed-outline"
          body={copy.detail.assetsLocked(c.assetCount)}
          testID="campaign-assets-locked"
        />
      ) : assets.data ? (
        <Card flush className="px-4">
          {assets.data.data.map((a, i, all) => (
            <ListItem
              key={a.id}
              icon={a.kind === 'video' ? 'videocam-outline' : 'link-outline'}
              title={a.title}
              onPress={a.url ? () => open(a.url!) : undefined}
              testID={`campaign-asset-${a.id}`}
              last={i === all.length - 1}
            />
          ))}
        </Card>
      ) : assets.isError ? (
        <Notice body={errorMessage(assets.error)} testID="campaign-assets-error" />
      ) : (
        <Skeleton className="h-14 w-full rounded-lg" />
      )}
    </Section>
  );
}

function Details({ campaign: c }: { campaign: Campaign }) {
  const { colors } = useTheme();
  const words = copy.detail;
  return (
    <View className="gap-6 py-5">
      <View className="gap-3">
        <View className="flex-row items-center gap-3">
          <Avatar name={c.owner.name} uri={c.owner.avatarUrl} size="sm" />
          <Text className="flex-1 text-body-sm text-text-muted">{ownerLine(c)}</Text>
        </View>
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {c.title}
        </Text>
        <Platforms platforms={c.platforms} names testID="campaign-platforms" />
      </View>

      {!c.canSubmit && c.joinBlock ? (
        <Notice body={c.joinBlock.message} testID="campaign-block" />
      ) : c.joined && !c.canSubmit && c.submitBlock ? (
        <Notice body={c.submitBlock.message} testID="campaign-block" />
      ) : null}

      <Card className="gap-4" testID="campaign-pay">
        <View className="gap-1">
          <Text variant="overline" className="text-text-muted">
            {words.pays}
          </Text>
          <Text className="font-display text-heading text-text" testID="campaign-pay-label">
            {c.pay.label}
          </Text>
        </View>
        <View className="gap-2">
          {c.pay.minimumLabel ? <Fact label={words.minimum} value={c.pay.minimumLabel} /> : null}
          <Fact label={words.perPost} value={formatKobo(c.pay.maxPerSubmission.amountKobo)} />
          <Fact label={words.perCreator} value={formatKobo(c.pay.maxPerCreator.amountKobo)} />
          <Fact label={words.window} value={words.windowValue(c.viewWindowDays)} />
          <Fact label={words.dates} value={`${shortDate(c.startsAt)} – ${shortDate(c.endsAt)}`} />
        </View>
        <Bar
          percent={c.budgetLeft.remainingPercent}
          label={c.budgetLeft.label}
          testID="campaign-budget"
        />
        <Text className="text-caption text-text-muted">{words.paidUpfront}</Text>
      </Card>

      <Section title={words.about}>
        <Text className="text-body text-text">{c.description}</Text>
      </Section>

      <Section title={words.brief}>
        <Card className="gap-4">
          <View className="gap-2">
            <Text variant="overline" className="text-text-muted">
              {words.dos}
            </Text>
            <Points points={c.brief.dos} icon="checkmark" />
          </View>
          {c.brief.donts.length ? (
            <View className="gap-2">
              <Text variant="overline" className="text-text-muted">
                {words.donts}
              </Text>
              <Points points={c.brief.donts} icon="close" />
            </View>
          ) : null}
        </Card>
      </Section>

      {c.requirements.length ? (
        <Section title={words.requirements}>
          <Card className="gap-4" testID="campaign-requirements">
            {c.requirements.map((r) => (
              <View key={r.title} className="flex-row items-center gap-3">
                <View className="flex-1">
                  <Text className="text-caption text-text-muted">{r.title}</Text>
                  <Text className="text-body text-text">{r.body}</Text>
                </View>
                <CopyButton
                  value={r.body}
                  label={words.copy}
                  accessibilityLabel={`${words.copy} ${r.body}`}
                  onCopied={() => toast.show(words.copied, 'success')}
                />
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      {c.examples.length ? (
        <Section title={words.examples}>
          <Card flush className="px-4">
            {c.examples.map((e, i) => (
              <ListItem
                key={e.url}
                icon="play-circle-outline"
                title={e.title}
                onPress={() => open(e.url)}
                testID={`campaign-example-${i}`}
                last={i === c.examples.length - 1}
              />
            ))}
          </Card>
        </Section>
      ) : null}

      <Assets campaign={c} />

      <Section title={words.who}>
        {c.eligibility.length ? (
          c.eligibility.map((e) => (
            <View key={e.key} className="flex-row gap-3" testID={`campaign-needs-${e.key}`}>
              <Ionicons
                name={
                  e.met === null
                    ? 'ellipse-outline'
                    : e.met
                      ? 'checkmark-circle'
                      : 'close-circle-outline'
                }
                size={20}
                color={colors.text}
                accessibilityLabel={e.met === null ? undefined : e.met ? 'Met' : 'Not met'}
              />
              <Text className="flex-1 text-body text-text">{e.label}</Text>
            </View>
          ))
        ) : (
          <Text className="text-body text-text">{words.everyone}</Text>
        )}
      </Section>

      <Section title={words.how}>
        {c.payNote ? <Notice body={c.payNote} testID="campaign-pay-note" /> : null}
        {c.howItPays.map((step, i) => (
          <View key={step.title} className="flex-row gap-3">
            <Text className="w-6 font-display text-heading text-text-muted">{i + 1}</Text>
            <View className="flex-1 gap-1">
              <Text variant="label" className="text-text">
                {step.title}
              </Text>
              <Text className="text-body-sm text-text-muted">{step.body}</Text>
            </View>
          </View>
        ))}
      </Section>
    </View>
  );
}

function Action({ campaign: c }: { campaign: Campaign }) {
  const signedIn = useSignedIn();
  const words = copy.detail;
  const go = (path: '/campaigns/[id]/join' | '/campaigns/[id]/submit') =>
    router.push({ pathname: path, params: { id: c.id } });
  // The documents are new or changed: accepting them again is the same screen.
  const accept = c.joined && c.submitBlock?.code === 'TERMS_REQUIRED';
  return (
    <View className="gap-2">
      {c.canSubmit ? (
        <Button
          label={words.submit}
          fullWidth
          onPress={() => go('/campaigns/[id]/submit')}
          testID="campaign-submit"
        />
      ) : c.canJoin || accept ? (
        <Button
          label={accept ? copy.join.updatedTitle : words.join}
          fullWidth
          onPress={() =>
            signedIn ? go('/campaigns/[id]/join') : promptSignUp('campaign', `/campaigns/${c.id}`)
          }
          testID="campaign-join"
        />
      ) : null}
      {c.mySubmissionCount ? (
        <Button
          label={words.myPosts(c.mySubmissionCount)}
          variant={c.canSubmit ? 'ghost' : 'secondary'}
          fullWidth
          onPress={() => router.push('/campaigns/posts')}
          testID="campaign-my-posts"
        />
      ) : null}
    </View>
  );
}

/** /campaigns/[id] (R14): what it pays, the brief, the files, and the one next step. */
export function CampaignScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('campaigns');
  const campaign = useCampaign(id);
  const c = campaign.data;
  const acts =
    !!c &&
    (c.canSubmit ||
      c.canJoin ||
      c.mySubmissionCount > 0 ||
      c.submitBlock?.code === 'TERMS_REQUIRED');
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      footer={on && acts ? <Action campaign={c} /> : undefined}
      testID="campaign-screen">
      <ItemHeader
        title={copy.detail.header}
        testID="campaign-header"
        right={
          on ? (
            <InfoButton explainer="campaign_payments" className="-mr-3" testID="campaign-info" />
          ) : undefined
        }
      />
      <View className="px-5">
        {on ? (
          <Loaded query={campaign} testID="campaign">
            {(data) => <Details campaign={data} />}
          </Loaded>
        ) : (
          <EmptyState icon="megaphone-outline" title={copy.off} testID="campaign-off" />
        )}
      </View>
    </Screen>
  );
}
