import Ionicons from '@expo/vector-icons/Ionicons';
import type {
  AnalyticsAreas,
  AnalyticsDelivery,
  AttributedSourceRow,
  PhysicalProductStats,
  RestockItem,
} from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Badge, Button, ListItem, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { Block, QueryState } from './blocks';
import { FunnelChart } from './charts/FunnelChart';
import { formatValue } from './format';
import { useRangeQuery } from './range-store';
import {
  useAnalyticsAreas,
  useAnalyticsDelivery,
  useAnalyticsFunnel,
  useAnalyticsRestock,
  useAnalyticsSources,
} from './use-analytics';

/*
 * R6: the blocks of the physical sections (docs/decisions.md 2026-12-21 R6). Every count,
 * share, rate, duration, "days left" and order of rows is the server's; these only draw.
 */

const rate = (value: number | null) => (value === null ? '–' : formatValue(value, 'percent'));

function Fact({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View className="flex-1 gap-1" testID={testID}>
      <Text className="text-caption text-text-muted">{label}</Text>
      <Text className="font-display text-body-sm text-text">{value}</Text>
    </View>
  );
}

function Nothing({ children, testID }: { children: string; testID: string }) {
  return (
    <Text className="text-body-sm text-text-muted" testID={testID}>
      {children}
    </Text>
  );
}

// Products & stock

function RestockRow({ item }: { item: RestockItem }) {
  const { colors } = useTheme();
  const name = item.variantLabel ? `${item.title}, ${item.variantLabel}` : item.title;
  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: '/seller/inventory/[id]', params: { id: item.productId } })
      }
      accessibilityRole="button"
      accessibilityLabel={`${name}: ${item.label}. ${item.stock} in stock`}
      accessibilityHint="Opens its stock"
      testID={`restock-${item.variantId ?? item.productId}`}
      className="min-h-12 flex-row items-center gap-3 border-b border-border py-3 active:opacity-80">
      <View className="flex-1 gap-1">
        <Text className="text-body text-text" numberOfLines={1}>
          {item.title}
        </Text>
        {item.variantLabel ? (
          <Text className="text-body-sm text-text-muted" numberOfLines={1}>
            {item.variantLabel}
          </Text>
        ) : null}
        <Badge
          label={item.label}
          variant={item.tone === 'critical' ? 'error' : 'warning'}
          className="self-start"
        />
      </View>
      <Text className="text-body-sm text-text-muted">{formatValue(item.stock, 'count')} left</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} accessible={false} />
    </Pressable>
  );
}

/** "Restock soon": the server's list; a row opens that item's stock (R4). */
export function RestockBlock() {
  const query = useAnalyticsRestock();
  return (
    <Block title="Restock soon" testID="restock-block">
      <QueryState query={query} testID="restock">
        {(data) => (
          <>
            {data.data.length ? (
              <View>
                {data.data.map((item) => (
                  <RestockRow key={item.variantId ?? item.productId} item={item} />
                ))}
              </View>
            ) : (
              <Nothing testID="restock-empty">Nothing is running low right now.</Nothing>
            )}
            <Text className="text-caption text-text-muted">{data.note}</Text>
            <Button
              label="Open inventory"
              variant="secondary"
              onPress={() => router.push('/seller/inventory')}
              fullWidth
              testID="restock-open-inventory"
            />
          </>
        )}
      </QueryState>
    </Block>
  );
}

/** The way to the sortable table of products and variants. */
export function PhysicalProductsLink() {
  return (
    <View className="px-5 pt-6">
      <ListItem
        title="All products and variants"
        subtitle="Units, stock, days left and returns"
        icon="list-outline"
        onPress={() =>
          router.push({
            pathname: '/seller/analytics/[section]',
            params: { section: 'products', scope: 'physical' },
          })
        }
        last
        testID="physical-products-link"
      />
    </View>
  );
}

/** One product's variants: units, stock, days left, returns (server figures, server order). */
export function VariantRows({
  stats,
  hidden,
  testID,
}: {
  stats: PhysicalProductStats;
  hidden: boolean;
  testID: string;
}) {
  return (
    <View testID={testID}>
      {stats.variants.map((v) => (
        <View
          key={v.variantId}
          className="gap-2 border-t border-border py-3"
          accessible
          accessibilityLabel={`${v.label}: ${v.units} units sold, ${hidden ? 'amount hidden' : formatValue(v.itemSales.amountKobo, 'kobo')}, ${v.stock} in stock, ${v.daysLeftLabel}, return rate ${v.returnRate} percent`}
          testID={`${testID}-${v.variantId}`}>
          <View className="flex-row justify-between gap-2">
            <Text className="flex-1 text-body-sm text-text" numberOfLines={1}>
              {v.label}
            </Text>
            <Text className="font-display text-body-sm text-text">
              {formatValue(v.itemSales.amountKobo, 'kobo', hidden)}
            </Text>
          </View>
          <View className="flex-row gap-2">
            <Fact label="Units" value={formatValue(v.units, 'count')} />
            <Fact label="Stock" value={formatValue(v.stock, 'count')} />
            <Fact label="Days left" value={v.daysLeftLabel} />
            <Fact label="Returns" value={formatValue(v.returnRate, 'percent')} />
          </View>
        </View>
      ))}
    </View>
  );
}

// Customers & areas

function AreaRows({
  data,
  onOpen,
}: {
  data: AnalyticsAreas;
  /** Opens a state's local government areas; null inside a state. */
  onOpen: ((state: string) => void) | null;
}) {
  const { colors } = useTheme();
  return (
    <View testID="areas-list">
      {data.rows.map((r, i) => {
        const label = `${i + 1}. ${r.label}: ${formatValue(r.buyers, 'count')} buyers, ${formatValue(r.orders, 'count')} orders, ${r.share} percent of orders`;
        const content = (
          <>
            <View className="flex-1 gap-1">
              <View className="flex-row justify-between gap-2">
                <Text className="flex-1 text-body-sm text-text" numberOfLines={1}>
                  {r.label}
                </Text>
                <Text className="font-display text-body-sm text-text">
                  {formatValue(r.orders, 'count')} {r.orders === 1 ? 'order' : 'orders'}
                </Text>
              </View>
              <View className="h-2 overflow-hidden rounded-full bg-surface-muted">
                <View className="h-2 rounded-full bg-primary" style={{ width: `${r.share}%` }} />
              </View>
              <View className="flex-row justify-between gap-2">
                <Text className="text-caption text-text-muted">
                  {formatValue(r.buyers, 'count')} {r.buyers === 1 ? 'buyer' : 'buyers'}
                </Text>
                <Text className="text-caption text-text-muted">{rate(r.share)}</Text>
              </View>
            </View>
            {onOpen ? (
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
                accessible={false}
              />
            ) : null}
          </>
        );
        return onOpen ? (
          <Pressable
            key={r.key}
            onPress={() => onOpen(r.key)}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint="Shows its local government areas"
            testID={`area-${r.key}`}
            className="min-h-12 flex-row items-center gap-3 py-2 active:opacity-80">
            {content}
          </Pressable>
        ) : (
          <View
            key={r.key}
            accessible
            accessibilityLabel={label}
            testID={`area-${r.key}`}
            className="flex-row items-center gap-3 py-2">
            {content}
          </View>
        );
      })}
    </View>
  );
}

/** Orders by state as a ranked list with bars; a state opens its LGAs (never more exact). */
export function AreasBlock() {
  const range = useRangeQuery();
  const [state, setState] = useState<string | null>(null);
  const query = useAnalyticsAreas(range, state);
  // While the next list loads, the old one stays: title and rows follow the data shown.
  const inState = query.data ? query.data.state !== null : state !== null;
  const title = inState
    ? `Areas in ${query.data?.stateName ?? 'this state'}`
    : 'Where your buyers are';
  return (
    <Block title={title} testID="areas-block">
      {state ? (
        <Button
          label="All states"
          variant="secondary"
          size="sm"
          onPress={() => setState(null)}
          className="self-start"
          testID="areas-all-states"
        />
      ) : null}
      <QueryState query={query} testID="areas">
        {(data) => (
          <>
            {data.rows.length ? (
              <AreaRows data={data} onOpen={inState ? null : setState} />
            ) : (
              <Nothing testID="areas-empty">No delivered orders in this range yet.</Nothing>
            )}
            {!inState && data.pickupOrders ? (
              <Text className="text-body-sm text-text" testID="areas-pickup">
                {formatValue(data.pickupOrders, 'count')} pickup{' '}
                {data.pickupOrders === 1 ? 'order' : 'orders'}
              </Text>
            ) : null}
            <Text className="text-caption text-text-muted">{data.note}</Text>
          </>
        )}
      </QueryState>
    </Block>
  );
}

// Sources & links

function SourceLine({ row, hidden }: { row: AttributedSourceRow; hidden: boolean }) {
  const revenue = formatValue(row.revenue.amountKobo, 'kobo', hidden);
  return (
    <View
      className="gap-2 border-b border-border py-3"
      accessible
      accessibilityLabel={`${row.label}: ${hidden ? 'amount hidden' : revenue}, ${row.orders} orders, ${row.units} units${row.clicks === null ? '' : `, ${row.clicks} clicks estimated`}${row.conversionRate === null ? '' : `, ${row.conversionRate} percent of clicks became orders, estimated`}`}
      testID={`attributed-${row.source}`}>
      <View className="flex-row justify-between gap-2">
        <Text className="flex-1 text-body text-text" numberOfLines={1}>
          {row.label}
        </Text>
        <Text className="font-display text-body text-text">{revenue}</Text>
      </View>
      <View className="flex-row gap-2">
        <Fact label="Orders" value={formatValue(row.orders, 'count')} />
        <Fact label="Units" value={formatValue(row.units, 'count')} />
        <Fact
          label="Clicks (est.)"
          value={row.clicks === null ? '–' : formatValue(row.clicks, 'count')}
        />
        <Fact label="Conv. (est.)" value={rate(row.conversionRate)} />
      </View>
    </View>
  );
}

/** Orders and money by the source stored on each order (exact), clicks beside them. */
export function AttributedBlock({ hidden }: { hidden: boolean }) {
  const range = useRangeQuery();
  const query = useAnalyticsSources(range);
  return (
    <Block title="Every source" testID="attributed-block">
      <QueryState query={query} testID="attributed">
        {(data) =>
          data.attributed?.length ? (
            <View>
              {data.attributed.map((row) => (
                <SourceLine key={row.source} row={row} hidden={hidden} />
              ))}
            </View>
          ) : (
            <Nothing testID="attributed-empty">No orders in this range yet.</Nothing>
          )
        }
      </QueryState>
      <Text className="text-caption text-text-muted">
        An order counts for the last shared link the buyer opened in the 7 days before it. Orders,
        units and money are exact. Clicks and conversion are estimated.
      </Text>
    </Block>
  );
}

/** The way to the seller’s named links. */
export function TrackingLinksEntry() {
  return (
    <View className="px-5 pt-6">
      <ListItem
        title="Tracking links"
        subtitle="Give each place you share its own link"
        icon="link-outline"
        onPress={() => router.push('/seller/links')}
        last
        testID="tracking-links-entry"
      />
    </View>
  );
}

// Delivery performance

function DeliveryGroups({
  title,
  rows,
  testID,
}: {
  title: string;
  rows: AnalyticsDelivery['byMethod'];
  testID: string;
}) {
  if (!rows.length) return null;
  return (
    <Block title={title} testID={testID}>
      <View>
        {rows.map((r) => (
          <View
            key={r.key}
            className="gap-2 border-b border-border py-3"
            accessible
            accessibilityLabel={`${r.label}: ${r.delivered} delivered, typical time ${r.medianDeliverLabel}, on time ${r.onTimeRate === null ? 'not known' : `${r.onTimeRate} percent`}, ${r.failedAttempts} failed attempts`}
            testID={`${testID}-${r.key}`}>
            <Text className="text-body text-text">{r.label}</Text>
            <View className="flex-row gap-2">
              <Fact label="Delivered" value={formatValue(r.delivered, 'count')} />
              <Fact label="Typical" value={r.medianDeliverLabel} />
              <Fact label="On time" value={rate(r.onTimeRate)} />
              <Fact label="Failed" value={formatValue(r.failedAttempts, 'count')} />
            </View>
          </View>
        ))}
      </View>
    </Block>
  );
}

function DeliveryDetails({ data }: { data: AnalyticsDelivery }) {
  return (
    <>
      {data.tips.length ? (
        <Block title="Tips for faster delivery" testID="delivery-tips">
          {data.tips.map((t) => (
            <View
              key={t.id}
              className="rounded-md bg-surface-muted p-3"
              testID={`delivery-tip-${t.id}`}>
              <Text className="text-body-sm text-text">{t.text}</Text>
            </View>
          ))}
        </Block>
      ) : null}
      <Block title="How long each step takes" testID="delivery-stages">
        <View>
          {data.stages.map((s) => (
            <View
              key={s.key}
              className="gap-2 border-b border-border py-3"
              accessible
              accessibilityLabel={`${s.label}: usually ${s.medianLabel}, 9 in 10 within ${s.p90Label}, ${s.count} orders`}
              testID={`delivery-stage-${s.key}`}>
              <Text className="text-body text-text">{s.label}</Text>
              <View className="flex-row gap-2">
                <Fact label="Usually" value={s.medianLabel} />
                <Fact label="9 in 10 within" value={s.p90Label} />
                <Fact label="Orders" value={formatValue(s.count, 'count')} />
              </View>
            </View>
          ))}
        </View>
        <Text className="text-body-sm text-text" testID="delivery-on-time">
          {data.onTimeLabel}
        </Text>
      </Block>
      <Block title="Who confirmed delivery" testID="delivery-confirmations">
        <View className="flex-row gap-2">
          <Fact
            label="Buyer confirmed"
            value={formatValue(data.confirmed, 'count')}
            testID="delivery-confirmed"
          />
          <Fact
            label="Confirmed automatically"
            value={formatValue(data.autoConfirmed, 'count')}
            testID="delivery-auto-confirmed"
          />
        </View>
      </Block>
      <DeliveryGroups title="By delivery method" rows={data.byMethod} testID="delivery-method" />
      <DeliveryGroups title="By courier" rows={data.byCourier} testID="delivery-courier" />
    </>
  );
}

export function DeliveryBlock() {
  const range = useRangeQuery();
  const query = useAnalyticsDelivery(range);
  return (
    <View className={query.data ? '' : 'px-5 pt-6'} testID="delivery-block">
      <QueryState query={query} testID="delivery">
        {(data) =>
          data.stages.length ? (
            <DeliveryDetails data={data} />
          ) : (
            <View className="px-5 pt-6">
              <Nothing testID="delivery-empty">No deliveries in this range yet.</Nothing>
            </View>
          )
        }
      </QueryState>
    </View>
  );
}

// Cart & checkout

export function CartFunnelBlock() {
  const range = useRangeQuery();
  const query = useAnalyticsFunnel(range, null, 'cart');
  return (
    <Block title="From view to paid" testID="cart-funnel-block">
      <QueryState query={query} testID="cart-funnel">
        {(funnel) =>
          funnel.steps[0]?.value ? (
            <FunnelChart funnel={funnel} testID="cart-funnel" />
          ) : (
            <Nothing testID="cart-funnel-empty">
              No views of your physical products in this range yet.
            </Nothing>
          )
        }
      </QueryState>
      <Text className="text-caption text-text-muted">
        Views and cart adds are estimated. Checkouts and paid orders are counted.
      </Text>
    </Block>
  );
}
