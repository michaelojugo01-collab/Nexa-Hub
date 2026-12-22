import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { IconButton, Screen } from '@/components';

/** Back bar for screens opened from links (may be the first screen: back goes Home). */
export function LinkScreenFrame({
  children,
  right,
  testID,
}: {
  children: ReactNode;
  /** Optional action at the top right (R5: the cart on physical products). */
  right?: ReactNode;
  testID: string;
}) {
  return (
    <Screen padded={false} testID={testID}>
      <View className="flex-row items-center justify-between px-2">
        <IconButton
          icon="arrow-back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityLabel="Back"
          testID={`${testID}-back`}
        />
        {right ? <View className="pr-3">{right}</View> : null}
      </View>
      <View className="flex-1">{children}</View>
    </Screen>
  );
}
