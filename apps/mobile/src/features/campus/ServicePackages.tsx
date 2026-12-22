import type { ServiceDetails } from '@nexa/api-contract';
import { View } from 'react-native';

import { Card, PriceText, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';

import { campusCopy } from './copy';

const copy = campusCopy.service;

/** A service's packages for buyers, in the server's order, with its words about booking. */
export function ServicePackages({
  service,
  message,
  testID,
}: {
  service: ServiceDetails;
  /** The server's "Booking opens soon…" (null when there is nothing to say). */
  message: string | null;
  testID: string;
}) {
  return (
    <View className="gap-3" testID={testID}>
      {message ? <InlineNotice tone="info" message={message} testID={`${testID}-booking`} /> : null}
      <View className="gap-1">
        <Text accessibilityRole="header" className="font-display text-subheading text-text">
          {copy.packages}
        </Text>
        <Text className="text-body-sm text-text-muted" testID={`${testID}-format`}>
          {copy.formatWords[service.format]}
        </Text>
      </View>
      {service.packages.map((p, i) => (
        <Card key={p.id} className="gap-2" testID={`${testID}-package-${i + 1}`}>
          <View className="flex-row items-start justify-between gap-3">
            <Text className="flex-1 font-display text-subheading text-text">{p.name}</Text>
            <PriceText amountKobo={p.price.amountKobo} size="lg" />
          </View>
          {p.includes.map((line) => (
            <Text key={line} className="text-body-sm text-text">
              • {line}
            </Text>
          ))}
          <Text className="text-caption text-text-muted">{copy.ready(p.deliveryDays)}</Text>
        </Card>
      ))}
    </View>
  );
}
