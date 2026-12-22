import Ionicons from '@expo/vector-icons/Ionicons';
import {
  CheckoutErrorCode,
  isApiError,
  type Money,
  type Order,
  type OrderCreate,
  type PaymentMethod,
  type ProductPricing,
  type ServiceCheckoutRequest,
} from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { useMutation } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorState, PriceText, Sheet, Skeleton, Text } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { secureStorage } from '@/lib/auth/secure-storage';
import { useOnline } from '@/lib/use-online';
import { useFeatureFlag } from '@/lib/flags';
import { useTheme } from '@/theme/ThemeProvider';

import { AmountPicker, type AmountChoice } from './AmountPicker';
import { MethodChoice } from './MethodChoice';

import { newIdempotencyKey } from './keys';
import { PAYMENT_METHODS } from './order-ui';
import { openCheckoutThenStatus, startPayment } from './pay';
import { track } from '@/lib/analytics';
import { withAttribution } from '@/features/attribution/attribution-store';

export type BuyProduct = {
  id: string;
  title: string;
  storeName: string;
  coverUrl: string | null;
  /** The price the buyer saw on the product page (the server checks it). */
  price: Money;
  /** R1: what is being bought. Default a product. */
  kind?: 'product' | 'bundle';
  /** R1 pay what you want: the server's pricing (quick picks, suggested, minimum). */
  pricing?: ProductPricing | null;
  /** R1 bundles: the server's note under the price (e.g. items already owned). */
  note?: string | null;
};

/**
 * One buy attempt per thing bought and request, kept while the app runs: reopening the sheet
 * or retrying reuses the key, so the server returns the same order instead of a second one.
 */
const attempts = new Map<string, string>();
export function attemptKey(slot: string) {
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

/** What to ask the server for: the order body and the attempt slot (one key per slot). */
export type OrderRequest =
  | { body: OrderCreate; slot: string }
  /** R9: one package of a service (POST /v1/checkout/service). */
  | { service: ServiceCheckoutRequest; slot: string };

/**
 * The buy sheet. Tap 1 (Buy) opened it and creates the order: the price shown is the server's
 * snapshot, exactly what the buyer pays. Tap 2 is Pay. R1 pay what you want: the buyer picks
 * an amount first (the server's suggested amount preselected), then the server confirms it.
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
  const pwywOn = useFeatureFlag('payWhatYouWant');
  const pricing = pwywOn && product.pricing?.mode === 'pwyw' ? product.pricing : null;
  const [expected, setExpected] = useState(product.price.amountKobo);
  const [choice, setChoice] = useState<AmountChoice>({
    amountKobo: pricing?.suggested?.amountKobo ?? null,
    valid: !!pricing?.suggested,
  });
  const [amountKobo, setAmountKobo] = useState<number | null>(null);

  function close() {
    setAmountKobo(null);
    onClose();
  }

  const request: OrderRequest | null =
    product.kind === 'bundle'
      ? {
          body: {
            type: 'bundle',
            bundleId: product.id,
            expectedPrice: { amountKobo: expected, currency: 'NGN' },
          },
          slot: `bundle:${product.id}:${expected}`,
        }
      : pricing
        ? amountKobo === null
          ? null
          : {
              body: {
                productId: product.id,
                expectedPrice: { amountKobo: expected, currency: 'NGN' },
                amount: { amountKobo, currency: 'NGN' },
              },
              slot: `${product.id}:${expected}:pwyw:${amountKobo}`,
            }
        : {
            body: {
              productId: product.id,
              expectedPrice: { amountKobo: expected, currency: 'NGN' },
            },
            slot: `${product.id}:${expected}`,
          };

  return (
    <Sheet visible={visible} onClose={close} title="Buy" testID={testID}>
      <View className="gap-4 pb-2">
        <ItemSummary product={product} />
        {visible && pricing && amountKobo === null ? (
          <View className="gap-4" testID={`${testID}-amount`}>
            <Text className="font-display text-label text-text">Choose your price</Text>
            <AmountPicker
              picks={pricing.quickPicks}
              initialKobo={pricing.suggested?.amountKobo ?? null}
              minimum={pricing.minimum}
              maximum={pricing.maximum ?? null}
              label="Your price"
              onChange={setChoice}
              testID={`${testID}-amount-picker`}
            />
            {pricing.suggested ? (
              <Text className="text-caption text-text-muted">
                The seller suggests {formatKobo(pricing.suggested.amountKobo)}.
              </Text>
            ) : null}
            <Button
              label="Continue"
              onPress={() => choice.amountKobo !== null && setAmountKobo(choice.amountKobo)}
              disabled={!choice.valid || choice.amountKobo === null}
              fullWidth
              testID={`${testID}-amount-continue`}
            />
          </View>
        ) : visible && request ? (
          <CheckoutPanel
            request={request}
            note={product.note ?? null}
            onClose={close}
            onBack={pricing ? () => setAmountKobo(null) : undefined}
            onAcceptPrice={setExpected}
            trackId={product.id}
            testID={testID}
          />
        ) : null}
      </View>
    </Sheet>
  );
}

function ItemSummary({ product }: { product: BuyProduct }) {
  return (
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
        <Text className="text-sm font-display text-text" numberOfLines={2}>
          {product.title}
        </Text>
        <Text className="text-xs text-text-muted">{product.storeName}</Text>
      </View>
    </View>
  );
}

/**
 * Creates the order for a request (the server's price snapshot), then the payment method and
 * Pay. Used by the buy sheet and the tip sheet (R1): a tip is an order like any other.
 */
export function CheckoutPanel({
  request,
  note,
  onClose,
  onBack,
  onAcceptPrice,
  trackId,
  priceLabel = 'You pay',
  testID,
}: {
  request: OrderRequest;
  note?: string | null;
  onClose: () => void;
  /** Back to the amount step (pay what you want, tips) */
  onBack?: () => void;
  /** PRICE_CHANGED: ask again at the server's new price */
  onAcceptPrice?: (priceKobo: number) => void;
  trackId: string;
  priceLabel?: string;
  testID: string;
}) {
  const online = useOnline();
  const { colors } = useTheme();
  const [method, setMethod] = useState<PaymentMethod>('card');
  const payKey = useRef<string | null>(null);

  const create = useMutation({
    mutationFn: (r: OrderRequest) =>
      'service' in r
        ? api.createServiceOrder(r.service, attemptKey(r.slot))
        : api.createOrder(withAttribution(r.body), attemptKey(r.slot)),
  });
  const pay = useMutation({
    mutationFn: (order: Order) => {
      payKey.current ??= newIdempotencyKey('pay');
      track('checkout_started', { productId: trackId, method });
      return startPayment(order.id, method, payKey.current);
    },
  });
  const { mutate: createOrder, reset: resetCreate } = create;
  const { reset: resetPay } = pay;

  // A new request (opening, a new amount, a new price) starts or resumes its own attempt.
  const slot = request.slot;
  const start = useEffectEvent(() => {
    payKey.current = null;
    resetPay();
    resetCreate();
    createOrder(request);
  });
  useEffect(() => {
    start();
  }, [slot]);

  useEffect(() => {
    void secureStorage.getLastPaymentMethod().then((m) => {
      if (m && (PAYMENT_METHODS as string[]).includes(m)) setMethod(m as PaymentMethod);
    });
  }, []);

  function onPay() {
    // One tap only: the button is disabled while paying, and a repeat reuses the same key.
    if (!create.data || pay.isPending) return;
    const order = create.data;
    pay.mutate(order, {
      onSuccess: (start) => {
        // The browser opens over the app: close the sheet so it doesn't sit underneath.
        onClose();
        void openCheckoutThenStatus(order.id, start);
      },
    });
  }

  const error = create.error ?? pay.error;
  const order = create.data;

  if (error) {
    return (
      <BuyError
        error={error}
        onRetry={() => (create.error ? createOrder(request) : onPay())}
        onAcceptPrice={(p) => onAcceptPrice?.(p)}
        onBack={onBack}
        onClose={onClose}
        testID={`${testID}-error`}
      />
    );
  }
  if (!online && !order) {
    return (
      <ErrorState
        variant="offline"
        message="Connect to the internet to pay. Nothing was charged."
        onRetry={() => createOrder(request)}
        testID={`${testID}-offline`}
      />
    );
  }
  if (!order) {
    return (
      <View className="gap-3" testID={`${testID}-loading`} accessibilityLabel="Preparing">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-12 w-full" />
      </View>
    );
  }
  return (
    <>
      <View className="flex-row items-end justify-between">
        <Text className="text-sm text-text-muted">{priceLabel}</Text>
        <PriceText amountKobo={order.price.amountKobo} size="xl" testID={`${testID}-price`} />
      </View>
      {note ? (
        <Text className="text-caption text-text-muted" testID={`${testID}-note`}>
          {note}
        </Text>
      ) : null}
      {onBack ? (
        <Button
          label="Change amount"
          variant="ghost"
          size="sm"
          onPress={onBack}
          testID={`${testID}-change-amount`}
        />
      ) : null}
      {order.service ? (
        <View
          className="flex-row gap-3 rounded-lg bg-surface-muted p-4"
          testID={`${testID}-protection`}>
          <Ionicons
            name="shield-checkmark-outline"
            size={20}
            color={colors.text}
            accessible={false}
          />
          <Text className="flex-1 text-body-sm text-text">{order.service.buyerProtection}</Text>
        </View>
      ) : null}
      <MethodChoice value={method} onChange={setMethod} testID={testID} />
      <Button
        label={`Pay ${formatKobo(order.price.amountKobo)}`}
        onPress={onPay}
        loading={pay.isPending}
        disabled={pay.isPending || !online}
        fullWidth
        testID={`${testID}-pay`}
      />
      <Text className="text-center text-xs text-text-muted">
        {order.type === 'tip' || order.type === 'service'
          ? 'You’ll pay securely on our payment partner’s page.'
          : 'You’ll pay securely on our payment partner’s page. You get it as soon as the payment is confirmed.'}
      </Text>
    </>
  );
}

function BuyError({
  error,
  onRetry,
  onAcceptPrice,
  onBack,
  onClose,
  testID,
}: {
  error: unknown;
  onRetry: () => void;
  onAcceptPrice: (priceKobo: number) => void;
  onBack?: () => void;
  onClose: () => void;
  testID: string;
}) {
  const code = isApiError(error) ? error.code : null;
  const message = errorMessage(error);
  if (
    // R9: a package whose price moved says so with PACKAGE_UNAVAILABLE and the new price.
    (code === CheckoutErrorCode.PRICE_CHANGED || code === 'PACKAGE_UNAVAILABLE') &&
    isApiError(error) &&
    error.details?.currentPrice
  ) {
    const price = error.details.currentPrice.amountKobo;
    return (
      <View className="gap-3" testID={`${testID}-price-changed`}>
        <Text className="text-base font-display text-text">The price changed</Text>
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
        <Text className="text-base font-display text-text">You already own this</Text>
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
  // R1: an amount the server didn't accept (or a message it won't send): change it and go on.
  const fixable: Record<string, string> = {
    AMOUNT_BELOW_MINIMUM: 'That amount is too low',
    AMOUNT_TOO_HIGH: 'That amount is too high',
    MESSAGE_NOT_ALLOWED: 'Please change your message',
  };
  if (code && fixable[code] && onBack) {
    return (
      <View className="gap-3" testID={`${testID}-${code.toLowerCase()}`}>
        <Text className="text-base font-display text-text">{fixable[code]}</Text>
        <Text className="text-sm text-text-muted">{message}</Text>
        <Button label="Change it" onPress={onBack} testID={`${testID}-back`} />
        <Button label="Close" variant="ghost" onPress={onClose} testID={`${testID}-close`} />
      </View>
    );
  }
  const plain: Record<string, { title: string; retry: boolean }> = {
    TIPS_DISABLED: { title: 'Tips are switched off', retry: false },
    CANNOT_TIP_SELF: { title: 'This is your store', retry: false },
    ALREADY_OWN_ALL: { title: 'You already own everything in it', retry: false },
    [CheckoutErrorCode.PRODUCT_UNAVAILABLE]: { title: 'No longer on sale', retry: false },
    PACKAGE_UNAVAILABLE: { title: 'That package is gone', retry: false },
    CANNOT_BUY_OWN_SERVICE: { title: 'This is your service', retry: false },
    SERVICES_DISABLED: { title: 'Services aren’t available yet', retry: false },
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
      <Text className="text-base font-display text-text">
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
