import type { MembershipTier } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, PriceText, Text } from '@/components';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { useAuthStore } from '@/stores/auth-store';

import { copy } from './copy';
import { JoinSheet } from './JoinSheet';
import { MembershipAlerts } from './MembershipAlerts';
import { statusBadge } from './membership-ui';
import { useStoreTiers } from './use-memberships';

/**
 * The creator page's Membership section (R3, behind `memberships`): the server's live tiers in
 * its order, the public count when the creator shows it, and the viewer's own membership with
 * a way to Manage it. Nothing at all while the flag is off or the creator has no tiers.
 */
export function StoreMemberships({
  storeSlug,
  storeName,
  testID = 'store-memberships',
}: {
  storeSlug: string;
  storeName: string;
  testID?: string;
}) {
  const tiers = useStoreTiers(storeSlug);
  const signedIn = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);
  const [joining, setJoining] = useState<MembershipTier | null>(null);
  const data = tiers.data;
  if (!data || data.data.length === 0) return null;
  const viewer = data.viewer;
  const own = viewer?.isOwnStore ?? false;
  const sub = viewer?.subscription ?? null;
  const member = !!sub?.canAccess;

  function onJoin(tier: MembershipTier) {
    if (!signedIn) {
      promptSignUp('buy', `/store/${storeSlug}`);
      return;
    }
    setJoining(tier);
  }

  return (
    <View className="gap-3 px-5 pt-5" testID={testID}>
      <View className="flex-row items-end justify-between gap-3">
        <View className="flex-1 gap-1">
          <Text accessibilityRole="header" className="font-display text-heading text-text">
            {copy.fan.heading}
          </Text>
          <Text className="text-body-sm text-text-muted">{copy.fan.intro}</Text>
        </View>
        {data.subscriberCount !== null ? (
          <Text className="text-caption text-text-muted" testID={`${testID}-count`}>
            {copy.fan.count(data.subscriberCount)}
          </Text>
        ) : null}
      </View>

      {own ? (
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-body-sm text-text-muted">{copy.fan.ownStore}</Text>
          <Button
            label={copy.fan.editTiers}
            size="sm"
            variant="secondary"
            onPress={() => router.push('/seller/memberships')}
            testID={`${testID}-edit`}
          />
        </View>
      ) : null}

      <MembershipAlerts
        compact
        storeSlug={storeSlug}
        className="gap-2"
        testID={`${testID}-alert`}
      />
      {sub ? (
        <Card className="flex-row items-center gap-3" testID={`${testID}-mine`}>
          <View className="flex-1 gap-1">
            <Text className="font-display text-label text-text">
              {copy.fan.youreMember(sub.tier.name)}
            </Text>
            <Badge {...statusBadge(sub.status)} testID={`${testID}-mine-status`} />
            {sub.notice && sub.status !== 'past_due' && sub.status !== 'lapsed' ? (
              <Text className="text-body-sm text-text-muted">{sub.notice.message}</Text>
            ) : null}
          </View>
          <Button
            label={copy.fan.manage}
            size="sm"
            variant="secondary"
            onPress={() => router.push({ pathname: '/memberships/[id]', params: { id: sub.id } })}
            testID={`${testID}-manage`}
          />
        </Card>
      ) : null}

      {data.data.map((tier) => {
        const current = sub?.tier.id === tier.id && member;
        return (
          <Card key={tier.id} className="gap-2" testID={`${testID}-tier-${tier.id}`}>
            <View className="flex-row items-start justify-between gap-3">
              <Text className="flex-1 font-display text-subheading text-text">{tier.name}</Text>
              <View className="items-end">
                <PriceText
                  amountKobo={tier.price.amountKobo}
                  testID={`${testID}-tier-${tier.id}-price`}
                />
                <Text className="text-caption text-text-muted">{copy.fan.perMonth}</Text>
              </View>
            </View>
            {tier.description ? (
              <Text className="text-body-sm text-text">{tier.description}</Text>
            ) : null}
            {tier.benefits.map((b, i) => (
              <Text key={i} className="text-body-sm text-text-muted">
                • {b}
              </Text>
            ))}
            {own || member ? null : (
              <Button
                label={copy.fan.join}
                onPress={() => onJoin(tier)}
                accessibilityLabel={copy.fan.joinLabel(tier.name)}
                fullWidth
                testID={`${testID}-tier-${tier.id}-join`}
              />
            )}
            {current ? (
              <Badge label={copy.manage.changeCurrent} variant="inverse" icon="checkmark" />
            ) : null}
          </Card>
        );
      })}

      {joining && signedIn ? (
        <JoinSheet
          visible={!!joining}
          tier={joining}
          storeName={storeName}
          onClose={() => setJoining(null)}
        />
      ) : null}
    </View>
  );
}
