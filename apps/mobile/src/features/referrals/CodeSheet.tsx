import type { ReferralProgramme } from '@nexa/api-contract';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Input, Sheet, Text } from '@/components';
import { longDate } from '@/features/earnings/earnings-ui';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { useSetReferralCode } from './use-referrals';

/**
 * Pick a custom code. The rules sentence, whether it can change now and every refusal
 * (taken, reserved, too soon, wrong shape) are the server's; the app only sends the text.
 */
export function CodeSheet({
  visible,
  onClose,
  programme,
}: {
  visible: boolean;
  onClose: () => void;
  programme: ReferralProgramme;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const save = useSetReferralCode();
  const { canChange, nextChangeAt, rules } = programme.customCode;

  const submit = () => {
    setError(undefined);
    save.mutate(value.trim(), {
      onSuccess: () => {
        toast.show(copy.code.saved, 'success');
        setValue('');
        onClose();
      },
      onError: (e) => setError(errorMessage(e)),
    });
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={copy.code.title} testID="code-sheet">
      <View className="gap-4">
        <Text className="text-body-sm text-text-muted" testID="code-sheet-rules">
          {rules}
        </Text>
        {canChange ? (
          <>
            <Input
              label={copy.code.label}
              value={value}
              onChangeText={(t) => {
                setValue(t);
                setError(undefined);
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              error={error}
              helper={copy.code.oldWorks}
              testID="code-sheet-input"
            />
            <Button
              label={copy.code.save}
              onPress={submit}
              loading={save.isPending}
              disabled={!value.trim()}
              fullWidth
              testID="code-sheet-save"
            />
          </>
        ) : nextChangeAt ? (
          <Text className="text-body-sm text-text" testID="code-sheet-wait">
            {copy.code.nextChange(longDate(nextChangeAt))}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}
