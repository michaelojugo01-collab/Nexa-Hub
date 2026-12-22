import type { OnboardingIntent } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, Input } from '@/components';
import { useFunnelStep } from '@/features/onboarding/use-funnel-step';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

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

  const choose = (intent: OnboardingIntent) => {
    setChosen(intent);
    const referralCode = (referralsFlag ? code : (pendingCode ?? '')).trim();
    save.mutate(
      {
        intent,
        ...(studentFlag ? { student } : {}),
        ...(referralCode ? { referralCode } : {}),
      },
      {
        onSuccess: () => {
          usePendingReferral.getState().setCode(null);
          router.push(studentFlag && student ? '/student-campus' : '/username');
        },
      },
    );
  };

  const codeError =
    save.isError && errorCode(save.error) === 'REFERRAL_CODE_INVALID'
      ? errorMessage(save.error)
      : undefined;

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
        {save.isError && !codeError ? (
          <InlineNotice
            tone="error"
            message={isOfflineError(save.error) ? copy.offline : errorMessage(save.error)}
          />
        ) : null}
        {referralsFlag ? (
          showCode ? (
            <Input
              label={copy.referralLabel}
              value={code}
              onChangeText={(t) => setCode(t.replace(/\s/g, '').toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={20}
              helper={copy.referralHelper}
              error={codeError}
              testID="intent-referral"
            />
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
