import type { AnalyticsHeatmap } from '@nexa/api-contract';
import { View } from 'react-native';

import { Text } from '@/components';
import { cn } from '@/lib/cn';

import { formatValue } from '../format';
import { ChartFrame, ChartTable } from './ChartFrame';

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** The server's level (0–4) as a colour token, lightest to darkest. */
const LEVEL_CLASS = [
  'bg-surface-muted',
  'bg-accent-muted',
  'bg-accent',
  'bg-text-muted',
  'bg-primary',
];
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

/**
 * When sales happen: 7 days × 24 Lagos hours. Each cell's shade is the server's `level`;
 * the best time sentence is the server's. "View as table" lists the hours with sales.
 */
export function Heatmap({
  heatmap,
  hidden,
  testID,
}: {
  heatmap: AnalyticsHeatmap;
  hidden: boolean;
  testID: string;
}) {
  const unit = heatmap.metric === 'gross_sales' ? 'kobo' : 'count';
  const rows = DAYS.map((_, day) => heatmap.cells.filter((c) => c.day === day));
  const table = (
    <ChartTable
      testID={`${testID}-table`}
      headers={['Day and hour', heatmap.metric === 'gross_sales' ? 'Gross sales' : 'Orders']}
      rows={heatmap.cells
        .filter((c) => c.value > 0)
        .map((c) => ({
          key: `${c.day}-${c.hour}`,
          label: `${DAYS[c.day]} ${hourLabel(c.hour)}`,
          values: [formatValue(c.value, unit, hidden)],
        }))}
    />
  );
  return (
    <View className="gap-3" testID={testID}>
      {heatmap.best ? (
        <Text className="text-base font-display text-text" testID={`${testID}-best`}>
          {heatmap.best}
        </Text>
      ) : (
        <Text className="text-sm text-text-muted" testID={`${testID}-none`}>
          No sales in this range yet.
        </Text>
      )}
      <ChartFrame
        summary={heatmap.best ?? 'No sales in this range yet.'}
        table={table}
        needsWidth={false}
        testID={`${testID}-frame`}>
        {() => (
          <View className="gap-1">
            {rows.map((cells, day) => (
              <View key={day} className="flex-row items-center gap-1">
                <Text className="w-8 text-xs text-text-muted">{DAYS[day]}</Text>
                <View className="flex-1 flex-row gap-0.5">
                  {cells.map((c) => (
                    <View
                      key={c.hour}
                      className={cn(
                        'h-4 flex-1 rounded-sm',
                        LEVEL_CLASS[c.level] ?? LEVEL_CLASS[0],
                      )}
                      testID={`${testID}-cell-${c.day}-${c.hour}`}
                    />
                  ))}
                </View>
              </View>
            ))}
            <View className="flex-row gap-1">
              <View className="w-8" />
              <View className="flex-1 flex-row">
                {[0, 6, 12, 18].map((h) => (
                  <Text key={h} className="flex-1 text-xs text-text-subtle">
                    {hourLabel(h)}
                  </Text>
                ))}
              </View>
            </View>
          </View>
        )}
      </ChartFrame>
      <View className="flex-row flex-wrap items-center gap-3" testID={`${testID}-legend`}>
        {heatmap.legend.map((l) => (
          <View key={l.level} className="flex-row items-center gap-1">
            <View className={cn('h-3 w-3 rounded-sm', LEVEL_CLASS[l.level] ?? LEVEL_CLASS[0])} />
            <Text className="text-xs text-text-muted">{l.label}</Text>
          </View>
        ))}
      </View>
      <Text className="text-xs text-text-subtle">Times are Lagos time (WAT).</Text>
    </View>
  );
}
