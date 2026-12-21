import type { ReturnInfo } from '@nexa/api-contract';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Card, PriceText, Text } from '@/components';
import { copy as disputeCopy } from '@/features/disputes/copy';

import { checkoutCopy as words } from './copy';
import { RETURN_REASON_LABEL, RETURN_STATUS } from './returns-ui';

/**
 * A return as the server describes it (R5 Part B), for the buyer and the seller: the status
 * with words and an icon, the reason and note, the photos (signed URLs, never cached), the
 * server's instructions, the seller's decline reason and the refund. Actions come as children.
 */
export function ReturnCard({
  info,
  title = words.returnTitle,
  children,
  testID = 'return-card',
}: {
  info: ReturnInfo;
  title?: string;
  children?: ReactNode;
  testID?: string;
}) {
  const status = RETURN_STATUS[info.status];
  return (
    <Card className="gap-3" testID={testID}>
      <View className="flex-row items-center justify-between gap-3">
        <Text accessibilityRole="header" className="font-display text-subheading text-text">
          {title}
        </Text>
        <Badge
          label={status.label}
          variant={status.variant}
          icon={status.icon}
          testID={`${testID}-status`}
        />
      </View>
      <View className="gap-1">
        <Text className="font-display text-label uppercase text-text-muted">
          {words.returnReason}
        </Text>
        <Text className="text-body text-text" testID={`${testID}-reason`}>
          {RETURN_REASON_LABEL[info.reason]}
        </Text>
        {info.note ? <Text className="text-body-sm text-text-muted">{info.note}</Text> : null}
      </View>
      {info.photos.length > 0 ? (
        <View className="flex-row flex-wrap gap-2" testID={`${testID}-photos`}>
          {info.photos.map((p) => (
            <View key={p.id} className="h-14 w-14 overflow-hidden rounded-sm">
              <Image
                source={{ uri: p.url }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                cachePolicy="none"
                accessibilityLabel={disputeCopy.status.evidence}
              />
            </View>
          ))}
        </View>
      ) : null}
      {info.instructions ? (
        <View className="gap-1" testID={`${testID}-instructions`}>
          <Text className="font-display text-label uppercase text-text-muted">
            {words.returnInstructions}
          </Text>
          <Text className="text-body text-text">{info.instructions}</Text>
        </View>
      ) : null}
      {info.declineReason ? (
        <View className="gap-1" testID={`${testID}-declined`}>
          <Text className="font-display text-label uppercase text-text-muted">
            {words.returnDeclined}
          </Text>
          <Text className="text-body text-text">{info.declineReason}</Text>
        </View>
      ) : null}
      {info.refund ? (
        <View className="flex-row items-center justify-between" testID={`${testID}-refund`}>
          <Text className="text-body text-text">{words.returnRefund}</Text>
          <PriceText amountKobo={info.refund.amountKobo} size="sm" />
        </View>
      ) : null}
      {children}
    </Card>
  );
}
