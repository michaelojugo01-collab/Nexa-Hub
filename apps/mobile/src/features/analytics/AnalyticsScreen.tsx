import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, ErrorState, RefreshControl, Screen, Text } from '@/components';
import { TopBar } from '@/features/discover/TopBar';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { cn } from '@/lib/cn';
import { dayRangeWords } from '@/lib/dates';
import { gridColumnPadding } from '@/lib/grid';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';

import { AddMetricSheet } from './AddMetricSheet';
import { CustomRangeSheet } from './CustomRangeSheet';
import { ExportSheet } from './ExportSheet';
import { copy as reviewCopy } from '@/features/reviews/copy';
import { RatingTrendCard } from '@/features/reviews/RatingTrendCard';
import { useFeatureFlag } from '@/lib/flags';

import { InsightsStrip } from './InsightsStrip';
import { MetricWidget, WidgetSkeleton } from './MetricWidget';
import { RangeBar } from './RangeBar';
import { useRangeQuery } from './range-store';
import { sectionGroups } from './sections';
import { EmptyAnalytics, OfflineNote, ProcessingCard } from './states';
import {
  isProcessing,
  useAnalyticsInsights,
  useAnalyticsSummary,
  useDashboardLayout,
  useDismissInsight,
  useMetricCatalogue,
  useSaveLayout,
} from './use-analytics';

const move = (list: string[], from: number, to: number) => {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
};

export function HideAmountsButton() {
  const { colors } = useTheme();
  const hidden = useHideAmounts((s) => s.hidden);
  const toggle = useHideAmounts((s) => s.toggle);
  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel={hidden ? 'Show amounts' : 'Hide amounts'}
      hitSlop={12}
      testID="analytics-hide-amounts">
      <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.text} />
    </Pressable>
  );
}

/**
 * Seller analytics overview (F11): the range and compare switch, server tips, a customisable
 * grid of widgets (layout saved on the server) and the sections. Every figure is the server's.
 */
export function AnalyticsScreen() {
  const { colors } = useTheme();
  const reviewsOn = useFeatureFlag('reviews');
  const online = useOnline();
  const range = useRangeQuery();
  const hidden = useHideAmounts((s) => s.hidden);
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);

  const catalogue = useMetricCatalogue();
  const layout = useDashboardLayout();
  const save = useSaveLayout();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [custom, setCustom] = useState(false);
  const [pulling, setPulling] = useState(false);

  const saved = useMemo(() => layout.data?.widgets.map((w) => w.metric) ?? [], [layout.data]);
  // Widgets whose release module is off (or unknown) are left out until the flag is on.
  const keys = useMemo(
    () => (draft ?? saved).filter((k) => catalogue.byKey(k)),
    [draft, saved, catalogue],
  );
  const summary = useAnalyticsSummary(keys, range, !!catalogue.data && !!layout.data);
  const insights = useAnalyticsInsights(range);
  const dismiss = useDismissInsight();

  const values = new Map(summary.data?.metrics.map((m) => [m.key, m]) ?? []);
  const errors = new Map(summary.data?.errors.map((e) => [e.key, e]) ?? []);
  const editing = draft !== null;
  const processing = isProcessing(summary.error);
  const pending = catalogue.isPending || layout.isPending || (summary.isPending && keys.length > 0);
  const newStore = summary.data && !summary.data.hasActivity;

  const refresh = async () => {
    setPulling(true);
    await queryClient.invalidateQueries({ queryKey: queryKeys.analytics });
    setPulling(false);
  };

  const header = (
    <View className="pb-2">
      {!online && summary.data ? <OfflineNote asOf={summary.data.dataAsOf} /> : null}
      {processing ? <ProcessingCard /> : null}
      {!editing && insights.data?.length ? (
        <InsightsStrip
          insights={insights.data}
          onDismiss={(id) => dismiss.mutate(id)}
          onOpen={(metric) =>
            router.push({ pathname: '/seller/analytics/metric/[key]', params: { key: metric } })
          }
        />
      ) : null}
      <View className="flex-row items-center justify-between px-5 pb-1 pt-4">
        <Text accessibilityRole="header" className="text-lg font-display text-text">
          {editing ? 'Edit your dashboard' : 'Overview'}
        </Text>
        {editing ? (
          <View className="flex-row gap-2">
            <Button
              label="Cancel"
              variant="ghost"
              size="sm"
              onPress={() => setDraft(null)}
              testID="analytics-edit-cancel"
            />
            <Button
              label="Save"
              size="sm"
              loading={save.isPending}
              onPress={() =>
                save.mutate(
                  { widgets: (draft ?? []).map((metric) => ({ metric })) },
                  { onSuccess: () => setDraft(null) },
                )
              }
              testID="analytics-edit-save"
            />
          </View>
        ) : (
          <Button
            label="Edit"
            variant="secondary"
            size="sm"
            onPress={() => setDraft(saved)}
            testID="analytics-edit"
          />
        )}
      </View>
      {summary.data && !editing ? (
        <Text className="px-5 text-xs text-text-muted" testID="analytics-range-label">
          {summary.data.range.label}
          {summary.data.previousRange
            ? ` · compared with ${dayRangeWords(summary.data.previousRange.from, summary.data.previousRange.to)}`
            : ''}
        </Text>
      ) : null}
    </View>
  );

  const footer = (
    <View className="gap-3 px-5 pb-10 pt-4">
      {editing ? (
        <>
          <Button
            label="Add a figure"
            variant="secondary"
            onPress={() => setAdding(true)}
            fullWidth
            testID="analytics-add"
          />
          <Button
            label="Reset to the default layout"
            variant="ghost"
            onPress={() => setDraft([])}
            fullWidth
            testID="analytics-reset"
          />
        </>
      ) : (
        <>
          {reviewsOn ? (
            <>
              <RatingTrendCard />
              <Button
                label={reviewCopy.seller.seeReviews}
                variant="secondary"
                size="sm"
                onPress={() => router.push('/seller/reviews' as Href)}
                testID="analytics-reviews"
              />
            </>
          ) : null}
          {sectionGroups(catalogue.data).map((group) => (
            <View key={group.key} className="gap-3" testID={`analytics-group-${group.key}`}>
              <Text accessibilityRole="header" className="text-lg font-display text-text">
                {group.title}
              </Text>
              {group.sections.map((s) => (
                <Pressable
                  key={s.key}
                  onPress={() =>
                    router.push({
                      pathname: '/seller/analytics/[section]',
                      params: { section: s.key },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={s.title}
                  testID={`analytics-section-${s.key}`}
                  className="h-14 flex-row items-center justify-between rounded-lg border border-border bg-surface px-5 active:opacity-80">
                  <Text className="text-base font-display text-text">{s.title}</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </Pressable>
              ))}
            </View>
          ))}
        </>
      )}
    </View>
  );

  let body: React.ReactNode;
  if (pending) {
    body = (
      <View className="flex-row flex-wrap gap-3 px-5 py-4" testID="analytics-loading">
        {[0, 1, 2, 3].map((i) => (
          <View key={i} className="flex-1 basis-40">
            <WidgetSkeleton />
          </View>
        ))}
      </View>
    );
  } else if (
    (summary.isError && !summary.data && !processing) ||
    catalogue.isError ||
    layout.isError
  ) {
    const error = summary.error ?? catalogue.error ?? layout.error;
    body = (
      <ErrorState
        testID={online ? 'analytics-error' : 'analytics-offline-error'}
        variant={online ? 'error' : 'offline'}
        message={online ? error?.message : undefined}
        onRetry={() => void refresh()}
      />
    );
  } else if (newStore && !editing) {
    body = (
      <>
        {header}
        <EmptyAnalytics />
      </>
    );
  } else {
    body = (
      <FlashList
        testID="analytics-grid"
        data={processing ? [] : keys}
        numColumns={2}
        keyExtractor={(k) => k}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={refresh} />}
        renderItem={({ item: key, index }) => {
          const def = catalogue.byKey(key)!;
          return (
            <View className={cn('pb-2', gridColumnPadding(index))}>
              <MetricWidget
                def={def}
                value={values.get(key)}
                error={errors.get(key) ?? null}
                loading={summary.isFetching}
                hidden={hidden}
                onPress={() =>
                  router.push({ pathname: '/seller/analytics/metric/[key]', params: { key } })
                }
                editing={
                  editing
                    ? {
                        first: index === 0,
                        last: index === keys.length - 1,
                        onUp: () => setDraft(move(keys, index, index - 1)),
                        onDown: () => setDraft(move(keys, index, index + 1)),
                        onRemove: () => setDraft(keys.filter((k) => k !== key)),
                      }
                    : undefined
                }
                testID={`analytics-widget-${key}`}
              />
            </View>
          );
        }}
      />
    );
  }

  return (
    <Screen padded={false} testID="analytics-screen">
      <TopBar
        title="Analytics"
        testID="analytics-top-bar"
        right={
          <View className="flex-row items-center gap-4">
            <HideAmountsButton />
            <Pressable
              onPress={() => setExporting(true)}
              accessibilityRole="button"
              accessibilityLabel="Export as CSV"
              hitSlop={12}
              testID="analytics-export">
              <Ionicons name="download-outline" size={22} color={colors.text} />
            </Pressable>
          </View>
        }
      />
      <RangeBar onCustom={() => setCustom(true)} />
      <View className="flex-1">{body}</View>
      <AddMetricSheet
        visible={adding}
        onClose={() => setAdding(false)}
        catalogue={catalogue.data ?? []}
        added={keys}
        onAdd={(key) => {
          setDraft([...keys, key]);
          setAdding(false);
        }}
      />
      <ExportSheet visible={exporting} onClose={() => setExporting(false)} />
      <CustomRangeSheet visible={custom} onClose={() => setCustom(false)} />
    </Screen>
  );
}
