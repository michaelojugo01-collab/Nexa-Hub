import type { MyReward, RewardClaimRequest } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, EmptyState, ErrorState, Screen, Skeleton, Text } from '@/components';
import { shortDate } from '@/features/earnings/earnings-ui';
import { ItemHeader } from '@/features/library/ItemHeader';
import { ChoiceRow } from '@/features/physical-checkout/ChoiceRow';
import { useCheckoutDraft } from '@/features/physical-checkout/draft-store';
import { useAddresses } from '@/features/physical-checkout/use-physical-checkout';
import { track } from '@/lib/analytics';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useClaimReward, useReward } from './use-challenges';

const words = copy.rewards;
type Size = RewardClaimRequest['size'];

function Head({ reward: r }: { reward: MyReward }) {
  return (
    <View className="gap-1">
      <Text accessibilityRole="header" className="font-display text-title text-text">
        {r.title}
      </Text>
      <Text className="text-body-sm text-text-muted">{words.from(r.challengeName)}</Text>
      <Text className="pt-2 text-body text-text" testID="reward-status">
        {r.statusLine}
      </Text>
    </View>
  );
}

function SizePicker({
  reward: r,
  size,
  onSize,
}: {
  reward: MyReward;
  size: Size | null;
  onSize: (s: Size) => void;
}) {
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" variant="heading" className="text-text">
        {words.size}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {r.sizes.map((s) => (
          <Chip
            key={s.size}
            label={s.size}
            selected={size === s.size}
            disabled={!s.inStock}
            accessibilityLabel={s.inStock ? s.size : words.outOfStock(s.size)}
            onPress={() => onSize(s.size)}
            testID={`reward-size-${s.size}`}
          />
        ))}
      </View>
      {r.sizes.some((s) => !s.inStock) ? (
        <Text className="text-caption text-text-muted">{words.outOfStockNote}</Text>
      ) : null}
    </View>
  );
}

function AddressPicker({
  addressId,
  onPick,
}: {
  addressId: string | null;
  onPick: (id: string) => void;
}) {
  const addresses = useAddresses();
  const saved = addresses.data ?? [];
  return (
    <View className="gap-3" testID="reward-addresses">
      <Text accessibilityRole="header" variant="heading" className="text-text">
        {words.where}
      </Text>
      {addresses.isPending ? (
        <Skeleton className="h-16 w-full rounded-md" />
      ) : addresses.isError && !addresses.data ? (
        <View className="items-start gap-2" testID="reward-addresses-error">
          <Text className="text-body-sm text-text-muted">{words.addressError}</Text>
          <Button
            label="Try again"
            variant="secondary"
            size="sm"
            loading={addresses.isFetching}
            onPress={() => void addresses.refetch()}
            testID="reward-addresses-retry"
          />
        </View>
      ) : saved.length ? (
        <View className="gap-2" accessibilityRole="radiogroup">
          {saved.map((a) => (
            <ChoiceRow
              key={a.id}
              title={a.name}
              detail={a.summary}
              selected={a.id === addressId}
              onPress={() => onPick(a.id)}
              testID={`reward-address-${a.id}`}
            />
          ))}
        </View>
      ) : (
        <Text className="text-body-sm text-text-muted" testID="reward-no-address">
          {words.noAddress}
        </Text>
      )}
      <Button
        label={words.addAddress}
        variant="ghost"
        size="sm"
        className="self-start"
        onPress={() => router.push('/checkout/address?for=reward')}
        testID="reward-add-address"
      />
    </View>
  );
}

function Tracker({ reward: r }: { reward: MyReward }) {
  const { colors } = useTheme();
  return (
    <View className="gap-6">
      <View className="gap-3">
        <Text accessibilityRole="header" variant="heading" className="text-text">
          {words.steps}
        </Text>
        <Card className="gap-4" testID="reward-tracker">
          {r.steps.map((s) => (
            <View
              key={s.key}
              accessible
              accessibilityLabel={`${s.label}, ${s.at ? shortDate(s.at) : words.waiting}`}
              className="flex-row items-center gap-3"
              testID={`reward-step-${s.key}`}>
              <Ionicons
                name={s.at ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={s.at ? colors.text : colors.textMuted}
              />
              <Text
                className={
                  s.at ? 'flex-1 text-body text-text' : 'flex-1 text-body text-text-muted'
                }>
                {s.label}
              </Text>
              <Text className="text-body-sm text-text-muted">
                {s.at ? shortDate(s.at) : words.waiting}
              </Text>
            </View>
          ))}
        </Card>
      </View>
      <Card className="gap-4">
        {r.trackingNote ? (
          <View className="gap-1" testID="reward-tracking">
            <Text variant="overline" className="text-text-muted">
              {words.tracking}
            </Text>
            <Text selectable className="text-body text-text">
              {r.trackingNote}
            </Text>
          </View>
        ) : null}
        {r.size ? (
          <View className="gap-1">
            <Text variant="overline" className="text-text-muted">
              {words.yourSize}
            </Text>
            <Text className="text-body text-text" testID="reward-your-size">
              {r.size}
            </Text>
          </View>
        ) : null}
        {r.address ? (
          <View className="gap-1" testID="reward-address">
            <Text variant="overline" className="text-text-muted">
              {words.sentTo}
            </Text>
            <Text className="text-body text-text">{r.address.name}</Text>
            <Text className="text-body-sm text-text-muted">{r.address.summary}</Text>
          </View>
        ) : null}
      </Card>
    </View>
  );
}

/**
 * /seller/rewards/[id] (R12): pick a size and an address and claim, then follow it. One claim
 * per win, the sizes in stock and every step are the server's.
 */
export function RewardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('rewards');
  const reward = useReward(id);
  const claim = useClaimReward(id);
  const addresses = useAddresses();
  const picked = useCheckoutDraft((s) => s.addressId);
  const pick = useCheckoutDraft((s) => s.setAddress);
  const [size, setSize] = useState<Size | null>(null);
  const r = reward.data;
  const claiming = r?.status === 'to_claim';
  // A size that has just run out can't stay picked.
  const chosen = r?.sizes.find((s) => s.size === size && s.inStock)?.size ?? null;
  const saved = addresses.data ?? [];
  const addressId =
    saved.find((a) => a.id === picked)?.id ?? saved.find((a) => a.isDefault)?.id ?? null;

  function send() {
    if (!chosen) return toast.show(words.needsSize, 'error');
    if (!addressId) return toast.show(words.needsAddress, 'error');
    claim.mutate(
      { size: chosen, addressId },
      {
        onSuccess: () => {
          track('reward_claimed', { rewardId: id });
          toast.show(words.claimed, 'success');
        },
        onError: (e) => toast.show(errorMessage(e), 'error'),
      },
    );
  }

  let body;
  if (!on) body = <EmptyState icon="gift-outline" title={words.off} testID="reward-off" />;
  else if (r) {
    body = (
      <View className="gap-6 py-5">
        <Head reward={r} />
        {claiming ? (
          <>
            <SizePicker reward={r} size={chosen} onSize={setSize} />
            <AddressPicker addressId={addressId} onPick={pick} />
          </>
        ) : (
          <Tracker reward={r} />
        )}
      </View>
    );
  } else if (reward.isError) {
    body = (
      <ErrorState
        variant={isOfflineError(reward.error) ? 'offline' : 'error'}
        message={errorMessage(reward.error)}
        onRetry={() => void reward.refetch()}
        retrying={reward.isFetching}
        testID="reward-error"
      />
    );
  } else {
    body = (
      <View className="gap-5 py-5" testID="reward-loading">
        <Skeleton className="h-20 w-full rounded-lg" />
        <Skeleton className="h-48 w-full rounded-lg" />
      </View>
    );
  }

  return (
    <Screen
      scroll
      padded={false}
      footer={
        on && claiming ? (
          <Button
            label={chosen ? words.claimSize(chosen) : words.claim}
            fullWidth
            loading={claim.isPending}
            onPress={send}
            testID="reward-claim"
          />
        ) : undefined
      }
      testID="reward-screen">
      <ItemHeader title={words.screen} testID="reward-header" />
      <View className="px-5">{body}</View>
    </Screen>
  );
}
