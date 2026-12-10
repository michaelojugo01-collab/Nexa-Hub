import { isApiError, type OtpChallenge } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { secureStorage } from '@/lib/auth/secure-storage';
import { formatSeconds, useCountdown } from '@/lib/use-countdown';

import { InlineNotice } from './InlineNotice';
import { OTP_LENGTH, OtpInput } from './OtpInput';
import { useSmsCode } from './use-sms-code';

export type StepUpCopy = {
  title: string;
  body: (sentTo: string) => string;
  checking: string;
  resend: string;
  resendIn: (time: string) => string;
  /** Shown while the protected action runs after the code is accepted. */
  working: string;
  offline: string;
};

/**
 * OTP step-up for security actions (F7 payout account, F13 account deletion), built from the
 * F1 sign-in pieces (OtpInput, the resend countdown, Android SMS auto-read). The code goes to
 * the signed-in user's own phone; the server picks it and returns a single-use token.
 */
export function StepUpOtp({
  challenge,
  onResent,
  onVerified,
  working,
  actionError,
  copy,
  testID,
  workingTestID = `${testID}-working`,
}: {
  challenge: OtpChallenge;
  onResent: (c: OtpChallenge) => void;
  onVerified: (stepUpToken: string) => void;
  working: boolean;
  actionError: unknown;
  copy: StepUpCopy;
  testID: string;
  workingTestID?: string;
}) {
  const [code, setCode] = useState('');
  const secondsLeft = useCountdown(challenge.resendAvailableAt);
  const verify = useMutation({
    mutationFn: async (value: string) =>
      api.verifyStepUpOtp({
        challengeId: challenge.challengeId,
        code: value,
        deviceId: await secureStorage.getDeviceId(),
      }),
    onSuccess: (grant) => onVerified(grant.stepUpToken),
    onError: () => setCode(''),
  });
  const resend = useMutation({
    mutationFn: () => api.requestStepUpOtp(challenge.channel === 'whatsapp' ? 'whatsapp' : 'sms'),
    onSuccess: onResent,
  });

  const submit = (value: string) => {
    if (value.length === OTP_LENGTH && !verify.isPending) verify.mutate(value);
  };
  useSmsCode((smsCode) => {
    setCode(smsCode);
    submit(smsCode);
  });

  const error = verify.error ?? resend.error ?? actionError;
  const stepUpAgain = isApiError(actionError) && actionError.code === 'STEP_UP_REQUIRED';
  return (
    <View className="gap-4 px-5 py-4" testID={testID}>
      <Text accessibilityRole="header" className="text-xl font-display text-text">
        {copy.title}
      </Text>
      <Text className="text-sm text-text-muted">{copy.body(challenge.sentTo)}</Text>
      <OtpInput
        value={code}
        onChange={(v) => {
          setCode(v);
          if (verify.isError) verify.reset();
          submit(v);
        }}
        disabled={verify.isPending || working}
        error={!!error && !stepUpAgain}
        testID={`${testID}-input`}
      />
      {verify.isPending ? (
        <Text className="text-sm text-text-muted">{copy.checking}</Text>
      ) : working ? (
        <Text className="text-sm text-text-muted" testID={workingTestID}>
          {copy.working}
        </Text>
      ) : null}
      {error ? (
        <InlineNotice
          tone="error"
          message={isOfflineError(error) ? copy.offline : errorMessage(error)}
          testID={`${testID}-notice`}
        />
      ) : null}
      {secondsLeft === 0 ? (
        <Button
          label={copy.resend}
          variant="secondary"
          loading={resend.isPending}
          onPress={() => resend.mutate()}
          testID={`${testID}-resend`}
        />
      ) : (
        <Text className="text-sm text-text-muted" testID={`${testID}-countdown`}>
          {copy.resendIn(formatSeconds(secondsLeft))}
        </Text>
      )}
    </View>
  );
}
