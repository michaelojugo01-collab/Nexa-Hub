import type { ReactNode } from 'react';
import { View } from 'react-native';

import { EmptyState, Screen } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useFeatureFlag } from '@/lib/flags';

/**
 * R3 screens only exist while `memberships` is on (a deep link with it off lands here).
 * Broadcast screens also need `broadcast` (it can be off while memberships is on).
 */
export function MembershipsGate({
  children,
  testID,
  broadcast = false,
}: {
  children: ReactNode;
  testID: string;
  broadcast?: boolean;
}) {
  const memberships = useFeatureFlag('memberships');
  const broadcastOn = useFeatureFlag('broadcast');
  if (memberships && (!broadcast || broadcastOn)) return <>{children}</>;
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID={testID}>
      <ItemHeader title="Memberships" testID={`${testID}-header`} />
      <View className="px-5 py-4">
        <EmptyState
          icon="people-outline"
          title="Memberships aren’t available yet"
          description="We’ll let you know when they are."
          testID={`${testID}-empty`}
        />
      </View>
    </Screen>
  );
}
