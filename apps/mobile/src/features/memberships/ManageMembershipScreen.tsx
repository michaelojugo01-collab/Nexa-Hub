import type { Subscription, SubscriptionAction, SubscriptionInvoice } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PriceText,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { openHostedCheckout } from '@/features/checkout/payment-browser';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { ChangeTierSheet } from './ChangeTierSheet';
import { copy } from './copy';
import { longDate, statusBadge } from './membership-ui';
import { PayNowSheet } from './PayNowSheet';
import { RetainerMonths } from './RetainerMonths';
import {
  refreshMemberships,
  useCancelSubscription,
  useResumeSubscription,
  useSubscription,
  useSubscriptionInvoices,
  useUpdateCard,
} from './use-memberships';

/**
 * Manage a membership (R3): asked fresh from the server on every open. The state, the notice,
 * every date and amount, and which actions show (`can`) are the server's. The notice's action
 * (Pay now, Update card, Re-join, Keep my membership) is the one primary action, in the thumb
 * zone: a failed renewal is always one tap from being fixed.
 */
export function ManageMembershipScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const sub = useSubscription(id);

  let body;
  if (sub.isPending) {
    body = (
      <View className="gap-4 px-5 pt-4" testID="manage-loading" accessibilityLabel="Loading">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </View>
    );
  } else if (sub.isError) {
    body =
      errorCode(sub.error) === 'NOT_FOUND' ? (
        <EmptyState
          icon="help-circle-outline"
          title={copy.manage.notFound}
          testID="manage-not-found"
        />
      ) : (
        <ErrorState
          variant={isOfflineError(sub.error) ? 'offline' : 'error'}
          message={errorMessage(sub.error)}
          onRetry={() => void sub.refetch()}
          retrying={sub.isRefetching}
          testID="manage-error"
        />
      );
  } else {
    return <Manage sub={sub.data} refreshing={sub.isRefetching} />;
  }
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="manage">
      <ItemHeader title={copy.manage.title} testID="manage-header" />
      {body}
    </Screen>
  );
}

function Manage({ sub, refreshing }: { sub: Subscription; refreshing: boolean }) {
  const [paying, setPaying] = useState(false);
  const [changing, setChanging] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const cancel = useCancelSubscription();
  const resume = useResumeSubscription();
  const card = useUpdateCard();
  const action = sub.notice?.action ?? null;
  // R9: a retainer is the same engine for a service, with its own words and its months.
  const { service } = sub;
  const words = {
    actions: { ...copy.manage.actions, ...(service ? copy.retainer.actions : {}) },
    title: service ? copy.retainer.title : copy.manage.title,
    tier: service ? copy.retainer.package : copy.manage.tier,
    until: service ? copy.retainer.until : copy.manage.accessUntil,
    since: service ? copy.retainer.since : copy.manage.memberSince,
    rejoined: service ? copy.retainer.rejoined : copy.manage.rejoined,
    cancel: service ? copy.retainer.cancel : copy.manage.cancel,
    cancelTitle: service ? copy.retainer.cancelTitle : copy.manage.cancelTitle,
    cancelBody: service ? copy.retainer.cancelBody : copy.manage.cancelBody,
    cancelConfirm: service ? copy.retainer.cancel : copy.manage.cancelConfirm,
    cancelled: service ? copy.retainer.cancelled : copy.manage.cancelled,
    resumed: service ? copy.retainer.resumed : copy.manage.resumed,
  };

  function openSource() {
    if (service)
      router.push({
        pathname: '/product/[store]/[product]',
        params: { store: sub.store.slug, product: service.productSlug },
      });
    else router.push({ pathname: '/store/[slug]', params: { slug: sub.store.slug } });
  }

  function failed(error: unknown) {
    toast.show(isOfflineError(error) ? copy.manage.offline : errorMessage(error), 'error');
  }

  function updateCard() {
    if (card.isPending) return;
    card.mutate(sub.id, {
      onSuccess: async (start) => {
        const result = await openHostedCheckout(start);
        await refreshMemberships();
        if (result.type === 'redirect' && /status=saved/.test(result.url)) {
          toast.show(copy.manage.cardSaved, 'success');
        }
      },
      onError: failed,
    });
  }

  function run(a: SubscriptionAction) {
    if (a === 'pay_now') setPaying(true);
    else if (a === 'update_card') updateCard();
    else if (a === 'resume')
      resume.mutate(sub.id, {
        onSuccess: () => toast.show(words.resumed, 'success'),
        onError: failed,
      });
    else openSource();
  }

  const facts: { label: string; value: string; testID: string }[] = [];
  if (sub.status === 'past_due' && sub.graceEndsAt)
    facts.push({
      label: copy.manage.payBy,
      value: longDate(sub.graceEndsAt),
      testID: 'manage-pay-by',
    });
  if (sub.status === 'cancelled_active' && sub.accessEndsAt)
    facts.push({
      label: words.until,
      value: longDate(sub.accessEndsAt),
      testID: 'manage-access-until',
    });
  if (sub.nextRenewalAt && (sub.status === 'active' || sub.status === 'renewing'))
    facts.push({
      label: copy.manage.nextRenewal,
      value: longDate(sub.nextRenewalAt),
      testID: 'manage-next-renewal',
    });
  if (sub.methodLabel)
    facts.push({ label: copy.manage.method, value: sub.methodLabel, testID: 'manage-method' });
  if (sub.startedAt)
    facts.push({
      label: words.since,
      value: longDate(sub.startedAt),
      testID: 'manage-since',
    });
  if (sub.reactivatedAt)
    facts.push({
      label: words.rejoined,
      value: longDate(sub.reactivatedAt),
      testID: 'manage-rejoined',
    });

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      testID="manage"
      footer={
        action ? (
          <Button
            label={words.actions[action]}
            onPress={() => run(action)}
            loading={
              (action === 'update_card' && card.isPending) ||
              (action === 'resume' && resume.isPending)
            }
            fullWidth
            testID={`manage-action-${action}`}
          />
        ) : undefined
      }>
      <ItemHeader
        title={words.title}
        right={<InfoButton explainer="membership_renewals" testID="manage-renewals-info" />}
        testID="manage-header"
      />
      <View className="gap-5 px-5 pt-4 pb-6">
        <View className="flex-row items-center gap-3">
          <Avatar uri={sub.store.avatarUrl} name={sub.store.name} size="lg" />
          <View className="flex-1 gap-1">
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {service?.title ?? sub.store.name}
            </Text>
            {service ? (
              <Text className="text-body-sm text-text-muted">{sub.store.name}</Text>
            ) : null}
            <Badge {...statusBadge(sub.status)} testID="manage-status" />
          </View>
        </View>

        {sub.notice ? (
          <Card
            className={sub.notice.tone === 'warning' ? 'gap-1 border-warning' : 'gap-1'}
            testID="manage-notice">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="flex-1 font-display text-label text-text">{sub.notice.title}</Text>
              {sub.status === 'past_due' ? (
                <InfoButton explainer="grace_period" testID="manage-grace-info" />
              ) : null}
            </View>
            <Text className="text-body text-text">{sub.notice.message}</Text>
          </Card>
        ) : null}

        <Card className="gap-3" testID="manage-facts">
          <Row label={words.tier} testID="manage-tier">
            <Text className="text-body text-text">{sub.tier.name}</Text>
          </Row>
          <Row label={copy.manage.price} testID="manage-price">
            <View className="flex-row items-baseline gap-1">
              <PriceText amountKobo={sub.price.amountKobo} />
              <Text className="text-caption text-text-muted">{copy.manage.perMonth}</Text>
            </View>
          </Row>
          {facts.map((f) => (
            <Row key={f.testID} label={f.label} testID={f.testID}>
              <Text className="text-body text-text">{f.value}</Text>
            </Row>
          ))}
          {sub.pendingChange ? (
            <Text className="text-body-sm text-text-muted" testID="manage-pending-change">
              {copy.manage.pendingChange(
                sub.pendingChange.tier.name,
                longDate(sub.pendingChange.effectiveAt),
              )}
            </Text>
          ) : null}
        </Card>

        {service ? <RetainerMonths id={sub.id} /> : null}

        <View className="gap-2">
          {sub.can.changeTier ? (
            <Button
              label={copy.manage.changeTier}
              variant="secondary"
              onPress={() => setChanging(true)}
              fullWidth
              testID="manage-change-tier"
            />
          ) : null}
          {sub.can.updateCard && action !== 'update_card' ? (
            <Button
              label={sub.methodType === 'card' ? copy.manage.updateCard : copy.manage.switchToCard}
              variant="secondary"
              onPress={updateCard}
              loading={card.isPending}
              fullWidth
              testID="manage-update-card"
            />
          ) : null}
          {sub.can.payNow && action !== 'pay_now' ? (
            <Button
              label={copy.manage.actions.pay_now}
              variant="secondary"
              onPress={() => setPaying(true)}
              fullWidth
              testID="manage-pay-now"
            />
          ) : null}
          {sub.can.resume && action !== 'resume' ? (
            <Button
              label={words.actions.resume}
              variant="secondary"
              onPress={() => run('resume')}
              fullWidth
              testID="manage-resume"
            />
          ) : null}
          <Button
            label={service ? copy.retainer.viewService : copy.manage.viewStore}
            variant="ghost"
            onPress={openSource}
            fullWidth
            testID="manage-view-store"
          />
          {sub.can.cancel ? (
            <Button
              label={words.cancel}
              variant="ghost"
              onPress={() => setCancelling(true)}
              fullWidth
              testID="manage-cancel"
            />
          ) : null}
        </View>

        <Invoices id={sub.id} retainer={!!service} refreshing={refreshing} />
      </View>

      <PayNowSheet
        visible={paying}
        subscription={sub}
        retainer={!!service}
        onClose={() => setPaying(false)}
      />
      <ChangeTierSheet visible={changing} subscription={sub} onClose={() => setChanging(false)} />
      <Sheet
        visible={cancelling}
        onClose={() => setCancelling(false)}
        title={words.cancelTitle}
        testID="manage-cancel-sheet">
        <View className="gap-3 pb-2">
          <Text className="text-body text-text">{words.cancelBody}</Text>
          <Button
            label={words.cancelConfirm}
            variant="destructive"
            onPress={() =>
              cancel.mutate(sub.id, {
                onSuccess: () => {
                  setCancelling(false);
                  toast.show(words.cancelled, 'success');
                },
                onError: (e) => {
                  setCancelling(false);
                  failed(e);
                },
              })
            }
            loading={cancel.isPending}
            disabled={cancel.isPending}
            fullWidth
            testID="manage-cancel-confirm"
          />
          <Button
            label={copy.manage.cancelKeep}
            variant="ghost"
            onPress={() => setCancelling(false)}
            fullWidth
            testID="manage-cancel-keep"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function Row({
  label,
  children,
  testID,
}: {
  label: string;
  children: React.ReactNode;
  testID: string;
}) {
  return (
    <View className="flex-row items-center justify-between gap-3" testID={testID}>
      <Text className="text-body-sm text-text-muted">{label}</Text>
      <View className="flex-shrink items-end">{children}</View>
    </View>
  );
}

/** Payments for this membership (the server's invoices, newest first). */
function Invoices({
  id,
  retainer,
  refreshing,
}: {
  id: string;
  retainer: boolean;
  refreshing: boolean;
}) {
  const invoices = useSubscriptionInvoices(id);
  const items = useMemo(() => invoices.data?.pages.flatMap((p) => p.data) ?? [], [invoices.data]);
  return (
    <View className="gap-3" testID="manage-invoices">
      <Text accessibilityRole="header" className="font-display text-heading text-text">
        {copy.manage.invoices}
      </Text>
      {invoices.isPending || (refreshing && !items.length) ? (
        <Skeleton className="h-16 w-full" />
      ) : invoices.isError ? (
        <ErrorState
          variant={isOfflineError(invoices.error) ? 'offline' : 'error'}
          onRetry={() => void invoices.refetch()}
          testID="manage-invoices-error"
        />
      ) : !items.length ? (
        <Text className="text-body-sm text-text-muted">{copy.manage.noInvoices}</Text>
      ) : (
        items.map((inv) => <InvoiceRow key={inv.id} inv={inv} retainer={retainer} />)
      )}
      {invoices.hasNextPage ? (
        <Button
          label={copy.manage.moreInvoices}
          variant="ghost"
          onPress={() => void invoices.fetchNextPage()}
          loading={invoices.isFetchingNextPage}
          testID="manage-invoices-more"
        />
      ) : null}
    </View>
  );
}

const invoiceVariant = {
  pending: 'warning',
  paid: 'success',
  failed: 'error',
  retrying: 'warning',
  void: 'neutral',
} as const;

function InvoiceRow({ inv, retainer }: { inv: SubscriptionInvoice; retainer: boolean }) {
  return (
    <Card className="gap-2" testID={`invoice-${inv.id}`}>
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1 gap-1">
          <Text className="text-body text-text">
            {retainer && inv.kind === 'first'
              ? copy.retainer.invoiceFirst
              : copy.manage.invoiceKinds[inv.kind]}{' '}
            · {longDate(inv.periodStart)}
          </Text>
          <Badge
            className="self-start"
            icon={inv.status === 'void' ? 'remove-circle' : undefined}
            label={copy.manage.invoiceStatus[inv.status]}
            variant={invoiceVariant[inv.status]}
            testID={`invoice-${inv.id}-status`}
          />
        </View>
        <PriceText amountKobo={inv.amount.amountKobo} />
      </View>
      {inv.failure ? (
        <Text className="text-body-sm text-text" testID={`invoice-${inv.id}-failure`}>
          {inv.failure.message}
        </Text>
      ) : null}
      {inv.nextRetryAt ? (
        <Text className="text-body-sm text-text-muted">
          {copy.manage.retryOn(longDate(inv.nextRetryAt))}
        </Text>
      ) : null}
      {inv.status === 'paid' && inv.orderId ? (
        <Button
          label={copy.manage.receipt}
          variant="ghost"
          size="sm"
          onPress={() => router.push(`/orders/${inv.orderId}/receipt`)}
          testID={`invoice-${inv.id}-receipt`}
        />
      ) : null}
    </Card>
  );
}
