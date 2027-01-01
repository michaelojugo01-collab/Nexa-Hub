import { useMutation } from '@tanstack/react-query';
import { formatKobo } from '@nexa/ui';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { View } from 'react-native';

import { Badge, Button, Card, ErrorState, PriceText, Screen, Skeleton, Text } from '@/components';
import { copy as eventCopy } from '@/features/events/copy';
import { ReviewPromptCard } from '@/features/reviews/ReviewPromptCard';
import { copy as chatCopy } from '@/features/chat/copy';
import { StartChatButton } from '@/features/chat/StartChatButton';
import { copy as disputeCopy } from '@/features/disputes/copy';
import { Timeline } from '@/features/disputes/Timeline';
import { ItemHeader } from '@/features/library/ItemHeader';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ServiceOrderView } from '@/features/services/ServiceOrderView';
import { PhysicalOrderView } from '@/features/physical-checkout/PhysicalOrderView';

import { chipFor, dateTime, isReady, methodWords, openPath, orderLine, phaseOf } from './order-ui';
import { shareReceiptPdf } from './receipt-pdf';
import { useOrder } from './use-orders';

/** /orders/[id] — one order: item, amount, method, reference, date, status. */
export function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = useOrder(id);

  if (!order.data) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="order-detail">
        <ItemHeader title="Order" testID="order-detail-header" />
        {order.isPending ? (
          <View className="gap-3 px-5 py-4" testID="order-detail-loading">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </View>
        ) : (
          <ErrorState
            error={order.error}
            message={isOfflineError(order.error) ? undefined : errorMessage(order.error)}
            onRetry={() => void order.refetch()}
            testID="order-detail-error"
          />
        )}
      </Screen>
    );
  }

  const o = order.data;
  // R5: physical orders have their own tracker.
  if (o.type === 'physical' && o.physical) return <PhysicalOrderView order={o} />;
  // R9: service orders have theirs (the brief, deliveries, approval and the escrow).
  if (o.type === 'service' && o.service) return <ServiceOrderView order={o} />;
  const phase = phaseOf(o);
  const chip = chipFor[phase];
  const p = o.payment;
  const main =
    phase === 'paid' && isReady(o) && openPath(o) ? (
      <Button
        label="Open in library"
        onPress={() => router.push(openPath(o) as never)}
        fullWidth
        testID="order-detail-open"
      />
    ) : phase === 'paid' && o.ticket ? (
      <Button
        label={eventCopy.order.see}
        onPress={() => {
          const [first, ...more] = o.ticket!.ticketIds;
          if (first && !more.length) router.push(`/tickets/${first}`);
          else router.push('/tickets');
        }}
        fullWidth
        testID="order-detail-tickets"
      />
    ) : phase === 'pending' || phase === 'failed' || phase === 'not_started' ? (
      <Button
        label={phase === 'pending' ? 'Check status' : 'Pay again'}
        onPress={() => router.push({ pathname: '/orders/[id]/status', params: { id: o.id } })}
        fullWidth
        testID="order-detail-status"
      />
    ) : undefined;
  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll footer={main} testID="order-detail">
      <ItemHeader title="Order" testID="order-detail-header" />
      <View className="gap-4 px-5 py-4">
        <Card className="gap-2">
          <View className="flex-row items-start justify-between gap-3">
            <Text className="flex-1 font-display text-subheading uppercase text-text">
              {orderLine(o).title}
            </Text>
            <Badge
              label={chip.label}
              variant={chip.variant}
              icon={chip.icon}
              testID="order-detail-chip"
            />
          </View>
          <Text className="text-sm text-text-muted">
            {orderLine(o).storeName} · {orderLine(o).typeName}
          </Text>
          <PriceText amountKobo={o.price.amountKobo} size="lg" testID="order-detail-amount" />
        </Card>
        <Card className="gap-2">
          <Fact label="Date" value={dateTime(o.createdAt)} />
          <Fact label="Method" value={p ? methodWords[p.method].label : 'Not paid yet'} />
          <Fact label="Reference" value={p?.reference ?? '—'} testID="order-detail-reference" />
          {o.paidAt ? <Fact label="Paid" value={dateTime(o.paidAt)} /> : null}
          {p?.failureMessage && phase === 'failed' ? (
            <Text className="text-sm text-error">{p.failureMessage}</Text>
          ) : null}
        </Card>
        <ReviewPromptCard orderId={o.id} testID="order-detail-review" />
        {phase === 'paid' && isReady(o) ? (
          <Button
            label="View receipt"
            variant="secondary"
            onPress={() => router.push(`/orders/${o.id}/receipt`)}
            testID="order-detail-receipt"
          />
        ) : null}
        {o.campaign ? (
          <Button
            label="See my campaign"
            variant="secondary"
            onPress={() => router.push(`/seller/campaigns/${o.campaign!.campaignId}` as Href)}
            testID="order-detail-campaign"
          />
        ) : null}
        {o.ticket ? (
          <>
            <Card className="gap-2" testID="order-detail-ticket">
              <Text className="text-body-sm text-text">{o.ticket.whenLabel}</Text>
              {o.ticket.lines.map((l) => (
                <Fact
                  key={l.ticketTypeId}
                  label={`${l.quantity} × ${l.name}`}
                  value={formatKobo(l.total.amountKobo)}
                />
              ))}
              {o.ticket.discount ? (
                <Fact
                  label={eventCopy.choose.discount(o.ticket.promo?.code ?? '')}
                  value={`−${formatKobo(o.ticket.discount.amountKobo)}`}
                />
              ) : null}
              <Text className="text-caption text-text-muted">
                {o.ticket.refundPolicy.label}. {o.ticket.refundPolicy.description}
              </Text>
            </Card>
            <Button
              label={eventCopy.order.event}
              variant="secondary"
              onPress={() => router.push(`/events/${o.ticket!.eventId}`)}
              testID="order-detail-event"
            />
          </>
        ) : null}
        {/* R14: a campaign's budget isn't a purchase from a seller: no chat, no refund request. */}
        {!o.campaign &&
        !o.ticket &&
        (phase === 'paid' || phase === 'refunded' || phase === 'disputed') ? (
          <StartChatButton
            to={{ storeSlug: orderLine(o).storeSlug }}
            context={{ orderId: o.id }}
            label={chatCopy.start.messageSeller}
            variant="secondary"
            testID="order-detail-message-seller"
          />
        ) : null}
        {o.dispute ? (
          <Button
            label={disputeCopy.report.seeStatus}
            variant="secondary"
            onPress={() =>
              router.push({ pathname: '/disputes/[id]', params: { id: o.dispute!.id } })
            }
            testID="order-detail-dispute"
          />
        ) : null}
        {!o.campaign && !o.ticket && phase === 'paid' && (!o.dispute || !o.dispute.open) ? (
          <View className="flex-row items-center gap-1">
            <View className="flex-1">
              <Button
                label={disputeCopy.report.button}
                variant="ghost"
                onPress={() =>
                  router.push({ pathname: '/orders/[id]/report', params: { id: o.id } })
                }
                testID="order-detail-report"
              />
            </View>
            <InfoButton explainer="refunds" testID="order-detail-refunds-info" />
          </View>
        ) : null}
        <Button
          label="Get help with this order"
          variant="ghost"
          onPress={() => router.push('/orders/help')}
        />
        {o.timeline.length ? (
          <View className="gap-2">
            <Text
              accessibilityRole="header"
              className="font-display text-overline uppercase text-text-muted">
              {disputeCopy.status.timeline}
            </Text>
            <Timeline events={o.timeline} viewer="buyer" testID="order-timeline" />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

function Fact({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View className="flex-row justify-between gap-3">
      <Text className="text-sm text-text-muted">{label}</Text>
      <Text className="flex-1 text-right text-sm text-text" selectable testID={testID}>
        {value}
      </Text>
    </View>
  );
}

/** /orders/[id]/receipt — the receipt, share as PDF, email it again. */
export function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = useOrder(id);
  const resend = useMutation({
    mutationFn: () => api.resendReceiptEmail(id),
    onSuccess: (r) => toast.show(`Receipt sent to ${r.sentTo}`, 'success'),
  });
  const share = useMutation({
    mutationFn: () => shareReceiptPdf(order.data!),
    onError: () => toast.show('Couldn’t make the PDF. Please try again.', 'error'),
  });
  const o = order.data;
  const r = o?.receipt;

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll testID="receipt-screen">
      <ItemHeader title="Receipt" testID="receipt-header" />
      {!o ? (
        order.isPending ? (
          <View className="px-5 py-4" testID="receipt-loading">
            <Skeleton className="aspect-4/3 w-full" />
          </View>
        ) : (
          <ErrorState
            error={order.error}
            onRetry={() => void order.refetch()}
            testID="receipt-error"
          />
        )
      ) : !r ? (
        <ErrorState
          title="No receipt yet"
          message="There’s a receipt once the payment is confirmed."
          testID="receipt-none"
        />
      ) : (
        <View className="gap-4 px-5 py-4">
          <Card className="gap-2" testID="receipt-card">
            <Text className="text-lg font-display text-text">Nexa Hub</Text>
            <Text className="text-xs text-text-muted">Receipt {r.number}</Text>
            <View className="my-2 h-px bg-border" />
            <Fact label="Date" value={dateTime(r.issuedAt)} />
            <Fact label="Item" value={orderLine(o).title} />
            <Fact label="Seller" value={r.sellerName} />
            <Fact
              label="Buyer"
              value={`${r.buyerName}${r.buyerContact ? ` (${r.buyerContact})` : ''}`}
            />
            <Fact label="Paid with" value={o.payment ? methodWords[o.payment.method].label : '—'} />
            <Fact label="Reference" value={o.payment?.reference ?? '—'} />
            <View className="my-2 h-px bg-border" />
            <View className="flex-row items-center justify-between">
              <Text className="text-base font-display text-text">Total paid</Text>
              <PriceText amountKobo={o.price.amountKobo} size="lg" testID="receipt-total" />
            </View>
          </Card>
          <Button
            label="Share as PDF"
            onPress={() => share.mutate()}
            loading={share.isPending}
            testID="receipt-share"
          />
          <Button
            label="Email it to me again"
            variant="secondary"
            onPress={() => resend.mutate()}
            loading={resend.isPending}
            testID="receipt-resend"
          />
          {resend.isError ? (
            <Text className="text-sm text-error" testID="receipt-resend-error">
              {errorMessage(resend.error)}
            </Text>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

/** /orders/help — what to do when an order went wrong and reporting doesn't fit. */
export function OrderHelpScreen() {
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="order-help">
      <ItemHeader title="Help with an order" testID="order-help-header" />
      <View className="gap-3 px-5 py-4">
        <Text className="text-base text-text">
          For a refund or any problem, open the order and tap “Report a problem”.
        </Text>
        <Text className="text-sm text-text-muted">
          Paid, but it isn’t in your library after an hour? Open the order to check the payment
          again, and keep your payment reference.
        </Text>
      </View>
    </Screen>
  );
}
