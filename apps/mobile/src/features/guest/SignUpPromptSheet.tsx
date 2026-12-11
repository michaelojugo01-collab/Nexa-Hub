import { View } from 'react-native';

import { Button, Sheet, Text } from '@/components';
import { startAuth } from '@/features/auth/start-auth';
import { useReturnTo } from '@/features/stores/return-to';

import { guestCopy } from './copy';
import { useSignUpPrompt } from './sign-up-prompt';

/** One sheet for every "you need an account for this" moment while looking around. */
export function SignUpPromptSheet() {
  const reason = useSignUpPrompt((s) => s.reason);
  const close = useSignUpPrompt((s) => s.close);
  const text = reason ? guestCopy.reasons[reason] : null;

  const go = (intent: 'signup' | 'signin') => {
    close();
    startAuth(intent);
  };

  return (
    <Sheet
      visible={!!reason}
      onClose={() => {
        // Not now: forget the place too, so a later sign-in doesn't jump back here.
        useReturnTo.getState().set(null);
        close();
      }}
      title={text?.title}
      testID="sign-up-prompt">
      <View className="gap-4 pb-2">
        <Text className="text-body text-text">{text?.body}</Text>
        <Text className="text-body-sm text-text-muted">{guestCopy.prompt.note}</Text>
        <View className="gap-2">
          <Button
            label={guestCopy.prompt.create}
            onPress={() => go('signup')}
            testID="sign-up-prompt-create"
          />
          <Button
            label={guestCopy.prompt.signIn}
            variant="secondary"
            onPress={() => go('signin')}
            testID="sign-up-prompt-sign-in"
          />
        </View>
      </View>
    </Sheet>
  );
}
