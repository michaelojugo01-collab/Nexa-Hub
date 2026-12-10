import type { MetricUnit, SeriesPoint } from '@nexa/api-contract';
import { fontSize, spacing } from '@nexa/ui';
import { View } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { formatAxis, formatValue } from '../format';
import { ChartFrame, ChartTable } from './ChartFrame';

export const SERIES_COLORS = [
  'text',
  'accent',
  'success',
  'warning',
  'error',
  'textMuted',
] as const;

/**
 * A metric over time: the server's points, the previous period as a dashed line, and up to 6
 * breakdown series. The server picked the buckets (≤ 100 points); the chart only draws.
 */
export function TrendChart({
  points,
  previous,
  series,
  unit,
  hidden,
  summary,
  height = spacing[40],
  testID,
}: {
  points: SeriesPoint[];
  previous?: SeriesPoint[] | null;
  series?: { key: string; label: string; points: SeriesPoint[] }[];
  unit: MetricUnit;
  hidden: boolean;
  summary: string;
  height?: number;
  testID: string;
}) {
  const { colors } = useTheme();
  // The chart squeezes each label into one point's width ("W", "S."), so the first and last
  // of the server's labels go in a row of our own under it.
  const first = points.at(0)?.label;
  const last = points.at(-1)?.label;
  const table = (
    <ChartTable
      testID={`${testID}-table`}
      headers={previous ? ['Period', 'Value', 'Before'] : ['Period', 'Value']}
      rows={points.map((p, i) => ({
        key: p.start,
        label: p.label,
        values: [
          formatValue(p.value, unit, hidden),
          ...(previous ? [formatValue(previous[i]?.value ?? 0, unit, hidden)] : []),
        ],
      }))}
    />
  );
  const lines = series?.length
    ? series.map((s, i) => ({
        data: s.points.map((p) => ({ value: p.value })),
        color: colors[SERIES_COLORS[i % SERIES_COLORS.length]!],
      }))
    : null;
  return (
    <ChartFrame summary={summary} table={table} testID={testID}>
      {(width) => (
        <View>
          <LineChart
            {...(lines
              ? { dataSet: lines }
              : {
                  data: points.map((p) => ({ value: p.value })),
                  data2: previous ? previous.map((p) => ({ value: p.value })) : undefined,
                })}
            width={width - spacing[12]}
            height={height}
            adjustToWidth
            disableScroll
            hideDataPoints
            thickness={2}
            color={colors.text}
            color2={colors.textSubtle}
            strokeDashArray2={[spacing[1], spacing[1]]}
            noOfSections={4}
            initialSpacing={spacing[1]}
            endSpacing={spacing[1]}
            yAxisLabelWidth={spacing[12]}
            hideYAxisText={hidden && unit === 'kobo'}
            formatYLabel={(label) => formatAxis(Number(label), unit, hidden)}
            yAxisTextStyle={{ color: colors.textMuted, fontSize: fontSize.xs[0] }}
            rulesColor={colors.border}
            xAxisColor={colors.borderStrong}
            yAxisColor={colors.borderStrong}
            isAnimated={false}
          />
          {first && last && first !== last ? (
            <View className="flex-row justify-between pl-12" accessible={false}>
              <Text className="text-caption text-text-muted">{first}</Text>
              <Text className="text-caption text-text-muted">{last}</Text>
            </View>
          ) : null}
        </View>
      )}
    </ChartFrame>
  );
}
