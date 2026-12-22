import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorState, Screen, Skeleton } from '@/components';
import { LegalDocumentView } from '@/features/legal/LegalDocumentView';
import { TickBox } from '@/features/legal/TickBox';
import { useAcceptLegal } from '@/features/legal/use-legal';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { refreshReferrals, useReferralProgramme } from './use-referrals';

/**
 * /account/refer/terms — the "Referral programme terms" (F13 legal system: the server's text,
 * version and DRAFT banner), accepted once before the first share. Never pre-ticked.
 */
export function ReferralTermsScreen() {
  const programme = useReferralProgramme();
  const accept = useAcceptLegal();
  const [ticked, setTicked] = useState(false);
  const doc = programme.data?.terms.document;

  const submit = () => {
    if (!doc) return;
    accept.mutate([{ documentId: 'referral_terms', version: doc.version }], {
      onSuccess: async () => {
        await refreshReferrals();
        toast.show(copy.refer.terms.accepted, 'success');
        if (router.canGoBack()) router.back();
        else router.replace('/');
      },
      onError: (e) => toast.show(errorMessage(e), 'error'),
    });
  };

  return (
    <Screen
      scroll
      testID="referral-terms"
      footer={
        doc && !programme.data?.terms.accepted ? (
          <View className="gap-3">
            <TickBox
              checked={ticked}
              onChange={setTicked}
              label={copy.refer.terms.tick}
              testID="referral-terms-tick"
            />
            <Button
              label={copy.refer.terms.accept}
              onPress={submit}
              disabled={!ticked}
              loading={accept.isPending}
              fullWidth
              testID="referral-terms-accept"
            />
          </View>
        ) : undefined
      }>
      <Stack.Screen options={{ title: copy.refer.terms.title }} />
      {doc ? (
        <LegalDocumentView id="referral_terms" version={doc.version} testID="referral-terms-doc" />
      ) : programme.isError ? (
        <ErrorState
          variant={isOfflineError(programme.error) ? 'offline' : 'error'}
          message={isOfflineError(programme.error) ? undefined : errorMessage(programme.error)}
          onRetry={() => void programme.refetch()}
          testID="referral-terms-error"
        />
      ) : (
        <View className="gap-3 py-4" testID="referral-terms-loading">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-24 w-full" />
        </View>
      )}
    </Screen>
  );
}
