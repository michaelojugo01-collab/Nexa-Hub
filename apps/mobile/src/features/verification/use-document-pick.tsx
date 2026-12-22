import { useState } from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { PermissionPrimer } from '@/features/guidance/PermissionPrimer';
import { cameraStanding, type PermissionStanding } from '@/features/guidance/permissions';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import {
  chooseDocumentFile,
  takeDocumentPhoto,
  type PickDocumentResult,
  type PickedDocument,
} from './pick-document';

/**
 * Pick a document (camera or file) and send it, with progress, errors and our camera card before
 * the OS prompt. Used by the KYC documents (F13) and the student ID (R7).
 */
export function useDocumentPick(
  upload: (doc: PickedDocument, onProgress: (fraction: number) => void) => Promise<unknown>,
) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [primer, setPrimer] = useState<Exclude<PermissionStanding, 'granted'> | null>(null);

  const run = async (pick: () => Promise<PickDocumentResult>) => {
    setError(null);
    const picked = await pick();
    if (picked.status === 'cancelled') return;
    if (picked.status === 'denied') return setError(copy.docs.cameraDenied);
    if (picked.status === 'unsupported') return setError(copy.docs.unsupported);
    setProgress(0);
    try {
      await upload(picked.document, setProgress);
    } catch (e) {
      setError(isOfflineError(e) ? copy.common.offline : errorMessage(e, copy.docs.uploadFailed));
    } finally {
      setProgress(null);
    }
  };

  // Camera: our card first; the OS prompt only after Continue (F9 pattern).
  const takePhoto = async () => {
    setError(null);
    const standing = await cameraStanding();
    if (standing === 'granted') return run(takeDocumentPhoto);
    setPrimer(standing);
  };

  return { progress, error, primer, setPrimer, run, takePhoto, busy: progress !== null };
}

/** The progress bar, the error and the two buttons (hidden when `editable` is false). */
export function DocumentPickControls({
  pick,
  editable = true,
  disabled = false,
  testID,
}: {
  pick: ReturnType<typeof useDocumentPick>;
  editable?: boolean;
  disabled?: boolean;
  testID: string;
}) {
  const { progress, error, busy } = pick;
  return (
    <>
      {progress !== null ? (
        <View className="gap-1" testID={`${testID}-uploading`}>
          <Text className="text-xs text-text-muted">{copy.docs.uploading}</Text>
          <View className="h-1 w-full overflow-hidden rounded-full bg-surface-muted">
            <View className="h-1 bg-primary" style={{ width: `${Math.round(progress * 100)}%` }} />
          </View>
        </View>
      ) : null}
      {error ? <InlineNotice tone="error" message={error} testID={`${testID}-error`} /> : null}
      {editable ? (
        <View className="flex-row flex-wrap gap-2">
          <Button
            label={copy.docs.takePhoto}
            size="sm"
            variant="secondary"
            disabled={busy || disabled}
            onPress={() => void pick.takePhoto()}
            testID={`${testID}-camera`}
          />
          <Button
            label={copy.docs.chooseFile}
            size="sm"
            variant="secondary"
            disabled={busy || disabled}
            onPress={() => void pick.run(chooseDocumentFile)}
            testID={`${testID}-file-pick`}
          />
        </View>
      ) : null}
      <PermissionPrimer
        standing={pick.primer}
        words={copy.docs.cameraPrimer}
        onContinue={() => void pick.run(takeDocumentPhoto)}
        onInstead={() => void pick.run(chooseDocumentFile)}
        onClose={() => pick.setPrimer(null)}
        testID={`${testID}-camera-primer`}
      />
    </>
  );
}
