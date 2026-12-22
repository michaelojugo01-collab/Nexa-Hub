import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, StepProgress } from '@/components';
import { useFunnelStep } from '@/features/onboarding/use-funnel-step';
import { toast } from '@/stores/toast-store';

import { launchCopy } from './copy';

type LaunchHeaderProps = {
  /** 1–3: store, first product, share. */
  step: 1 | 2 | 3;
  /** A sub-step name, e.g. "Details" in the product editor. */
  detail?: string;
  /** Runs before leaving (e.g. save the draft). */
  beforeLeave?: () => Promise<void> | void;
  testID?: string;
};

/** One progress header across the fast path, with "Finish later" (back to Home, saved). */
export function LaunchHeader({
  step,
  detail,
  beforeLeave,
  testID = 'launch-header',
}: LaunchHeaderProps) {
  useFunnelStep(`launch_${step}`);
  const label = [launchCopy.steps[step - 1], detail].filter(Boolean).join(' · ');
  return (
    <View className="flex-row items-center gap-3 py-2" testID={testID}>
      <StepProgress
        step={step}
        total={3}
        label={label}
        className="flex-1"
        labelTestID={`${testID}-label`}
      />
      {step < 3 ? (
        <Button
          label={launchCopy.finishLater}
          variant="ghost"
          size="sm"
          onPress={async () => {
            await beforeLeave?.();
            toast.show(launchCopy.finishLaterSaved, 'info');
            router.dismissTo('/');
          }}
          testID={`${testID}-later`}
        />
      ) : null}
    </View>
  );
}
