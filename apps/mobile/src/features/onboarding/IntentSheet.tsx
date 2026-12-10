import { View } from 'react-native';

import { Sheet } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { InlineNotice } from '../auth/InlineNotice';
import { onboardingCopy } from './copy';
import { IntentChoices } from './IntentChoices';
import { useOnboarding, useUpdateOnboarding } from './use-onboarding';

/** Profile → "What brings you to Nexa": change the onboarding answer later. */
export function IntentSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const onboarding = useOnboarding();
  const save = useUpdateOnboarding();
  return (
    <Sheet
      visible={visible}
      onClose={() => {
        save.reset();
        onClose();
      }}
      title={onboardingCopy.profileRow}
      testID="intent-sheet">
      <IntentChoices
        selected={onboarding.data?.intent ?? null}
        disabled={save.isPending}
        onChoose={(intent) => save.mutate({ intent }, { onSuccess: onClose })}
        testID="intent-sheet-option"
      />
      {save.isError ? (
        <View className="pt-3">
          <InlineNotice
            tone="error"
            message={
              isOfflineError(save.error)
                ? onboardingCopy.intent.offline
                : errorMessage(save.error)
            }
          />
        </View>
      ) : null}
    </Sheet>
  );
}
