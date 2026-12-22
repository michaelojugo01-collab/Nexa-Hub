import type { Order } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';

import { Badge, PriceText, Text } from '@/components';
import { STAGE } from '@/features/physical-checkout/stage';
import { SERVICE_STAGE } from '@/features/services/stage';

import { chipFor, orderLine, phaseOf, shortDate } from './order-ui';

/** One order in the history: item, amount (from the server), date and a status chip. */
export function OrderRow({ order, onPress }: { order: Order; onPress: () => void }) {
  // R5, R9: a physical or service order shows the server's stage (paid orders go on through several).
  const chip = order.physical
    ? STAGE[order.physical.stage]
    : order.service
      ? SERVICE_STAGE[order.service.stage]
      : chipFor[phaseOf(order)];
  const line = orderLine(order);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${line.title}, ${chip.label}`}
      testID={`order-row-${order.id}`}
      className="flex-row items-center gap-3 border-b border-border px-5 py-3">
      {line.imageUrl ? (
        <Image
          source={{ uri: line.imageUrl }}
          contentFit="cover"
          className="h-14 w-14 rounded-md bg-surface-muted"
          accessible={false}
        />
      ) : (
        <View className="h-14 w-14 rounded-md bg-surface-muted" />
      )}
      <View className="flex-1 gap-1">
        <Text className="text-sm font-display text-text" numberOfLines={1}>
          {line.title}
        </Text>
        <Text className="text-xs text-text-muted">
          {line.storeName} · {shortDate(order.createdAt)}
        </Text>
      </View>
      <View className="items-end gap-1">
        <PriceText amountKobo={order.price.amountKobo} size="sm" />
        <Badge
          label={chip.label}
          variant={chip.variant}
          icon={chip.icon}
          testID={`order-row-${order.id}-chip`}
        />
      </View>
    </Pressable>
  );
}
