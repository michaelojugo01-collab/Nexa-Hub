import type { LeaderboardEntry } from '@nexa/api-contract';
import { speakKobo } from '@nexa/ui';
import { Pressable, View } from 'react-native';

import { Avatar, LevelBadge, PriceText, Text } from '@/components';
import { Amount } from '@/features/earnings/Amount';
import { cn } from '@/lib/cn';
import { useFeatureFlag } from '@/lib/flags';

import { copy } from './copy';

/**
 * One line of a leaderboard, exactly as the server sent it. No amount means the server left it
 * out (this person hides it), and the row says nothing about that.
 */
export function LeaderboardRow({
  entry,
  onPress,
  testID,
}: {
  entry: LeaderboardEntry;
  /** Left out in the privacy preview. */
  onPress?: () => void;
  testID: string;
}) {
  const levels = useFeatureFlag('earnerLevels');
  const level = levels ? entry.level : null;
  const { store, amount, isMe } = entry;
  // My own line follows "Hide amounts", so its label doesn't read the figure out either.
  const label = [
    copy.row(entry.rank, store.name),
    isMe ? copy.you : null,
    level?.name,
    amount && !isMe ? speakKobo(amount.amountKobo) : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessible
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={label}
      className={cn(
        'min-h-16 flex-row items-center gap-3 px-5 py-2 active:opacity-80',
        isMe && 'bg-surface-muted',
      )}
      testID={testID}>
      <Text variant="label" className="min-w-8 text-center text-text" numberOfLines={1}>
        {entry.rank}
      </Text>
      <Avatar name={store.name} uri={store.avatarUrl} size="md" />
      <View className="flex-1 items-start gap-1">
        <Text variant="label" className="text-text" numberOfLines={1}>
          {store.name}
        </Text>
        {level ? <LevelBadge level={level} testID={`${testID}-level`} /> : null}
      </View>
      {amount ? (
        isMe ? (
          <Amount value={amount} testID={`${testID}-amount`} />
        ) : (
          <PriceText amountKobo={amount.amountKobo} testID={`${testID}-amount`} />
        )
      ) : null}
    </Pressable>
  );
}
