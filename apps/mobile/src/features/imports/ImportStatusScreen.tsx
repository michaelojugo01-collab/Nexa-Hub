import type { Import } from '@nexa/api-contract';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  ErrorState,
  PendingPulse,
  ProgressBar,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { ImportFlowHeader, ImportsGate } from './ImportFlow';
import { ImportStatusBadge } from './OutcomeBadge';
import { useCancelImport, useImport } from './use-imports';

/**
 * /seller/imports/[id] : the job while it runs (progress is the server's; the seller can
 * leave or cancel), then the result. Waiting imports go back to matching.
 */
export function ImportStatusScreen({ report }: { report?: (imp: Import) => ReactNode } = {}) {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const imp = useImport(id);
  if (imp.data?.status === 'ready_for_review') {
    return <Redirect href={{ pathname: '/seller/imports/[id]/map', params: { id } } as never} />;
  }
  return (
    <ImportsGate kind={imp.data?.kind ?? 'products'}>
      <StatusBody id={id} report={report} />
    </ImportsGate>
  );
}

function StatusBody({ id, report }: { id: string; report?: (imp: Import) => ReactNode }) {
  const imp = useImport(id);
  const cancel = useCancelImport(id);
  const [asking, setAsking] = useState(false);
  const i = imp.data;
  const running = i?.status === 'running';

  function doCancel() {
    cancel.mutate(undefined, {
      onSuccess: () => {
        setAsking(false);
        toast.show(copy.run.cancelled, 'success');
      },
      onError: (error) =>
        toast.show(isOfflineError(error) ? copy.errors.offline : errorMessage(error), 'error'),
    });
  }

  let body;
  if (imp.isPending) {
    body = (
      <View className="gap-3" testID="import-status-loading">
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
      </View>
    );
  } else if (!i) {
    body = (
      <ErrorState
        variant={isOfflineError(imp.error) ? 'offline' : 'error'}
        message={errorMessage(imp.error)}
        onRetry={() => void imp.refetch()}
        retrying={imp.isFetching}
        testID="import-status-error"
      />
    );
  } else if (running) {
    body = (
      <View className="gap-5">
        <Card className="gap-3" testID="import-running">
          <View className="flex-row items-center gap-3">
            <PendingPulse icon="cloud-upload-outline" />
            <Text
              className="flex-1 font-display text-label text-text"
              testID="import-running-summary">
              {copy.run.working[i.kind]}
            </Text>
          </View>
          {i.progress ? (
            <>
              <ProgressBar percent={i.progress.percent} testID="import-running-bar" />
              <Text
                className="text-body-sm text-text-muted"
                accessibilityLiveRegion="polite"
                testID="import-running-count">
                {copy.run.progress(i.progress.done, i.progress.total)}
              </Text>
            </>
          ) : null}
        </Card>
        <Text className="text-body text-text" testID="import-running-leave">
          {copy.run.leave}
        </Text>
        {i.canCancel ? (
          <Button
            label={copy.run.cancel}
            variant="ghost"
            className="self-start"
            onPress={() => setAsking(true)}
            testID="import-running-cancel"
          />
        ) : null}
      </View>
    );
  } else if (report) {
    body = report(i);
  } else {
    body = (
      <Card className="gap-2" testID="import-result">
        <ImportStatusBadge status={i.status} testID="import-result-status" />
        <Text
          className="font-display text-heading uppercase text-text"
          testID="import-result-summary">
          {i.summary}
        </Text>
      </Card>
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        running ? (
          <Button
            label={copy.run.home}
            variant="secondary"
            onPress={() => router.replace('/(tabs)/store' as never)}
            fullWidth
            testID="import-running-leave-button"
          />
        ) : i && report ? (
          i.kind === 'products' && i.todo && i.todo.total > 0 ? (
            <Button
              label={copy.report.finishOpen}
              onPress={() =>
                router.push({
                  pathname: '/seller/imports/[id]/finish',
                  params: { id: i.id },
                } as never)
              }
              fullWidth
              testID="import-finish-open"
            />
          ) : (
            <Button
              label={copy.report.done}
              variant="secondary"
              onPress={() => router.replace('/seller/imports' as never)}
              fullWidth
              testID="import-done"
            />
          )
        ) : undefined
      }
      testID="import-status">
      <ImportFlowHeader
        kind={i?.kind ?? 'products'}
        step={running && i?.kind === 'products' ? 4 : null}
        title={running ? copy.run.title : i ? copy.status[i.status] : copy.run.title}
        testID="import-status"
      />
      <View className="px-5 py-4">{body}</View>
      <Sheet
        visible={asking}
        onClose={() => setAsking(false)}
        title={copy.run.cancelTitle}
        testID="import-cancel-sheet">
        <View className="gap-3 pb-4">
          <Text className="text-body text-text">{copy.run.cancelBody}</Text>
          <Button
            label={copy.run.cancelYes}
            variant="destructive"
            onPress={doCancel}
            loading={cancel.isPending}
            disabled={cancel.isPending}
            testID="import-cancel-yes"
          />
          <Button
            label={copy.run.cancelNo}
            variant="secondary"
            onPress={() => setAsking(false)}
            testID="import-cancel-no"
          />
        </View>
      </Sheet>
    </Screen>
  );
}
