import type { ContentEngagement } from '@nexa/api-contract';
import { View } from 'react-native';

import { formatValue } from '../format';
import { ChartFrame, ChartTable } from './ChartFrame';
import { Text } from '@/components';

/**
 * Where buyers stop reading or watching: the server's share still going at each page or
 * minute, drawn as bars. The sentence ("Most buyers stop at page 6") is the server's.
 */
export function DropOffChart({
  engagement,
  testID,
}: {
  engagement: ContentEngagement;
  testID: string;
}) {
  const points = engagement.dropOff;
  const table = (
    <ChartTable
      testID={`${testID}-table`}
      headers={['', 'Still going']}
      rows={points.map((p) => ({
        key: p.label,
        label: p.label,
        values: [formatValue(p.value, 'percent')],
      }))}
    />
  );
  return (
    <ChartFrame
      summary={engagement.dropOffLabel ?? 'How far buyers get.'}
      table={table}
      needsWidth={false}
      testID={testID}>
      {() => (
        <View className="gap-2">
          {points.map((p) => (
            <View key={p.label} className="flex-row items-center gap-2">
              <Text className="w-20 text-xs text-text-muted" numberOfLines={1}>
                {p.label}
              </Text>
              <View className="h-3 flex-1 overflow-hidden rounded-full bg-surface-muted">
                <View className="h-3 rounded-full bg-primary" style={{ width: `${p.value}%` }} />
              </View>
              <Text className="w-12 text-right text-xs text-text">
                {formatValue(p.value, 'percent')}
              </Text>
            </View>
          ))}
        </View>
      )}
    </ChartFrame>
  );
}
