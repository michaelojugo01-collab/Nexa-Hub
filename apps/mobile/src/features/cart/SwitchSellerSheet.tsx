import { View } from 'react-native';

import { Button, Sheet, Text } from '@/components';

import { cartCopy as words } from './copy';

/**
 * One store per cart (R5): the server said the cart holds another seller's items. Its words
 * explain; the buyer keeps the cart or starts a new one (`replace: true`).
 */
export function SwitchSellerSheet({
  visible,
  message,
  busy,
  onKeep,
  onReplace,
  testID = 'switch-seller',
}: {
  visible: boolean;
  message: string;
  busy: boolean;
  onKeep: () => void;
  onReplace: () => void;
  testID?: string;
}) {
  return (
    <Sheet visible={visible} onClose={onKeep} title={words.switchTitle} testID={testID}>
      <View className="gap-4">
        <Text className="text-body text-text" testID={`${testID}-message`}>
          {message}
        </Text>
        <Text className="text-body-sm text-text-muted">{words.switchNote}</Text>
        <Button
          label={words.switchYes}
          fullWidth
          loading={busy}
          onPress={onReplace}
          testID={`${testID}-replace`}
        />
        <Button
          label={words.switchKeep}
          variant="secondary"
          fullWidth
          onPress={onKeep}
          testID={`${testID}-keep`}
        />
      </View>
    </Sheet>
  );
}
