import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Badge, Card, PriceText, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import type { OrderStatusChip } from './status';

type OrderCardProps = {
  title: string;
  /** Who and when, or which package. */
  meta: string;
  /** One more line under `meta` (more items, the month of a retainer). */
  extra?: string | null;
  /** The server's amount. */
  amountKobo?: number;
  status: OrderStatusChip;
  /** The server's sentence about where it stands or what to do next. */
  line?: string | null;
  /** The server's due date, red when late. */
  due?: { label: string; late: boolean } | null;
  /** The item's picture; null draws the empty square, undefined leaves it out. */
  imageUrl?: string | null;
  accessibilityLabel: string;
  onPress: () => void;
  /** Files or buttons under the order. */
  children?: ReactNode;
  testID: string;
};

/** One order in any list, bought or sold: digital, physical or a service (audit D-04). */
export function OrderCard({
  title,
  meta,
  extra,
  amountKobo,
  status,
  line,
  due,
  imageUrl,
  accessibilityLabel,
  onPress,
  children,
  testID,
}: OrderCardProps) {
  const { colors } = useTheme();
  return (
    <Card className="gap-3" testID={`${testID}-card`}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        className="min-h-12 flex-row items-center gap-3 active:opacity-80"
        testID={testID}>
        {imageUrl === undefined ? null : imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            contentFit="cover"
            className="h-14 w-14 self-start rounded-md bg-surface-muted"
            accessible={false}
          />
        ) : (
          <View className="h-14 w-14 self-start rounded-md bg-surface-muted" />
        )}
        <View className="flex-1 gap-2">
          <View className="gap-0.5">
            <View className="flex-row items-start justify-between gap-3">
              <Text className="flex-1 font-display text-label text-text" numberOfLines={2}>
                {title}
              </Text>
              {amountKobo === undefined ? null : (
                <PriceText amountKobo={amountKobo} size="sm" testID={`${testID}-amount`} />
              )}
            </View>
            <Text className="text-body-sm text-text-muted" numberOfLines={1}>
              {meta}
            </Text>
            {extra ? <Text className="text-body-sm text-text-muted">{extra}</Text> : null}
          </View>
          <Badge
            className="self-start"
            label={status.label}
            variant={status.variant}
            icon={status.icon}
            testID={`${testID}-status`}
          />
          {line ? (
            <Text className="text-body-sm text-text" testID={`${testID}-line`}>
              {line}
            </Text>
          ) : null}
          {due ? (
            <Text className={due.late ? 'text-body-sm text-error' : 'text-body-sm text-text-muted'}>
              {due.label}
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textMuted} accessible={false} />
      </Pressable>
      {children}
    </Card>
  );
}
