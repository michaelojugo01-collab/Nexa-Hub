import type { Order } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';

import { Badge, PriceText, Text } from '@/components';

import { chipFor, phaseOf, shortDate } from './order-ui';

/** One order in the history: item, amount (from the server), date and a status chip. */
export function OrderRow({ order, onPress }: { order: Order; onPress: () => void }) {
  const chip = chipFor[phaseOf(order)];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${order.item.title}, ${chip.label}`}
      testID={`order-row-${order.id}`}
      className="flex-row items-center gap-3 border-b border-border px-5 py-3">
      {order.item.imageUrl ? (
        <Image
          source={{ uri: order.item.imageUrl }}
          contentFit="cover"
          className="h-14 w-14 rounded-md bg-surface-muted"
          accessible={false}
        />
      ) : (
        <View className="h-14 w-14 rounded-md bg-surface-muted" />
      )}
      <View className="flex-1 gap-1">
        <Text className="text-sm font-display text-text" numberOfLines={1}>
          {order.item.title}
        </Text>
        <Text className="text-xs text-text-muted">
          {order.item.store.name} · {shortDate(order.createdAt)}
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
