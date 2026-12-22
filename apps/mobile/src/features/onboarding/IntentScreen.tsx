import type { OnboardingIntent } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip } from '@/components';
import { useFunnelStep } from '@/features/onboarding/use-funnel-step';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

import { ReferralCodeField } from '../referrals/ReferralCodeField';
import { AuthHeader } from '../auth/AuthHeader';
import { AuthScreen } from '../auth/AuthScreen';
import { InlineNotice } from '../auth/InlineNotice';
import { onboardingCopy } from './copy';
import { IntentChoices } from './IntentChoices';
import { OnboardingProgress } from './OnboardingProgress';
import { usePendingReferral } from './referral-store';
import { stepsFor } from './steps';
import { useUpdateOnboarding } from './use-onboarding';

const copy = onboardingCopy.intent;

/** The server refused the code, not the answer: never let that hold up signing up. */
const CODE_REFUSALS = new Set([
  'REFERRAL_CODE_INVALID',
  'CODE_NOT_FOUND',
  'SELF_REFERRAL_BLOCKED',
  'REFERRAL_WINDOW_CLOSED',
]);
const refusedCode = (error: unknown) => CODE_REFUSALS.has(errorCode(error) ?? '');

/**
 * First onboarding question, right after the account is verified: buy, sell or both (one
 * tap). Optional extras: "I'm a student" (studentMarketplace flag; picks a campus next) and a referral code
 * (referrals flag; a code from a ?ref= link is sent even while the flag is off, D3).
 */
export function IntentScreen() {
  useFunnelStep('intent');
  const studentFlag = useFeatureFlag('studentMarketplace');
  const referralsFlag = useFeatureFlag('referrals');
  const pendingCode = usePendingReferral((s) => s.code);
  const [student, setStudent] = useState(false);
  const [code, setCode] = useState(pendingCode ?? '');
  const [showCode, setShowCode] = useState(pendingCode !== null);
  const [chosen, setChosen] = useState<OnboardingIntent | null>(null);
  const save = useUpdateOnboarding();

  const choose = (intent: OnboardingIntent, withCode = true) => {
    setChosen(intent);
    const referralCode = withCode ? (referralsFlag ? code : (pendingCode ?? '')).trim() : '';
    save.mutate(
      {
        intent,
        ...(studentFlag ? { student } : {}),
        ...(referralCode
          ? {
              referralCode,
              referralSource:
                referralCode === pendingCode ? ('link' as const) : ('code_field' as const),
            }
          : {}),
      },
      {
        onSuccess: () => {
          usePendingReferral.getState().setCode(null);
          router.push(studentFlag && student ? '/student-campus' : '/username');
        },
        onError: (error) => {
          // A link's code nobody can see here (flag off) is dropped quietly.
          if (referralCode && !referralsFlag && refusedCode(error)) {
            usePendingReferral.getState().setCode(null);
            choose(intent, false);
          }
        },
      },
    );
  };

  const codeError =
    referralsFlag && save.isError && refusedCode(save.error) ? errorMessage(save.error) : undefined;

  return (
    <AuthScreen testID="intent-screen">
      <OnboardingProgress step={1} total={stepsFor(chosen)} />
      <AuthHeader title={copy.title} subtitle={copy.subtitle} back={false} />
      <View className="gap-4">
        {studentFlag ? (
          <View className="flex-row">
            <Chip
              label={copy.student}
              selected={student}
              onPress={() => setStudent((s) => !s)}
              accessibilityRole="checkbox"
              testID="intent-student"
            />
          </View>
        ) : null}
        <Card flush className="px-5">
          <IntentChoices disabled={save.isPending} onChoose={choose} testID="intent-option" />
        </Card>
        {save.isError && !refusedCode(save.error) ? (
          <InlineNotice
            tone="error"
            message={isOfflineError(save.error) ? copy.offline : errorMessage(save.error)}
          />
        ) : null}
        {referralsFlag ? (
          showCode ? (
            <View className="gap-3">
              <ReferralCodeField
                label={copy.referralLabel}
                value={code}
                onChange={(next) => {
                  setCode(next);
                  if (codeError) save.reset();
                }}
                helper={copy.referralHelper}
                error={codeError}
                testID="intent-referral"
              />
              {codeError && chosen ? (
                <Button
                  label={copy.referralSkip}
                  variant="secondary"
                  onPress={() => choose(chosen, false)}
                  testID="intent-referral-skip"
                />
              ) : null}
            </View>
          ) : (
            <View className="items-start">
              <Button
                label={copy.referralLink}
                variant="ghost"
                size="sm"
                onPress={() => setShowCode(true)}
                testID="intent-referral-link"
              />
            </View>
          )
        ) : null}
      </View>
    </AuthScreen>
  );
}
