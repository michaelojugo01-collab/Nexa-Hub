import { isApiError, LibraryErrorCode, type LibraryItem } from '@nexa/api-contract';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Sheet, Text } from '@/components';
import { errorMessage } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';
import { formatBytes } from '@/features/products/product-ui';
import { toast } from '@/stores/toast-store';

import {
  cancelDownload,
  deleteDownload,
  pauseDownload,
  resumeDownload,
  startDownload,
  useDownload,
} from './downloads';
import { downloadsLeftWords } from './library-ui';

/**
 * Download, pause/resume, cancel and delete for a DOWNLOAD_LIMITED item, with "2 of 3
 * downloads left". Files stay in the app's private storage.
 */
export function DownloadControls({
  item,
  testID = 'download',
}: {
  item: LibraryItem;
  testID?: string;
}) {
  const entry = useDownload(item.id);
  const online = useOnline();
  const [error, setError] = useState<unknown>(null);
  const [starting, setStarting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (item.accessMode !== 'DOWNLOAD_LIMITED' || item.status !== 'active') return null;

  const left = item.downloads ? item.downloads.limit - item.downloads.used : 0;
  const pct = entry ? Math.round((entry.bytesWritten / Math.max(1, entry.totalBytes)) * 100) : 0;

  async function onStart() {
    setError(null);
    setStarting(true);
    try {
      await startDownload(item);
    } catch (e) {
      setError(e);
    } finally {
      setStarting(false);
    }
  }

  const deviceLimit = isApiError(error) && error.code === LibraryErrorCode.DEVICE_LIMIT_REACHED;

  return (
    <View className="gap-3" testID={testID}>
      {!entry ? (
        <>
          <Text className="text-sm text-text-muted" testID={`${testID}-left`}>
            {downloadsLeftWords(item.downloads)}
          </Text>
          {left > 0 ? (
            <>
              <Button
                label="Download to this phone"
                variant="secondary"
                onPress={onStart}
                loading={starting}
                disabled={!online}
                testID={`${testID}-start`}
              />
              <Text className="text-xs text-text-muted">
                Uses 1 download. Saved inside Nexa Hub only, so you can open it offline.
              </Text>
            </>
          ) : (
            <Text className="text-xs text-text-muted" testID={`${testID}-none-left`}>
              You can still open it in the app whenever you’re online.
            </Text>
          )}
        </>
      ) : entry.status === 'done' ? (
        <>
          <Text className="text-sm text-text" testID={`${testID}-done`}>
            On this phone · {formatBytes(entry.totalBytes)}
          </Text>
          {item.contentKind === 'file' ? (
            <Button
              label="Open in another app"
              onPress={async () => {
                if (await Sharing.isAvailableAsync()) {
                  await Sharing.shareAsync(entry.fileUri, { dialogTitle: item.product.title });
                } else toast.show('No app on this phone can open this file.', 'error');
              }}
              testID={`${testID}-open-with`}
            />
          ) : null}
          {item.contentKind === 'file' ? (
            <Text className="text-xs text-text-muted">
              The other app gets its own copy, outside Nexa Hub’s protection.
            </Text>
          ) : null}
          <Button
            label="Delete from this phone"
            variant="ghost"
            onPress={() => setConfirmDelete(true)}
            testID={`${testID}-delete`}
          />
        </>
      ) : (
        <>
          <View className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
            <View className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </View>
          <Text className="text-sm text-text" testID={`${testID}-status`}>
            {entry.status === 'downloading'
              ? `Downloading… ${pct}%`
              : entry.status === 'paused'
                ? `Paused at ${pct}%`
                : (entry.error ?? 'The download stopped.')}
          </Text>
          <View className="flex-row gap-3">
            {entry.status === 'downloading' ? (
              <Button
                label="Pause"
                variant="secondary"
                size="sm"
                onPress={() => pauseDownload(item.id)}
                testID={`${testID}-pause`}
              />
            ) : (
              <Button
                label={entry.status === 'failed' ? 'Try again' : 'Resume'}
                variant="secondary"
                size="sm"
                disabled={!online}
                onPress={() => resumeDownload(item.id).catch(setError)}
                testID={`${testID}-resume`}
              />
            )}
            <Button
              label="Cancel"
              variant="ghost"
              size="sm"
              onPress={() => cancelDownload(item.id)}
              testID={`${testID}-cancel`}
            />
          </View>
        </>
      )}
      {error ? (
        <View className="gap-2">
          <Text className="text-sm text-error" testID={`${testID}-error`}>
            {errorMessage(error)}
          </Text>
          {deviceLimit ? (
            <Button
              label="See devices"
              size="sm"
              variant="secondary"
              onPress={() => router.push(`/library/${item.id}/devices`)}
              testID={`${testID}-devices`}
            />
          ) : null}
        </View>
      ) : null}
      <Sheet
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete from this phone?"
        testID={`${testID}-delete-sheet`}>
        <View className="gap-3 pb-2">
          <Text className="text-sm text-text-muted">
            This frees {entry ? formatBytes(entry.totalBytes) : 'space'}. It won’t give you a
            download back: downloading it again uses another one (
            {downloadsLeftWords(item.downloads)}). You can still open it in the app when you’re
            online.
          </Text>
          <Button
            label="Delete"
            onPress={() => {
              deleteDownload(item.id);
              setConfirmDelete(false);
            }}
            testID={`${testID}-delete-confirm`}
          />
          <Button label="Keep it" variant="ghost" onPress={() => setConfirmDelete(false)} />
        </View>
      </Sheet>
    </View>
  );
}
