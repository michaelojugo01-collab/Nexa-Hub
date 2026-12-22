import { spacing } from '@nexa/ui';
import { View } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';

import { Card, Skeleton, Text } from '@/components';
import { ChartFrame, ChartTable } from '@/features/analytics/charts/ChartFrame';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useReviewAnalytics } from './use-reviews';

/**
 * The seller's weekly rating (GET /v1/analytics/reviews): the server's points and sentence,
 * drawn only. Weeks without reviews have no point. "View as table" lists every week.
 */
export function RatingTrendCard({ testID = 'rating-trend' }: { testID?: string }) {
  const { colors } = useTheme();
  const q = useReviewAnalytics();
  if (q.isPending) return <Skeleton className="h-40 w-full" />;
  if (!q.data) return null;
  const a = q.data;
  const drawn = a.points.filter((p) => p.average !== null);
  const table = (
    <ChartTable
      testID={`${testID}-table`}
      headers={[copy.seller.week, copy.seller.rating, copy.seller.reviews]}
      rows={a.points.map((p) => ({
        key: p.date,
        label: p.label,
        values: [p.average === null ? copy.seller.noRating : String(p.average), String(p.reviews)],
      }))}
    />
  );
  return (
    <Card className="gap-3" testID={testID}>
      <Text
        accessibilityRole="header"
        className="font-display text-label uppercase text-text-muted">
        {copy.seller.trendTitle}
      </Text>
      <Text className="text-body-sm text-text" testID={`${testID}-sentence`}>
        {a.sentence}
      </Text>
      {drawn.length > 1 ? (
        <ChartFrame summary={a.sentence} table={table} testID={`${testID}-chart`}>
          {(width) => (
            <View>
              <LineChart
                data={drawn.map((p) => ({ value: p.average ?? 0 }))}
                width={width - spacing[12]}
                height={spacing[32]}
                maxValue={5}
                noOfSections={5}
                adjustToWidth
                disableScroll
                thickness={2}
                color={colors.text}
                dataPointsColor={colors.text}
                yAxisTextStyle={{ color: colors.textMuted }}
                rulesColor={colors.border}
                xAxisColor={colors.border}
                yAxisColor={colors.border}
                initialSpacing={spacing[2]}
              />
              {/* A label per week doesn't fit a phone: the ends here, every week in the table. */}
              <View className="flex-row justify-between pl-10">
                <Text className="text-caption text-text-muted">{drawn[0]?.label}</Text>
                <Text className="text-caption text-text-muted">{drawn.at(-1)?.label}</Text>
              </View>
            </View>
          )}
        </ChartFrame>
      ) : (
        table
      )}
    </Card>
  );
}
