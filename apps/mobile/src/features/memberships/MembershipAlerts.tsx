import Ionicons from '@expo/vector-icons/Ionicons';
import type { SubscriptionAlert } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { longDate } from './membership-ui';
import { PayNowSheet } from './PayNowSheet';
import { useSubscriptionAlerts } from './use-memberships';

/** At most this many cards; the rest are one tap away in the Library. */
const SHOWN = 2;

/**
 * Banners for memberships that need the fan (R3): a renewal that didn't go through (Pay now,
 * one tap, straight to the payment) or one that just ended (Re-join). The words are the
 * server's and never shame; the app only picks the button for the server's `action`.
 * `storeSlug` keeps only that creator's alert (the creator page).
 */
export function MembershipAlerts({
  storeSlug,
  className,
  testID = 'membership-alerts',
}: {
  storeSlug?: string;
  className?: string;
  testID?: string;
}) {
  const alerts = useSubscriptionAlerts();
  const [paying, setPaying] = useState<SubscriptionAlert | null>(null);
  const all = alerts.data?.data ?? [];
  const list = storeSlug ? all.filter((a) => a.storeSlug === storeSlug) : all;
  if (!list.length) return null;
  const shown = list.slice(0, SHOWN);
  const more = list.length - shown.length;

  return (
    <View className={className ?? 'gap-2 px-5'} testID={testID}>
      {shown.map((a) => (
        <AlertCard
          key={a.subscriptionId}
          alert={a}
          onPay={() => setPaying(a)}
          testID={`${testID}-${a.subscriptionId}`}
        />
      ))}
      {more > 0 ? (
        <Button
          label={copy.alerts.more(more)}
          variant="ghost"
          size="sm"
          onPress={() => router.push('/library')}
          testID={`${testID}-more`}
        />
      ) : null}
      {paying ? (
        <PayNowSheet
          visible={!!paying}
          subscription={{ id: paying.subscriptionId, methodType: null }}
          retainer={paying.retainer}
          onClose={() => setPaying(null)}
          testID={`${testID}-pay`}
        />
      ) : null}
    </View>
  );
}

function AlertCard({
  alert,
  onPay,
  testID,
}: {
  alert: SubscriptionAlert;
  onPay: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const due = alert.action === 'pay_now';
  return (
    <Card className={due ? 'gap-2 border-warning' : 'gap-2'} testID={testID}>
      <View className="flex-row items-start gap-2">
        <Ionicons
          name={due ? 'time-outline' : 'refresh-outline'}
          size={20}
          color={due ? colors.warning : colors.textMuted}
          accessible={false}
        />
        <View className="flex-1 gap-1">
          <Text className="font-display text-label text-text">{alert.title}</Text>
          <Text className="text-body-sm text-text-muted">
            {alert.storeName} · {alert.tierName}
          </Text>
          <Text className="text-body-sm text-text">{alert.message}</Text>
          {alert.payBy ? (
            <Text className="text-caption text-text-muted" testID={`${testID}-pay-by`}>
              {copy.library.payBy(longDate(alert.payBy))}
            </Text>
          ) : null}
        </View>
      </View>
      <View className="flex-row gap-2">
        <Button
          label={
            due
              ? copy.manage.actions.pay_now
              : alert.retainer
                ? copy.retainer.actions.rejoin
                : copy.manage.actions.rejoin
          }
          size="sm"
          onPress={
            due
              ? onPay
              : () =>
                  router.push(
                    alert.retainer
                      ? { pathname: '/memberships/[id]', params: { id: alert.subscriptionId } }
                      : { pathname: '/store/[slug]', params: { slug: alert.storeSlug } },
                  )
          }
          testID={`${testID}-action`}
        />
        <Button
          label={copy.alerts.details}
          size="sm"
          variant="ghost"
          onPress={() =>
            router.push({ pathname: '/memberships/[id]', params: { id: alert.subscriptionId } })
          }
          testID={`${testID}-details`}
        />
      </View>
    </Card>
  );
}
