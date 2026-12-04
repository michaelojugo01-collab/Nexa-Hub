import { isApiError, type DeletionBlocker, type OtpChallenge } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { router, Stack, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, ErrorState, Input, Skeleton, Text } from '@/components';
import { StepUpOtp } from '@/features/auth/StepUpOtp';
import { copy } from '@/features/privacy/copy';
import { useDeletionInfo } from '@/features/privacy/use-privacy';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { signOutLocally } from '@/lib/auth/sign-out';
import { useLockStore } from '@/stores/lock-store';

import { AuthScreen } from '../auth/AuthScreen';
import { InlineNotice } from '../auth/InlineNotice';

type Step = 'info' | 'type' | 'otp';

/** Only app routes the server names (starting with /) are followed. */
const isAppRoute = (target: string) => /^\/[a-z0-9/_-]*$/i.test(target);

/**
 * /account/delete (F13): the server's facts (what's deleted and kept, the waiting period) and
 * blockers, then type DELETE, then an OTP step-up. Deactivates now; deleted after the waiting
 * period unless the user cancels from the Home banner.
 */
export function DeleteAccountScreen() {
  const info = useDeletionInfo();
  const [step, setStep] = useState<Step>('info');
  const [confirmation, setConfirmation] = useState('');
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);

  const askCode = useMutation({
    mutationFn: () => api.requestStepUpOtp('sms'),
    onSuccess: (c) => {
      setChallenge(c);
      setStep('otp');
    },
  });

  const remove = useMutation({
    mutationFn: (stepUpToken: string) => api.deleteMe(stepUpToken),
    onSuccess: async () => {
      useLockStore.getState().reset();
      await signOutLocally('deleted');
    },
    onError: (e) => {
      // Something new needs finishing: show the server's list again.
      if (isApiError(e) && e.code === 'DELETION_BLOCKED') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.deletion });
        setStep('info');
      }
    },
  });

  if (step === 'otp' && challenge) {
    return (
      <AuthScreen testID="delete-step-otp">
        <Stack.Screen options={{ title: copy.delete.title }} />
        <StepUpOtp
          key={challenge.challengeId}
          challenge={challenge}
          onResent={setChallenge}
          working={remove.isPending}
          actionError={remove.isError ? remove.error : null}
          onVerified={(token) => remove.mutate(token)}
          copy={{
            title: copy.delete.otpTitle,
            body: copy.delete.otpBody,
            checking: copy.delete.otpChecking,
            resend: copy.delete.otpResend,
            resendIn: copy.delete.otpResendIn,
            working: copy.delete.deleting,
            offline: copy.delete.offline,
          }}
          testID="delete-otp"
        />
      </AuthScreen>
    );
  }

  if (step === 'type') {
    return (
      <AuthScreen
        testID="delete-step-2"
        footer={
          <>
            <Button
              label={copy.delete.confirm}
              onPress={() => askCode.mutate()}
              loading={askCode.isPending}
              disabled={confirmation.trim() !== 'DELETE'}
              testID="delete-confirm"
              accessibilityHint={copy.delete.confirmHint}
            />
            <Button label={copy.delete.back} variant="ghost" onPress={() => setStep('info')} />
          </>
        }>
        <Stack.Screen options={{ title: copy.delete.title }} />
        <View className="gap-4 pt-4">
          <Text accessibilityRole="header" className="text-xl font-display text-text">
            {copy.delete.typeTitle}
          </Text>
          <Input
            label={copy.delete.typeLabel}
            placeholder="DELETE"
            autoCapitalize="characters"
            autoCorrect={false}
            value={confirmation}
            onChangeText={setConfirmation}
            testID="delete-input"
          />
          {askCode.isError ? (
            <InlineNotice
              tone="error"
              testID="delete-error"
              message={
                isOfflineError(askCode.error) ? copy.delete.offline : errorMessage(askCode.error)
              }
            />
          ) : null}
        </View>
      </AuthScreen>
    );
  }

  const d = info.data;
  const blockers = d?.blockers ?? [];
  return (
    <AuthScreen
      testID="delete-step-1"
      footer={
        d && !blockers.length ? (
          <Button
            label={copy.delete.continue}
            variant="secondary"
            onPress={() => setStep('type')}
            testID="delete-continue"
          />
        ) : undefined
      }>
      <Stack.Screen options={{ title: copy.delete.title }} />
      {!d ? (
        info.isError ? (
          <ErrorState
            variant={isOfflineError(info.error) ? 'offline' : 'error'}
            message={isOfflineError(info.error) ? undefined : copy.delete.error}
            onRetry={() => void info.refetch()}
            retrying={info.isRefetching}
            testID="delete-info-error"
          />
        ) : (
          <View className="gap-3 pt-4" testID="delete-loading">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </View>
        )
      ) : (
        <View className="gap-4 pt-4">
          <Text accessibilityRole="header" className="text-xl font-display text-text">
            {copy.delete.beforeYouGo}
          </Text>
          <Text className="text-sm text-text-muted" testID="delete-waiting">
            {copy.delete.waiting(d.waitingPeriodDays)}
          </Text>
          {blockers.length ? <Blockers blockers={blockers} /> : null}
          {remove.isError &&
          isApiError(remove.error) &&
          remove.error.code === 'DELETION_BLOCKED' ? (
            <InlineNotice tone="error" message={remove.error.message} testID="delete-blocked-now" />
          ) : null}
          <FactList title={copy.delete.deleted} items={d.deleted} testID="delete-deleted" />
          <FactList title={copy.delete.kept} items={d.kept} testID="delete-kept" />
          <Text className="text-xs text-text-subtle">{copy.delete.exportTip}</Text>
        </View>
      )}
    </AuthScreen>
  );
}

function Blockers({ blockers }: { blockers: DeletionBlocker[] }) {
  return (
    <Card className="gap-3 border-warning bg-warning-bg" testID="delete-blockers">
      <Text className="text-base font-display text-text">{copy.delete.blocked}</Text>
      <Text className="text-sm text-text">{copy.delete.blockedBody}</Text>
      {blockers.map((b) => (
        <View key={b.reason} className="gap-1" testID={`delete-blocker-${b.reason}`}>
          <Text className="text-sm text-text">• {b.message}</Text>
          {isAppRoute(b.target) ? (
            <Button
              label={copy.delete.fix}
              size="sm"
              variant="secondary"
              className="self-start"
              onPress={() => router.push(b.target as Href)}
              testID={`delete-blocker-${b.reason}-go`}
            />
          ) : null}
        </View>
      ))}
    </Card>
  );
}

function FactList({ title, items, testID }: { title: string; items: string[]; testID: string }) {
  return (
    <View className="gap-2" testID={testID}>
      <Text className="text-sm font-display text-text">{title}</Text>
      {items.map((t) => (
        <Text key={t} className="text-sm text-text">
          • {t}
        </Text>
      ))}
    </View>
  );
}
