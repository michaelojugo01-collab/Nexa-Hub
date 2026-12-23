import type { MyEarner } from '@nexa/api-contract';
import { View } from 'react-native';

import { Badge, ProgressBar, Text } from '@/components';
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
      <ProgressBar
        percent={earner.progressPercent}
        label={copy.progress(next.level.name)}
        testID={`${testID}-bar`}
      />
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
