import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { mockEarnings, mockReferrals } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

/** R8: the three flags, approve the review queue, and close the month ("Advance time"). */
export function ReferralDevTools() {
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.referrals });
    await queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
  };
  return (
    <Card flush className="px-4" testID="dev-referral-tools">
      <Text className="pt-3 text-sm font-display text-text">Referrals and ambassadors (R8)</Text>
      <FlagToggle
        flag="referrals"
        title="Flag: Referrals"
        subtitle="Refer and earn, the sign-up code field"
      />
      <FlagToggle
        flag="ambassadors"
        title="Flag: Ambassadors"
        subtitle="Campus ambassador dashboard"
      />
      <FlagToggle
        flag="affiliateLeaderboard"
        title="Flag: Referral leaderboard"
        subtitle="Monthly board and the Top referrer badge"
      />
      <View className="flex-row flex-wrap gap-2 py-3">
        <Button
          label="Approve all referral reviews"
          size="sm"
          variant="secondary"
          testID="dev-referrals-approve"
          onPress={async () => {
            await mockReferrals?.approveAllPending({
              id: 'adm_dev',
              name: 'Dev settings',
              role: 'finance',
            });
            await refresh();
            toast.show('Approved everything waiting', 'success');
          }}
        />
        <Button
          label="Advance 30 days (close the month)"
          size="sm"
          variant="secondary"
          testID="dev-referrals-month"
          onPress={async () => {
            await mockEarnings?.advanceDays(30);
            await refresh();
            toast.show('Moved 30 days ahead', 'success');
          }}
        />
      </View>
    </Card>
  );
}
