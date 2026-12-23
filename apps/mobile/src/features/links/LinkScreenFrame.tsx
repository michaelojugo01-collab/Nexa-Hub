import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Screen, ScreenHeader } from '@/components';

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
      <ScreenHeader right={right} testID={`${testID}-header`} backTestID={`${testID}-back`} />
      <View className="flex-1">{children}</View>
    </Screen>
  );
}
