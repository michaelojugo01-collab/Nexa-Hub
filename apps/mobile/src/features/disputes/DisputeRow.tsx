import Ionicons from '@expo/vector-icons/Ionicons';
import type { Dispute } from '@nexa/api-contract';
import { Pressable, Text, View } from 'react-native';

import { Badge, PriceText } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { statusVariant, timeLeftWords, whenWords } from './dispute-ui';

/** One case in a list: product, who, reason, amount, status and (seller) time left. */
export function DisputeRow({ dispute: d, onPress }: { dispute: Dispute; onPress: () => void }) {
  const { colors } = useTheme();
  const seller = d.viewerRole === 'seller';
  const what =
    d.kind === 'chargeback' ? copy.seller.chargeback : d.reason ? copy.reasons[d.reason] : '';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={`dispute-row-${d.id}`}
      className="flex-row items-center gap-3 border-b border-border px-4 py-3 active:opacity-80">
      <Ionicons
        name={d.kind === 'chargeback' ? 'business-outline' : 'flag-outline'}
        size={20}
        color={d.kind === 'chargeback' ? colors.error : colors.textMuted}
      />
      <View className="flex-1 gap-0.5">
        <Text className="text-sm font-semibold text-text" numberOfLines={1}>
          {d.item.title}
        </Text>
        <Text className="text-xs text-text-muted" numberOfLines={1}>
          {seller && d.buyerFirstName ? `${d.buyerFirstName} · ` : ''}
          {what}
        </Text>
        {seller && d.canRespond && d.respondBy ? (
          <Text className="text-xs font-semibold text-warning" testID={`dispute-row-${d.id}-left`}>
            {copy.seller.timeLeft(timeLeftWords(d.respondBy))}
          </Text>
        ) : (
          <Text className="text-xs text-text-subtle">{whenWords(d.createdAt)}</Text>
        )}
      </View>
      <View className="items-end gap-1">
        <PriceText amountKobo={d.price.amountKobo} />
        <Badge
          label={copy.status.labels[d.status]}
          variant={statusVariant[d.status]}
          testID={`dispute-row-${d.id}-chip`}
        />
      </View>
    </Pressable>
  );
}
