import type { Order, PaymentMethod, Subscription } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorState, PriceText, Sheet, Skeleton, Text } from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { MethodChoice } from '@/features/checkout/MethodChoice';
import { openCheckoutThenStatus, startPayment } from '@/features/checkout/pay';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useMutation } from '@tanstack/react-query';

import { copy } from './copy';
import { usePaySubscription } from './use-memberships';

/**
 * Pay now (R3): the one-tap recovery for a renewal that didn't go through or a transfer/USSD
 * renewal that is due. Opening asks the server for the open invoice's order (its amount is the
 * server's); Pay opens the same hosted checkout as any order and then the status screen.
 * One key per sheet opening and one per Pay tap.
 */
export function PayNowSheet({
  visible,
  subscription,
  retainer = false,
  onClose,
  testID = 'pay-now',
}: {
  visible: boolean;
  subscription: Pick<Subscription, 'id' | 'methodType'>;
  /** R9: a service's monthly retainer (its own words). */
  retainer?: boolean;
  onClose: () => void;
  testID?: string;
}) {
  const [method, setMethod] = useState<PaymentMethod>(subscription.methodType ?? 'card');
  const orderKey = useRef<string | null>(null);
  const payKey = useRef<string | null>(null);
  const prepare = usePaySubscription();
  const pay = useMutation({
    mutationFn: (order: Order) => {
      payKey.current ??= newIdempotencyKey('pay');
      return startPayment(order.id, method, payKey.current);
    },
  });

  function ask() {
    orderKey.current ??= newIdempotencyKey('pay');
    payKey.current = null;
    pay.reset();
    prepare.mutate({ id: subscription.id, key: orderKey.current, method });
  }
  const open = useEffectEvent(ask);
  useEffect(() => {
    if (visible) open();
  }, [visible]);

  function close() {
    orderKey.current = null;
    onClose();
  }

  const order = prepare.data?.order;
  const error = prepare.error ?? pay.error;

  return (
    <Sheet visible={visible} onClose={close} title={copy.manage.payTitle} testID={testID}>
      <View className="gap-4 pb-2">
        <Text className="text-body-sm text-text-muted">
          {retainer ? copy.retainer.payBody : copy.manage.payBody}
        </Text>
        {error ? (
          <ErrorState
            variant={isOfflineError(error) ? 'offline' : 'error'}
            message={errorMessage(error)}
            onRetry={() => (prepare.error ? ask() : order && onPay(order))}
            testID={`${testID}-error`}
          />
        ) : !order ? (
          <View className="gap-3" testID={`${testID}-loading`} accessibilityLabel="Preparing">
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-12 w-full" />
          </View>
        ) : (
          <>
            <View className="flex-row items-end justify-between">
              <Text className="text-body-sm text-text-muted">{copy.manage.price}</Text>
              <PriceText amountKobo={order.price.amountKobo} size="xl" testID={`${testID}-price`} />
            </View>
            <MethodChoice value={method} onChange={setMethod} testID={testID} />
            <Button
              label={copy.manage.pay(formatKobo(order.price.amountKobo))}
              onPress={() => onPay(order)}
              loading={pay.isPending}
              disabled={pay.isPending}
              fullWidth
              testID={`${testID}-pay`}
            />
            <Text className="text-center text-caption text-text-muted">{copy.join.partner}</Text>
          </>
        )}
      </View>
    </Sheet>
  );

  function onPay(o: Order) {
    if (pay.isPending) return;
    pay.mutate(o, {
      onSuccess: (start) => {
        close();
        void openCheckoutThenStatus(o.id, start);
      },
    });
  }
}
