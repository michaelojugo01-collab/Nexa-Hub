import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Input, Text } from '@/components';
import { mockAirdrops, mockChallenges, mockEarner } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useMockControl } from '@/mocks/mock-control';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';
import { Toggle } from './Toggle';

/**
 * R12 tools (Dev settings, mock only): the flag, completed sales of any size, refund the last
 * one, a sale from a linked account, and two sales at the same moment (still one level-up).
 */
export function EarnerDevTools({ userId }: { userId: string }) {
  const [naira, setNaira] = useState('50000');
  const linkDevices = useMockControl((s) => s.linkSharedDevices);
  const setControl = useMockControl((s) => s.set);
  const state = useQuery({
    queryKey: ['dev', 'earner', userId],
    queryFn: async () => {
      await mockEarner!.tick();
      return `${mockEarner!.currentLevel(userId) ?? 'no level'}, ₦${(mockEarner!.volumeOf(userId) / 100).toLocaleString('en-NG')} counted`;
    },
    enabled: !!mockEarner,
  });
  if (!mockEarner) return null;
  const kobo = Math.round(Number(naira.replace(/\D/g, '')) * 100);

  async function run(work: () => Promise<unknown>, message: string) {
    try {
      await work();
      await queryClient.invalidateQueries();
      toast.show(message, 'success');
    } catch (error) {
      toast.show((error as Error).message, 'error');
    }
  }
  const add = (linked = false) => mockEarner!.devAddSale(userId, kobo, linked);

  return (
    <Card flush className="px-4" testID="dev-earner">
      <Text className="pt-3 text-sm font-display text-text">Earner (R12)</Text>
      <FlagToggle
        flag="earnerLevels"
        title="Flag: earnerLevels"
        subtitle="Levels, badges, level-up moment, Earner card (off by default)"
      />
      <FlagToggle
        flag="earnerLeaderboards"
        title="Flag: earnerLeaderboards"
        subtitle="Discover → Leaderboards and its privacy settings"
      />
      <FlagToggle
        flag="challenges"
        title="Flag: challenges"
        subtitle="Store → Challenges: join, progress, winners"
      />
      <FlagToggle flag="rewards" title="Flag: rewards" subtitle="Claim a hoodie and follow it" />
      <FlagToggle
        flag="airdrops"
        title="Flag: airdrops"
        subtitle="Money from Nexa in Earnings, with its moment"
      />
      <Toggle
        title="Shared phone counts as linked"
        subtitle="Off: every mock login uses this phone, so all sales would be left out"
        value={linkDevices}
        onChange={(v) => {
          setControl({ linkSharedDevices: v });
          void mockEarner!.devRecheck().then(() => queryClient.invalidateQueries());
        }}
        testID="dev-earner-link-devices"
      />
      <View className="gap-2 py-3">
        <Text className="text-xs text-text-muted" testID="dev-earner-state">
          {state.data ?? '…'}
        </Text>
        <Input
          label="Sale (₦)"
          value={naira}
          onChangeText={setNaira}
          keyboardType="number-pad"
          testID="dev-earner-amount"
        />
        <View className="flex-row flex-wrap gap-2">
          <Button
            label="Add completed sale"
            size="sm"
            disabled={!kobo}
            onPress={() => run(() => add(), 'Sale completed')}
            testID="dev-earner-add"
          />
          <Button
            label="Two at once"
            size="sm"
            variant="secondary"
            disabled={!kobo}
            onPress={() => run(() => Promise.all([add(), add()]), 'Two sales completed')}
            testID="dev-earner-two"
          />
          <Button
            label="Refund last sale"
            size="sm"
            variant="secondary"
            onPress={() =>
              run(async () => {
                if (!(await mockEarner!.devRefundLast(userId)))
                  throw new Error('No sale to refund');
              }, 'Last sale refunded')
            }
            testID="dev-earner-refund"
          />
          <Button
            label="Linked-account order"
            size="sm"
            variant="secondary"
            disabled={!kobo}
            onPress={() => run(() => add(true), 'Linked order added (doesn’t count)')}
            testID="dev-earner-linked"
          />
          <Button
            label="Send me an airdrop"
            size="sm"
            variant="secondary"
            onPress={() =>
              run(async () => {
                const sent = await mockAirdrops!.devSend(userId, 1_500_000, 'winning a challenge');
                if ('error' in sent) throw new Error('A cap is in the way');
              }, 'Airdrop sent')
            }
            testID="dev-earner-airdrop"
          />
          <Button
            label="End my challenges"
            size="sm"
            variant="secondary"
            onPress={() => run(() => mockChallenges!.devEndMine(userId), 'Challenges ended')}
            testID="dev-earner-end-challenges"
          />
          <Button
            label="Move my reward on"
            size="sm"
            variant="secondary"
            onPress={() => run(() => mockChallenges!.devMoveReward(userId), 'Reward moved on')}
            testID="dev-earner-move-reward"
          />
        </View>
      </View>
    </Card>
  );
}
