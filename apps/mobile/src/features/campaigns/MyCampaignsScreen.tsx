import type { MyCampaign } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Button, Card, EmptyState, Screen, Text } from '@/components';
import { Amount } from '@/features/earnings/Amount';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useFeatureFlag } from '@/lib/flags';

import { CampaignBadge, PagedList } from './campaign-ui';
import { ownerCopy as copy } from './owner-copy';
import { useMyCampaigns } from './use-my-campaigns';

function CampaignRow({ campaign: c }: { campaign: MyCampaign }) {
  const testID = `my-campaign-${c.id}`;
  return (
    <Card
      onPress={() => router.push({ pathname: '/seller/campaigns/[id]', params: { id: c.id } })}
      accessibilityLabel={`${c.input.title || c.typeLabel}, ${c.stateLabel}, ${c.stateLine}`}
      className="mx-5 mb-3 gap-3"
      testID={testID}>
      <View className="items-start">
        <CampaignBadge state={c.state} label={c.stateLabel} testID={`${testID}-state`} />
      </View>
      <View className="gap-1">
        <Text variant="subheading" className="text-text" numberOfLines={2}>
          {c.input.title || c.typeLabel}
        </Text>
        <Text className="text-body-sm text-text-muted">{c.stateLine}</Text>
      </View>
      {c.money ? (
        <View className="flex-row items-center justify-between">
          <Text className="text-body-sm text-text-muted">{copy.detail.remaining}</Text>
          <Amount value={c.money.remaining} testID={`${testID}-left`} />
        </View>
      ) : null}
      {c.counts.waiting ? (
        <Text variant="label" className="text-text" testID={`${testID}-waiting`}>
          {copy.list.waiting(c.counts.waiting)}
        </Text>
      ) : null}
    </Card>
  );
}

/** /seller/campaigns (R14): every campaign I run and what each one needs from me. */
export function MyCampaignsScreen() {
  const on = useFeatureFlag('campaigns');
  const list = useMyCampaigns();
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      footer={
        on ? (
          <Button
            label={copy.list.new}
            fullWidth
            onPress={() => router.push('/seller/campaigns/new')}
            testID="my-campaigns-new"
          />
        ) : undefined
      }
      testID="my-campaigns-screen">
      <ItemHeader
        title={copy.title}
        testID="my-campaigns-header"
        right={
          on ? (
            <InfoButton
              explainer="campaign_payments"
              className="-mr-3"
              testID="my-campaigns-info"
            />
          ) : undefined
        }
      />
      {!on ? (
        <EmptyState icon="megaphone-outline" title={copy.off} testID="my-campaigns-off" />
      ) : (
        <PagedList
          query={list}
          testID="my-campaigns"
          header={<View className="h-5" />}
          empty={
            <EmptyState
              icon="megaphone-outline"
              title={copy.list.emptyTitle}
              description={copy.list.emptyBody}
              testID="my-campaigns-empty"
            />
          }
          renderItem={(c) => <CampaignRow campaign={c} />}
        />
      )}
    </Screen>
  );
}
