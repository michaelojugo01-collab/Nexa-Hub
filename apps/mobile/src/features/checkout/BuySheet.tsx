import Ionicons from '@expo/vector-icons/Ionicons';
import {
  CheckoutErrorCode,
  isApiError,
  type Money,
  type Order,
  type PaymentMethod,
} from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { useMutation } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button, ErrorState, PriceText, Sheet, Skeleton } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { secureStorage } from '@/lib/auth/secure-storage';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';

import { newIdempotencyKey } from './keys';
import { methodWords, PAYMENT_METHODS } from './order-ui';
import { openCheckoutThenStatus, startPayment } from './pay';
import { track } from '@/lib/analytics';

export type BuyProduct = {
  id: string;
  title: string;
  storeName: string;
  coverUrl: string | null;
  /** The price the buyer saw on the product page (the server checks it). */
  price: Money;
};

/**
 * One buy attempt per product and expected price, kept while the app runs: reopening the sheet
 * or retrying reuses the key, so the server returns the same order instead of a second one.
 */
const attempts = new Map<string, string>();
function attemptKey(productId: string, priceKobo: number) {
  const slot = `${productId}:${priceKobo}`;
  let key = attempts.get(slot);
  if (!key) {
    key = newIdempotencyKey('ord');
    attempts.set(slot, key);
  }
  return key;
}

/** Tests: forget buy attempts. */
export function resetBuyAttempts() {
  attempts.clear();
}

/**
 * The buy sheet. Tap 1 (Buy) opened it and creates the order: the price shown is the server's
 * snapshot, exactly what the buyer pays. Tap 2 is Pay.
 */
export function BuySheet({
  visible,
  product,
  onClose,
  testID = 'buy-sheet',
}: {
  visible: boolean;
  product: BuyProduct;
  onClose: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const online = useOnline();
  const [expected, setExpected] = useState(product.price.amountKobo);
  const [method, setMethod] = useState<PaymentMethod>('card');
  const payKey = useRef<string | null>(null);

  const create = useMutation({
    mutationFn: (priceKobo: number) =>
      api.createOrder(
        { productId: product.id, expectedPrice: { amountKobo: priceKobo, currency: 'NGN' } },
        attemptKey(product.id, priceKobo),
      ),
  });
  const pay = useMutation({
    mutationFn: (order: Order) => {
      payKey.current ??= newIdempotencyKey('pay');
      track('checkout_started', { productId: product.id, method });
      return startPayment(order.id, method, payKey.current);
    },
  });
  const { mutate: createOrder, reset: resetCreate, data: createdOrder, isIdle } = create;

  // Opening the sheet starts (or resumes) the buy attempt.
  useEffect(() => {
    if (visible && isIdle) createOrder(expected);
  }, [visible, isIdle, expected, createOrder]);

  useEffect(() => {
    void secureStorage.getLastPaymentMethod().then((m) => {
      if (m && (PAYMENT_METHODS as string[]).includes(m)) setMethod(m as PaymentMethod);
    });
  }, []);

  function close() {
    resetCreate();
    pay.reset();
    payKey.current = null;
    onClose();
  }

  /** PRICE_CHANGED: ask again at the new price (a new attempt, a new key). */
  function acceptPrice(priceKobo: number) {
    setExpected(priceKobo);
    payKey.current = null;
    pay.reset();
    resetCreate();
    createOrder(priceKobo);
  }

  function onPay() {
    // One tap only: the button is disabled while paying, and a repeat reuses the same key.
    if (!createdOrder || pay.isPending) return;
    const order = createdOrder;
    pay.mutate(order, {
      onSuccess: (start) => {
        // The browser opens over the app: close the sheet so it doesn't sit underneath.
        close();
        void openCheckoutThenStatus(order.id, start);
      },
    });
  }

  const error = create.error ?? pay.error;
  const order = create.data;

  return (
    <Sheet visible={visible} onClose={close} title="Buy" testID={testID}>
      <View className="gap-4 pb-2">
        <View className="flex-row items-center gap-3">
          {product.coverUrl ? (
            <Image
              source={{ uri: product.coverUrl }}
              contentFit="cover"
              className="h-14 w-16 rounded-md bg-surface-muted"
              accessible={false}
            />
          ) : (
            <View className="h-14 w-16 rounded-md bg-surface-muted" />
          )}
          <View className="flex-1">
            <Text className="text-sm font-semibold text-text" numberOfLines={2}>
              {product.title}
            </Text>
            <Text className="text-xs text-text-muted">{product.storeName}</Text>
          </View>
        </View>

        {error ? (
          <BuyError
            error={error}
            onRetry={() => (create.error ? createOrder(expected) : onPay())}
            onAcceptPrice={acceptPrice}
            onClose={close}
            testID={`${testID}-error`}
          />
        ) : !online && !order ? (
          <ErrorState
            variant="offline"
            message="Connect to the internet to buy. Nothing was charged."
            onRetry={() => createOrder(expected)}
            testID={`${testID}-offline`}
          />
        ) : !order ? (
          <View className="gap-3" testID={`${testID}-loading`} accessibilityLabel="Preparing">
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-12 w-full" />
          </View>
        ) : (
          <>
            <View className="flex-row items-end justify-between">
              <Text className="text-sm text-text-muted">You pay</Text>
              <PriceText amountKobo={order.price.amountKobo} size="xl" testID={`${testID}-price`} />
            </View>
            <View accessibilityRole="radiogroup" className="gap-2">
              {PAYMENT_METHODS.map((m) => {
                const selected = method === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setMethod(m)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={methodWords[m].label}
                    testID={`${testID}-method-${m}`}
                    className={
                      selected
                        ? 'flex-row items-center gap-3 rounded-md border border-text px-3 py-3'
                        : 'flex-row items-center gap-3 rounded-md border border-border px-3 py-3'
                    }>
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={selected ? colors.text : colors.textMuted}
                    />
                    <View className="flex-1">
                      <Text className="text-sm font-medium text-text">{methodWords[m].label}</Text>
                      <Text className="text-xs text-text-muted">{methodWords[m].hint}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <Button
              label={`Pay ${formatKobo(order.price.amountKobo)}`}
              onPress={onPay}
              loading={pay.isPending}
              disabled={pay.isPending || !online}
              fullWidth
              testID={`${testID}-pay`}
            />
            <Text className="text-center text-xs text-text-muted">
              You’ll pay securely on our payment partner’s page. You get it as soon as the payment
              is confirmed.
            </Text>
          </>
        )}
      </View>
    </Sheet>
  );
}

function BuyError({
  error,
  onRetry,
  onAcceptPrice,
  onClose,
  testID,
}: {
  error: unknown;
  onRetry: () => void;
  onAcceptPrice: (priceKobo: number) => void;
  onClose: () => void;
  testID: string;
}) {
  const code = isApiError(error) ? error.code : null;
  const message = errorMessage(error);
  if (
    code === CheckoutErrorCode.PRICE_CHANGED &&
    isApiError(error) &&
    error.details?.currentPrice
  ) {
    const price = error.details.currentPrice.amountKobo;
    return (
      <View className="gap-3" testID={`${testID}-price-changed`}>
        <Text className="text-base font-semibold text-text">The price changed</Text>
        <Text className="text-sm text-text-muted">
          The seller changed the price to {formatKobo(price)}. Nothing was charged.
        </Text>
        <Button
          label={`Continue at ${formatKobo(price)}`}
          onPress={() => onAcceptPrice(price)}
          testID={`${testID}-accept-price`}
        />
        <Button label="Not now" variant="ghost" onPress={onClose} />
      </View>
    );
  }
  if (code === CheckoutErrorCode.ALREADY_OWNED) {
    const entitlementId = isApiError(error) ? error.details?.entitlementId : undefined;
    return (
      <View className="gap-3" testID={`${testID}-owned`}>
        <Text className="text-base font-semibold text-text">You already own this</Text>
        <Button
          label="Open in library"
          onPress={() => {
            onClose();
            router.push(entitlementId ? `/library/${entitlementId}` : '/library');
          }}
          testID={`${testID}-open-library`}
        />
      </View>
    );
  }
  const plain: Record<string, { title: string; retry: boolean }> = {
    [CheckoutErrorCode.PRODUCT_UNAVAILABLE]: { title: 'No longer on sale', retry: false },
    [CheckoutErrorCode.OWN_PRODUCT]: { title: 'This is your product', retry: false },
    [CheckoutErrorCode.CHECKOUT_DISABLED]: { title: 'Payments are paused', retry: true },
    [CheckoutErrorCode.RATE_LIMITED]: { title: 'Too many tries', retry: true },
    [CheckoutErrorCode.ORDER_ALREADY_PAID]: { title: 'Already paid', retry: false },
  };
  const known = code ? plain[code] : undefined;
  if (!known && isOfflineError(error)) {
    return (
      <ErrorState
        variant="offline"
        message="Connect to the internet to buy. Nothing was charged."
        onRetry={onRetry}
        testID={`${testID}-offline`}
      />
    );
  }
  return (
    <View className="gap-3" testID={`${testID}-${code ? code.toLowerCase() : 'unknown'}`}>
      <Text className="text-base font-semibold text-text">
        {known?.title ?? 'Something went wrong'}
      </Text>
      <Text className="text-sm text-text-muted">{message}</Text>
      {known?.retry !== false ? (
        <Button label="Try again" onPress={onRetry} testID={`${testID}-retry`} />
      ) : null}
      <Button label="Close" variant="ghost" onPress={onClose} testID={`${testID}-close`} />
    </View>
  );
}
