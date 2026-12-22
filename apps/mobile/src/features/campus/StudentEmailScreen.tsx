import type { StudentEmailChallenge } from '@nexa/api-contract';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Input, Screen, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { OTP_LENGTH, OtpInput } from '@/features/auth/OtpInput';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { emailSchema } from '@/lib/schemas';
import { formatSeconds, useCountdown } from '@/lib/use-countdown';
import { toast } from '@/stores/toast-store';

import { AdultQuestion } from './AdultQuestion';
import { CampusUnavailable } from './CampusUnavailable';
import { campusCopy } from './copy';
import { useStartStudentEmail, useVerifyStudentEmail } from './use-student-verification';

const copy = campusCopy.email;
const words = (e: unknown) => (isOfflineError(e) ? campusCopy.offline : errorMessage(e));
const openIdInstead = () => router.replace('/account/student-verification/id');

/**
 * /account/student-verification/email — the address, then the 6-digit code. The server picks
 * the campus from the address. The email lives only in this screen's state.
 */
export function StudentEmailScreen() {
  const on = useFeatureFlag('studentMarketplace');
  const [email, setEmail] = useState('');
  const [adult, setAdult] = useState<boolean | null>(null);
  const [challenge, setChallenge] = useState<StudentEmailChallenge | null>(null);
  const [tried, setTried] = useState(false);
  const start = useStartStudentEmail();

  if (!on) {
    return (
      <>
        <Stack.Screen options={{ title: copy.title }} />
        <CampusUnavailable bar={false} />
      </>
    );
  }

  const parsed = emailSchema.safeParse(email.trim());
  const send = () => {
    setTried(true);
    if (!parsed.success || adult === null) return;
    start.mutate({ email: parsed.data, adult }, { onSuccess: setChallenge });
  };

  if (challenge) {
    return (
      <CodeStep
        challenge={challenge}
        resend={{ run: send, pending: start.isPending, error: start.error }}
        onChange={() => {
          start.reset();
          setChallenge(null);
        }}
      />
    );
  }

  const unknownDomain = errorCode(start.error) === 'EMAIL_DOMAIN_NOT_RECOGNISED';
  return (
    <Screen
      scroll
      edges={['bottom']}
      footer={
        <Button
          label={copy.send}
          onPress={send}
          loading={start.isPending}
          testID="student-email-send"
        />
      }
      testID="student-email">
      <Stack.Screen options={{ title: copy.title }} />
      <View className="gap-6 pt-4">
        <Input
          label={copy.label}
          kind="email"
          autoComplete="off"
          value={email}
          onChangeText={(t) => {
            setEmail(t);
            if (start.isError) start.reset();
          }}
          placeholder={copy.placeholder}
          maxLength={120}
          error={tried && !parsed.success ? copy.invalid : undefined}
          testID="student-email-input"
        />
        <AdultQuestion
          value={adult}
          onChange={setAdult}
          error={tried && adult === null ? campusCopy.adult.missing : undefined}
        />
        {start.isError ? (
          <InlineNotice tone="error" message={words(start.error)} testID="student-email-notice">
            {unknownDomain ? (
              <Button
                label={copy.useId}
                size="sm"
                variant="secondary"
                onPress={openIdInstead}
                testID="student-email-use-id"
              />
            ) : null}
          </InlineNotice>
        ) : null}
      </View>
    </Screen>
  );
}

function CodeStep({
  challenge,
  resend,
  onChange,
}: {
  challenge: StudentEmailChallenge;
  resend: { run: () => void; pending: boolean; error: Error | null };
  onChange: () => void;
}) {
  const [code, setCode] = useState('');
  const secondsLeft = useCountdown(challenge.resendAt);
  const verify = useVerifyStudentEmail();
  const submit = (value: string) => {
    if (value.length !== OTP_LENGTH || verify.isPending) return;
    verify.mutate(value, {
      onSuccess: () => {
        toast.show(copy.done, 'success');
        router.back();
      },
      onError: () => setCode(''),
    });
  };
  const error = verify.error ?? resend.error;
  return (
    <Screen scroll edges={['bottom']} testID="student-email-code">
      <Stack.Screen options={{ title: copy.title }} />
      <View className="gap-4 pt-4">
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {copy.codeTitle}
        </Text>
        <Text className="text-body-sm text-text-muted">
          {copy.codeBody(challenge.maskedEmail, challenge.campus.shortName)}
        </Text>
        <OtpInput
          value={code}
          onChange={(v) => {
            setCode(v);
            if (verify.isError) verify.reset();
            submit(v);
          }}
          disabled={verify.isPending}
          error={verify.isError}
          testID="student-code-input"
        />
        {verify.isPending ? (
          <Text className="text-body-sm text-text-muted">{copy.checking}</Text>
        ) : null}
        {error ? (
          <InlineNotice tone="error" message={words(error)} testID="student-code-notice" />
        ) : null}
        {secondsLeft === 0 ? (
          <Button
            label={copy.resend}
            variant="secondary"
            loading={resend.pending}
            onPress={() => {
              verify.reset();
              resend.run();
            }}
            testID="student-code-resend"
          />
        ) : (
          <Text className="text-body-sm text-text-muted" testID="student-code-countdown">
            {copy.resendIn(formatSeconds(secondsLeft))}
          </Text>
        )}
        <Button
          label={copy.change}
          variant="ghost"
          onPress={onChange}
          testID="student-code-change-email"
        />
      </View>
    </Screen>
  );
}
