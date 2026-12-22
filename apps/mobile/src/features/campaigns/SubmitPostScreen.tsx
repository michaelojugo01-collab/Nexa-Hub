import type { Campaign, SocialAccount } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, Input, Screen, Text } from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { InfoButton } from '@/features/guidance/InfoButton';
import { TickBox } from '@/features/legal/TickBox';
import { GuestGate } from '@/features/guest/GuestGate';
import { ItemHeader } from '@/features/library/ItemHeader';
import { track } from '@/lib/analytics';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { Loaded, Notice, Points, Section } from './campaign-ui';
import { copy } from './copy';
import {
  useCampaign,
  useCampaignOptions,
  useSocialAccounts,
  useSubmitPost,
  useSignedIn,
} from './use-campaigns';

const words = copy.submit;

function Form({ campaign: c, accounts }: { campaign: Campaign; accounts: SocialAccount[] }) {
  const options = useCampaignOptions().data;
  const usable = accounts.filter(
    (a) => a.status === 'verified' && c.platforms.includes(a.platform),
  );
  const [url, setUrl] = useState('');
  const [accountId, setAccountId] = useState<string | null>(
    // With several accounts the person chooses: a guess could be the wrong one.
    usable.length === 1 ? usable[0]!.id : null,
  );
  const [hours, setHours] = useState<number | null>(null);
  const [caption, setCaption] = useState('');
  const [ticked, setTicked] = useState(false);
  // One key per post on this form: a retry sends the same one, a changed link is a new post.
  const [attempt, setAttempt] = useState(() => newIdempotencyKey('post'));
  const submit = useSubmitPost(c.id);
  const account = usable.find((a) => a.id === accountId);
  const example = options?.platforms.find((p) => p.platform === account?.platform)?.postExample;
  const ready = !!url.trim() && !!account && hours !== null && ticked;

  function changed() {
    setAttempt(newIdempotencyKey('post'));
    submit.reset();
  }
  const send = () => {
    if (!ready || submit.isPending) return;
    submit.mutate(
      {
        body: {
          url: url.trim(),
          accountId: account.id,
          postedHoursAgo: hours,
          caption: caption.trim() || null,
          confirmed: true,
        },
        key: attempt,
      },
      {
        onSuccess: (post) => {
          track('campaign_post_submitted', { campaignId: c.id });
          toast.show(words.sent, 'success');
          router.replace({ pathname: '/campaigns/posts/[id]', params: { id: post.id } });
        },
      },
    );
  };

  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      footer={
        usable.length ? (
          <Button
            label={words.send}
            fullWidth
            disabled={!ready}
            loading={submit.isPending}
            onPress={send}
            testID="submit-send"
          />
        ) : (
          <Button
            label={words.addAccount}
            fullWidth
            onPress={() => router.push('/campaigns/accounts')}
            testID="submit-add-account"
          />
        )
      }
      testID="submit-screen">
      <ItemHeader
        title={words.title}
        subtitle={c.title}
        testID="submit-header"
        right={<InfoButton explainer="views_lock" className="-mr-3" testID="submit-info" />}
      />
      <View className="gap-6 px-5 py-5">
        {c.submitBlock ? <Notice body={c.submitBlock.message} testID="submit-block" /> : null}
        {!usable.length ? (
          <Notice icon="at-outline" body={words.noAccount} testID="submit-no-account" />
        ) : (
          <>
            <View className="gap-2">
              <Text variant="label" className="text-text">
                {words.account}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {usable.map((a) => (
                  <Chip
                    key={a.id}
                    label={`@${a.handle} · ${a.platformLabel}`}
                    selected={a.id === accountId}
                    onPress={() => {
                      setAccountId(a.id);
                      changed();
                    }}
                    testID={`submit-account-${a.id}`}
                  />
                ))}
              </View>
            </View>
            <Input
              label={words.link}
              value={url}
              onChangeText={(t) => {
                setUrl(t);
                changed();
              }}
              placeholder={example}
              helper={words.linkHelper}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              clearable
              testID="submit-url"
            />
            <View className="gap-2">
              <Text variant="label" className="text-text">
                {words.when}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {words.ago.map((o) => (
                  <Chip
                    key={o.hours}
                    label={o.label}
                    selected={hours === o.hours}
                    onPress={() => {
                      setHours(o.hours);
                      changed();
                    }}
                    testID={`submit-ago-${o.hours}`}
                  />
                ))}
              </View>
            </View>
            <Input
              label={words.caption}
              value={caption}
              onChangeText={(t) => {
                setCaption(t);
                changed();
              }}
              helper={words.captionHelper}
              multiline
              maxLength={2_200}
              testID="submit-caption"
            />
            <Section title={words.check}>
              <Card className="gap-3">
                <Points
                  points={[...c.brief.dos, ...c.requirements.map((r) => `${r.title}: ${r.body}`)]}
                  icon="checkmark"
                />
              </Card>
              <Notice
                icon="time-outline"
                body={words.stayUp(c.viewWindowDays)}
                testID="submit-stay-up"
              />
              <TickBox
                checked={ticked}
                onChange={setTicked}
                label={words.tick}
                testID="submit-tick"
              />
            </Section>
            {submit.isError ? (
              <Notice
                icon="alert-circle-outline"
                title={words.failed}
                body={errorMessage(submit.error)}
                testID="submit-error"
              />
            ) : null}
          </>
        )}
      </View>
    </Screen>
  );
}

/** /campaigns/[id]/submit (R14): the link, the account, the time, the checklist, then send. */
export function SubmitPostScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const campaign = useCampaign(id);
  const accounts = useSocialAccounts();
  const signedIn = useSignedIn();
  if (!signedIn) {
    return (
      <GuestGate reason="campaign" returnTo={`/campaigns/${id}/submit`} testID="guest-submit" />
    );
  }
  if (campaign.data && accounts.data) {
    // A newly verified account preselects itself: the form restarts with the accounts it has.
    const key = accounts.data.data.map((a) => `${a.id}${a.status}`).join();
    return <Form key={key} campaign={campaign.data} accounts={accounts.data.data} />;
  }
  return (
    <Screen padded={false} testID="submit-screen">
      <ItemHeader title={words.title} />
      <View className="px-5">
        <Loaded<unknown> query={campaign.data ? accounts : campaign} testID="submit">
          {() => null}
        </Loaded>
      </View>
    </Screen>
  );
}
