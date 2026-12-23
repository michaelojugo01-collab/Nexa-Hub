import type { ContentEngagement } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Badge, Button, ErrorState, Screen, Skeleton, Text } from '@/components';
import { TopBar } from '@/features/discover/TopBar';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { isApiError } from '@nexa/api-contract';
import { useFeatureFlag } from '@/lib/flags';
import { useOnline } from '@/lib/use-online';

import { HideAmountsButton } from './AnalyticsScreen';
import { Block } from './blocks';
import { DropOffChart } from './charts/DropOffChart';
import { FunnelChart } from './charts/FunnelChart';
import { formatValue } from './format';
import { MetricWidget } from './MetricWidget';
import { VariantRows } from './physical-blocks';
import { ProductTags } from './ProductsTableScreen';
import { RangeBar } from './RangeBar';
import { useRangeQuery } from './range-store';
import { ProcessingCard } from './states';
import { isProcessing, useAnalyticsProduct, useMetricCatalogue } from './use-analytics';

const CONTENT_WORDS: Record<ContentEngagement['contentKind'], string> = {
  pdf: 'read',
  video: 'watched',
  audio: 'listened',
  image: 'viewed',
  file: 'opened',
  link: 'opened',
};

function Engagement({ e }: { e: ContentEngagement }) {
  const word = CONTENT_WORDS[e.contentKind];
  const facts = [
    {
      key: 'opened',
      label: 'Buyers who opened it',
      value: `${formatValue(e.openedBy, 'count')} of ${formatValue(e.buyers, 'count')}`,
    },
    e.averageCompletion !== null
      ? {
          key: 'completion',
          label: `Average ${word}`,
          value: formatValue(e.averageCompletion, 'percent'),
        }
      : null,
    e.medianTimeSpentSec !== null
      ? {
          key: 'time',
          label: 'Typical time spent',
          value: formatValue(e.medianTimeSpentSec, 'seconds'),
        }
      : null,
    e.downloadsUsed !== null && e.downloadLimit !== null
      ? {
          key: 'downloads',
          label: 'Downloads used',
          value: `${formatValue(e.downloadsUsed, 'count')} of ${formatValue(e.downloadLimit, 'count')}`,
        }
      : null,
  ].filter((f) => f !== null);
  return (
    <View className="gap-3" testID="product-engagement">
      <Badge label="Estimated" className="self-start" testID="product-engagement-estimated" />
      <View className="gap-2 rounded-lg bg-surface-muted p-4">
        {facts.map((f) => (
          <View
            key={f.key}
            className="flex-row justify-between"
            testID={`product-engagement-${f.key}`}>
            <Text className="text-sm text-text">{f.label}</Text>
            <Text className="text-sm font-display text-text">{f.value}</Text>
          </View>
        ))}
      </View>
      {e.dropOffLabel ? (
        <Text className="text-base font-display text-text" testID="product-dropoff-label">
          {e.dropOffLabel}
        </Text>
      ) : null}
      {e.dropOff.length ? <DropOffChart engagement={e} testID="product-dropoff" /> : null}
      <Text className="text-xs text-text-subtle">
        From library progress on buyers’ phones. It can’t see what people do outside the app.
      </Text>
    </View>
  );
}

/** One product's analytics: its figures, its funnel and how buyers use what they bought. */
export function ProductAnalyticsScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const online = useOnline();
  const range = useRangeQuery();
  const hidden = useHideAmounts((s) => s.hidden);
  const catalogue = useMetricCatalogue();
  const query = useAnalyticsProduct(id, range);
  const data = query.data;
  const vendor = useFeatureFlag('vendorAnalytics');

  let body: React.ReactNode;
  if (isProcessing(query.error)) {
    body = <ProcessingCard testID="product-processing" />;
  } else if (!data) {
    body = query.isError ? (
      <ErrorState
        error={query.error}
        variant={!online ? 'offline' : undefined}
        title={
          isApiError(query.error) && query.error.code === 'NOT_FOUND'
            ? 'Product not found'
            : undefined
        }
        message={online ? query.error?.message : undefined}
        onRetry={() => void query.refetch()}
        testID="product-error"
      />
    ) : (
      <View className="gap-3 px-5 py-4" testID="product-loading">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-40 w-full" />
      </View>
    );
  } else {
    const p = data.product;
    // R6: a physical product shows its stock and variants instead of how content is used.
    const stats = vendor ? (p.physical ?? null) : null;
    body = (
      <ScrollView contentContainerClassName="pb-10" testID="product-analytics">
        <View className="flex-row items-center gap-3 px-5 pt-4">
          {p.imageUrl ? (
            <Image
              source={{ uri: p.imageUrl }}
              className="h-16 w-16 rounded-md bg-surface-muted"
              contentFit="cover"
              accessible={false}
            />
          ) : null}
          <View className="flex-1 gap-1">
            <Text className="text-lg font-display text-text" testID="product-title">
              {p.title}
            </Text>
            <Text className="text-xs text-text-muted">
              {p.typeName} · {data.range.label}
            </Text>
            <ProductTags row={p} testID="product-tags" />
          </View>
        </View>
        {p.reason ? (
          <Text className="px-5 pt-3 text-sm text-warning" testID="product-reason">
            {p.reason}
          </Text>
        ) : null}
        <View className="flex-row flex-wrap gap-2 px-5 pt-4" testID="product-metrics">
          {data.metrics.map((m) => {
            const def = catalogue.byKey(m.key);
            if (!def) return null;
            return (
              <View key={m.key} className="flex-1 basis-40">
                <MetricWidget
                  def={def}
                  value={m}
                  hidden={hidden}
                  testID={`product-widget-${m.key}`}
                />
              </View>
            );
          })}
        </View>
        <Block title="From view to sale" testID="product-funnel-block">
          {data.funnel.steps[0]?.value ? (
            <FunnelChart funnel={data.funnel} testID="product-funnel" />
          ) : (
            <Text className="text-sm text-text-muted" testID="product-funnel-empty">
              No views of this product in this range yet.
            </Text>
          )}
        </Block>
        {stats ? (
          <Block title="Stock and variants" testID="product-stock-block">
            <Text className="text-body-sm text-text" testID="product-stock">
              {formatValue(stats.stock, 'count')} in stock · {stats.daysLeftLabel}
            </Text>
            <VariantRows stats={stats} hidden={hidden} testID="product-variants" />
            <Button
              label="Open its stock"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/seller/inventory/[id]', params: { id: p.productId } })
              }
              fullWidth
              testID="product-open-stock"
            />
          </Block>
        ) : (
          <Block title="How buyers use it" testID="product-engagement-block">
            {data.engagement ? (
              <Engagement e={data.engagement} />
            ) : (
              <Text className="text-sm text-text-muted" testID="product-engagement-empty">
                Nobody has bought this yet, so there’s nothing to show.
              </Text>
            )}
          </Block>
        )}
      </ScrollView>
    );
  }

  return (
    <Screen padded={false} testID="product-analytics-screen">
      <TopBar title={data?.product.title ?? 'Product'} right={<HideAmountsButton />} />
      <RangeBar />
      {body}
    </Screen>
  );
}
