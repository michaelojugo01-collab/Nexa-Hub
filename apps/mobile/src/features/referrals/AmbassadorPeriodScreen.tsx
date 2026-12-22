import { useMutation } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Button, Card, ErrorState, ListItem, Screen, Skeleton, Text } from '@/components';
import { longDate } from '@/features/earnings/earnings-ui';
import { downloadStatement, shareStatement } from '@/features/earnings/statement-file';
import { isSeller } from '@/features/profile/is-seller';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { PeriodCard } from './PeriodCard';
import { useAmbassadorPeriod } from './use-referrals';

/** /account/ambassador/periods/[id] — a finished month: pay, payout and the statement. */
export function AmbassadorPeriodScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const seller = isSeller(useAuthStore((s) => s.user));
  const period = useAmbassadorPeriod(id);
  const statement = useMutation({
    mutationFn: async (format: 'pdf' | 'csv') => {
      const file = await api.createAmbassadorStatement(id, { format });
      await shareStatement(await downloadStatement(file), file);
    },
    onError: (e) => toast.show(errorMessage(e, copy.ambassador.statementFailed), 'error'),
  });
  const p = period.data;
  const payoutId = p?.payoutId;
  return (
    <Screen padded={false} scroll testID="ambassador-period-screen">
      <Stack.Screen options={{ title: p?.label ?? copy.ambassador.title }} />
      {!p ? (
        period.isError ? (
          <ErrorState
            variant={isOfflineError(period.error) ? 'offline' : 'error'}
            message={
              isOfflineError(period.error)
                ? undefined
                : errorMessage(period.error, copy.ambassador.error)
            }
            onRetry={() => void period.refetch()}
            retrying={period.isRefetching}
            testID="ambassador-period-error"
          />
        ) : (
          <View className="gap-4 px-5 pt-4" testID="ambassador-period-loading">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-14 w-full" />
          </View>
        )
      ) : (
        <View className="gap-4 px-5 pt-4">
          <PeriodCard period={p} />
          {p.paidAt ? (
            <Card flush className="px-5" testID="ambassador-period-paid">
              <ListItem
                icon="cash-outline"
                title={copy.ambassador.paidOn(longDate(p.paidAt))}
                subtitle={payoutId && seller ? copy.ambassador.payout : undefined}
                onPress={
                  payoutId && seller
                    ? () => router.push(`/seller/payout-history/${payoutId}`)
                    : undefined
                }
                testID="ambassador-period-payout"
                last
              />
            </Card>
          ) : null}
          <Card className="gap-3">
            <Text variant="subheading">{copy.ambassador.statement}</Text>
            <View className="flex-row flex-wrap gap-2">
              {(['pdf', 'csv'] as const).map((format) => (
                <Button
                  key={format}
                  label={copy.ambassador[format]}
                  variant="secondary"
                  size="sm"
                  loading={statement.isPending && statement.variables === format}
                  disabled={statement.isPending && statement.variables !== format}
                  onPress={() => statement.mutate(format)}
                  testID={`ambassador-statement-${format}`}
                />
              ))}
            </View>
          </Card>
        </View>
      )}
    </Screen>
  );
}
