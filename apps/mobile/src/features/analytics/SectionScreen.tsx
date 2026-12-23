import { spacing } from '@nexa/ui';
import type { AnalyticsDimension, AnalyticsSection, MetricDef } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { EmptyState, ErrorState, Screen, Skeleton, Text } from '@/components';
import { TopBar } from '@/features/discover/TopBar';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { useFeatureFlag } from '@/lib/flags';
import { useOnline } from '@/lib/use-online';

import { HideAmountsButton } from './AnalyticsScreen';
import { BreakdownBars } from './charts/BreakdownBars';
import { StackedBars } from './charts/StackedBars';
import { TrendChart } from './charts/TrendChart';
import { formatValue } from './format';
import { MetricWidget } from './MetricWidget';
import { Block, ContentProductsBlock, FunnelBlock, HeatmapBlock, SourcesBlock } from './blocks';
import { InsightsStrip } from './InsightsStrip';
import {
  AreasBlock,
  AttributedBlock,
  CartFunnelBlock,
  DeliveryBlock,
  PhysicalProductsLink,
  RestockBlock,
  TrackingLinksEntry,
} from './physical-blocks';
import { RangeBar } from './RangeBar';
import { useRangeQuery } from './range-store';
import { NotAvailableScreen } from '@/features/flags/NotAvailableScreen';

import { SECTIONS, sectionTitle } from './sections';
import { ProductsTableScreen } from './ProductsTableScreen';
import { EmptyAnalytics, OfflineNote, ProcessingCard } from './states';
import {
  isProcessing,
  useAnalyticsBreakdown,
  useAnalyticsCustomers,
  useAnalyticsInsights,
  useAnalyticsSummary,
  useAnalyticsTimeseries,
  useDismissInsight,
  useMetricCatalogue,
} from './use-analytics';

type Extra =
  | 'customers'
  | 'funnel'
  | 'sources'
  | 'heatmap'
  | 'content-products'
  // R6 (physical)
  | 'physical-customers'
  | 'physical-products'
  | 'restock'
  | 'areas'
  | 'attributed'
  | 'tracking-links'
  | 'delivery'
  | 'cart-funnel';
type Plan = {
  /** The main chart's metric; null for none, undefined for the section's first metric. */
  chart?: string | null;
  breakdowns: { metric: string; by: AnalyticsDimension; title: string }[];
  extras?: Extra[];
};

/** What each section leads with: its main chart, breakdowns and its own blocks. */
const PLAN: Partial<Record<AnalyticsSection, Plan>> = {
  revenue: {
    chart: 'net_earnings',
    breakdowns: [
      { metric: 'gross_sales', by: 'product', title: 'Gross sales by product' },
      { metric: 'gross_sales', by: 'payment_method', title: 'Gross sales by payment method' },
    ],
  },
  sales: {
    chart: 'orders',
    breakdowns: [
      { metric: 'payments_attempted', by: 'payment_status', title: 'Payments by status' },
      { metric: 'orders', by: 'payment_method', title: 'Orders by payment method' },
      { metric: 'orders', by: 'content_type', title: 'Orders by content type' },
      { metric: 'abandoned_value', by: 'product', title: 'Money left on the table, by product' },
    ],
  },
  customers: { chart: 'new_buyers', breakdowns: [], extras: ['customers'] },
  traffic: {
    chart: 'store_views',
    breakdowns: [
      { metric: 'product_views', by: 'product', title: 'Product views by product' },
      { metric: 'web_link_visitors', by: 'web_platform', title: 'Web link visitors by platform' },
    ],
    extras: ['funnel', 'sources'],
  },
  timing: { chart: null, breakdowns: [], extras: ['heatmap'] },
  content: {
    chart: 'content_opens',
    breakdowns: [{ metric: 'content_opens', by: 'product', title: 'Opens by product' }],
    extras: ['content-products'],
  },
  // R6: only for stores with physical products, while `vendorAnalytics` is on.
  physical_sales: {
    chart: 'px_gross_sales',
    breakdowns: [
      { metric: 'px_item_sales', by: 'product', title: 'Item sales by product' },
      { metric: 'px_orders', by: 'delivery_method', title: 'Orders by delivery method' },
    ],
    extras: ['physical-products'],
  },
  stock: { chart: null, breakdowns: [], extras: ['restock', 'physical-products'] },
  areas: { chart: 'px_buyers', breakdowns: [], extras: ['areas', 'physical-customers'] },
  sources_links: {
    chart: null,
    breakdowns: [{ metric: 'px_gross_sales', by: 'attributed_source', title: 'Revenue by source' }],
    extras: ['tracking-links', 'attributed'],
  },
  returns: {
    chart: 'px_returns',
    breakdowns: [
      { metric: 'px_returns', by: 'return_reason', title: 'Why buyers return items' },
      { metric: 'px_returns', by: 'product', title: 'Returns by product' },
      { metric: 'px_refunded', by: 'product', title: 'Refunded, by product' },
    ],
  },
  delivery: { chart: null, breakdowns: [], extras: ['delivery'] },
  cart: { chart: 'px_add_to_cart', breakdowns: [], extras: ['cart-funnel'] },
  // Release modules: shown only when their flag is on (the catalogue drops their metrics).
  subscriptions: { breakdowns: [] },
  tips: { breakdowns: [] },
  referrals: { breakdowns: [] },
  physical: { breakdowns: [] },
  services: { chart: 'service_income', breakdowns: [] },
};

type Row =
  | { kind: 'insights'; key: string }
  | { kind: 'chart'; key: string }
  | { kind: 'metrics'; key: string }
  | { kind: 'breakdown'; key: string; metric: string; by: AnalyticsDimension; title: string }
  | { kind: Extra; key: string };

function MainChart({ def, hidden }: { def: MetricDef; hidden: boolean }) {
  const range = useRangeQuery();
  const online = useOnline();
  const series = useAnalyticsTimeseries(def.key, range);
  return (
    <Block title={def.name} testID="section-chart">
      {isProcessing(series.error) ? (
        <ProcessingCard testID="section-processing" />
      ) : series.data ? (
        <TrendChart
          points={series.data.points}
          previous={series.data.previous}
          unit={def.unit}
          hidden={hidden}
          summary={series.data.summary}
          testID="section-trend"
        />
      ) : series.isError ? (
        <ErrorState
          error={series.error}
          variant={online ? undefined : 'offline'}
          message={online ? series.error?.message : undefined}
          onRetry={() => void series.refetch()}
          testID="section-chart-error"
        />
      ) : (
        <Skeleton className="h-40 w-full" />
      )}
    </Block>
  );
}

function SectionMetrics({ defs, hidden }: { defs: MetricDef[]; hidden: boolean }) {
  const range = useRangeQuery();
  const summary = useAnalyticsSummary(
    defs.map((d) => d.key),
    range,
  );
  const values = new Map(summary.data?.metrics.map((m) => [m.key, m]) ?? []);
  const errors = new Map(summary.data?.errors.map((e) => [e.key, e]) ?? []);
  return (
    <View className="flex-row flex-wrap gap-2 px-5 pt-4" testID="section-metrics">
      {defs.map((def) => (
        <View key={def.key} className="flex-1 basis-1/3">
          <MetricWidget
            def={def}
            value={values.get(def.key)}
            error={
              errors.get(def.key) ??
              (summary.isError && !summary.data
                ? {
                    key: def.key,
                    code: 'ERROR',
                    message: summary.error?.message ?? 'Couldn’t load',
                  }
                : null)
            }
            loading={summary.isFetching}
            hidden={hidden}
            onPress={() =>
              router.push({ pathname: '/seller/analytics/metric/[key]', params: { key: def.key } })
            }
            testID={`section-widget-${def.key}`}
          />
        </View>
      ))}
    </View>
  );
}

function Breakdown({
  metric,
  by,
  title,
  def,
  hidden,
}: {
  metric: string;
  by: AnalyticsDimension;
  title: string;
  def: MetricDef;
  hidden: boolean;
}) {
  const range = useRangeQuery();
  const query = useAnalyticsBreakdown(metric, by, range);
  return (
    <Block title={title} testID={`section-breakdown-${metric}-${by}`}>
      {query.data ? (
        query.data.rows.length ? (
          <BreakdownBars
            rows={query.data.rows}
            unit={def.unit}
            hidden={hidden}
            summary={`${title}: ${query.data.rows.map((r) => `${r.label} ${r.share}%`).join(', ')}.`}
            testID={`breakdown-${metric}-${by}`}
          />
        ) : (
          <Text className="text-sm text-text-muted">Nothing in this range yet.</Text>
        )
      ) : query.isError ? (
        <Text className="text-sm text-error" testID={`breakdown-${metric}-${by}-error`}>
          {query.error?.message}
        </Text>
      ) : (
        <Skeleton className="h-24 w-full" />
      )}
    </Block>
  );
}

/** The server's tips for one section (R6), dismissible like the overview's. */
function SectionInsights({ section }: { section: AnalyticsSection }) {
  const range = useRangeQuery();
  const insights = useAnalyticsInsights(range, section);
  const dismiss = useDismissInsight();
  return (
    <InsightsStrip
      insights={insights.data ?? []}
      onDismiss={(id) => dismiss.mutate(id)}
      onOpen={(metric) =>
        router.push({ pathname: '/seller/analytics/metric/[key]', params: { key: metric } })
      }
    />
  );
}

function Customers({ hidden, scope }: { hidden: boolean; scope?: 'physical' }) {
  const range = useRangeQuery();
  const query = useAnalyticsCustomers(range, scope);
  if (!query.data) {
    return query.isError ? (
      <Text className="px-5 pt-6 text-sm text-error">{query.error?.message}</Text>
    ) : (
      <View className="px-5 pt-6">
        <Skeleton className="h-40 w-full" />
      </View>
    );
  }
  const c = query.data;
  return (
    <>
      <Block title="New and returning buyers" testID="customers-new-returning">
        <StackedBars
          buckets={c.newVsReturning.map((b) => ({
            start: b.start,
            label: b.label,
            a: b.new,
            b: b.returning,
          }))}
          names={['New', 'Returning']}
          summary={`New and returning buyers, ${c.range.label.toLowerCase()}.`}
          testID="customers-chart"
        />
      </Block>
      <Block title="Top buyers" testID="customers-top">
        {c.topBuyers.length ? (
          c.topBuyers.map((b, i) => (
            <View
              key={b.buyerRef}
              className="flex-row items-center justify-between border-b border-border py-2"
              accessible
              accessibilityLabel={`${i + 1}. ${b.firstName}, ${b.orders} orders, ${hidden ? 'amount hidden' : formatValue(b.spend.amountKobo, 'kobo')}`}
              testID={`top-buyer-${i}`}>
              <View>
                <Text className="text-base text-text">
                  {b.firstName} <Text className="text-text-muted">{b.buyerRef}</Text>
                </Text>
                <Text className="text-xs text-text-muted">
                  {b.orders === 1 ? '1 order' : `${b.orders} orders`}
                </Text>
              </View>
              <Text className="text-base font-display text-text">
                {formatValue(b.spend.amountKobo, 'kobo', hidden)}
              </Text>
            </View>
          ))
        ) : (
          <Text className="text-sm text-text-muted">No buyers in this range yet.</Text>
        )}
        <Text className="text-xs text-text-subtle">
          Buyers are shown by first name and a short reference only, to protect their privacy.
        </Text>
      </Block>
    </>
  );
}

/** A section of analytics: its main chart, its figures and its breakdowns. */
export function SectionScreen() {
  const { section = '', scope } = useLocalSearchParams<{ section: string; scope?: string }>();
  const vendor = useFeatureFlag('vendorAnalytics');
  return section === 'products' ? (
    <ProductsTableScreen scope={vendor && scope === 'physical' ? 'physical' : 'all'} />
  ) : (
    <MetricSection section={section} />
  );
}

/** A section built from the metric catalogue (everything except the products table). */
function MetricSection({ section }: { section: string }) {
  const catalogue = useMetricCatalogue();
  const hidden = useHideAmounts((s) => s.hidden);
  const plan = PLAN[section as AnalyticsSection];
  const known = SECTIONS.find((s) => s.key === section && s.built);
  const defs = catalogue.data?.filter((m) => m.section === section) ?? [];
  const chartKey = plan?.chart === undefined ? defs[0]?.key : plan.chart;
  const chartDef = chartKey ? catalogue.byKey(chartKey) : undefined;
  const online = useOnline();
  const range = useRangeQuery();
  // R6 sections: one "being prepared", "new store" or offline note for the whole section.
  const summary = useAnalyticsSummary(
    defs.map((d) => d.key),
    range,
    !!known?.physical,
  );

  // An address that isn't a section at all.
  if (!known && !SECTIONS.some((s) => s.key === section)) return <NotAvailableScreen />;

  if (!known || !plan || (catalogue.data && !defs.length && !known.standalone)) {
    return (
      <Screen padded={false} testID="analytics-section">
        <TopBar title={sectionTitle(section)} />
        <EmptyState
          title="Not available yet"
          description="This part of your analytics is coming soon."
          testID="analytics-section-unavailable"
        />
      </Screen>
    );
  }

  const breakdowns = plan.breakdowns
    .filter((b) => catalogue.byKey(b.metric))
    .map((b) => ({ kind: 'breakdown' as const, key: `${b.metric}-${b.by}`, ...b }));
  const extras = (plan.extras ?? []).map((kind) => ({ kind, key: kind }));
  const rows: Row[] = [
    ...(known.physical ? [{ kind: 'insights' as const, key: 'insights' }] : []),
    ...(chartDef ? [{ kind: 'chart' as const, key: 'chart' }] : []),
    ...(defs.length ? [{ kind: 'metrics' as const, key: 'metrics' }] : []),
    // R6 sections lead with their split (revenue by source), then the detail.
    ...(known.physical ? [...breakdowns, ...extras] : [...extras, ...breakdowns]),
  ];

  return (
    <Screen padded={false} testID={`analytics-section-${section}`}>
      <TopBar title={known.title} right={<HideAmountsButton />} />
      <RangeBar />
      {catalogue.isPending ? (
        <View className="px-5 py-4">
          <Skeleton className="h-40 w-full" />
        </View>
      ) : known.physical && isProcessing(summary.error) ? (
        <ProcessingCard testID="section-processing" />
      ) : known.physical && summary.data && !summary.data.hasActivity ? (
        <EmptyAnalytics />
      ) : (
        <FlashList
          data={rows}
          testID="section-list"
          ListHeaderComponent={
            known.physical && !online && summary.data ? (
              <OfflineNote asOf={summary.data.dataAsOf} />
            ) : null
          }
          keyExtractor={(r) => r.key}
          getItemType={(r) => r.kind}
          contentContainerStyle={{ paddingBottom: spacing[10] }}
          renderItem={({ item }) => {
            switch (item.kind) {
              case 'insights':
                return <SectionInsights section={known.key} />;
              case 'chart':
                return <MainChart def={chartDef!} hidden={hidden} />;
              case 'metrics':
                return <SectionMetrics defs={defs} hidden={hidden} />;
              case 'breakdown': {
                const def = catalogue.byKey(item.metric);
                return def ? (
                  <Breakdown
                    metric={item.metric}
                    by={item.by}
                    title={item.title}
                    def={def}
                    hidden={hidden}
                  />
                ) : null;
              }
              case 'customers':
                return <Customers hidden={hidden} />;
              case 'funnel':
                return <FunnelBlock />;
              case 'sources':
                return <SourcesBlock hidden={hidden} />;
              case 'heatmap':
                return <HeatmapBlock hidden={hidden} />;
              case 'content-products':
                return <ContentProductsBlock />;
              case 'physical-customers':
                return <Customers hidden={hidden} scope="physical" />;
              case 'physical-products':
                return <PhysicalProductsLink />;
              case 'restock':
                return <RestockBlock />;
              case 'areas':
                return <AreasBlock />;
              case 'attributed':
                return <AttributedBlock hidden={hidden} />;
              case 'tracking-links':
                return <TrackingLinksEntry />;
              case 'delivery':
                return <DeliveryBlock />;
              case 'cart-funnel':
                return <CartFunnelBlock />;
            }
          }}
        />
      )}
    </Screen>
  );
}
