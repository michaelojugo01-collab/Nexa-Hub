import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Button, Sheet, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';

/** Asks once before something that moves money or can't be undone (R9). */
export function ConfirmSheet({
  visible,
  onClose,
  title,
  body,
  yes,
  no,
  onYes,
  disabled,
  pending,
  error,
  children,
  testID,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  body: string;
  yes: string;
  no: string;
  onYes: () => void;
  disabled?: boolean;
  pending: boolean;
  error: string | null;
  children?: ReactNode;
  testID: string;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} testID={testID}>
      <View className="gap-4 pb-2">
        <Text className="text-body text-text">{body}</Text>
        {children}
        {error ? <InlineNotice tone="error" message={error} testID={`${testID}-error`} /> : null}
        <Button
          label={yes}
          onPress={onYes}
          loading={pending}
          disabled={disabled}
          fullWidth
          testID={`${testID}-yes`}
        />
        <Button
          label={no}
          variant="secondary"
          onPress={onClose}
          fullWidth
          testID={`${testID}-no`}
        />
      </View>
    </Sheet>
  );
}
