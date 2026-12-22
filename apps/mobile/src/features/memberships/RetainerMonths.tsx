import { router } from 'expo-router';
import { View } from 'react-native';

import { Badge, Button, Card, ErrorState, Skeleton, Text } from '@/components';
import { SERVICE_STAGE } from '@/features/services/stage';
import { isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { useRetainerCycles } from './use-memberships';

/**
 * A retainer's months (R9), newest first: each paid month is its own service order, with its
 * own brief, delivery and approval. The number, dates and words are the server's.
 */
export function RetainerMonths({
  id,
  testID = 'retainer-months',
}: {
  id: string;
  testID?: string;
}) {
  const cycles = useRetainerCycles(id);
  const rows = cycles.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <View className="gap-3" testID={testID}>
      <Text accessibilityRole="header" className="font-display text-heading text-text">
        {copy.retainer.months}
      </Text>
      {cycles.isPending ? (
        <Skeleton className="h-20 w-full" />
      ) : cycles.isError && !rows.length ? (
        <ErrorState
          variant={isOfflineError(cycles.error) ? 'offline' : 'error'}
          onRetry={() => void cycles.refetch()}
          testID={`${testID}-error`}
        />
      ) : !rows.length ? (
        <Text className="text-body-sm text-text-muted">{copy.retainer.noMonths}</Text>
      ) : (
        rows.map((c) => {
          const stage = SERVICE_STAGE[c.stage];
          return (
            <Card
              key={c.orderId}
              className="gap-2"
              onPress={() => router.push({ pathname: '/orders/[id]', params: { id: c.orderId } })}
              accessibilityLabel={`${copy.retainer.month(c.cycle, c.periodLabel)}. ${stage.label}. ${c.statusLine}`}
              testID={`${testID}-${c.cycle}`}>
              <Text className="font-display text-label text-text">
                {copy.retainer.month(c.cycle, c.periodLabel)}
              </Text>
              <Badge
                className="self-start"
                label={stage.label}
                variant={stage.variant}
                icon={stage.icon}
              />
              <Text className="text-body-sm text-text-muted">{c.statusLine}</Text>
            </Card>
          );
        })
      )}
      {cycles.hasNextPage ? (
        <Button
          label={copy.manage.moreInvoices}
          variant="ghost"
          loading={cycles.isFetchingNextPage}
          onPress={() => void cycles.fetchNextPage()}
          testID={`${testID}-more`}
        />
      ) : null}
    </View>
  );
}
