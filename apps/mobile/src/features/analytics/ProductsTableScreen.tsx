import Ionicons from '@expo/vector-icons/Ionicons';
import type { AnalyticsProductRow, AnalyticsProductsQuery } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { spacing } from '@nexa/ui';

import { useRule } from '@/features/guidance/use-explainers';
import { Badge, EmptyState, ErrorState, Input, Screen, Skeleton, Text } from '@/components';
import { TopBar } from '@/features/discover/TopBar';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { cn } from '@/lib/cn';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';

import { HideAmountsButton } from './AnalyticsScreen';
import { formatValue } from './format';
import { VariantRows } from './physical-blocks';
import { RangeBar } from './RangeBar';
import { useRangeQuery } from './range-store';
import { ProcessingCard } from './states';
import { isProcessing, useAnalyticsProducts } from './use-analytics';

type Sort = NonNullable<AnalyticsProductsQuery['sort']>;

const SORTS: { key: Sort; label: string }[] = [
  { key: 'gross', label: 'Gross sales' },
  { key: 'net', label: 'Net' },
  { key: 'sales', label: 'Sales' },
  { key: 'views', label: 'Views' },
  { key: 'conversion', label: 'Conversion' },
  { key: 'refund_rate', label: 'Refund rate' },
  { key: 'title', label: 'Name' },
];

/** R6 (scope=physical): the same table with units, stock, days left and returns. */
const PHYSICAL_SORTS: { key: Sort; label: string }[] = [
  { key: 'item_sales', label: 'Item sales' },
  { key: 'units', label: 'Units' },
  { key: 'stock', label: 'Stock' },
  { key: 'days_left', label: 'Days left' },
  { key: 'return_rate', label: 'Return rate' },
  { key: 'title', label: 'Name' },
];
/** Sorts that start with the smallest first (what needs restocking). */
const ASCENDING: Sort[] = ['title', 'stock', 'days_left'];

export const TAG_LABELS: Record<
  AnalyticsProductRow['tags'][number],
  { label: string; variant: 'success' | 'neutral' | 'warning' }
> = {
  best_seller: { label: 'Best seller', variant: 'success' },
  rising: { label: 'Rising', variant: 'neutral' },
  needs_attention: { label: 'Needs attention', variant: 'warning' },
};

export function ProductTags({ row, testID }: { row: AnalyticsProductRow; testID: string }) {
  if (!row.tags.length) return null;
  return (
    <View className="flex-row flex-wrap gap-1" testID={testID}>
      {row.tags.map((t) => (
        <Badge
          key={t}
          label={TAG_LABELS[t].label}
          variant={TAG_LABELS[t].variant}
          testID={`${testID}-${t}`}
        />
      ))}
    </View>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1">
      <Text className="text-xs text-text-muted">{label}</Text>
      <Text className="text-sm font-display text-text">{value}</Text>
    </View>
  );
}

function ProductRow({ row, hidden }: { row: AnalyticsProductRow; hidden: boolean }) {
  const gross = formatValue(row.gross.amountKobo, 'kobo', hidden);
  const conversion = row.conversionRate === null ? '–' : formatValue(row.conversionRate, 'percent');
  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: '/seller/analytics/product/[id]',
          params: { id: row.productId },
        })
      }
      accessibilityRole="button"
      accessibilityLabel={`${row.title}: gross sales ${hidden ? 'hidden' : gross}, ${row.sales} sales, ${row.views} views estimated, conversion ${conversion} estimated, refund rate ${row.refundRate} percent${row.tags.map((t) => `, ${TAG_LABELS[t].label}`).join('')}`}
      testID={`products-row-${row.productId}`}
      className="gap-3 border-b border-border px-5 py-3 active:opacity-80">
      <View className="flex-row items-center gap-3">
        {row.imageUrl ? (
          <Image
            source={{ uri: row.imageUrl }}
            className="h-12 w-12 rounded-md bg-surface-muted"
            contentFit="cover"
            accessible={false}
          />
        ) : (
          <View className="h-12 w-12 rounded-md bg-surface-muted" />
        )}
        <View className="flex-1 gap-1">
          <Text className="text-base font-display text-text" numberOfLines={1}>
            {row.title}
          </Text>
          <Text className="text-xs text-text-muted">{row.typeName}</Text>
          <ProductTags row={row} testID={`products-row-${row.productId}-tags`} />
        </View>
      </View>
      {row.reason ? (
        <Text className="text-xs text-warning" testID={`products-row-${row.productId}-reason`}>
          {row.reason}
        </Text>
      ) : null}
      <View className="gap-2">
        <View className="flex-row gap-2">
          <Figure label="Gross sales" value={gross} />
          <Figure label="Net" value={formatValue(row.net.amountKobo, 'kobo', hidden)} />
          <Figure label="Sales" value={formatValue(row.sales, 'count')} />
        </View>
        <View className="flex-row gap-2">
          <Figure label="Views (est.)" value={formatValue(row.views, 'count')} />
          <Figure label="Conversion (est.)" value={conversion} />
          <Figure label="Refund rate" value={formatValue(row.refundRate, 'percent')} />
        </View>
      </View>
    </Pressable>
  );
}

/** A physical product (R6): its totals, and its variants when opened. */
function PhysicalRow({ row, hidden }: { row: AnalyticsProductRow; hidden: boolean }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const stats = row.physical;
  if (!stats) return <ProductRow row={row} hidden={hidden} />;
  const sales = formatValue(stats.itemSales.amountKobo, 'kobo', hidden);
  const id = `products-row-${row.productId}`;
  return (
    <View className="border-b border-border px-5 py-3">
      <Pressable
        onPress={() =>
          router.push({
            pathname: '/seller/analytics/product/[id]',
            params: { id: row.productId },
          })
        }
        accessibilityRole="button"
        accessibilityLabel={`${row.title}: item sales ${hidden ? 'hidden' : sales}, ${stats.units} units, ${stats.stock} in stock, ${stats.daysLeftLabel}, return rate ${stats.returnRate} percent`}
        testID={id}
        className="gap-3 active:opacity-80">
        <View className="flex-row items-center gap-3">
          {row.imageUrl ? (
            <Image
              source={{ uri: row.imageUrl }}
              className="h-12 w-12 rounded-md bg-surface-muted"
              contentFit="cover"
              accessible={false}
            />
          ) : (
            <View className="h-12 w-12 rounded-md bg-surface-muted" />
          )}
          <View className="flex-1 gap-1">
            <Text className="font-display text-body text-text" numberOfLines={1}>
              {row.title}
            </Text>
            <ProductTags row={row} testID={`${id}-tags`} />
          </View>
        </View>
        <View className="flex-row gap-2">
          <Figure label="Item sales" value={sales} />
          <Figure label="Units" value={formatValue(stats.units, 'count')} />
          <Figure label="Stock" value={formatValue(stats.stock, 'count')} />
        </View>
        <View className="flex-row gap-2">
          <Figure label="Days left" value={stats.daysLeftLabel} />
          <Figure label="Return rate" value={formatValue(stats.returnRate, 'percent')} />
          <Figure
            label="Sell-through"
            value={stats.sellThrough === null ? '–' : formatValue(stats.sellThrough, 'percent')}
          />
        </View>
      </Pressable>
      {stats.variants.length ? (
        <Pressable
          onPress={() => setOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${open ? 'Hide' : 'Show'} variants of ${row.title}`}
          testID={`${id}-variants-toggle`}
          className="min-h-12 flex-row items-center gap-1">
          <Text className="text-body-sm text-text">{open ? 'Hide variants' : 'Show variants'}</Text>
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.text}
            accessible={false}
          />
        </Pressable>
      ) : null}
      {open ? <VariantRows stats={stats} hidden={hidden} testID={`${id}-variants`} /> : null}
    </View>
  );
}

/**
 * Products (F11): every product with its figures. The server sorts, searches and pages; the
 * app shows rows in the server's order and never re-sorts them.
 */
export function ProductsTableScreen({ scope = 'all' }: { scope?: 'all' | 'physical' }) {
  const daysLeft = useRule('days_left');
  const physical = scope === 'physical';
  const { colors } = useTheme();
  const online = useOnline();
  const range = useRangeQuery();
  const hidden = useHideAmounts((s) => s.hidden);
  const [text, setText] = useState('');
  const q = useDebouncedValue(text.trim(), 300);
  const [sort, setSort] = useState<Sort>(physical ? 'item_sales' : 'gross');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const query = useAnalyticsProducts({
    ...range,
    sort,
    order,
    q: q || undefined,
    ...(physical ? { scope } : {}),
  });
  const rows = query.data?.pages.flatMap((p) => p.data) ?? [];

  const pickSort = (key: Sort) => {
    if (key === sort) setOrder((o) => (o === 'desc' ? 'asc' : 'desc'));
    else {
      setSort(key);
      setOrder(ASCENDING.includes(key) ? 'asc' : 'desc');
    }
  };

  const header = (
    <View className="gap-3 px-5 pb-2 pt-4">
      <Input
        label="Search your products"
        value={text}
        onChangeText={setText}
        placeholder="Product name"
        autoCorrect={false}
        returnKeyType="search"
        testID="products-search"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
        accessibilityLabel="Sort by">
        {(physical ? PHYSICAL_SORTS : SORTS).map((s) => {
          const selected = s.key === sort;
          return (
            <Pressable
              hitSlop={4}
              key={s.key}
              onPress={() => pickSort(s.key)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Sort by ${s.label}${selected ? (order === 'desc' ? ', highest first' : ', lowest first') : ''}`}
              testID={`products-sort-${s.key}`}
              className={cn(
                'h-10 flex-row items-center gap-1 rounded-full border px-4',
                selected ? 'border-primary bg-primary' : 'border-border bg-surface',
              )}>
              <Text className={cn('text-xs', selected ? 'text-text-inverse' : 'text-text')}>
                {s.label}
              </Text>
              {selected ? (
                <Ionicons
                  name={order === 'desc' ? 'arrow-down' : 'arrow-up'}
                  size={12}
                  color={colors.textInverse}
                />
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <Text className="text-xs text-text-subtle">
        {physical
          ? ['Item sales leave out delivery.', daysLeft].filter(Boolean).join(' ')
          : 'Views and conversion are estimated. Sales, money and refunds come from your orders.'}
      </Text>
    </View>
  );

  let body: React.ReactNode;
  if (isProcessing(query.error)) {
    body = <ProcessingCard testID="products-processing" />;
  } else if (query.isPending) {
    body = (
      <View className="gap-3 px-5 py-4" testID="products-loading">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </View>
    );
  } else if (query.isError && !query.data) {
    body = (
      <ErrorState
        error={query.error}
        variant={online ? undefined : 'offline'}
        message={online ? query.error?.message : undefined}
        onRetry={() => void query.refetch()}
        testID="products-error"
      />
    );
  } else if (!rows.length) {
    body = q ? (
      <EmptyState
        icon="search-outline"
        title="No products match"
        description={`Nothing called “${q}”. Try another name.`}
        testID="products-no-match"
      />
    ) : (
      <EmptyState
        icon="pricetag-outline"
        title="No products yet"
        description="Add a product to your store and its figures will show up here."
        testID="products-empty"
      />
    );
  } else {
    body = (
      <FlashList
        testID="products-list"
        data={rows}
        keyExtractor={(r) => r.productId}
        renderItem={({ item }) =>
          physical ? (
            <PhysicalRow row={item} hidden={hidden} />
          ) : (
            <ProductRow row={item} hidden={hidden} />
          )
        }
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <ActivityIndicator className="py-4" color={colors.textMuted} />
          ) : query.isFetchNextPageError ? (
            <Pressable
              onPress={() => void query.fetchNextPage()}
              accessibilityRole="button"
              testID="products-more-retry"
              className="items-center py-4">
              <Text className="text-sm text-error">Couldn’t load more. Tap to try again.</Text>
            </Pressable>
          ) : null
        }
        contentContainerStyle={{ paddingBottom: spacing[10] }}
      />
    );
  }

  return (
    <Screen padded={false} testID="analytics-section-products">
      <TopBar
        title={physical ? 'Products and variants' : 'Products'}
        right={<HideAmountsButton />}
      />
      <RangeBar />
      {header}
      {body}
    </Screen>
  );
}
