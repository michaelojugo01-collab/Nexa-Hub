import Ionicons from '@expo/vector-icons/Ionicons';
import type { AnalyticsBucket, AnalyticsDimension, MetricDef } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Badge, Button, EmptyState, ErrorState, Screen, Sheet, Skeleton, Text } from '@/components';
import { TopBar } from '@/features/discover/TopBar';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { cn } from '@/lib/cn';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';
import { InfoButton } from '@/features/guidance/InfoButton';
import { useGuideScreen, useTipWhen } from '@/features/guidance/guide';
import { GuideTarget } from '@/features/guidance/GuideTarget';

import { HideAmountsButton } from './AnalyticsScreen';
import { TrendChart } from './charts/TrendChart';
import { formatValue, isEstimated, KIND_LABEL } from './format';
import { RangeBar } from './RangeBar';
import { useRangeQuery } from './range-store';
import { ProcessingCard } from './states';
import {
  isProcessing,
  useAnalyticsSummary,
  useAnalyticsTimeseries,
  useMetricCatalogue,
} from './use-analytics';

const BUCKETS: { key: AnalyticsBucket | null; label: string }[] = [
  { key: null, label: 'Auto' },
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
];

const DIMENSION_LABELS: Record<AnalyticsDimension, string> = {
  product: 'Product',
  source: 'Source',
  content_type: 'Content type',
  payment_method: 'Payment method',
  payment_status: 'Payment status',
  web_platform: 'Web platform',
  // R6 (physical)
  variant: 'Variant',
  delivery_method: 'Delivery method',
  courier: 'Courier',
  attributed_source: 'Source',
  tracking_link: 'Tracking link',
  state: 'State',
  return_reason: 'Reason',
  buyer_type: 'New or repeat',
};

function Chip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      testID={testID}
      className={cn(
        'h-8 justify-center rounded-full border px-3',
        selected ? 'border-primary bg-primary' : 'border-border bg-surface',
      )}>
      <Text className={cn('text-xs', selected ? 'text-text-inverse' : 'text-text')}>{label}</Text>
    </Pressable>
  );
}

/** What the metric means, exactly, and whether it is money, counted or estimated. */
export function MetricInfoSheet({
  def,
  visible,
  onClose,
}: {
  def: MetricDef;
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={def.name} testID="metric-info">
      <View className="gap-3">
        <Badge
          label={KIND_LABEL[def.kind]}
          variant={def.kind === 'estimated' ? 'warning' : 'neutral'}
          className="self-start"
        />
        <Text className="text-base text-text">{def.description}</Text>
        {isEstimated(def) ? (
          <Text className="text-sm text-text-muted">
            Estimated figures come from how people use the app and your web links. Your own visits
            and bots are left out. They are never added to your money totals.
          </Text>
        ) : def.kind === 'money' ? (
          <Text className="text-sm text-text-muted">
            Worked out from the same records as your Earnings screens, so the totals match to the
            kobo.
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

/** One metric in full: the chart with the previous period dashed, buckets and breakdowns. */
export function MetricDetailScreen() {
  const { colors } = useTheme();
  const online = useOnline();
  const { key = '' } = useLocalSearchParams<{ key: string }>();
  const catalogue = useMetricCatalogue();
  const def = catalogue.byKey(key);
  const visit = useGuideScreen('analytics');
  useTipWhen(visit, 'analytics-estimated', !!def && isEstimated(def));
  const range = useRangeQuery();
  const hidden = useHideAmounts((s) => s.hidden);
  const [bucket, setBucket] = useState<AnalyticsBucket | null>(null);
  const [breakdown, setBreakdown] = useState<AnalyticsDimension | null>(null);
  const [info, setInfo] = useState(false);
  const summary = useAnalyticsSummary(def ? [key] : [], range, !!def);
  // R6: stock is counted now, so it has no history either.
  const stockNow = def?.key === 'px_low_stock';
  const snapshot =
    def && !stockNow && ['pending_earnings', 'available_earnings', 'next_payout'].includes(def.key);
  const series = useAnalyticsTimeseries(key, range, bucket, breakdown);
  const value = summary.data?.metrics[0];

  if (catalogue.isPending) {
    return (
      <Screen padded={false} testID="metric-detail">
        <TopBar title="" />
        <View className="px-5 py-4">
          <Skeleton className="h-40 w-full" />
        </View>
      </Screen>
    );
  }
  if (!def) {
    return (
      <Screen padded={false} testID="metric-detail">
        <TopBar title="" />
        <EmptyState
          title="This figure isn’t available"
          description="It may belong to a feature that isn’t switched on yet."
          testID="metric-not-found"
        />
      </Screen>
    );
  }

  return (
    <Screen padded={false} testID="metric-detail">
      <TopBar
        title={def.name}
        testID="metric-top-bar"
        right={
          <View className="flex-row items-center gap-4">
            <HideAmountsButton />
            <Pressable
              onPress={() => setInfo(true)}
              accessibilityRole="button"
              accessibilityLabel={`What ${def.name} means`}
              hitSlop={12}
              testID="metric-info-open">
              <Ionicons name="information-circle-outline" size={22} color={colors.text} />
            </Pressable>
          </View>
        }
      />
      <RangeBar />
      <ScrollView contentContainerClassName="gap-4 px-5 pt-4 pb-10">
        <View className="gap-1" testID="metric-value">
          <View className="flex-row items-center gap-2">
            <Text className="text-sm text-text-muted">
              {stockNow ? 'Right now' : (summary.data?.range.label ?? '')}
            </Text>
            {isEstimated(def) ? (
              <>
                <GuideTarget name="analytics-estimated">
                  <Badge label="Estimated" testID="metric-estimated" />
                </GuideTarget>
                <InfoButton
                  explainer="estimated"
                  className="-my-3"
                  testID="metric-estimated-info"
                />
              </>
            ) : null}
          </View>
          {value ? (
            <>
              <Text className="text-3xl font-display text-text" testID="metric-value-text">
                {formatValue(value.value, def.unit, hidden)}
              </Text>
              {value.label ? (
                <Text className="text-body text-text" testID="metric-value-label">
                  {value.label}
                </Text>
              ) : null}
              {value.change ? (
                <Text
                  className={cn(
                    'text-sm',
                    value.change.good === true
                      ? 'text-success'
                      : value.change.good === false
                        ? 'text-error'
                        : 'text-text-muted',
                  )}
                  testID="metric-change">
                  {value.change.label}
                </Text>
              ) : null}
            </>
          ) : summary.isPending ? (
            <Skeleton className="h-10 w-40" />
          ) : summary.data?.errors[0] ? (
            <Text className="text-sm text-error">{summary.data.errors[0].message}</Text>
          ) : null}
        </View>

        {stockNow ? (
          <View className="gap-3 rounded-md bg-surface-muted p-3" testID="metric-stock-now">
            <Text className="text-body-sm text-text">
              This is your stock right now. It doesn’t change with the range.
            </Text>
            <Button
              label="Open inventory"
              variant="secondary"
              size="sm"
              onPress={() => router.push('/seller/inventory')}
              testID="metric-open-inventory"
            />
          </View>
        ) : snapshot ? (
          <View className="gap-3 rounded-md bg-surface-muted p-3" testID="metric-snapshot">
            <Text className="text-sm text-text">
              This is today’s figure from your Earnings screen. It doesn’t change with the range.
            </Text>
            <Button
              label="Open Earnings"
              variant="secondary"
              size="sm"
              onPress={() => router.push('/seller/earnings')}
              testID="metric-open-earnings"
            />
          </View>
        ) : (
          <>
            <View className="flex-row flex-wrap gap-2" accessibilityLabel="Group by">
              {BUCKETS.map((b) => (
                <Chip
                  key={b.label}
                  label={b.label}
                  selected={bucket === b.key}
                  onPress={() => setBucket(b.key)}
                  testID={`metric-bucket-${b.key ?? 'auto'}`}
                />
              ))}
            </View>
            {def.breakdowns.length ? (
              <View className="flex-row flex-wrap gap-2" accessibilityLabel="Split by">
                <Chip
                  label="Total"
                  selected={breakdown === null}
                  onPress={() => setBreakdown(null)}
                  testID="metric-breakdown-none"
                />
                {def.breakdowns.map((d) => (
                  <Chip
                    key={d}
                    label={DIMENSION_LABELS[d]}
                    selected={breakdown === d}
                    onPress={() => setBreakdown(d)}
                    testID={`metric-breakdown-${d}`}
                  />
                ))}
              </View>
            ) : null}
            {isProcessing(series.error) ? (
              <ProcessingCard testID="metric-processing" />
            ) : series.data ? (
              <View className="gap-2">
                <TrendChart
                  points={series.data.points}
                  previous={breakdown ? null : series.data.previous}
                  series={series.data.breakdown?.series}
                  unit={def.unit}
                  hidden={hidden}
                  summary={series.data.summary}
                  testID="metric-chart"
                />
                {series.data.previous && !breakdown ? (
                  <Text className="text-xs text-text-muted">
                    Dashed line: {series.data.previousRange?.label ?? 'the previous period'}
                  </Text>
                ) : null}
                {series.data.breakdown ? (
                  <View className="gap-1" testID="metric-legend">
                    {series.data.breakdown.series.map((s) => (
                      <Text key={s.key} className="text-xs text-text-muted">
                        {s.label}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : series.isError ? (
              <ErrorState
                testID="metric-chart-error"
                error={series.error}
                variant={online ? undefined : 'offline'}
                message={online ? series.error?.message : undefined}
                onRetry={() => void series.refetch()}
              />
            ) : (
              <Skeleton className="h-40 w-full" />
            )}
          </>
        )}
      </ScrollView>
      <MetricInfoSheet def={def} visible={info} onClose={() => setInfo(false)} />
    </Screen>
  );
}
