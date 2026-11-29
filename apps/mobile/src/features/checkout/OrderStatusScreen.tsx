import Ionicons from '@expo/vector-icons/Ionicons';
import { CheckoutErrorCode, isApiError, type Order, type PaymentMethod } from '@nexa/api-contract';
import { site } from '@nexa/config/site';
import { formatKobo } from '@nexa/ui';
import { useMutation } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Share, Text, View } from 'react-native';

import { Button, Card, ErrorState, Screen } from '@/components';
import { startTiming } from '@/features/library/timing';
import { maybeAskForPush } from '@/features/notifications/push-permission';
import { track } from '@/lib/analytics';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { newIdempotencyKey } from './keys';
import { refreshAfterPaid, removeOpenOrder, watchOrder } from './open-orders';
import {
  dateTime,
  failureReason,
  failureTitle,
  methodWords,
  PAYMENT_METHODS,
  phaseOf,
} from './order-ui';
import { payAndOpenCheckout } from './pay';

/** Processing: ask with backoff for up to ~60 s. */
const BACKOFF_MS = [0, 1_000, 1_500, 2_000, 3_000, 5_000];
const PROCESSING_MS = 60_000;
/** Checkout closed without paying: say so after ~10 s instead of a minute. */
const NOT_STARTED_MS = 10_000;
/** Pending screen: keep asking slowly while it is open. */
const PENDING_EVERY_MS = 10_000;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * /orders/[id]/status — where the buyer lands after the hosted checkout, whatever the browser
 * said (`via=redirect|closed`). Only the server's answer decides what shows: a "success"
 * redirect alone never shows Success.
 */
export function OrderStatusScreen() {
  const { id } = useLocalSearchParams<{ id: string; via?: string }>();
  const [order, setOrder] = useState<Order | null>(
    () => queryClient.getQueryData<Order>(queryKeys.order(id)) ?? null,
  );
  const [processing, setProcessing] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const tracked = useRef<string | null>(null);

  // This screen asks about its own order; the background watcher leaves it alone meanwhile.
  useEffect(() => watchOrder(id), [id]);

  /** What the server said: settle the open-order list and analytics. */
  function settle(o: Order) {
    setOrder(o);
    queryClient.setQueryData(queryKeys.order(o.id), o);
    const phase = phaseOf(o);
    if (tracked.current === phase) return;
    tracked.current = phase;
    if (phase === 'paid' && o.entitlementId) {
      refreshAfterPaid(o);
      void removeOpenOrder(o.id);
      track('payment_succeeded', { orderId: o.id, method: o.payment?.method ?? null });
      // F9: the moment to offer notifications (our card first, the OS prompt only on yes).
      void maybeAskForPush('first_purchase');
    } else if (phase === 'failed') {
      void removeOpenOrder(o.id);
      track('payment_failed', { orderId: o.id, reason: failureReason(o) });
    } else if (phase === 'pending') {
      track('payment_pending', { orderId: o.id, method: o.payment?.method ?? null });
    }
  }

  // Processing: poll with backoff, stop on a final answer, after ~60 s, or when the screen
  // closes. Never an endless loop.
  useEffect(() => {
    let cancelled = false;
    const started = Date.now();
    void (async () => {
      for (let i = 0; !cancelled; i++) {
        await wait(BACKOFF_MS[Math.min(i, BACKOFF_MS.length - 1)]!);
        if (cancelled) return;
        const elapsed = Date.now() - started;
        try {
          const o = await api.getOrder(id);
          if (cancelled) return;
          setOffline(false);
          settle(o);
          const phase = phaseOf(o);
          const done =
            (phase === 'paid' && !!o.entitlementId) ||
            phase === 'failed' ||
            phase === 'refunded' ||
            phase === 'disputed' ||
            (phase === 'not_started' && elapsed >= NOT_STARTED_MS) ||
            elapsed >= PROCESSING_MS;
          if (done) break;
        } catch (e) {
          if (cancelled) return;
          if (isApiError(e) && e.isNetworkError) setOffline(true);
          else {
            setError(e);
            break;
          }
          if (elapsed >= PROCESSING_MS) break;
        }
      }
      if (!cancelled) setProcessing(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Pending (or still being fulfilled): keep asking slowly while the screen is open.
  const phase = order ? phaseOf(order) : null;
  const waiting =
    !processing && order && (phase === 'pending' || (phase === 'paid' && !order.entitlementId));
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      api
        .getOrder(id)
        .then((o) => {
          setOffline(false);
          settle(o);
        })
        .catch(() => setOffline(true));
    }, PENDING_EVERY_MS);
    return () => clearInterval(timer);
  }, [waiting, id]);

  let body;
  if (processing && !(order && phase === 'paid' && order.entitlementId)) {
    body = <Processing offline={offline} />;
  } else if (!order) {
    body = (
      <ErrorState
        variant={offline ? 'offline' : 'error'}
        message={
          offline
            ? 'We’ll check your payment as soon as you’re back online. Your order is saved.'
            : errorMessage(error)
        }
        onRetry={() => router.replace({ pathname: '/orders/[id]/status', params: { id } })}
        testID="order-status-error"
      />
    );
  } else if (phase === 'paid') {
    body = <Success order={order} />;
  } else if (phase === 'pending') {
    body = <Pending order={order} offline={offline} />;
  } else if (phase === 'refunded' || phase === 'disputed') {
    body = (
      <View className="gap-3 p-6" testID={`order-status-${phase}`}>
        <Text className="text-xl font-semibold text-text">
          {phase === 'refunded' ? 'This order was refunded' : 'This order is in dispute'}
        </Text>
        <Button label="See the order" onPress={() => router.replace(`/orders/${order.id}`)} />
      </View>
    );
  } else {
    body = <Failed order={order} />;
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="order-status">
      <View className="flex-row items-center px-4 py-2">
        <CloseButton />
      </View>
      <View className="flex-1">{body}</View>
    </Screen>
  );
}

function CloseButton() {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      accessibilityRole="button"
      accessibilityLabel="Close"
      hitSlop={12}
      testID="order-status-close">
      <Ionicons name="close" size={26} color={colors.text} />
    </Pressable>
  );
}

function Hero({
  icon,
  tone,
  title,
  children,
  testID,
}: {
  icon: 'checkmark-circle' | 'time' | 'alert-circle';
  tone: 'success' | 'warning' | 'error';
  title: string;
  children?: ReactNode;
  testID: string;
}) {
  const { colors } = useTheme();
  const bg = { success: 'bg-success-bg', warning: 'bg-warning-bg', error: 'bg-error-bg' }[tone];
  return (
    <View className="items-center gap-3 px-6 pt-6" testID={testID}>
      <View className={`h-20 w-20 items-center justify-center rounded-full ${bg}`}>
        <Ionicons name={icon} size={44} color={colors[tone]} />
      </View>
      <Text
        accessibilityRole="header"
        className="text-center text-2xl font-bold text-text"
        testID={`${testID}-title`}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Processing({ offline }: { offline: boolean }) {
  const { colors } = useTheme();
  return (
    <View className="flex-1 items-center justify-center gap-4 px-8" testID="order-processing">
      <ActivityIndicator size="large" color={colors.text} />
      <Text className="text-center text-xl font-semibold text-text">Confirming your payment…</Text>
      <Text className="text-center text-sm text-text-muted">
        {offline
          ? 'You’re offline. We’ll check as soon as you’re back. Your order is saved.'
          : 'We’re checking with the payment provider. This usually takes a few seconds.'}
      </Text>
    </View>
  );
}

function Success({ order }: { order: Order }) {
  const ready = !!order.entitlementId;
  return (
    <View className="flex-1 justify-between pb-4">
      <Hero icon="checkmark-circle" tone="success" title="You own it" testID="order-success">
        <Text className="text-center text-base text-text">{order.item.title}</Text>
        <Text className="text-center text-sm text-text-muted">
          {formatKobo(order.price.amountKobo)} · {order.item.store.name}
        </Text>
      </Hero>
      <View className="gap-3 px-4">
        <Button
          label={ready ? 'Open now' : 'Getting it ready…'}
          loading={!ready}
          disabled={!ready}
          onPress={() => {
            startTiming('Open after purchase');
            router.replace(`/library/${order.entitlementId}`);
          }}
          fullWidth
          testID="order-success-open"
        />
        <Button
          label="View receipt"
          variant="secondary"
          onPress={() => router.push(`/orders/${order.id}/receipt`)}
          fullWidth
          testID="order-success-receipt"
        />
        <Button
          label="Share"
          variant="ghost"
          onPress={() =>
            void Share.share({
              message: `I just got “${order.item.title}” from ${order.item.store.name} on Nexa Hub: https://${site.domain}/${order.item.store.slug}/${order.item.slug}`,
            })
          }
          fullWidth
          testID="order-success-share"
        />
      </View>
    </View>
  );
}

function Pending({ order, offline }: { order: Order; offline: boolean }) {
  const { colors } = useTheme();
  const p = order.payment!;
  const method = methodWords[p.method].label.toLowerCase();
  return (
    <View className="flex-1 justify-between pb-4">
      <View className="gap-5">
        <Hero icon="time" tone="warning" title="Waiting for your bank" testID="order-pending">
          <Text className="text-center text-sm text-text-muted">
            Payments by {method} can take a few minutes to be confirmed. You don’t need to stay
            here.
          </Text>
        </Hero>
        <Card className="mx-4 gap-3">
          <Row
            label="Amount"
            value={formatKobo(p.amount.amountKobo)}
            testID="order-pending-amount"
          />
          <Row label="For" value={order.item.title} />
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-text-muted">Reference</Text>
            <Pressable
              onPress={async () => {
                await Clipboard.setStringAsync(p.reference);
                toast.show('Reference copied', 'success');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Copy reference ${p.reference}`}
              className="flex-row items-center gap-1"
              testID="order-pending-reference">
              <Text className="text-sm font-semibold text-text">{p.reference}</Text>
              <Ionicons name="copy-outline" size={16} color={colors.textMuted} />
            </Pressable>
          </View>
          <Row label="Open until" value={dateTime(p.expiresAt)} />
        </Card>
        <View className="mx-4 flex-row gap-3 rounded-md bg-surface-muted p-3">
          <Ionicons name="library-outline" size={20} color={colors.text} />
          <Text className="flex-1 text-sm text-text" testID="order-pending-promise">
            We’ll add it to your library as soon as it’s confirmed, and let you know.
          </Text>
        </View>
        {offline ? (
          <Text className="text-center text-xs text-text-muted">
            You’re offline. We’ll check again when you’re back.
          </Text>
        ) : (
          <View className="flex-row items-center justify-center gap-2" testID="order-pending-live">
            <ActivityIndicator size="small" color={colors.textMuted} />
            <Text className="text-xs text-text-muted">Checking every few seconds</Text>
          </View>
        )}
      </View>
      <View className="gap-3 px-4">
        <Button
          label="Keep browsing"
          onPress={() => router.replace('/')}
          fullWidth
          testID="order-pending-leave"
        />
        <Button
          label="Get help"
          variant="ghost"
          onPress={() => router.push('/orders/help')}
          fullWidth
        />
      </View>
    </View>
  );
}

function Failed({ order }: { order: Order }) {
  const { colors } = useTheme();
  const [choosing, setChoosing] = useState(false);
  const last = order.payment?.method ?? 'card';
  const payAgain = useMutation({
    mutationFn: (method: PaymentMethod) => {
      track('pay_again_tapped', { orderId: order.id, method });
      return payAndOpenCheckout(order, method, newIdempotencyKey('pay'), { replace: true });
    },
  });
  const err = payAgain.error;
  const priceChanged = isApiError(err) && err.code === CheckoutErrorCode.PRICE_CHANGED;
  const unavailable = isApiError(err) && err.code === CheckoutErrorCode.PRODUCT_UNAVAILABLE;

  return (
    <View className="flex-1 justify-between pb-4">
      <Hero icon="alert-circle" tone="error" title={failureTitle(order)} testID="order-failed">
        {order.payment?.failureMessage ? (
          <Text className="text-center text-sm text-text-muted" testID="order-failed-reason">
            {order.payment.failureMessage}
          </Text>
        ) : null}
        <Text className="text-center text-sm text-text-muted">
          Your order is saved: you can try again.
        </Text>
      </Hero>
      <View className="gap-3 px-4">
        {err ? (
          <Text className="text-center text-sm text-error" testID="order-failed-error">
            {errorMessage(err)}
          </Text>
        ) : null}
        {priceChanged ? (
          <Button
            label="See the new price"
            onPress={() =>
              router.replace(`/product/${order.item.store.slug}/${order.item.slug}?buy=1`)
            }
            fullWidth
            testID="order-failed-new-price"
          />
        ) : unavailable ? null : choosing ? (
          <View className="gap-2" testID="order-failed-methods">
            {PAYMENT_METHODS.map((m) => (
              <Pressable
                key={m}
                onPress={() => payAgain.mutate(m)}
                disabled={payAgain.isPending}
                accessibilityRole="button"
                accessibilityLabel={`Pay with ${methodWords[m].label}`}
                testID={`order-failed-method-${m}`}
                className="flex-row items-center gap-3 rounded-md border border-border px-3 py-3">
                <Ionicons name="card-outline" size={18} color={colors.text} />
                <Text className="flex-1 text-sm text-text">{methodWords[m].label}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <>
            <Button
              label="Pay again"
              onPress={() => payAgain.mutate(last)}
              loading={payAgain.isPending}
              disabled={payAgain.isPending}
              fullWidth
              testID="order-failed-pay-again"
            />
            <Button
              label="Choose another method"
              variant="secondary"
              onPress={() => setChoosing(true)}
              fullWidth
              testID="order-failed-other-method"
            />
          </>
        )}
        <Button
          label="Get help"
          variant="ghost"
          onPress={() => router.push('/orders/help')}
          fullWidth
          testID="order-failed-help"
        />
      </View>
    </View>
  );
}

function Row({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="text-sm text-text-muted">{label}</Text>
      <Text className="flex-1 text-right text-sm font-semibold text-text" testID={testID}>
        {value}
      </Text>
    </View>
  );
}
