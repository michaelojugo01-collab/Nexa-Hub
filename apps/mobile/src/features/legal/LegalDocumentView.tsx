import type { LegalDocumentId } from '@nexa/api-contract';
import { View } from 'react-native';

import { ErrorState, Skeleton, Text } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { DraftBanner } from './DraftBanner';
import { formatLegalDate, useLegalDocument } from './use-legal';

/**
 * A legal document exactly as the server sends it: title, version, date, the DRAFT banner,
 * headings and paragraphs. No legal text of the app's own.
 */
export function LegalDocumentView({
  id,
  version = null,
  testID = 'legal-document',
}: {
  id: LegalDocumentId;
  version?: number | null;
  testID?: string;
}) {
  const doc = useLegalDocument(id, version);

  if (!doc.data) {
    if (doc.isError) {
      const offline = isOfflineError(doc.error);
      return (
        <ErrorState
          error={doc.error}
          variant={offline ? 'offline' : undefined}
          message={offline ? undefined : errorMessage(doc.error, copy.readerError)}
          onRetry={() => void doc.refetch()}
          retrying={doc.isRefetching}
          testID={`${testID}-error`}
        />
      );
    }
    return (
      <View className="gap-3 py-4" testID={`${testID}-loading`}>
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-24 w-full" />
      </View>
    );
  }

  const d = doc.data;
  return (
    <View className="gap-4 py-4" testID={testID}>
      <View className="gap-1">
        <Text className="text-2xl font-display text-text" accessibilityRole="header">
          {d.title}
        </Text>
        <Text className="text-xs text-text-muted" testID={`${testID}-version`}>
          {copy.version(d.version, formatLegalDate(d.effectiveDate))}
        </Text>
      </View>
      {d.draft ? <DraftBanner testID={`${testID}-draft`} /> : null}
      {d.sections.map((section, i) => (
        <View key={i} className="gap-2">
          {section.heading ? (
            <Text className="text-base font-display text-text" accessibilityRole="header">
              {section.heading}
            </Text>
          ) : null}
          {section.paragraphs.map((p, j) => (
            <Text key={j} className="text-sm leading-5 text-text">
              {p}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}
