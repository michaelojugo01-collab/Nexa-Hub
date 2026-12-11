import type {
  VerificationDocument,
  VerificationDocumentKind,
  VerificationDocumentStatus,
} from '@nexa/api-contract';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Badge, Button, Card, ErrorState, Screen, Skeleton, Text } from '@/components';
import type { BadgeVariant } from '@/components/Badge';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { PermissionPrimer } from '@/features/guidance/PermissionPrimer';
import { cameraStanding, type PermissionStanding } from '@/features/guidance/permissions';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { chooseDocumentFile, takeDocumentPhoto, type PickDocumentResult } from './pick-document';
import { uploadVerificationDocument } from './upload-verification-document';
import { useAttachDocument, useSubmitTier2, useVerification } from './use-verification';

const docBadge: Record<VerificationDocumentStatus, BadgeVariant> = {
  missing: 'neutral',
  uploaded: 'success',
  in_review: 'warning',
  approved: 'success',
  rejected: 'error',
};

/** /seller/verification/documents — Tier 2: what to add comes from the server. */
export function DocumentsScreen() {
  const verification = useVerification();
  const submit = useSubmitTier2();
  const v = verification.data;

  const locked = v?.tier2.status === 'unavailable';
  const closed = v?.tier2.status === 'in_review' || v?.tier2.status === 'approved';

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="documents-screen">
      <ItemHeader title={copy.docs.title} testID="documents-header" />
      {!v ? (
        verification.isError ? (
          <ErrorState
            variant={isOfflineError(verification.error) ? 'offline' : 'error'}
            message={isOfflineError(verification.error) ? undefined : verification.error.message}
            onRetry={() => void verification.refetch()}
            retrying={verification.isRefetching}
            testID="documents-error"
          />
        ) : (
          <View className="gap-3 px-5 py-4" testID="documents-loading">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </View>
        )
      ) : locked ? (
        <View className="px-5 py-4">
          <InlineNotice tone="info" message={copy.docs.locked} testID="documents-locked" />
        </View>
      ) : (
        <ScrollView contentContainerClassName="gap-4 p-4 pb-10">
          <Text className="text-sm text-text-muted">{copy.docs.intro}</Text>
          {v.tier2.status === 'in_review' ? (
            <InlineNotice tone="info" message={copy.docs.inReview} testID="documents-in-review" />
          ) : null}
          {v.tier2.status === 'approved' ? (
            <InlineNotice tone="info" message={copy.docs.approved} testID="documents-approved" />
          ) : null}
          {v.tier2.note ? (
            <Card className="gap-1 border-warning bg-warning-bg" testID="documents-note">
              <Text className="text-xs font-display text-text">{copy.docs.reviewerNote}</Text>
              <Text className="text-sm text-text">{v.tier2.note}</Text>
            </Card>
          ) : null}
          {v.tier2.documents.map((d) => (
            <DocumentCard key={d.kind} doc={d} editable={!closed && d.status !== 'approved'} />
          ))}
          <Text className="text-xs text-text-muted">{copy.docs.liveness}</Text>
          {closed ? null : (
            <View className="gap-2">
              {submit.isError ? (
                <InlineNotice
                  tone="error"
                  message={
                    isOfflineError(submit.error) ? copy.common.offline : errorMessage(submit.error)
                  }
                  testID="documents-submit-error"
                />
              ) : (
                <Text className="text-xs text-text-muted">{copy.docs.submitHelp}</Text>
              )}
              <Button
                label={copy.docs.submit}
                loading={submit.isPending}
                disabled={submit.isPending}
                onPress={() => submit.mutate()}
                testID="documents-submit"
              />
            </View>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function DocumentCard({ doc, editable }: { doc: VerificationDocument; editable: boolean }) {
  const attach = useAttachDocument();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [primer, setPrimer] = useState<Exclude<PermissionStanding, 'granted'> | null>(null);
  const testID = `document-${doc.kind}`;

  const run = async (pick: () => Promise<PickDocumentResult>) => {
    setError(null);
    const picked = await pick();
    if (picked.status === 'cancelled') return;
    if (picked.status === 'denied') return setError(copy.docs.cameraDenied);
    if (picked.status === 'unsupported') return setError(copy.docs.unsupported);
    setProgress(0);
    try {
      const uploadId = await uploadVerificationDocument(
        doc.kind as VerificationDocumentKind,
        picked.document,
        setProgress,
      );
      await attach.mutateAsync({ kind: doc.kind, uploadId, fileName: picked.document.name });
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

  const busy = progress !== null;
  return (
    <Card className="gap-2" testID={testID}>
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-base font-display text-text">{doc.title}</Text>
        {doc.optional ? <Badge label={copy.docs.optional} variant="neutral" /> : null}
        <Badge
          label={copy.documentStatus[doc.status]}
          variant={docBadge[doc.status]}
          testID={`${testID}-status`}
        />
      </View>
      <Text className="text-sm text-text-muted">{doc.hint}</Text>
      {doc.fileName ? (
        <Text className="text-xs text-text" numberOfLines={1} testID={`${testID}-file`}>
          {doc.fileName}
        </Text>
      ) : null}
      {doc.rejectionReason ? (
        <Text className="text-sm text-error" testID={`${testID}-rejection`}>
          {doc.rejectionReason}
        </Text>
      ) : null}
      {busy ? (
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
            disabled={busy || attach.isPending}
            onPress={() => void takePhoto()}
            testID={`${testID}-camera`}
          />
          <Button
            label={copy.docs.chooseFile}
            size="sm"
            variant="secondary"
            disabled={busy || attach.isPending}
            onPress={() => void run(chooseDocumentFile)}
            testID={`${testID}-file-pick`}
          />
        </View>
      ) : null}
      <PermissionPrimer
        standing={primer}
        words={copy.docs.cameraPrimer}
        onContinue={() => void run(takeDocumentPhoto)}
        onInstead={() => void run(chooseDocumentFile)}
        onClose={() => setPrimer(null)}
        testID={`${testID}-camera-primer`}
      />
    </Card>
  );
}
