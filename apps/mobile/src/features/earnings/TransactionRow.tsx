import type { EarningsTransaction } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Badge, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { Amount } from './Amount';
import { copy } from './copy';
import { shortDate } from './earnings-ui';

/**
 * One entry. A sale shows product, buyer first name, date and gross → fee → net in one row.
 * Refunds and reversals carry the server's negative amounts (red). Payouts show the account;
 * adjustments (F12 Part C) show the server's note to the seller.
 */
export function TransactionRow({ tx, onPress }: { tx: EarningsTransaction; onPress: () => void }) {
  const { colors } = useTheme();
  const isPayout = tx.type === 'payout';
  const title = isPayout
    ? copy.entryTypes.payout
    : (tx.order?.productTitle ?? copy.entryTypes[tx.type]);
  const sub = [
    isPayout
      ? tx.note
        ? copy.row.payoutTo(tx.note)
        : null
      : // F12 Part C: an adjustment shows the line the team wrote for the seller.
        // R8: referral and ambassador entries say whose sale or which month.
        // R12: an airdrop shows what it is for.
        tx.type === 'adjustment' ||
          tx.type === 'referral' ||
          tx.type === 'ambassador' ||
          tx.type === 'airdrop' ||
          // R14: which campaign, and why if it was taken back.
          tx.type === 'campaign'
        ? tx.note
        : copy.entryTypes[tx.type],
    tx.buyerFirstName ? copy.row.from(tx.buyerFirstName) : null,
    shortDate(tx.createdAt),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${copy.entryStatus[tx.status]}`}
      testID={`tx-row-${tx.id}`}
      className="gap-1 border-b border-border px-5 py-3">
      <View className="flex-row items-start justify-between gap-3">
        {tx.type === 'tip' ? (
          // R1: tips have their own icon (and words: "Tip" is in the row's title).
          <Ionicons name="heart" size={18} color={colors.text} testID={`tx-row-${tx.id}-tip`} />
        ) : tx.type === 'airdrop' ? (
          // R12: money from Nexa, never drawn like a sale.
          <Ionicons
            name="gift-outline"
            size={18}
            color={colors.text}
            testID={`tx-row-${tx.id}-airdrop`}
          />
        ) : tx.type === 'campaign' ? (
          <Ionicons
            name="megaphone-outline"
            size={18}
            color={colors.text}
            testID={`tx-row-${tx.id}-campaign`}
          />
        ) : null}
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            {tx.type === 'referral' || tx.type === 'ambassador' ? (
              <Ionicons
                name={tx.type === 'referral' ? 'people-outline' : 'school-outline'}
                size={16}
                color={colors.text}
                accessible={false}
                testID={`tx-row-${tx.id}-icon`}
              />
            ) : null}
            <Text className="flex-1 text-sm font-display text-text" numberOfLines={1}>
              {title}
            </Text>
          </View>
          <Text className="text-xs text-text-muted" numberOfLines={tx.type === 'airdrop' ? 2 : 1}>
            {sub}
          </Text>
        </View>
        <View className="items-end gap-1">
          <Amount value={tx.net} testID={`tx-row-${tx.id}-net`} />
          <Badge
            label={copy.entryStatus[tx.status]}
            variant={
              tx.status === 'paid' ? 'success' : tx.status === 'available' ? 'neutral' : 'warning'
            }
          />
        </View>
      </View>
      {tx.type === 'sale' || tx.type === 'tip' || tx.type === 'refund' || tx.type === 'reversal' ? (
        <View className="flex-row items-center gap-1" testID={`tx-row-${tx.id}-breakdown`}>
          <Amount value={tx.gross} size="sm" tone="muted" />
          <Text className="text-xs text-text-muted">{copy.row.fee}</Text>
          <Amount value={tx.fee} size="sm" tone="muted" />
          <Text className="text-xs text-text-muted">{copy.row.equals}</Text>
          <Amount value={tx.net} size="sm" tone="auto" />
        </View>
      ) : null}
      {tx.releaseLabel ? (
        // R5: a physical sale is held until the buyer confirms; the server's line says when.
        <Text className="text-xs text-text-muted" testID={`tx-row-${tx.id}-release`}>
          {tx.releaseLabel}
        </Text>
      ) : null}
    </Pressable>
  );
}
