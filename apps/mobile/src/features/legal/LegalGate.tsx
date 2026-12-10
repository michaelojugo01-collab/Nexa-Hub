import { isApiError, type LegalDocumentId } from '@nexa/api-contract';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Badge, Button, Card, Text } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { logout } from '@/lib/auth/session';
import { InlineNotice } from '@/features/auth/InlineNotice';

import { copy } from './copy';
import { DraftBanner } from './DraftBanner';
import { LegalDocumentView } from './LegalDocumentView';
import {
  formatLegalDate,
  useAcceptLegal,
  useLegalGateEnabled,
  useRequiredLegal,
} from './use-legal';

/**
 * F13 re-acceptance gate: when the server says documents need accepting (a new version, or
 * the seller documents), the app is covered until the user accepts or signs out. If the check
 * can't be made (offline), the app is not blocked: the server also refuses the actions that
 * need a document (ACCEPTANCE_REQUIRED).
 */
export function LegalGate() {
  const enabled = useLegalGateEnabled();
  const required = useRequiredLegal(enabled);
  const items = required.data?.data ?? [];
  if (!enabled || items.length === 0) return null;
  return <GateCover />;
}

function GateCover() {
  const required = useRequiredLegal(true);
  const accept = useAcceptLegal();
  const [reading, setReading] = useState<{ id: LegalDocumentId; version: number } | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const items = required.data?.data ?? [];

  if (reading) {
    return (
      <SafeAreaView className="absolute inset-0 bg-bg" testID="legal-gate" accessibilityViewIsModal>
        <View className="flex-row px-5 pt-2">
          <Button
            label={copy.gate.back}
            variant="ghost"
            onPress={() => setReading(null)}
            testID="legal-gate-back"
          />
        </View>
        <ScrollView contentContainerClassName="px-4 pb-8">
          <LegalDocumentView id={reading.id} version={reading.version} testID="legal-gate-doc" />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="absolute inset-0 bg-bg" testID="legal-gate" accessibilityViewIsModal>
      <ScrollView contentContainerClassName="gap-4 px-4 pb-8 pt-6">
        <Text className="text-2xl font-display text-text" accessibilityRole="header">
          {copy.gate.title}
        </Text>
        <Text className="text-sm text-text-muted">{copy.gate.body}</Text>
        {items.some((r) => r.document.draft) ? <DraftBanner testID="legal-gate-draft" /> : null}
        {items.map((r) => (
          <Card key={r.document.id} className="gap-2" testID={`legal-gate-item-${r.document.id}`}>
            <View className="flex-row items-center justify-between gap-2">
              <Text className="flex-1 text-base font-display text-text">{r.document.title}</Text>
              {r.reason === 'new_version' ? null : (
                <Badge label={copy.gate.newDocument} variant="warning" />
              )}
            </View>
            <Text className="text-xs text-text-muted">
              {copy.version(r.document.version, formatLegalDate(r.document.effectiveDate))}
            </Text>
            {r.changeSummary ? (
              <View className="gap-1" testID={`legal-gate-change-${r.document.id}`}>
                <Text className="text-xs font-display text-text">{copy.gate.whatChanged}</Text>
                <Text className="text-sm text-text">{r.changeSummary}</Text>
              </View>
            ) : null}
            <Button
              label={copy.read}
              variant="secondary"
              onPress={() => setReading({ id: r.document.id, version: r.document.version })}
              testID={`legal-gate-read-${r.document.id}`}
            />
          </Card>
        ))}
        {accept.isError ? (
          <InlineNotice
            tone="error"
            message={
              isOfflineError(accept.error)
                ? 'You’re offline. Check your connection and try again.'
                : errorMessage(accept.error)
            }
            testID="legal-gate-error"
          />
        ) : null}
        <Button
          label={copy.gate.accept}
          loading={accept.isPending}
          disabled={accept.isPending || signingOut}
          onPress={() =>
            accept.mutate(
              items.map((r) => ({ documentId: r.document.id, version: r.document.version })),
              {
                onError: (e) => {
                  // A newer version arrived meanwhile: show it.
                  if (isApiError(e) && e.code === 'ACCEPTANCE_REQUIRED') {
                    void queryClient.invalidateQueries({ queryKey: queryKeys.legalRequired });
                  }
                },
              },
            )
          }
          testID="legal-gate-accept"
        />
        <Button
          label={copy.gate.signOut}
          variant="ghost"
          loading={signingOut}
          disabled={accept.isPending || signingOut}
          onPress={async () => {
            setSigningOut(true);
            await logout();
          }}
          testID="legal-gate-sign-out"
        />
      </ScrollView>
    </SafeAreaView>
  );
}
