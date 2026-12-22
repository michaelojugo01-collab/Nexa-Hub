import type { MyEarner } from '@nexa/api-contract';
import { View } from 'react-native';

import { Badge, Text } from '@/components';
import { Amount } from '@/features/earnings/Amount';

import { copy } from './copy';

/** The bar and "₦120,000 to Gold". Percentage, amounts and "almost there" are the server's. */
export function EarnerProgress({ earner, testID }: { earner: MyEarner; testID: string }) {
  const next = earner.next;
  if (!next) {
    return (
      <Text className="text-body-sm text-text-muted" testID={`${testID}-top`}>
        {copy.top}
      </Text>
    );
  }
  if (!next.remaining) {
    return (
      <Text className="text-body-sm text-text-muted" testID={`${testID}-first`}>
        {copy.first}
      </Text>
    );
  }
  return (
    <View className="gap-2">
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={copy.progress(next.level.name)}
        accessibilityValue={{ min: 0, max: 100, now: earner.progressPercent }}
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
        testID={`${testID}-bar`}>
        <View
          className="h-full rounded-full bg-primary"
          style={{ width: `${earner.progressPercent}%` }}
        />
      </View>
      <View className="flex-row flex-wrap items-center gap-x-1.5 gap-y-1">
        <Amount value={next.remaining} size="sm" tone="plain" testID={`${testID}-remaining`} />
        <Text className="flex-1 text-body-sm text-text-muted">{copy.to(next.level.name)}</Text>
        {earner.near ? (
          <Badge label={copy.near} icon="trending-up" testID={`${testID}-near`} />
        ) : null}
      </View>
    </View>
  );
}
