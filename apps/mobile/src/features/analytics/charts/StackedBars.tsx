import { fontSize, spacing } from '@nexa/ui';
import { View } from 'react-native';
import { BarChart } from 'react-native-gifted-charts';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { ChartFrame, ChartTable } from './ChartFrame';

/** Two counts per bucket stacked (new vs returning buyers), as the server counted them. */
export function StackedBars({
  buckets,
  names,
  summary,
  testID,
}: {
  buckets: { start: string; label: string; a: number; b: number }[];
  names: [string, string];
  summary: string;
  testID: string;
}) {
  const { colors } = useTheme();
  const table = (
    <ChartTable
      testID={`${testID}-table`}
      headers={['Period', names[0], names[1]]}
      rows={buckets.map((x) => ({
        key: x.start,
        label: x.label,
        values: [String(x.a), String(x.b)],
      }))}
    />
  );
  return (
    <View className="gap-2">
      <View className="flex-row gap-4">
        <Legend color={colors.text} label={names[0]} />
        <Legend color={colors.accent} label={names[1]} />
      </View>
      <ChartFrame summary={summary} table={table} testID={testID}>
        {(width) => (
          <BarChart
            stackData={buckets.map((x) => ({
              label: '',
              stacks: [
                { value: x.a, color: colors.text },
                { value: x.b, color: colors.accent },
              ],
            }))}
            width={width - spacing[10]}
            height={spacing[32]}
            adjustToWidth
            disableScroll
            noOfSections={3}
            yAxisLabelWidth={spacing[10]}
            yAxisTextStyle={{ color: colors.textMuted, fontSize: fontSize.xs[0] }}
            rulesColor={colors.border}
            xAxisColor={colors.borderStrong}
            yAxisColor={colors.borderStrong}
            isAnimated={false}
          />
        )}
      </ChartFrame>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View className="flex-row items-center gap-1">
      <View className="h-3 w-3 rounded-sm" style={{ backgroundColor: color }} />
      <Text className="text-xs text-text-muted">{label}</Text>
    </View>
  );
}
