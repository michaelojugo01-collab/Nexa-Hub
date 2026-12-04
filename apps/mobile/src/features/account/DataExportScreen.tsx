import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, ErrorState, Screen, Skeleton, Text } from '@/components';
import { formatLegalDate } from '@/features/legal/use-legal';
import { copy } from '@/features/privacy/copy';
import { downloadAndShareExport } from '@/features/privacy/export-file';
import { useDataExport, useRequestExport } from '@/features/privacy/use-privacy';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { InlineNotice } from '../auth/InlineNotice';

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' });

/**
 * /account/data-export (F13): request → preparing → ready (a short-lived link) → expired.
 * The server decides each state; the link is only used to download, never kept.
 */
export function DataExportScreen() {
  const status = useDataExport();
  const request = useRequestExport();
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const requestButton = (label: string) => (
    <View className="gap-2">
      <Button
        label={label}
        onPress={() => request.mutate()}
        loading={request.isPending}
        testID="export-request"
      />
      {request.isError ? (
        <InlineNotice
          tone="error"
          testID="export-request-error"
          message={
            isOfflineError(request.error) ? copy.export.offline : errorMessage(request.error)
          }
        />
      ) : null}
    </View>
  );

  let body;
  if (status.isPending) {
    body = <Skeleton className="h-28 w-full rounded-lg" testID="export-loading" />;
  } else if (status.isError) {
    body = (
      <ErrorState
        testID="export-error"
        variant={isOfflineError(status.error) ? 'offline' : 'error'}
        message={isOfflineError(status.error) ? undefined : status.error.message}
        onRetry={() => void status.refetch()}
        retrying={status.isRefetching}
      />
    );
  } else {
    const e = status.data;
    if (e.status === 'none') {
      body = requestButton(copy.export.request);
    } else {
      body = (
        <Card testID={`export-${e.status}`} className="gap-3">
          <Badge
            label={copy.export.status[e.status]}
            variant={
              e.status === 'ready' ? 'success' : e.status === 'pending' ? 'warning' : 'neutral'
            }
            className="self-start"
          />
          <Text className="text-sm text-text" accessibilityLiveRegion="polite">
            {e.status === 'pending'
              ? copy.export.pending
              : e.status === 'ready' && e.expiresAt
                ? copy.export.ready(`${time(e.expiresAt)}, ${formatLegalDate(e.expiresAt)}`)
                : copy.export.expired}
          </Text>
          {e.status === 'ready' && e.url ? (
            <View className="gap-2">
              <Button
                label={downloading ? copy.export.downloading : copy.export.download}
                loading={downloading}
                disabled={downloading}
                onPress={async () => {
                  setDownloadError(null);
                  setDownloading(true);
                  try {
                    await downloadAndShareExport(e.url!);
                  } catch {
                    setDownloadError(copy.export.downloadFailed);
                    void status.refetch();
                  } finally {
                    setDownloading(false);
                  }
                }}
                testID="export-download"
              />
              {downloadError ? (
                <InlineNotice tone="error" message={downloadError} testID="export-download-error" />
              ) : null}
            </View>
          ) : null}
          {e.status === 'expired' ? requestButton(copy.export.requestAgain) : null}
        </Card>
      );
    }
  }

  return (
    <Screen scroll edges={[]} testID="data-export-screen">
      <Stack.Screen options={{ title: copy.export.title }} />
      <View className="gap-4 pt-4">
        <Text className="text-sm text-text-muted">{copy.export.intro}</Text>
        {body}
      </View>
    </Screen>
  );
}
