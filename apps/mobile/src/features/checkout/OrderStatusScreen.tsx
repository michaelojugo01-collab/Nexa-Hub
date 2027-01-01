import Ionicons from '@expo/vector-icons/Ionicons';
import { CheckoutErrorCode, isApiError, type Order, type PaymentMethod } from '@nexa/api-contract';
import { site } from '@nexa/config/site';
import { formatKobo } from '@nexa/ui';
import { useMutation } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import {
  Button,
  Card,
  Celebration,
  CopyButton,
  ErrorState,
  IconButton,
  PendingPulse,
  Screen,
  Text,
} from '@/components';
import { copy as eventCopy } from '@/features/events/copy';
import { TicketsReady } from '@/features/events/TicketsReady';
import { copy as serviceCopy } from '@/features/services/copy';
import { MembershipWelcome } from '@/features/memberships/MembershipWelcome';
import { startTiming } from '@/features/library/timing';
import { maybeAskForPush } from '@/features/notifications/push-permission';
import { track } from '@/lib/analytics';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { errorMessage } from '@/lib/api/error-message';
import { shareLink } from '@/lib/share';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { refreshAfterPaid, removeOpenOrder, useOpenOrders, watchOrder } from './open-orders';
import {
  dateTime,
  failureReason,
  failureTitle,
  isReady,
  openPath,
  methodWords,
  orderLine,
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
  const { id, via } = useLocalSearchParams<{ id: string; via?: string }>();
  const [order, setOrder] = useState<Order | null>(
    () => queryClient.getQueryData<Order>(queryKeys.order(id)) ?? null,
  );
  const [processing, setProcessing] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const tracked = useRef<string | null>(null);
  // The moment is only for a payment made just now: back from the checkout, still open on this
  // phone, or seen going through here. An older paid order goes to its own page instead.
  const [fresh, setFresh] = useState(() => !!via || useOpenOrders.getState().ids.includes(id));

  // This screen asks about its own order; the background watcher leaves it alone meanwhile.
  useEffect(() => watchOrder(id), [id]);

  /** What the server said: settle the open-order list and analytics. */
  function settle(o: Order) {
    setOrder(o);
    queryClient.setQueryData(queryKeys.order(o.id), o);
    const phase = phaseOf(o);
    const ready = phase === 'paid' && isReady(o);
    if (!ready) setFresh(true);
    if (tracked.current === phase) return;
    if (ready && tracked.current === null && !fresh) return;
    tracked.current = phase;
    if (ready) {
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
            (phase === 'paid' && isReady(o)) ||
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
    !processing && order && (phase === 'pending' || (phase === 'paid' && !isReady(order)));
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

  if (order && phase === 'paid' && isReady(order) && !fresh) {
    return <Redirect href={{ pathname: '/orders/[id]', params: { id: order.id } }} />;
  }

  let body;
  if (processing && !(order && phase === 'paid' && isReady(order))) {
    body = <Processing offline={offline} />;
  } else if (!order) {
    body = (
      <ErrorState
        error={error}
        variant={offline ? 'offline' : undefined}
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
    body =
      order.type === 'tip' ? (
        <TipThanks order={order} />
      ) : order.type === 'subscription' ? (
        <MembershipWelcome order={order} />
      ) : order.type === 'campaign' ? (
        <CampaignFunded order={order} />
      ) : order.type === 'ticket' ? (
        <TicketsReady
          ticketIds={order.ticket?.ticketIds ?? []}
          title={order.ticket?.eventTitle}
          orderId={order.id}
        />
      ) : order.type === 'physical' ? (
        <PhysicalPlaced order={order} />
      ) : order.type === 'service' ? (
        <ServicePlaced order={order} />
      ) : (
        <Success order={order} />
      );
  } else if (phase === 'pending') {
    body = <Pending order={order} offline={offline} />;
  } else if (phase === 'refunded' || phase === 'disputed') {
    body = (
      <View className="gap-3 p-6" testID={`order-status-${phase}`}>
        <Text className="text-xl font-display text-text">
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
      <View className="flex-row items-center px-2">
        <CloseButton />
      </View>
      <View className="flex-1">{body}</View>
    </Screen>
  );
}

function CloseButton() {
  return (
    <IconButton
      icon="close"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      accessibilityLabel="Close"
      testID="order-status-close"
    />
  );
}

function Hero({
  icon,
  tone,
  visual,
  title,
  children,
  testID,
}: {
  icon: 'checkmark-circle' | 'time' | 'alert-circle';
  tone: 'success' | 'warning' | 'error';
  /** Replaces the icon disc (e.g. the calm pending pulse) */
  visual?: ReactNode;
  title: string;
  children?: ReactNode;
  testID: string;
}) {
  const { colors } = useTheme();
  const bg = { success: 'bg-success-bg', warning: 'bg-warning-bg', error: 'bg-error-bg' }[tone];
  return (
    <View className="items-center gap-3 px-6 pt-6" testID={testID}>
      {visual ?? (
        <View className={`h-20 w-20 items-center justify-center rounded-full ${bg}`}>
          <Ionicons name={icon} size={44} color={colors[tone]} />
        </View>
      )}
      <Text
        accessibilityRole="header"
        className="text-center font-display text-title text-text"
        testID={`${testID}-title`}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Processing({ offline }: { offline: boolean }) {
  return (
    <View className="flex-1 items-center justify-center gap-4 px-8" testID="order-processing">
      <PendingPulse />
      <Text className="text-center font-display text-heading text-text">
        Confirming your payment…
      </Text>
      <Text className="text-center text-body-sm text-text-muted">
        {offline
          ? 'You’re offline. We’ll check as soon as you’re back. Your order is saved.'
          : 'We’re checking with the payment provider. This usually takes a few seconds.'}
      </Text>
    </View>
  );
}

function Success({ order }: { order: Order }) {
  const ready = isReady(order);
  const line = orderLine(order);
  const bundle = order.type === 'bundle' ? order.bundle : null;
  return (
    <View className="flex-1 justify-between pb-4">
      <View className="gap-2 px-6 pt-6" testID="order-success">
        <Celebration place="purchase-success" headline="You own it" testID="order-success-moment" />
        <Text className="text-center font-display text-subheading text-text">
          {bundle ? bundle.title : line.title}
        </Text>
        <Text className="text-center text-body-sm text-text-muted">
          {formatKobo(order.price.amountKobo)} · {line.storeName}
        </Text>
        {bundle ? (
          <Text className="text-center text-body-sm text-text-muted" testID="order-success-bundle">
            {bundle.items.length} items are in your library.
          </Text>
        ) : null}
      </View>
      <View className="gap-3 px-5">
        <Button
          label={ready ? (bundle ? 'Open library' : 'Open now') : 'Getting it ready…'}
          loading={!ready}
          disabled={!ready}
          onPress={() => {
            const path = openPath(order);
            if (!path) return;
            startTiming('Open after purchase');
            router.replace(path as never);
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
        {line.productSlug ? (
          <Button
            label="Share"
            variant="ghost"
            onPress={() => {
              const url = `https://${site.domain}/${line.storeSlug}/${line.productSlug}`;
              const words = `I just got “${line.title}” from ${line.storeName} on Nexa Hub`;
              shareLink({ url, message: `${words}: ${url}`, iosMessage: words }).catch(() =>
                toast.show('Couldn’t open sharing.', 'error'),
              );
            }}
            fullWidth
            testID="order-success-share"
          />
        ) : null}
      </View>
    </View>
  );
}

/** R14: a campaign's budget is paid. What happens next is on the campaign (live or scheduled). */
function CampaignFunded({ order }: { order: Order }) {
  const c = order.campaign;
  return (
    <View className="flex-1 justify-between pb-4">
      <View className="gap-3 px-6 pt-6" testID="campaign-success">
        <Celebration
          place="purchase-success"
          headline="Budget paid!"
          testID="campaign-success-moment"
        />
        {c ? (
          <Text className="text-center text-body-lg text-text">
            {c.title} is funded with {formatKobo(c.budget.amountKobo)}. Nexa holds it and pays
            clippers from it.
          </Text>
        ) : null}
      </View>
      <View className="gap-3 px-5">
        <Button
          label="See my campaign"
          onPress={() =>
            router.replace((c ? `/seller/campaigns/${c.campaignId}` : '/seller/campaigns') as Href)
          }
          fullWidth
          testID="campaign-success-open"
        />
        <Button
          label="View receipt"
          variant="ghost"
          onPress={() => router.push(`/orders/${order.id}/receipt`)}
          fullWidth
          testID="campaign-success-receipt"
        />
      </View>
    </View>
  );
}

/**
 * R5: a physical order is paid. The purchase moment, then the server's sentence (waiting for
 * the seller to accept), Buyer Protection, and the way to track it.
 */
function PhysicalPlaced({ order }: { order: Order }) {
  const info = order.physical;
  return (
    <View className="flex-1 justify-between pb-4">
      <View className="gap-3 px-6 pt-6" testID="physical-success">
        <Celebration
          place="purchase-success"
          headline="Order placed!"
          testID="physical-success-moment"
        />
        {info ? (
          <>
            <Text className="text-center text-body-lg text-text" testID="physical-success-line">
              {info.statusLine}
            </Text>
            <Text className="text-center text-body-sm text-text-muted">{info.buyerProtection}</Text>
          </>
        ) : null}
      </View>
      <View className="gap-3 px-5">
        <Button
          label="Track your order"
          fullWidth
          onPress={() => router.replace({ pathname: '/orders/[id]', params: { id: order.id } })}
          testID="physical-success-track"
        />
        <Button
          label="Keep shopping"
          variant="secondary"
          fullWidth
          onPress={() => router.replace('/')}
          testID="physical-success-home"
        />
      </View>
    </View>
  );
}

/**
 * R9: a service is paid and the money is held. The purchase moment, the server's sentence, then
 * the next step: the brief the seller is waiting for, or the order.
 */
function ServicePlaced({ order }: { order: Order }) {
  const info = order.service;
  const words = serviceCopy.placed;
  const track = () => router.replace({ pathname: '/orders/[id]', params: { id: order.id } });
  const needsBrief = !!info?.can.submitRequirements;
  return (
    <View className="flex-1 justify-between pb-4">
      <View className="gap-3 px-6 pt-6" testID="service-success">
        <Celebration
          place="purchase-success"
          headline={words.headline}
          testID="service-success-moment"
        />
        {info ? (
          <>
            <Text className="text-center text-body-lg text-text" testID="service-success-line">
              {needsBrief ? words.briefNext : info.statusLine}
            </Text>
            <Text className="text-center text-body-sm text-text-muted">{info.buyerProtection}</Text>
          </>
        ) : null}
      </View>
      <View className="gap-3 px-5">
        {needsBrief ? (
          <Button
            label={words.brief}
            fullWidth
            onPress={() =>
              router.replace({ pathname: '/orders/[id]/brief', params: { id: order.id } })
            }
            testID="service-success-brief"
          />
        ) : null}
        <Button
          label={needsBrief ? words.later : words.track}
          variant={needsBrief ? 'secondary' : 'primary'}
          fullWidth
          onPress={track}
          testID="service-success-track"
        />
      </View>
    </View>
  );
}

/**
 * R1: a tip went through. A warm thank-you (the purchase moment: check, confetti, one buzz)
 * with the creator's own note, as the server sent it.
 */
function TipThanks({ order }: { order: Order }) {
  const tip = order.tip;
  return (
    <View className="flex-1 justify-between pb-4">
      <View className="gap-3 px-6 pt-6" testID="tip-success">
        <Celebration place="purchase-success" headline="Thank you!" testID="tip-success-moment" />
        <Text className="text-center font-display text-subheading text-text">
          You tipped {tip?.storeName} {formatKobo(order.price.amountKobo)}
        </Text>
        {tip?.thankYouNote ? (
          <Card className="gap-2" testID="tip-success-note">
            <Text variant="overline" className="text-text-muted">
              A note from {tip.storeName}
            </Text>
            <Text className="text-body text-text">{tip.thankYouNote}</Text>
          </Card>
        ) : (
          <Text className="text-center text-body-sm text-text-muted">
            Your support goes straight to their work.
          </Text>
        )}
      </View>
      <View className="gap-3 px-5">
        <Button
          label="Back to the store"
          onPress={() =>
            tip?.storeSlug
              ? router.replace({ pathname: '/store/[slug]', params: { slug: tip.storeSlug } })
              : router.replace('/')
          }
          fullWidth
          testID="tip-success-store"
        />
        <Button
          label="View receipt"
          variant="ghost"
          onPress={() => router.push(`/orders/${order.id}/receipt`)}
          fullWidth
          testID="tip-success-receipt"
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
        <Hero
          icon="time"
          tone="warning"
          visual={<PendingPulse icon="time-outline" />}
          title="Waiting for your bank"
          testID="order-pending">
          <Text className="text-center text-sm text-text-muted">
            Payments by {method} can take a few minutes to be confirmed. You don’t need to stay
            here.
          </Text>
        </Hero>
        <Card className="mx-5 gap-3">
          <Row
            label="Amount"
            value={formatKobo(p.amount.amountKobo)}
            testID="order-pending-amount"
          />
          <Row label="For" value={orderLine(order).title} />
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-text-muted">Reference</Text>
            <CopyButton
              variant="inline"
              value={p.reference}
              accessibilityLabel={`Copy reference ${p.reference}`}
              onCopied={() => toast.show('Reference copied', 'success')}
              testID="order-pending-reference"
            />
          </View>
          <Row label="Open until" value={dateTime(p.expiresAt)} />
        </Card>
        <View className="mx-5 flex-row gap-3 rounded-md bg-surface-muted p-3">
          <Ionicons name="library-outline" size={20} color={colors.text} />
          <Text className="flex-1 text-sm text-text" testID="order-pending-promise">
            {order.type === 'physical' || order.type === 'service'
              ? 'We’ll tell the seller as soon as it’s confirmed, and let you know.'
              : order.type === 'campaign'
                ? 'Your campaign goes live as soon as it’s confirmed, and we’ll let you know.'
                : order.type === 'ticket'
                  ? eventCopy.success.pending
                  : 'We’ll add it to your library as soon as it’s confirmed, and let you know.'}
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
      <View className="gap-3 px-5">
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
      return payAndOpenCheckout(order, method, { replace: true });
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
      <View className="gap-3 px-5">
        {err ? (
          <Text className="text-center text-sm text-error" testID="order-failed-error">
            {errorMessage(err)}
          </Text>
        ) : null}
        {priceChanged ? (
          <Button
            label="See the new price"
            onPress={() =>
              router.replace(
                `/product/${orderLine(order).storeSlug}/${orderLine(order).productSlug}?buy=1`,
              )
            }
            fullWidth
            testID="order-failed-new-price"
          />
        ) : unavailable ? null : choosing ? (
          <View className="gap-2" testID="order-failed-methods">
            {(order.campaign?.paymentMethods ?? PAYMENT_METHODS).map((m) => (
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
      <Text className="flex-1 text-right text-sm font-display text-text" testID={testID}>
        {value}
      </Text>
    </View>
  );
}
