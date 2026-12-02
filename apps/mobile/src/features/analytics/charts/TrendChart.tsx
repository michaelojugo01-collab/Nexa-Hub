import type { MetricUnit, SeriesPoint } from '@nexa/api-contract';
import { fontSize, spacing } from '@nexa/ui';
import { LineChart } from 'react-native-gifted-charts';

import { useTheme } from '@/theme/ThemeProvider';

import { formatAxis, formatValue } from '../format';
import { ChartFrame, ChartTable } from './ChartFrame';

/** How many x labels to skip, by point count (a lookup, not arithmetic): about 5 labels. */
function labelEvery(n: number) {
  if (n <= 8) return 1;
  if (n <= 16) return 2;
  if (n <= 32) return 4;
  if (n <= 64) return 8;
  return 16;
}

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
  const every = labelEvery(points.length);
  const labels = points.map((p, i) => (i % every === 0 ? p.label : ''));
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
          xAxisLabelTexts={labels}
          xAxisLabelTextStyle={{ color: colors.textMuted, fontSize: fontSize.xs[0] }}
          rulesColor={colors.border}
          xAxisColor={colors.borderStrong}
          yAxisColor={colors.borderStrong}
          isAnimated={false}
        />
      )}
    </ChartFrame>
  );
}
