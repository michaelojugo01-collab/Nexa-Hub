import { View } from 'react-native';

import { Card, Text, Toggle } from '@/components';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { useReferralProgramme, useUpdateReferralSettings } from './use-referrals';

/** Profile → Privacy: leave the monthly list (flag `affiliateLeaderboard`; nothing when off). */
export function LeaderboardOptOut() {
  const on = useFeatureFlag('affiliateLeaderboard');
  const programme = useReferralProgramme(on);
  const save = useUpdateReferralSettings();
  if (!on || !programme.data) return null;
  return (
    <Card className="flex-row items-center gap-3">
      <View className="flex-1 gap-1">
        <Text className="text-base font-display text-text">{copy.board.optOut}</Text>
        <Text className="text-sm text-text-muted">{copy.board.optOutBody}</Text>
      </View>
      <Toggle
        value={save.isPending ? save.variables : programme.data.leaderboardOptOut}
        onValueChange={(v) =>
          save.mutate(v, { onError: (e) => toast.show(errorMessage(e), 'error') })
        }
        accessibilityLabel={copy.board.optOut}
        testID="privacy-leaderboard-opt-out"
      />
    </Card>
  );
}
