import { isApiError, type LegalDocumentSummary } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useFunnelStep } from '@/features/onboarding/use-funnel-step';
import { Button, Card, ListItem } from '@/components';
import { track } from '@/lib/analytics';
import { publicApi } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { secureStorage } from '@/lib/auth/secure-storage';
import { startSession } from '@/lib/auth/session';
import { useSignInStore } from '@/stores/sign-in-store';
import { AuthHeader } from '@/features/auth/AuthHeader';
import { AuthScreen } from '@/features/auth/AuthScreen';
import { InlineNotice } from '@/features/auth/InlineNotice';

import { copy } from './copy';
import { DraftBanner } from './DraftBanner';
import { TickBox } from './TickBox';
import { appVersion } from './use-legal';

/**
 * F13 sign-up step, after the code: the server asked for the Terms of service and Privacy
 * policy (with their versions). The box starts unticked; the versions sent are the ones shown.
 */
export function AcceptTermsScreen() {
  useFunnelStep('terms');
  const pending = useSignInStore((s) => s.pendingAcceptance);
  const challenge = useSignInStore((s) => s.challenge);
  if (!pending || !challenge) return <Redirect href="/phone" />;
  return <AcceptTermsForm />;
}

function AcceptTermsForm() {
  const pending = useSignInStore((s) => s.pendingAcceptance)!;
  const challenge = useSignInStore((s) => s.challenge)!;
  const setPending = useSignInStore((s) => s.setPendingAcceptance);
  const resetFlow = useSignInStore((s) => s.reset);
  const [ticked, setTicked] = useState(false);
  const documents: LegalDocumentSummary[] = pending.documents;

  const create = useMutation({
    mutationFn: async () =>
      publicApi.verifyOtp({
        challengeId: challenge.challengeId,
        code: pending.code,
        deviceId: await secureStorage.getDeviceId(),
        acceptances: documents.map((d) => ({ documentId: d.id, version: d.version })),
        appVersion: appVersion(),
      }),
    onSuccess: async (session) => {
      resetFlow();
      track('account_verified', { newAccount: true });
      await startSession(session); // route guards move to onboarding
    },
    onError: (error) => {
      // A newer version was published meanwhile: show it and ask again.
      if (isApiError(error) && error.code === 'ACCEPTANCE_REQUIRED') {
        setPending({ code: pending.code, documents: error.details?.documents ?? documents });
        setTicked(false);
      }
    },
  });

  const expired =
    isApiError(create.error) &&
    (create.error.code === 'OTP_EXPIRED' || create.error.code === 'OTP_LOCKED');

  return (
    <AuthScreen testID="accept-terms-screen">
      <AuthHeader title={copy.signup.title} subtitle={copy.signup.body} />
      <View className="gap-4">
        {documents.some((d) => d.draft) ? <DraftBanner testID="accept-terms-draft" /> : null}
        <Card flush className="px-4">
          {documents.map((d, i) => (
            <ListItem
              key={d.id}
              icon="document-text-outline"
              title={d.title}
              subtitle={`${copy.read} · version ${d.version}`}
              onPress={() =>
                router.push({
                  pathname: '/legal/[id]',
                  params: { id: d.id, version: String(d.version) },
                })
              }
              testID={`accept-terms-read-${d.id}`}
              last={i === documents.length - 1}
            />
          ))}
        </Card>
        <TickBox
          checked={ticked}
          onChange={setTicked}
          label={copy.signup.tick}
          testID="accept-terms-tick"
        />
        {create.isError ? (
          <InlineNotice
            tone={expired ? 'warning' : 'error'}
            message={
              isOfflineError(create.error)
                ? 'You’re offline. Check your connection and try again.'
                : errorMessage(create.error)
            }
            testID="accept-terms-error"
          />
        ) : null}
        {expired ? (
          <Button
            label={copy.signup.restart}
            onPress={() => {
              resetFlow();
              router.replace('/phone');
            }}
            testID="accept-terms-restart"
          />
        ) : (
          <Button
            label={copy.signup.continue}
            disabled={!ticked || create.isPending}
            loading={create.isPending}
            onPress={() => create.mutate()}
            testID="accept-terms-continue"
          />
        )}
      </View>
    </AuthScreen>
  );
}
