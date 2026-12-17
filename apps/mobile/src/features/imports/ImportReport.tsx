import type { Import, ImportOutcome, ImportRow } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, ErrorState, SegmentedControl, Skeleton, Text } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { shareImportFile } from './import-file';
import { RowLine } from './ImportCheckScreen';
import { ImportStatusBadge } from './OutcomeBadge';
import { useImportReportLink, useImportRows } from './use-imports';

/** Open the F4 editor at the step the server named (the editor runs every usual check). */
export function openEditor(productId: string, step: string) {
  router.push({ pathname: '/seller/products/[id]', params: { id: productId, step } } as never);
}

/**
 * The finished import: the server's summary, the rows by outcome (Imported / Needs attention /
 * Skipped) with fix buttons, the report download and, for products, the to-do card.
 * Every count, reason and label is the server's.
 */
export function ImportReport({ imp }: { imp: Import }) {
  const [tab, setTab] = useState<ImportOutcome>(
    imp.counts.needsAttention > 0 ? 'needs_attention' : 'imported',
  );
  const link = useImportReportLink(imp.id);
  const products = imp.kind === 'products';
  const tabs: { value: ImportOutcome; label: string }[] = [
    { value: 'imported', label: `${copy.report.tabs.imported} ${imp.counts.imported}` },
    ...(products
      ? [
          {
            value: 'needs_attention' as const,
            label: `${copy.report.tabs.needs_attention} ${imp.counts.needsAttention}`,
          },
        ]
      : []),
    { value: 'skipped', label: `${copy.report.tabs.skipped} ${imp.counts.skipped}` },
  ];

  function download() {
    link.mutate(undefined, {
      onSuccess: (l) =>
        void shareImportFile(l).catch((error: unknown) => toast.show(errorMessage(error), 'error')),
      onError: (error) =>
        toast.show(isOfflineError(error) ? copy.errors.offline : errorMessage(error), 'error'),
    });
  }

  return (
    <View className="gap-5" testID="import-report">
      <Card className="gap-2" testID="import-result">
        <ImportStatusBadge status={imp.status} testID="import-result-status" />
        <Text
          className="font-display text-heading uppercase text-text"
          testID="import-result-summary">
          {imp.summary}
        </Text>
        {imp.status === 'cancelled' || imp.status === 'failed' ? (
          <Text className="text-body-sm text-text-muted" testID="import-result-note">
            {imp.status === 'cancelled' ? copy.report.cancelledNote : copy.report.failedNote}
          </Text>
        ) : null}
      </Card>

      {products && imp.todo && imp.todo.total > 0 ? (
        <Card className="gap-3" testID="import-todo-card">
          <Text
            className="font-display text-subheading uppercase text-text"
            accessibilityRole="header">
            {copy.report.finishTitle}
          </Text>
          <Text className="text-body text-text" testID="import-todo-progress">
            {imp.todo.progressLabel}
          </Text>
        </Card>
      ) : null}

      <SegmentedControl
        options={tabs}
        value={tab}
        onChange={setTab}
        accessibilityLabel={copy.report.tabsLabel}
        testID="import-report-tab"
      />
      <ReportRows id={imp.id} outcome={tab} />

      <View className="gap-1">
        <Button
          label={copy.report.download}
          variant="secondary"
          onPress={download}
          loading={link.isPending}
          disabled={link.isPending}
          testID="import-report-download"
        />
        <Text className="text-caption text-text-muted">{copy.report.downloadHelp}</Text>
      </View>
    </View>
  );
}

function ReportRows({ id, outcome }: { id: string; outcome: ImportOutcome }) {
  const rows = useImportRows(id, outcome);
  if (rows.isPending) {
    return (
      <View className="gap-2" testID="import-report-loading">
        <Skeleton className="h-16 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
      </View>
    );
  }
  if (rows.isError) {
    return (
      <ErrorState
        variant={isOfflineError(rows.error) ? 'offline' : 'error'}
        message={errorMessage(rows.error)}
        onRetry={() => void rows.refetch()}
        retrying={rows.isFetching}
        testID="import-report-error"
      />
    );
  }
  const data = rows.data.pages.flatMap((p) => p.data);
  return (
    <View testID={`import-report-rows-${outcome}`}>
      {data.length === 0 ? (
        <Text className="py-3 text-body text-text-muted" testID="import-report-empty">
          {copy.report.empty[outcome]}
        </Text>
      ) : (
        data.map((r) => <RowLine key={r.rowNumber} row={r} right={<RowExtra row={r} />} />)
      )}
      {rows.hasNextPage ? (
        <Button
          label={copy.report.more}
          variant="ghost"
          size="sm"
          onPress={() => void rows.fetchNextPage()}
          loading={rows.isFetchingNextPage}
          testID="import-report-more"
        />
      ) : null}
    </View>
  );
}

/** The file's original price (never converted silently) and the server's fix button. */
function RowExtra({ row }: { row: ImportRow }) {
  const original =
    row.originalPrice && row.originalPrice.currency !== 'NGN' ? row.originalPrice.text : null;
  if (!original && !(row.fix && row.productId)) return null;
  return (
    <View className="gap-2 pt-1">
      {original ? (
        <Text className="text-body-sm text-text-muted">{copy.report.originalPrice(original)}</Text>
      ) : null}
      {row.fix && row.productId ? (
        <Button
          label={row.fix.label}
          variant="secondary"
          size="sm"
          className="self-start"
          onPress={() => openEditor(row.productId!, row.fix!.step)}
          testID={`import-row-${row.rowNumber}-fix`}
        />
      ) : null}
    </View>
  );
}
