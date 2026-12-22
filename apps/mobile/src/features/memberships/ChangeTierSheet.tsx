import Ionicons from '@expo/vector-icons/Ionicons';
import type { MembershipTier, Subscription } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, ErrorState, PriceText, Sheet, Skeleton, Text } from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { openCheckoutThenStatus, startPayment } from '@/features/checkout/pay';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useChangeTier, useStoreTiers, useTierChangePreview } from './use-memberships';

/**
 * Change tier (R3-4). Picking a tier asks the server what changes: an upgrade is charged now
 * (the server's amount, paid through the hosted checkout), a downgrade starts at the next
 * renewal. The app sends back the charge it showed (`expectedChargeNow`); the server checks it.
 */
export function ChangeTierSheet({
  visible,
  subscription,
  onClose,
  testID = 'change-tier',
}: {
  visible: boolean;
  subscription: Subscription;
  onClose: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const tiers = useStoreTiers(subscription.store.slug);
  const [picked, setPicked] = useState<string | null>(null);
  const preview = useTierChangePreview(subscription.id, picked);
  const change = useChangeTier();
  const keys = useRef(new Map<string, string>());

  function close() {
    setPicked(null);
    change.reset();
    onClose();
  }

  function confirm() {
    const p = preview.data;
    if (!p || change.isPending) return;
    const slot = `${p.tierId}:${p.chargeNow?.amountKobo ?? 'none'}`;
    let key = keys.current.get(slot);
    if (!key) {
      key = newIdempotencyKey('chg');
      keys.current.set(slot, key);
    }
    change.mutate(
      {
        id: subscription.id,
        body: { tierId: p.tierId, expectedChargeNow: p.chargeNow },
        key,
      },
      {
        onSuccess: async (result) => {
          if (!result.order) {
            close();
            toast.show(copy.manage.changeDone, 'success');
            return;
          }
          const order = result.order;
          try {
            const start = await startPayment(order, subscription.methodType ?? 'card');
            close();
            void openCheckoutThenStatus(order.id, start);
          } catch (e) {
            // Confirming again returns the same order (one key per change).
            toast.show(errorMessage(e), 'error');
          }
        },
      },
    );
  }

  const options: MembershipTier[] = tiers.data?.data ?? [];

  return (
    <Sheet visible={visible} onClose={close} title={copy.manage.changeTitle} testID={testID}>
      <View className="gap-3 pb-2">
        {tiers.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : tiers.isError ? (
          <ErrorState
            variant={isOfflineError(tiers.error) ? 'offline' : 'error'}
            onRetry={() => void tiers.refetch()}
            testID={`${testID}-tiers-error`}
          />
        ) : (
          <View accessibilityRole="radiogroup" className="gap-2">
            {options.map((t) => {
              const current = t.id === subscription.tier.id;
              const selected = picked === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => !current && setPicked(t.id)}
                  disabled={current}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: current }}
                  accessibilityLabel={`${t.name}, ${formatKobo(t.price.amountKobo)} ${copy.fan.perMonth}`}
                  testID={`${testID}-tier-${t.id}`}
                  className={
                    selected
                      ? 'min-h-12 flex-row items-center gap-3 rounded-md border border-text px-3 py-3'
                      : 'min-h-12 flex-row items-center gap-3 rounded-md border border-border px-3 py-3'
                  }>
                  <Ionicons
                    name={
                      current
                        ? 'checkmark-circle'
                        : selected
                          ? 'radio-button-on'
                          : 'radio-button-off'
                    }
                    size={20}
                    color={selected || current ? colors.text : colors.textMuted}
                  />
                  <View className="flex-1">
                    <Text className="text-body text-text">{t.name}</Text>
                    {current ? (
                      <Text className="text-caption text-text-muted">
                        {copy.manage.changeCurrent}
                      </Text>
                    ) : null}
                  </View>
                  <PriceText amountKobo={t.price.amountKobo} />
                </Pressable>
              );
            })}
          </View>
        )}

        {!picked ? (
          <Text className="text-body-sm text-text-muted">{copy.manage.changePickOne}</Text>
        ) : preview.isPending ? (
          <Skeleton className="h-12 w-full" />
        ) : preview.isError || change.error ? (
          <ErrorState
            variant={isOfflineError(preview.error ?? change.error) ? 'offline' : 'error'}
            message={errorMessage(change.error ?? preview.error)}
            onRetry={() => (change.error ? confirm() : void preview.refetch())}
            testID={`${testID}-error`}
          />
        ) : preview.data ? (
          <View className="gap-3" testID={`${testID}-preview`}>
            <Text className="text-body text-text" testID={`${testID}-message`}>
              {preview.data.message}
            </Text>
            <Button
              label={
                preview.data.chargeNow
                  ? copy.manage.changeConfirmUpgrade(formatKobo(preview.data.chargeNow.amountKobo))
                  : copy.manage.changeConfirmDowngrade
              }
              onPress={confirm}
              loading={change.isPending}
              disabled={change.isPending}
              fullWidth
              testID={`${testID}-confirm`}
            />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}
