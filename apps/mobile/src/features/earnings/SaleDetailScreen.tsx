import type { EarningsTransaction, EarningsTransactionPage } from '@nexa/api-contract';
import { useQuery, type InfiniteData } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Badge, Button, Card, DetailRow, EmptyState, Screen, Skeleton, Text } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

import { Amount } from './Amount';
import { copy } from './copy';
import { dateTime, longDate } from './earnings-ui';

function cached(id: string) {
  const all = queryClient.getQueriesData<InfiniteData<EarningsTransactionPage>>({
    queryKey: queryKeys.earnings,
  });
  for (const [, data] of all) {
    if (!data || !('pages' in data)) continue;
    for (const page of data.pages) {
      const hit = page.data.find((t) => t.id === id);
      if (hit) return hit;
    }
  }
  return undefined;
}

/** /seller/earnings/[id] — one sale (or refund): gross, Nexa fee, net, status, payout. */
export function SaleDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tx = useQuery({
    queryKey: [...queryKeys.earnings, 'one', id],
    queryFn: async (): Promise<EarningsTransaction | null> => {
      let cursor: string | undefined;
      for (let i = 0; i < 20; i++) {
        const page = await api.listEarningsTransactions({ cursor, limit: 50 });
        const hit = page.data.find((t) => t.id === id);
        if (hit) return hit;
        if (!page.nextCursor) return null;
        cursor = page.nextCursor;
      }
      return null;
    },
    initialData: cached(id),
  });
  const t = tx.data;

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll testID="sale-detail">
      <ItemHeader
        title={t ? copy.entryTypes[t.type] : copy.sale.title}
        testID="sale-detail-header"
      />
      {!t ? (
        tx.isPending ? (
          <View className="px-5 py-4">
            <Skeleton className="h-40 w-full" />
          </View>
        ) : (
          <EmptyState title={copy.sale.notFound} testID="sale-detail-missing" />
        )
      ) : (
        <View className="gap-4 px-5 py-4">
          <Card className="gap-3">
            {t.order ? (
              <Text className="text-base font-display text-text">{t.order.productTitle}</Text>
            ) : null}
            {t.type === 'airdrop' ? (
              // R12: a gift has no price, fee or buyer.
              <>
                <DetailRow label={copy.airdrop.amount}>
                  <Amount value={t.net} size="lg" testID="sale-detail-net" />
                </DetailRow>
                <DetailRow label={copy.airdrop.from}>
                  <Text className="text-sm text-text">{copy.airdrop.nexa}</Text>
                </DetailRow>
              </>
            ) : t.type === 'referral' || t.type === 'ambassador' || t.type === 'campaign' ? (
              // R8 and R14: referral, ambassador and campaign pay has no sale price or fee.
              <DetailRow label={copy.sale.net}>
                <Amount value={t.net} size="lg" testID="sale-detail-net" />
              </DetailRow>
            ) : (
              <>
                <DetailRow label={copy.sale.gross}>
                  <Amount value={t.gross} testID="sale-detail-gross" />
                </DetailRow>
                <DetailRow label={t.feeLabel ? `${copy.sale.fee} (${t.feeLabel})` : copy.sale.fee}>
                  <Amount value={t.fee} testID="sale-detail-fee" />
                </DetailRow>
                <View className="h-px bg-border" />
                <DetailRow label={copy.sale.net}>
                  <Amount value={t.net} size="lg" testID="sale-detail-net" />
                </DetailRow>
              </>
            )}
          </Card>
          <Card className="gap-3">
            <DetailRow label={copy.sale.status}>
              <Badge label={copy.entryStatus[t.status]} testID="sale-detail-status" />
            </DetailRow>
            {t.availableAt ? (
              <DetailRow label={copy.sale.availableFrom}>
                <Text className="text-sm text-text" testID="sale-detail-available">
                  {longDate(t.availableAt)}
                </Text>
              </DetailRow>
            ) : null}
            {t.releaseLabel ? (
              <Text className="text-sm text-text-muted" testID="sale-detail-release">
                {t.releaseLabel}
              </Text>
            ) : null}
            <DetailRow label={copy.sale.date}>
              <Text className="text-sm text-text">{dateTime(t.createdAt)}</Text>
            </DetailRow>
            {t.buyerFirstName ? (
              <DetailRow label={copy.sale.buyer}>
                <Text className="text-sm text-text">{t.buyerFirstName}</Text>
              </DetailRow>
            ) : null}
            <DetailRow label={copy.sale.payout}>
              <Text className="text-sm text-text" testID="sale-detail-payout">
                {t.payoutId ?? copy.sale.payoutNone}
              </Text>
            </DetailRow>
            {t.note ? <Text className="text-sm text-text-muted">{t.note}</Text> : null}
          </Card>
          {t.payoutId ? (
            <Button
              label={copy.payouts.detailTitle}
              variant="secondary"
              onPress={() => router.push(`/seller/payout-history/${t.payoutId}`)}
              testID="sale-detail-open-payout"
            />
          ) : null}
          {t.order ? (
            <Text className="text-xs text-text-muted" selectable testID="sale-detail-order">
              {copy.sale.order}: {t.order.id}
            </Text>
          ) : null}
        </View>
      )}
    </Screen>
  );
}
