import type { MyAirdrop } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, SuccessMark, Text } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';
import { track } from '@/lib/analytics';

import { copy } from './copy';
import { useHideAmounts } from './hide-amounts';
import { useAirdrops, useMarkAirdropSeen } from './use-airdrops';

/**
 * "Nexa sent you ₦15,000 for…" (R12): a small moment on Earnings, the first time a new airdrop
 * is seen. Marked seen as it shows, so it never comes back; it stays until closed or the screen
 * is left. The words are the server's. With "Hide amounts" on, the figure is left out.
 */
export function AirdropCard() {
  const airdrops = useAirdrops().data?.data;
  const { mutate: markSeen } = useMarkAirdropSeen();
  const hidden = useHideAmounts((s) => s.hidden);
  const [showing, setShowing] = useState<MyAirdrop | null>(null);
  const [closed, setClosed] = useState(false);
  const fresh = airdrops?.find((a) => !a.seen);
  // Held from the first render that has it: marking it seen must not take it off the screen.
  if (fresh && !showing && !closed) setShowing(fresh);

  const id = showing?.id;
  useEffect(() => {
    if (!id) return;
    markSeen(id);
    track('airdrop_shown', { airdropId: id });
  }, [id, markSeen]);

  if (!showing || closed) return null;
  return (
    <Card className="items-center gap-3 border-border-strong" testID="airdrop-moment">
      <SuccessMark size={spacing[16]} testID="airdrop-moment-mark" />
      <Text
        accessibilityRole="header"
        className="text-center text-body-lg text-text"
        testID="airdrop-moment-message">
        {hidden ? copy.airdrop.hidden(showing.reason) : showing.message}
      </Text>
      <View className="flex-row items-center gap-2">
        <Button
          label={copy.airdrop.dismiss}
          variant="secondary"
          size="sm"
          onPress={() => setClosed(true)}
          testID="airdrop-moment-close"
        />
        <InfoButton explainer="airdrops" testID="airdrop-moment-info" />
      </View>
    </Card>
  );
}
