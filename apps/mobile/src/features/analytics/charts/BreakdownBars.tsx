import type { BreakdownRow, MetricUnit } from '@nexa/api-contract';
import { View } from 'react-native';

import { formatValue } from '../format';
import { ChartFrame, ChartTable } from './ChartFrame';
import { Text } from '@/components';

/**
 * A breakdown as horizontal bars. Each bar's length is the server's `share` (percent of the
 * total), so the app draws without working anything out.
 */
export function BreakdownBars({
  rows,
  unit,
  hidden,
  summary,
  testID,
}: {
  rows: BreakdownRow[];
  unit: MetricUnit;
  hidden: boolean;
  summary: string;
  testID: string;
}) {
  const table = (
    <ChartTable
      testID={`${testID}-table`}
      headers={['', 'Value', 'Share']}
      rows={rows.map((r) => ({
        key: r.key,
        label: r.label,
        values: [formatValue(r.value, unit, hidden), `${r.share}%`],
      }))}
    />
  );
  return (
    <ChartFrame summary={summary} table={table} needsWidth={false} testID={testID}>
      {() => (
        <View className="gap-3">
          {rows.map((r) => (
            <View key={r.key} className="gap-1" testID={`${testID}-row-${r.key}`}>
              <View className="flex-row justify-between gap-2">
                <Text className="flex-1 text-sm text-text" numberOfLines={1}>
                  {r.label}
                </Text>
                <Text className="text-sm font-display text-text">
                  {formatValue(r.value, unit, hidden)}
                </Text>
                <Text className="w-12 text-right text-xs text-text-muted">{r.share}%</Text>
              </View>
              <View className="h-2 overflow-hidden rounded-full bg-surface-muted">
                <View className="h-2 rounded-full bg-primary" style={{ width: `${r.share}%` }} />
              </View>
            </View>
          ))}
        </View>
      )}
    </ChartFrame>
  );
}
