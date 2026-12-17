import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Button, EmptyState, ErrorState, Screen, SkeletonListItem, Text } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

import { copy } from './copy';
import { ImportsGate } from './ImportFlow';
import { ImportStatusBadge } from './OutcomeBadge';
import { useImports } from './use-imports';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** /seller/imports : the seller's imports, newest first, and new ones. */
export function ImportHistoryScreen() {
  return (
    <ImportsGate>
      <HistoryBody />
    </ImportsGate>
  );
}

function HistoryBody() {
  const list = useImports();
  const customersOn = useFeatureFlag('importCustomers');
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

  let body;
  if (list.isPending) {
    body = (
      <View testID="import-history-loading">
        {[0, 1, 2].map((i) => (
          <SkeletonListItem key={i} />
        ))}
      </View>
    );
  } else if (list.isError && !rows.length) {
    body = (
      <ErrorState
        variant={isOfflineError(list.error) ? 'offline' : 'error'}
        message={errorMessage(list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
        testID="import-history-error"
      />
    );
  } else if (!rows.length) {
    body = (
      <EmptyState
        icon="cloud-upload-outline"
        title={copy.history.emptyTitle}
        description={copy.history.emptyBody}
        testID="import-history-empty"
      />
    );
  } else {
    body = rows.map((i) => (
      <Pressable
        key={i.id}
        onPress={() =>
          router.push({ pathname: '/seller/imports/[id]', params: { id: i.id } } as never)
        }
        accessibilityRole="button"
        accessibilityLabel={`${copy.history.kind[i.kind]}, ${i.fileName}, ${copy.status[i.status]}, ${i.summary}`}
        className="min-h-12 gap-1 border-b border-border py-3"
        testID={`import-history-${i.id}`}>
        <View className="flex-row items-center gap-2">
          <Text className="flex-1 font-display text-label text-text" numberOfLines={1}>
            {i.fileName}
          </Text>
          <ImportStatusBadge status={i.status} />
        </View>
        <Text className="text-body-sm text-text-muted">
          {copy.history.kind[i.kind]} · {formatDate(i.createdAt)} · {i.summary}
        </Text>
      </Pressable>
    ));
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        <View className="gap-2">
          <Button
            label={copy.history.newProducts}
            onPress={() =>
              router.push({
                pathname: '/seller/imports/new',
                params: { kind: 'products' },
              } as never)
            }
            fullWidth
            testID="import-history-new-products"
          />
          {customersOn ? (
            <Button
              label={copy.history.newCustomers}
              variant="secondary"
              onPress={() => router.push('/seller/imports/customers' as never)}
              fullWidth
              testID="import-history-new-customers"
            />
          ) : null}
        </View>
      }
      testID="import-history">
      <ItemHeader title={copy.history.title} testID="import-history-header" />
      <View className="px-5 py-2">{body}</View>
    </Screen>
  );
}
