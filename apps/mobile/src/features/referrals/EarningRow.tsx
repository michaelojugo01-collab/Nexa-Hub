import type { ReferralEarning } from '@nexa/api-contract';
import { View } from 'react-native';

import { Badge, Text } from '@/components';
import { Amount } from '@/features/earnings/Amount';
import { shortDate } from '@/features/earnings/earnings-ui';

import { copy, earningChip } from './copy';

/** One commission, reversal or recovery: the server's amount, sign, status and words. */
export function EarningRow({
  item,
  showName = true,
}: {
  item: ReferralEarning;
  showName?: boolean;
}) {
  return (
    <View
      className="flex-row items-center gap-3 border-b border-border py-3"
      testID={`referral-earning-${item.id}`}>
      <View className="flex-1 gap-1">
        {showName ? <Text variant="label">{item.referredName}</Text> : null}
        <Text className="text-body-sm text-text-muted">{item.basisLabel}</Text>
        <Text className="text-caption text-text-muted">
          {item.status === 'pending' && item.availableAt
            ? copy.earnings.availableOn(shortDate(item.availableAt))
            : shortDate(item.createdAt)}
          {item.note ? ` · ${item.note}` : ''}
        </Text>
      </View>
      <View className="items-end gap-1">
        <Amount value={item.amount} testID={`referral-earning-${item.id}-amount`} />
        <Badge
          label={item.statusLabel}
          variant={earningChip[item.status]}
          testID={`referral-earning-${item.id}-chip`}
        />
      </View>
    </View>
  );
}
