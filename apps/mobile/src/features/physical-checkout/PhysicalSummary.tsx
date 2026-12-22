import Ionicons from '@expo/vector-icons/Ionicons';
import type { PhysicalOrderInfo } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { View } from 'react-native';

import { PriceText, Text } from '@/components';
import { campusCopy } from '@/features/campus/copy';
import { useTheme } from '@/theme/ThemeProvider';

import { checkoutCopy as words } from './copy';

/**
 * A physical order's lines and money (R5): every amount is the server's (items, delivery and
 * total come from it; the app adds nothing up). Also where it goes and Buyer Protection.
 */
export function PhysicalSummary({
  info,
  testID = 'physical-summary',
}: {
  info: PhysicalOrderInfo;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="gap-4" testID={testID}>
      <View className="gap-3">
        {info.lines.map((l, i) => (
          <View key={`${l.productId}-${l.variantId ?? ''}`} className="flex-row items-center gap-3">
            {l.imageUrl ? (
              <Image
                source={{ uri: l.imageUrl }}
                contentFit="cover"
                className="h-12 w-12 rounded-md bg-surface-muted"
                accessible={false}
              />
            ) : (
              <View className="h-12 w-12 rounded-md bg-surface-muted" />
            )}
            <View className="flex-1">
              <Text className="text-body-sm text-text" numberOfLines={2}>
                {l.quantity} × {l.title}
              </Text>
              {l.variantLabel ? (
                <Text className="text-caption text-text-muted">{l.variantLabel}</Text>
              ) : null}
            </View>
            <PriceText
              amountKobo={l.lineTotal.amountKobo}
              size="sm"
              testID={`${testID}-line-${i}`}
            />
          </View>
        ))}
      </View>

      <View className="gap-2 border-t border-border pt-3">
        <Row label={words.subtotal}>
          <PriceText
            amountKobo={info.subtotal.amountKobo}
            size="sm"
            testID={`${testID}-subtotal`}
          />
        </Row>
        <Row label={`${words.delivery} · ${info.delivery.label}`}>
          {info.deliveryFee ? (
            <PriceText
              amountKobo={info.deliveryFee.amountKobo}
              size="sm"
              testID={`${testID}-delivery`}
            />
          ) : (
            <Text className="text-body-sm text-text" testID={`${testID}-delivery`}>
              {words.free}
            </Text>
          )}
        </Row>
        <Row label={words.total} strong>
          <PriceText amountKobo={info.total.amountKobo} testID={`${testID}-total`} />
        </Row>
      </View>

      {info.address ? (
        <View className="gap-1" testID={`${testID}-address`}>
          <Text className="font-display text-label uppercase text-text-muted">
            {words.deliverTo}
          </Text>
          <Text className="text-body text-text">{info.address.name}</Text>
          <Text className="text-body-sm text-text-muted">{info.address.summary}</Text>
        </View>
      ) : info.fulfilment.campus?.hostelDelivery ? (
        <View className="gap-1" testID={`${testID}-hostel`}>
          <Text className="font-display text-label uppercase text-text-muted">
            {words.deliverTo}
          </Text>
          <Text className="text-body text-text">
            {campusCopy.checkout.deliverTo(
              info.fulfilment.campus.hostelDelivery.hostel,
              info.fulfilment.campus.hostelDelivery.room,
            )}
          </Text>
          <Text className="text-body-sm text-text-muted">{campusCopy.checkout.privacy}</Text>
        </View>
      ) : info.fulfilment.pickup ? (
        <View className="gap-1" testID={`${testID}-pickup`}>
          <Text className="font-display text-label uppercase text-text-muted">
            {words.pickupAt}
          </Text>
          <Text className="text-body text-text">{info.fulfilment.pickup.location}</Text>
          <Text className="text-body-sm text-text-muted">{info.fulfilment.pickup.hours}</Text>
        </View>
      ) : null}

      <View
        className="flex-row items-start gap-3 rounded-lg bg-surface p-4"
        testID={`${testID}-protection`}>
        <Ionicons
          name="shield-checkmark-outline"
          size={20}
          color={colors.text}
          accessible={false}
        />
        <Text className="flex-1 text-body-sm text-text">{info.buyerProtection}</Text>
      </View>
    </View>
  );
}

function Row({
  label,
  strong = false,
  children,
}: {
  label: string;
  strong?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text
        className={
          strong
            ? 'flex-1 font-display text-subheading text-text'
            : 'flex-1 text-body-sm text-text-muted'
        }>
        {label}
      </Text>
      {children}
    </View>
  );
}
