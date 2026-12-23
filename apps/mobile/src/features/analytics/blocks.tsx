import Ionicons from '@expo/vector-icons/Ionicons';
import type { AnalyticsSources } from '@nexa/api-contract';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Badge, ErrorState, Skeleton, Text } from '@/components';
import { cn } from '@/lib/cn';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';

import { FunnelChart } from './charts/FunnelChart';
import { Heatmap } from './charts/Heatmap';
import { formatValue } from './format';
import { useRangeQuery } from './range-store';
import { ProcessingCard } from './states';
import {
  isProcessing,
  useAnalyticsFunnel,
  useAnalyticsHeatmap,
  useAnalyticsProducts,
  useAnalyticsSources,
} from './use-analytics';

/** A titled block in a section. */
export function Block({
  title,
  children,
  testID,
}: {
  title: string;
  children: ReactNode;
  testID: string;
}) {
  return (
    <View className="gap-3 px-5 pt-6" testID={testID}>
      <Text accessibilityRole="header" className="text-lg font-display text-text">
        {title}
      </Text>
      {children}
    </View>
  );
}

type QueryLike<T> = {
  data: T | undefined;
  error: unknown;
  isError: boolean;
  refetch: () => unknown;
};

/** Loading, processing, error (offline variant) or the content, for one block's query. */
export function QueryState<T>({
  query,
  testID,
  children,
}: {
  query: QueryLike<T>;
  testID: string;
  children: (data: T) => ReactNode;
}) {
  const online = useOnline();
  if (isProcessing(query.error)) return <ProcessingCard testID={`${testID}-processing`} />;
  if (query.data) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        variant={online ? undefined : 'offline'}
        message={
          online ? ((query.error as { message?: string } | null)?.message ?? undefined) : undefined
        }
        onRetry={() => void query.refetch()}
        testID={`${testID}-error`}
      />
    );
  }
  return <Skeleton className="h-40 w-full" />;
}

export function FunnelBlock({ productId = null }: { productId?: string | null }) {
  const range = useRangeQuery();
  const query = useAnalyticsFunnel(range, productId);
  return (
    <Block title="From view to sale" testID="traffic-funnel-block">
      <QueryState query={query} testID="traffic-funnel">
        {(funnel) =>
          funnel.steps[0]?.value ? (
            <FunnelChart funnel={funnel} testID="traffic-funnel" />
          ) : (
            <Text className="text-sm text-text-muted" testID="traffic-funnel-empty">
              No product views in this range yet.
            </Text>
          )
        }
      </QueryState>
    </Block>
  );
}

function SourcesList({ data, hidden }: { data: AnalyticsSources; hidden: boolean }) {
  if (!data.rows.length) {
    return (
      <Text className="text-sm text-text-muted" testID="traffic-sources-empty">
        No visits in this range yet.
      </Text>
    );
  }
  return (
    <View className="rounded-md border border-border" testID="traffic-sources">
      <View className="flex-row border-b border-border bg-surface-muted px-3 py-2">
        <Text className="flex-1 text-xs font-display text-text">Source</Text>
        <Text className="w-16 text-right text-xs font-display text-text">Views</Text>
        <Text className="w-16 text-right text-xs font-display text-text">Sales</Text>
        <Text className="w-24 text-right text-xs font-display text-text">Revenue</Text>
      </View>
      {data.rows.map((r) => {
        const key = `${r.source}-${r.webPlatform ?? 'all'}`;
        return (
          <View
            key={key}
            className="flex-row items-center border-b border-border px-3 py-2"
            accessible
            accessibilityLabel={`${r.label}: ${formatValue(r.views, 'count')} views, ${formatValue(r.sales, 'count')} sales, ${hidden ? 'amount hidden' : formatValue(r.revenue.amountKobo, 'kobo')}`}
            testID={`traffic-source-${key}`}>
            <Text className="flex-1 text-sm text-text" numberOfLines={1}>
              {r.label}
            </Text>
            <Text className="w-16 text-right text-sm text-text">
              {formatValue(r.views, 'count')}
            </Text>
            <Text className="w-16 text-right text-sm text-text">
              {formatValue(r.sales, 'count')}
            </Text>
            <Text className="w-24 text-right text-sm text-text">
              {formatValue(r.revenue.amountKobo, 'kobo', hidden)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function WebLinks({ links }: { links: AnalyticsSources['webLinks'] }) {
  const items = [
    {
      key: 'visitors',
      label: 'Visited your web links',
      value: formatValue(links.visitors, 'count'),
    },
    { key: 'opened', label: 'Opened the app', value: formatValue(links.openedApp, 'count') },
    {
      key: 'dropped',
      label: 'Left without opening it',
      value: formatValue(links.droppedOff, 'count'),
    },
  ];
  return (
    <View className="gap-2 rounded-lg bg-surface-muted p-4" testID="traffic-web-links">
      {items.map((i) => (
        <View key={i.key} className="flex-row justify-between" testID={`traffic-web-${i.key}`}>
          <Text className="text-sm text-text">{i.label}</Text>
          <Text className="text-sm font-display text-text">{i.value}</Text>
        </View>
      ))}
      {links.openedAppRate !== null ? (
        <Text className="text-xs text-text-muted" testID="traffic-web-rate">
          {formatValue(links.openedAppRate, 'percent')} of web visitors opened the app.
        </Text>
      ) : null}
    </View>
  );
}

export function SourcesBlock({ hidden }: { hidden: boolean }) {
  const range = useRangeQuery();
  const query = useAnalyticsSources(range);
  return (
    <>
      <Block title="Where visitors come from" testID="traffic-sources-block">
        <Badge label="Estimated" className="self-start" testID="traffic-sources-estimated" />
        <QueryState query={query} testID="traffic-sources">
          {(data) => <SourcesList data={data} hidden={hidden} />}
        </QueryState>
        <Text className="text-xs text-text-subtle">
          Views are estimated. Sales and revenue come from your orders.
        </Text>
      </Block>
      {query.data ? (
        <Block title="Your web links" testID="traffic-web-block">
          <WebLinks links={query.data.webLinks} />
        </Block>
      ) : null}
    </>
  );
}

const HEAT_METRICS = [
  { key: 'orders', label: 'Orders' },
  { key: 'gross_sales', label: 'Gross sales' },
] as const;

export function HeatmapBlock({ hidden }: { hidden: boolean }) {
  const range = useRangeQuery();
  const [metric, setMetric] = useState<'orders' | 'gross_sales'>('orders');
  const query = useAnalyticsHeatmap(range, metric);
  return (
    <Block title="When you sell" testID="timing-heatmap-block">
      <View className="flex-row gap-2" accessibilityLabel="Show">
        {HEAT_METRICS.map((m) => (
          <Pressable
            hitSlop={4}
            key={m.key}
            onPress={() => setMetric(m.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: metric === m.key }}
            testID={`timing-metric-${m.key}`}
            className={cn(
              'h-10 justify-center rounded-full border px-4',
              metric === m.key ? 'border-primary bg-primary' : 'border-border bg-surface',
            )}>
            <Text className={cn('text-xs', metric === m.key ? 'text-text-inverse' : 'text-text')}>
              {m.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <QueryState query={query} testID="timing-heatmap">
        {(data) => <Heatmap heatmap={data} hidden={hidden} testID="timing-heatmap" />}
      </QueryState>
    </Block>
  );
}

/** Content engagement: products to open for their drop-off (the server's best sellers first). */
export function ContentProductsBlock() {
  const { colors } = useTheme();
  const range = useRangeQuery();
  const query = useAnalyticsProducts({ ...range, sort: 'sales', order: 'desc' });
  return (
    <Block title="Where buyers stop, by product" testID="content-products-block">
      <QueryState query={query} testID="content-products">
        {(data) => {
          const rows = data.pages[0]?.data.slice(0, 5) ?? [];
          return rows.length ? (
            <View className="rounded-md border border-border">
              {rows.map((r) => (
                <Pressable
                  key={r.productId}
                  onPress={() =>
                    router.push({
                      pathname: '/seller/analytics/product/[id]',
                      params: { id: r.productId },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${r.title}: see how buyers use it`}
                  testID={`content-product-${r.productId}`}
                  className="min-h-12 flex-row items-center gap-2 border-b border-border px-3 py-2 active:opacity-80">
                  <Text className="flex-1 text-sm text-text" numberOfLines={1}>
                    {r.title}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </Pressable>
              ))}
            </View>
          ) : (
            <Text className="text-sm text-text-muted" testID="content-products-empty">
              No products yet.
            </Text>
          );
        }}
      </QueryState>
    </Block>
  );
}
