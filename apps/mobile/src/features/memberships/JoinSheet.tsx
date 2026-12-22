import { isApiError, type MembershipTier, type PaymentMethod } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorState, PriceText, Sheet, Text } from '@/components';
import { attemptKey } from '@/features/checkout/BuySheet';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { MethodChoice } from '@/features/checkout/MethodChoice';
import { PAYMENT_METHODS } from '@/features/checkout/order-ui';
import { openCheckoutThenStatus, startPayment } from '@/features/checkout/pay';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { secureStorage } from '@/lib/auth/secure-storage';
import { useOnline } from '@/lib/use-online';

import { copy } from './copy';
import { refreshMemberships } from './use-memberships';

/**
 * Joining a tier (R3). The price shown is the tier's (the server's); the server checks it again
 * (PRICE_CHANGED). Joining creates a subscription order and it is paid like any order: the same
 * hosted checkout, idempotency keys and status screen as F6. One key per tier, price and method,
 * so a double tap or a retry returns the same order.
 */
export function JoinSheet({
  visible,
  tier,
  storeName,
  service,
  onClose,
  testID = 'join-sheet',
}: {
  visible: boolean;
  tier: Pick<MembershipTier, 'id' | 'name' | 'price'>;
  storeName: string;
  /** R9: the service, when this is its monthly retainer (same call, its own words). */
  service?: string;
  onClose: () => void;
  testID?: string;
}) {
  const online = useOnline();
  const [expected, setExpected] = useState(tier.price.amountKobo);
  const [method, setMethod] = useState<PaymentMethod>('card');
  const payKey = useRef<string | null>(null);
  const words = service ? copy.retainer : null;

  useEffect(() => {
    void secureStorage.getLastPaymentMethod().then((m) => {
      if (m && (PAYMENT_METHODS as string[]).includes(m)) setMethod(m as PaymentMethod);
    });
  }, []);

  const join = useMutation({
    mutationFn: async () => {
      const result = await api.subscribeToTier(
        tier.id,
        { expectedPrice: { amountKobo: expected, currency: 'NGN' }, method },
        attemptKey(`tier:${tier.id}:${expected}:${method}`),
      );
      payKey.current ??= newIdempotencyKey('pay');
      const start = await startPayment(result.order.id, method, payKey.current);
      return { orderId: result.order.id, start };
    },
    onSuccess: ({ orderId, start }) => {
      void refreshMemberships();
      close();
      void openCheckoutThenStatus(orderId, start);
    },
  });

  function close() {
    payKey.current = null;
    join.reset();
    onClose();
  }

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={words?.title ?? copy.join.title}
      testID={testID}>
      <View className="gap-4 pb-2">
        <View className="gap-1">
          <Text className="font-display text-subheading text-text" testID={`${testID}-tier`}>
            {service ?? tier.name}
          </Text>
          <Text className="text-body-sm text-text-muted">
            {service ? `${tier.name} · ${storeName}` : storeName}
          </Text>
        </View>
        {join.error ? (
          <JoinError
            error={join.error}
            onRetry={() => join.mutate()}
            onAcceptPrice={(kobo) => {
              setExpected(kobo);
              join.reset();
            }}
            onClose={close}
            alreadyTitle={words?.already ?? copy.join.alreadyMember}
            testID={`${testID}-error`}
          />
        ) : !online ? (
          <ErrorState
            variant="offline"
            message={words?.offline ?? copy.join.offline}
            onRetry={() => undefined}
            testID={`${testID}-offline`}
          />
        ) : (
          <>
            <View className="flex-row items-end justify-between">
              <Text className="text-body-sm text-text-muted">{copy.fan.perMonth}</Text>
              <PriceText amountKobo={expected} size="xl" testID={`${testID}-price`} />
            </View>
            <Text className="text-caption text-text-muted">
              {words?.joinRenews ?? copy.join.renews}
            </Text>
            <MethodChoice
              value={method}
              onChange={setMethod}
              hints={copy.join.methodHints}
              testID={testID}
            />
            <Button
              label={(words?.joinPay ?? copy.join.pay)(formatKobo(expected))}
              onPress={() => !join.isPending && join.mutate()}
              loading={join.isPending}
              disabled={join.isPending}
              fullWidth
              testID={`${testID}-pay`}
            />
            <Text className="text-center text-caption text-text-muted">{copy.join.partner}</Text>
          </>
        )}
      </View>
    </Sheet>
  );
}

function JoinError({
  error,
  onRetry,
  onAcceptPrice,
  onClose,
  alreadyTitle,
  testID,
}: {
  error: unknown;
  onRetry: () => void;
  onAcceptPrice: (kobo: number) => void;
  onClose: () => void;
  alreadyTitle: string;
  testID: string;
}) {
  const code = isApiError(error) ? error.code : null;
  const details = isApiError(error) ? error.details : undefined;
  if (code === 'PRICE_CHANGED' && details?.currentPrice) {
    const kobo = details.currentPrice.amountKobo;
    return (
      <View className="gap-3" testID={`${testID}-price-changed`}>
        <Text className="font-display text-label text-text">{copy.join.priceChanged}</Text>
        <Text className="text-body-sm text-text-muted">
          {copy.join.priceChangedBody(formatKobo(kobo))}
        </Text>
        <Button
          label={copy.join.continueAt(formatKobo(kobo))}
          onPress={() => onAcceptPrice(kobo)}
          fullWidth
          testID={`${testID}-accept-price`}
        />
        <Button label={copy.join.close} variant="ghost" onPress={onClose} fullWidth />
      </View>
    );
  }
  if (code === 'ALREADY_SUBSCRIBED' && details?.subscriptionId) {
    const id = details.subscriptionId;
    return (
      <View className="gap-3" testID={`${testID}-already`}>
        <Text className="font-display text-label text-text">{alreadyTitle}</Text>
        <Text className="text-body-sm text-text-muted">{errorMessage(error)}</Text>
        <Button
          label={copy.join.openManage}
          onPress={() => {
            onClose();
            router.push({ pathname: '/memberships/[id]', params: { id } });
          }}
          fullWidth
          testID={`${testID}-open-manage`}
        />
      </View>
    );
  }
  if (!code && isOfflineError(error)) {
    return (
      <ErrorState
        variant="offline"
        message={copy.join.offline}
        onRetry={onRetry}
        testID={`${testID}-offline`}
      />
    );
  }
  const noRetry = ['TIER_ARCHIVED', 'CANNOT_SUBSCRIBE_SELF', 'NOT_FOUND'];
  return (
    <View className="gap-3" testID={`${testID}-${code ? code.toLowerCase() : 'unknown'}`}>
      <Text className="font-display text-label text-text">{copy.join.failed}</Text>
      <Text className="text-body-sm text-text-muted">{errorMessage(error)}</Text>
      {code && noRetry.includes(code) ? null : (
        <Button label={copy.join.retry} onPress={onRetry} fullWidth testID={`${testID}-retry`} />
      )}
      <Button
        label={copy.join.close}
        variant="ghost"
        onPress={onClose}
        fullWidth
        testID={`${testID}-close`}
      />
    </View>
  );
}
