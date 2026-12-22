import type { ImportOutcome, ImportRow } from '@nexa/api-contract';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useRef, type ReactNode } from 'react';
import { View } from 'react-native';

import { Button, Card, ErrorState, Screen, Skeleton, Text } from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { ImportFlowHeader, ImportsGate } from './ImportFlow';
import { OutcomeBadge } from './OutcomeBadge';
import { useConfirmImport, useImport, useImportPreview, useImportRows } from './use-imports';

/** /seller/imports/[id]/check : the server's counts and the rows to know about, then Import. */
export function ImportCheckScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const imp = useImport(id);
  if (imp.data && imp.data.status !== 'ready_for_review') {
    return <Redirect href={{ pathname: '/seller/imports/[id]', params: { id } } as never} />;
  }
  return (
    <ImportsGate kind={imp.data?.kind ?? 'products'}>
      <CheckBody id={id} />
    </ImportsGate>
  );
}

function CheckBody({ id }: { id: string }) {
  const preview = useImportPreview(id);
  const attention = useImportRows(id, 'needs_attention');
  const skipped = useImportRows(id, 'skipped');
  const confirm = useConfirmImport(id);
  // One key per tap on Import; a retry after a lost answer re-uses it.
  const key = useRef(newIdempotencyKey('impc'));
  const p = preview.data;
  const kind = p?.kind ?? 'products';
  const toImport = p ? p.counts.imported + p.counts.needsAttention : 0;

  function start() {
    if (!p) return;
    confirm.mutate(
      { expectedVersion: p.version, key: key.current },
      {
        onSuccess: (imp) => {
          key.current = newIdempotencyKey('impc');
          router.replace({ pathname: '/seller/imports/[id]', params: { id: imp.id } } as never);
        },
        onError: (error) => {
          const code = errorCode(error);
          if (code === 'VERSION_CONFLICT') void preview.refetch();
          if (code !== null && code !== 'NETWORK_ERROR') key.current = newIdempotencyKey('impc');
          toast.show(isOfflineError(error) ? copy.errors.offline : errorMessage(error), 'error');
        },
      },
    );
  }

  let body;
  if (preview.isPending) {
    body = (
      <View className="gap-3" testID="import-check-loading">
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
      </View>
    );
  } else if (!p) {
    body = (
      <ErrorState
        variant={isOfflineError(preview.error) ? 'offline' : 'error'}
        message={errorMessage(preview.error)}
        onRetry={() => void preview.refetch()}
        retrying={preview.isFetching}
        testID="import-check-error"
      />
    );
  } else {
    const rows = [
      ...(attention.data?.pages.flatMap((pg) => pg.data) ?? []),
      ...(skipped.data?.pages.flatMap((pg) => pg.data) ?? []),
    ].sort((a, b) => a.rowNumber - b.rowNumber);
    const rowsLoading = attention.isPending || skipped.isPending;
    body = (
      <View className="gap-5">
        <Text className="text-body text-text-muted">{copy.check.intro}</Text>
        <Card className="flex-row gap-2" testID="import-check-counts">
          <Count
            label={copy.check.imported}
            value={p.counts.imported}
            testID="import-check-imported"
          />
          {kind === 'products' ? (
            <Count
              label={copy.check.attention}
              value={p.counts.needsAttention}
              testID="import-check-attention"
            />
          ) : null}
          <Count
            label={copy.check.skipped}
            value={p.counts.skipped}
            testID="import-check-skipped"
          />
        </Card>
        <Text className="text-body text-text" testID="import-check-what">
          {kind === 'products' ? copy.check.drafts : copy.check.customers}
        </Text>
        <View className="gap-2" testID="import-check-rows">
          <Text
            className="font-display text-subheading uppercase text-text"
            accessibilityRole="header">
            {copy.check.rowsTitle}
          </Text>
          {rowsLoading ? (
            <Skeleton className="h-16 w-full rounded-lg" />
          ) : attention.isError || skipped.isError ? (
            <ErrorState
              variant={isOfflineError(attention.error ?? skipped.error) ? 'offline' : 'error'}
              message={errorMessage(attention.error ?? skipped.error)}
              onRetry={() => {
                void attention.refetch();
                void skipped.refetch();
              }}
              testID="import-check-rows-error"
            />
          ) : rows.length === 0 ? (
            <Text className="text-body text-text-muted" testID="import-check-rows-none">
              {copy.check.nothing}
            </Text>
          ) : (
            rows.map((r) => <RowLine key={r.rowNumber} row={r} />)
          )}
          {attention.hasNextPage || skipped.hasNextPage ? (
            <Button
              label={copy.check.more}
              variant="ghost"
              size="sm"
              onPress={() => {
                if (attention.hasNextPage) void attention.fetchNextPage();
                if (skipped.hasNextPage) void skipped.fetchNextPage();
              }}
              testID="import-check-more"
            />
          ) : null}
        </View>
        <Button
          label={copy.check.back}
          variant="ghost"
          size="sm"
          className="self-start"
          onPress={() => router.back()}
          testID="import-check-back"
        />
      </View>
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        <Button
          label={
            p && toImport > 0 ? copy.check.confirm(toImport, kind) : copy.check.nothingToImport
          }
          onPress={start}
          loading={confirm.isPending}
          disabled={!p || toImport === 0 || confirm.isPending}
          fullWidth
          testID="import-check-confirm"
        />
      }
      testID="import-check">
      <ImportFlowHeader
        kind={kind}
        step={kind === 'products' ? 3 : 4}
        title={copy.check.title}
        testID="import-check"
      />
      <View className="px-5 py-4">{body}</View>
    </Screen>
  );
}

function Count({ label, value, testID }: { label: string; value: number; testID: string }) {
  return (
    <View
      className="flex-1 gap-1"
      accessible
      accessibilityLabel={`${label}: ${value}`}
      testID={testID}>
      <Text className="font-display text-title text-text">{value.toLocaleString('en-US')}</Text>
      <Text className="text-caption text-text-muted">{label}</Text>
    </View>
  );
}

/** One reported row: number, title, outcome and the server's reasons. */
export function RowLine({ row, right }: { row: ImportRow; right?: ReactNode }) {
  return (
    <View className="gap-1 border-b border-border py-3" testID={`import-row-${row.rowNumber}`}>
      <View className="flex-row items-start gap-2">
        <View className="flex-1 gap-0.5">
          <Text className="text-caption text-text-muted">{copy.check.row(row.rowNumber)}</Text>
          <Text className="font-display text-label text-text" numberOfLines={2}>
            {row.title ?? copy.check.noTitle}
          </Text>
        </View>
        <OutcomeBadge outcome={row.outcome as ImportOutcome} />
      </View>
      {row.reasons.map((r) => (
        <Text key={r.code} className="text-body-sm text-text">
          {r.message}
        </Text>
      ))}
      {right}
    </View>
  );
}
