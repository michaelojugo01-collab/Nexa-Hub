import Ionicons from '@expo/vector-icons/Ionicons';
import type { PaymentMethod } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, EmptyState, ErrorState, Screen, Skeleton, StepProgress, Text } from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { MethodChoice } from '@/features/checkout/MethodChoice';
import { payAndOpenCheckout } from '@/features/checkout/pay';
import { useOrder } from '@/features/checkout/use-orders';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { formatSeconds, useCountdown } from '@/lib/use-countdown';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { checkoutCopy as words } from './copy';
import { PhysicalSummary } from './PhysicalSummary';

/**
 * Checkout, step 2 of 2 (R5): the server's order with its total, the hold countdown and Pay
 * (F6: one key per Pay tap, the hosted checkout, then always the status screen). When the hold
 * ends the items go back on sale and the buyer starts again from the cart.
 */
export function PhysicalPayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const online = useOnline();
  const { colors } = useTheme();
  const order = useOrder(id);
  const info = order.data?.physical ?? null;
  const left = useCountdown(info?.reservation?.expiresAt);
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [paying, setPaying] = useState(false);

  // When the countdown reaches zero, ask the server (it decides the hold has ended).
  useEffect(() => {
    if (info?.reservation && !info.reservation.released && left === 0) void order.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch once at zero
  }, [left === 0, info?.reservation?.released]);

  // Paid already (e.g. back from the browser): the order screen tracks it from here.
  useEffect(() => {
    if (order.data && order.data.status !== 'pending') {
      router.replace({ pathname: '/orders/[id]', params: { id: order.data.id } });
    }
  }, [order.data]);

  async function pay() {
    if (!order.data) return;
    setPaying(true);
    try {
      await payAndOpenCheckout(order.data, method, newIdempotencyKey('pay'), { replace: true });
    } catch (e) {
      if (errorCode(e) === 'RESERVATION_EXPIRED') void order.refetch();
      toast.show(errorMessage(e, words.payError), 'error');
    } finally {
      setPaying(false);
    }
  }

  const ended = !!info?.reservation?.released || (!!info && !info.can.pay);
  let body;
  if (order.isPending) {
    body = (
      <View className="gap-4 px-5 pt-2" testID="pay-loading">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </View>
    );
  } else if (order.isError && !order.data) {
    const off = !online || isOfflineError(order.error);
    body = (
      <ErrorState
        variant={off ? 'offline' : 'error'}
        message={off ? undefined : errorMessage(order.error, words.orderError)}
        onRetry={() => void order.refetch()}
        retrying={order.isRefetching}
        testID="pay-error"
      />
    );
  } else if (!info) {
    body = <EmptyState icon="receipt-outline" title={words.orderError} testID="pay-missing" />;
  } else if (ended) {
    body = (
      <EmptyState
        icon="hourglass-outline"
        title="Hold ended"
        description={words.heldEnded}
        actionLabel={words.backToCart}
        onAction={() => router.replace('/cart')}
        testID="pay-hold-ended"
      />
    );
  } else {
    body = (
      <View className="gap-6 px-5 pb-6" testID="pay-filled">
        <StepProgress step={2} total={2} label={words.stepPay} testID="pay-step" />
        <View
          className="flex-row items-center gap-3 rounded-lg bg-surface-muted px-4 py-3"
          accessibilityRole="timer"
          accessibilityLabel={words.heldLabel(formatSeconds(left))}
          testID="pay-hold">
          <Ionicons name="time-outline" size={20} color={colors.text} accessible={false} />
          <Text className="flex-1 font-display text-label uppercase text-text">
            {words.heldFor(formatSeconds(left))}
          </Text>
        </View>
        <PhysicalSummary info={info} testID="pay-summary" />
        <View className="gap-2">
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            {words.payWith}
          </Text>
          <MethodChoice value={method} onChange={setMethod} testID="pay-methods" />
        </View>
      </View>
    );
  }

  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="pay-screen"
      footer={
        info && !ended ? (
          <Button
            label={words.pay}
            fullWidth
            loading={paying}
            onPress={() => void pay()}
            testID="pay-button"
          />
        ) : undefined
      }>
      <ItemHeader title={words.title} testID="pay-header" />
      {body}
    </Screen>
  );
}
