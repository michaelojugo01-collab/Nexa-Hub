import type {
  VerificationDocument,
  VerificationDocumentKind,
  VerificationDocumentStatus,
} from '@nexa/api-contract';
import { ScrollView, View } from 'react-native';

import { Badge, Button, Card, ErrorState, Screen, Skeleton, Text } from '@/components';
import type { BadgeVariant } from '@/components/Badge';
import { useSecureScreen } from '@/features/library/use-secure-screen';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { uploadVerificationDocument } from './upload-verification-document';
import { DocumentPickControls, useDocumentPick } from './use-document-pick';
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
  useSecureScreen('nexa-documents', copy.docs.secureNotice);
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
            error={verification.error}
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
  const pick = useDocumentPick(async (file, onProgress) => {
    const uploadId = await uploadVerificationDocument(
      doc.kind as VerificationDocumentKind,
      file,
      onProgress,
    );
    await attach.mutateAsync({ kind: doc.kind, uploadId, fileName: file.name });
  });
  const testID = `document-${doc.kind}`;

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
      <DocumentPickControls
        pick={pick}
        editable={editable}
        disabled={attach.isPending}
        testID={testID}
      />
    </Card>
  );
}
