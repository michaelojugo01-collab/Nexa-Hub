import type { Campaign } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Screen, Text } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';
import { GuestGate } from '@/features/guest/GuestGate';
import { ItemHeader } from '@/features/library/ItemHeader';
import { track } from '@/lib/analytics';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { CampaignDocuments, Loaded, Notice } from './campaign-ui';
import { copy } from './copy';
import { useCampaign, useJoinCampaign, useSignedIn } from './use-campaigns';

function Form({ campaign: c }: { campaign: Campaign }) {
  // A newer version arriving means reading again: the tick belongs to these versions.
  const versions = c.documents.map((d) => `${d.id}:${d.version}`).join();
  const [ticked, setTicked] = useState<string | null>(null);
  const join = useJoinCampaign(c.id);
  const accepted = !c.documents.length || ticked === versions;
  const submit = () =>
    join.mutate(
      c.documents.map((d) => ({ documentId: d.id, version: d.version })),
      {
        onSuccess: () => {
          track('campaign_joined', { campaignId: c.id });
          toast.show(c.joined ? copy.join.accepted : copy.join.done, 'success');
          router.back();
        },
      },
    );
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      footer={
        <Button
          label={c.joined ? copy.join.accept : copy.join.next}
          fullWidth
          disabled={!accepted}
          loading={join.isPending}
          onPress={submit}
          testID="join-confirm"
        />
      }
      testID="join-screen">
      <ItemHeader
        title={c.title}
        testID="join-header"
        right={<InfoButton explainer="ugc_licence" className="-mr-3" testID="join-info" />}
      />
      <View className="gap-5 px-5 py-5">
        <View className="gap-2">
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {c.joined ? copy.join.updatedTitle : copy.join.title}
          </Text>
          <Text className="text-body text-text-muted">
            {!c.documents.length
              ? copy.join.again
              : c.joined
                ? copy.join.updatedBody
                : copy.join.body}
          </Text>
        </View>
        {c.payNote ? <Notice body={c.payNote} testID="join-pay-note" /> : null}
        {c.documents.length ? (
          <CampaignDocuments
            documents={c.documents}
            ticked={ticked === versions}
            onTick={(on) => setTicked(on ? versions : null)}
          />
        ) : null}
        {join.isError ? <Notice body={errorMessage(join.error)} testID="join-error" /> : null}
      </View>
    </Screen>
  );
}

/** /campaigns/[id]/join (R14): the Campaign terms and the content licence, then in. */
export function JoinCampaignScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const campaign = useCampaign(id);
  const signedIn = useSignedIn();
  if (!signedIn) {
    return <GuestGate reason="campaign" returnTo={`/campaigns/${id}`} testID="guest-join" />;
  }
  if (campaign.data) return <Form campaign={campaign.data} />;
  return (
    <Screen padded={false} testID="join-screen">
      <ItemHeader title={copy.join.title} />
      <View className="px-5">
        <Loaded query={campaign} testID="join">
          {() => null}
        </Loaded>
      </View>
    </Screen>
  );
}
