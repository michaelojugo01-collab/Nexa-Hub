import type { Payout } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  RefreshControl,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { isOfflineError } from '@/lib/api/error-message';

import { Amount } from './Amount';
import { copy } from './copy';
import { dateTime, longDate, payoutChip } from './earnings-ui';
import { TransactionRow } from './TransactionRow';
import { usePayout, usePayouts } from './use-earnings';

/** /seller/payout-history */
export function PayoutsScreen() {
  const payouts = usePayouts();
  const [refreshing, setRefreshing] = useState(false);
  const items = payouts.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen padded={false} edges={['top']} testID="payouts-screen">
      <ItemHeader title={copy.payouts.title} testID="payouts-header" />
      {payouts.isPending ? (
        <View className="gap-3 px-5 py-4" testID="payouts-loading">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </View>
      ) : payouts.isError && !items.length ? (
        <ErrorState
          variant={isOfflineError(payouts.error) ? 'offline' : 'error'}
          message={isOfflineError(payouts.error) ? undefined : payouts.error.message}
          onRetry={() => void payouts.refetch()}
          testID="payouts-error"
        />
      ) : !items.length ? (
        <EmptyState
          icon="cash-outline"
          title={copy.payouts.empty}
          description={copy.payouts.emptyBody}
          testID="payouts-empty"
        />
      ) : (
        <FlashList<Payout>
          testID="payouts-list"
          data={items}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`/seller/payout-history/${item.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${copy.payouts.detailTitle}, ${copy.payouts.status[item.status]}`}
              testID={`payout-row-${item.id}`}
              className="flex-row items-center gap-3 border-b border-border px-5 py-3">
              <View className="flex-1">
                <Amount value={item.amount} testID={`payout-row-${item.id}-amount`} />
                <Text className="text-xs text-text-muted">
                  {longDate(item.paidAt ?? item.scheduledFor)} · {item.account.accountNumberMasked}
                </Text>
              </View>
              <Badge
                label={copy.payouts.status[item.status]}
                variant={payoutChip[item.status]}
                testID={`payout-row-${item.id}-chip`}
              />
            </Pressable>
          )}
          onEndReached={() => {
            if (payouts.hasNextPage && !payouts.isFetchingNextPage) void payouts.fetchNextPage();
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await payouts.refetch();
                setRefreshing(false);
              }}
            />
          }
        />
      )}
    </Screen>
  );
}

/** /seller/payout-history/[id] — reference, account, what it covers; reasons for failures. */
export function PayoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const payout = usePayout(id);
  const p = payout.data;
  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll testID="payout-detail">
      <ItemHeader title={copy.payouts.detailTitle} testID="payout-detail-header" />
      {!p ? (
        payout.isPending ? (
          <View className="px-5 py-4">
            <Skeleton className="h-40 w-full" />
          </View>
        ) : (
          <ErrorState
            variant={isOfflineError(payout.error) ? 'offline' : 'error'}
            onRetry={() => void payout.refetch()}
            testID="payout-detail-error"
          />
        )
      ) : (
        <View className="gap-4 pb-6">
          <View className="gap-4 px-5 pt-4">
            <Card className="gap-3">
              <View className="flex-row items-center justify-between">
                <Amount value={p.amount} size="xl" testID="payout-detail-amount" />
                <Badge
                  label={copy.payouts.status[p.status]}
                  variant={payoutChip[p.status]}
                  testID="payout-detail-chip"
                />
              </View>
              <Fact
                label={copy.payouts.account}
                value={`${p.account.bankName} ${p.account.accountNumberMasked}`}
                testID="payout-detail-account"
              />
              <Fact label={copy.payouts.reference} value={p.reference} />
              <Fact label={copy.payouts.scheduled} value={dateTime(p.scheduledFor)} />
              {p.paidAt ? <Fact label={copy.payouts.paidAt} value={dateTime(p.paidAt)} /> : null}
              <Fact label={copy.payouts.attempts} value={String(p.attempts)} />
            </Card>
            {p.reason ? (
              <Card
                className={
                  p.status === 'paid' ? 'gap-2 bg-surface-muted' : 'gap-2 border-error bg-error-bg'
                }
                testID="payout-detail-reason">
                <Text className="text-sm text-text">{p.reason}</Text>
                {p.status === 'failed' || p.status === 'frozen' || p.status === 'retrying' ? (
                  <Button
                    label={copy.payouts.help}
                    size="sm"
                    variant="secondary"
                    className="self-start"
                    onPress={() => router.push('/seller/payout-help')}
                    testID="payout-detail-help"
                  />
                ) : null}
              </Card>
            ) : null}
            <Text className="text-sm font-display text-text">{copy.payouts.covers}</Text>
          </View>
          <View testID="payout-detail-entries">
            {p.entries.map((e) => (
              <TransactionRow
                key={e.id}
                tx={e}
                onPress={() => router.push(`/seller/earnings/${e.id}`)}
              />
            ))}
          </View>
        </View>
      )}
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

/** /seller/payout-help — placeholder until support exists. */
export function PayoutHelpScreen() {
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="payout-help">
      <ItemHeader title={copy.payouts.helpTitle} />
      <Text className="p-4 text-sm text-text">{copy.payouts.helpBody}</Text>
    </Screen>
  );
}

/** /seller/verify-identity — placeholder until the KYC module. */
export function VerifyIdentityScreen() {
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="verify-identity">
      <ItemHeader title={copy.verify.title} />
      <Text className="p-4 text-sm text-text">{copy.verify.body}</Text>
    </Screen>
  );
}
