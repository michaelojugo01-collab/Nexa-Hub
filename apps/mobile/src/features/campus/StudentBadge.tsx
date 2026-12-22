import type { StudentBadge as StudentBadgeData } from '@nexa/api-contract';
import { View } from 'react-native';

import { Badge } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';

/**
 * "UNILAG student": sent by the server only while the seller's student check is valid. `info`
 * adds the explainer (what the check means).
 */
export function StudentBadge({
  badge,
  info = false,
  testID = 'student-badge',
}: {
  badge: StudentBadgeData;
  info?: boolean;
  testID?: string;
}) {
  return (
    <View className="flex-row items-center">
      <Badge
        label={badge.label}
        icon="school-outline"
        accessibilityLabel={`Verified ${badge.label}`}
        testID={testID}
      />
      {info ? (
        <InfoButton explainer="student_badge" className="-my-3" testID={`${testID}-info`} />
      ) : null}
    </View>
  );
}
