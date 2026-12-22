import Ionicons from '@expo/vector-icons/Ionicons';
import type { EarningsSummary, EarningsTransaction, NoPayoutReason } from '@nexa/api-contract';
import { formatKobo, spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import {
  Button,
  Card,
  Celebration,
  EmptyState,
  ErrorState,
  RefreshControl,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { ShareStoreSheet } from '@/features/stores/ShareStoreSheet';
import { useMyStore } from '@/features/stores/use-my-store';
import { maybeAskForPush } from '@/features/notifications/push-permission';
import { isOfflineError } from '@/lib/api/error-message';
import { secureStorage } from '@/lib/auth/secure-storage';
import { useAnyFlag, useFeatureFlag } from '@/lib/flags';
import { useOnline } from '@/lib/use-online';
import { isSeller } from '@/features/profile/is-seller';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';
import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';
import { InfoButton } from '@/features/guidance/InfoButton';
import { useTheme } from '@/theme/ThemeProvider';
import { useGuideScreen, useScreenVisits, useTipWhen } from '@/features/guidance/guide';
import { GuideTarget } from '@/features/guidance/GuideTarget';

import { AirdropCard } from './AirdropCard';
import { Amount } from './Amount';
import { PayoutGuardCard } from './PayoutGuardCard';
import { copy } from './copy';
import { longDate } from './earnings-ui';
import { useHideAmounts } from './hide-amounts';
import { TransactionRow } from './TransactionRow';
import { useEarningsSummary, useEarningsTransactions, type TxFilter } from './use-earnings';

/** How long after the first sale its celebration card can still show (UI only). */
const FIRST_SALE_CARD_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const FILTERS: TxFilter[] = ['all', 'sale', 'refund', 'payout'];
/** R1: the Tips filter only while the tips flag is on. */
const FILTERS_WITH_TIPS: TxFilter[] = ['all', 'sale', 'tip', 'refund', 'payout'];

/** Where each "no payout" reason sends the seller (the reason itself comes from the server). */
const reasonRoute: Partial<Record<NoPayoutReason, string>> = {
  no_payout_account: '/seller/bank-account',
  tier_limit: '/seller/verification',
  frozen: '/seller/payout-help',
  identity_required: '/seller/verification',
};

/** /seller/earnings — available, pending, paid to date, next payout, and every entry. */
export function EarningsScreen() {
  const online = useOnline();
  const hidden = useHideAmounts((s) => s.hidden);
  const toggleHidden = useHideAmounts((s) => s.toggle);
  const loadHidden = useHideAmounts((s) => s.load);
  const [filter, setFilter] = useState<TxFilter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const r8 = useAnyFlag(['referrals', 'ambassadors']);
  const seller = isSeller(useAuthStore((s) => s.user));
  const saleFilters = useFeatureFlag('tips') ? FILTERS_WITH_TIPS : FILTERS;
  // R8: referral commission and ambassador pay, while either module is on.
  const campaigns = useFeatureFlag('campaigns');
  // R14: campaign pay, while campaigns are on.
  const extra: TxFilter[] = [
    ...(r8 ? (['referral'] as const) : []),
    ...(campaigns ? (['campaign'] as const) : []),
  ];
  // Someone paid only for referrals or campaigns has no sales to filter.
  const filters: TxFilter[] = seller ? [...saleFilters, ...extra] : ['all', ...extra, 'payout'];
  const summary = useEarningsSummary();
  const txs = useEarningsTransactions(filter);
  const store = useMyStore();
  const items = txs.data?.pages.flatMap((p) => p.data) ?? [];
  // Guidance: pending vs available (spotlight, with the server's date), then the eye.
  const visit = useGuideScreen('earnings');
  const visits = useScreenVisits(visit, 'earnings');
  const nextAvailable = summary.data?.nextAvailableAt;
  useTipWhen(visit, 'earnings-pending', !!nextAvailable, {
    date: nextAvailable ? longDate(nextAvailable) : '',
  });
  useTipWhen(visit, 'hide-amounts', visits >= 2 && !!summary.data);

  useEffect(() => {
    void loadHidden();
  }, [loadHidden]);

  // Background refresh failed while we have figures: keep them, say so.
  useEffect(() => {
    if (summary.isRefetchError && summary.data) toast.show(copy.earnings.stale, 'error');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.isRefetchError]);

  if (!summary.data) {
    return (
      <Screen padded={false} edges={['top']} testID="earnings-screen">
        <Header hidden={hidden} onToggle={toggleHidden} />
        {summary.isPending ? (
          <View className="gap-3 px-5 py-4" testID="earnings-loading">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-14 w-full" />
          </View>
        ) : (
          <ErrorState
            variant={!online || isOfflineError(summary.error) ? 'offline' : 'error'}
            message={
              !online || isOfflineError(summary.error)
                ? copy.earnings.offline
                : (summary.error?.message ?? copy.earnings.error)
            }
            onRetry={() => void summary.refetch()}
            retrying={summary.isRefetching}
            testID="earnings-error"
          />
        )}
      </Screen>
    );
  }

  const s = summary.data;
  // Referral earnings can come before any sale (R8), so the list itself decides.
  const nothingYet = !s.firstSale && filter === 'all' && !!txs.data && items.length === 0;

  return (
    <Screen padded={false} edges={['top']} testID="earnings-screen">
      <Header hidden={hidden} onToggle={toggleHidden} />
      <FlashList<EarningsTransaction>
        testID="earnings-list"
        data={items}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={
          <View className="gap-4 px-5 pb-2">
            <FirstSaleCard summary={s} items={items} />
            <AirdropCard />
            <AnnouncementCard screen="earnings" />
            <Balances summary={s} />
            <NextPayout summary={s} />
            {s.tierLimit ? <TierNotice summary={s} /> : null}
            <View className="flex-row gap-2">
              <LinkChip
                icon="cash-outline"
                label={copy.earnings.links.payouts}
                onPress={() => router.push('/seller/payout-history')}
                testID="earnings-link-payouts"
              />
              <LinkChip
                icon="document-text-outline"
                label={copy.earnings.links.statement}
                onPress={() => router.push('/seller/statement')}
                testID="earnings-link-statement"
              />
              {seller ? (
                <LinkChip
                  icon="analytics-outline"
                  label={copy.earnings.links.analytics}
                  onPress={() => router.push('/seller/analytics')}
                  testID="earnings-link-analytics"
                />
              ) : null}
              <LinkChip
                icon="card-outline"
                label={copy.earnings.links.bank}
                onPress={() => router.push('/seller/bank-account')}
                testID="earnings-link-bank"
              />
            </View>
            {seller ? (
              <View className="-my-3 flex-row items-center gap-1">
                <Text className="flex-1 text-xs text-text-muted" testID="earnings-fee-note">
                  {copy.earnings.feeNote(s.feeLabel)}
                </Text>
                <InfoButton explainer="fee" className="-mr-3" testID="earnings-fee-info" />
              </View>
            ) : null}
            {nothingYet ? null : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-2"
                accessibilityRole="tablist">
                {filters.map((f) => (
                  <Pressable
                    key={f}
                    onPress={() => setFilter(f)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: filter === f }}
                    testID={`earnings-filter-${f}`}
                    className={
                      filter === f
                        ? 'rounded-full bg-primary px-5 py-2'
                        : 'rounded-full bg-surface-muted px-5 py-2'
                    }>
                    <Text
                      className={filter === f ? 'text-sm text-text-inverse' : 'text-sm text-text'}>
                      {copy.earnings.filters[f]}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
        }
        ListEmptyComponent={
          nothingYet ? (
            <EmptyState
              icon="sparkles-outline"
              title={seller ? copy.earnings.emptyTitle : copy.earnings.payeeEmptyTitle}
              description={seller ? copy.earnings.emptyBody : copy.earnings.payeeEmptyBody}
              actionLabel={store.data ? copy.earnings.emptyAction : undefined}
              onAction={store.data ? () => setSharing(true) : undefined}
              testID="earnings-empty"
            />
          ) : txs.isPending ? (
            <View className="gap-2 px-5" testID="earnings-tx-loading">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </View>
          ) : txs.isError ? (
            <ErrorState
              variant={isOfflineError(txs.error) ? 'offline' : 'error'}
              onRetry={() => void txs.refetch()}
              testID="earnings-tx-error"
            />
          ) : (
            <Text
              className="px-5 py-6 text-center text-sm text-text-muted"
              testID="earnings-tx-empty">
              {copy.earnings.emptyFilter}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <TransactionRow
            tx={item}
            onPress={() =>
              item.type === 'payout' && item.payoutId
                ? router.push(`/seller/payout-history/${item.payoutId}`)
                : item.type === 'tip' && item.tip
                  ? router.push(`/seller/tips/${item.tip.orderId}` as never)
                  : router.push(`/seller/earnings/${item.id}`)
            }
          />
        )}
        onEndReached={() => {
          if (txs.hasNextPage && !txs.isFetchingNextPage) void txs.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([summary.refetch(), txs.refetch()]);
              setRefreshing(false);
            }}
          />
        }
        contentContainerStyle={{ paddingBottom: spacing[6] }}
      />
      {store.data ? (
        <ShareStoreSheet visible={sharing} onClose={() => setSharing(false)} store={store.data} />
      ) : null}
    </Screen>
  );
}

function Header({ hidden, onToggle }: { hidden: boolean; onToggle: () => void }) {
  const { colors } = useTheme();
  const seller = isSeller(useAuthStore((s) => s.user));
  return (
    <View className="flex-row items-center gap-3 px-5 py-2">
      <Pressable
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace(seller ? '/store' : '/profile')
        }
        accessibilityRole="button"
        accessibilityLabel={copy.common.back}
        hitSlop={12}
        testID="earnings-back">
        <Ionicons name="arrow-back" size={24} color={colors.text} />
      </Pressable>
      <Text accessibilityRole="header" className="flex-1 text-xl font-display text-text">
        {copy.earnings.title}
      </Text>
      <GuideTarget name="earnings-hide-amounts">
        <Pressable
          onPress={onToggle}
          accessibilityRole="switch"
          accessibilityState={{ checked: hidden }}
          accessibilityLabel={hidden ? copy.earnings.show : copy.earnings.hide}
          hitSlop={8}
          testID="earnings-hide-toggle">
          <Ionicons
            name={hidden ? 'eye-off-outline' : 'eye-outline'}
            size={24}
            color={colors.text}
          />
        </Pressable>
      </GuideTarget>
    </View>
  );
}

function Balances({ summary: s }: { summary: EarningsSummary }) {
  return (
    <View className="gap-3" testID="earnings-balances">
      <Card className="gap-2 border-border-strong py-6">
        <Text className="font-display text-overline uppercase text-text-muted">
          {copy.earnings.available}
        </Text>
        <Amount value={s.available} size="xl" animated testID="earnings-available" />
      </Card>
      <View className="flex-row gap-3">
        <GuideTarget name="earnings-pending" className="flex-1">
          <Card className="flex-1 gap-1">
            <View className="-my-3 -mr-3 flex-row items-center justify-between">
              <Text className="font-display text-overline uppercase text-text-muted">
                {copy.earnings.pending}
              </Text>
              <InfoButton explainer="earnings_pending" testID="earnings-pending-info" />
            </View>
            <Amount value={s.pending} size="lg" testID="earnings-pending" />
            <Text className="text-xs text-text-muted" testID="earnings-pending-from">
              {s.nextAvailableAt
                ? copy.earnings.pendingFrom(longDate(s.nextAvailableAt))
                : copy.earnings.pendingNone}
            </Text>
          </Card>
        </GuideTarget>
        <Card className="flex-1 gap-1">
          <Text className="font-display text-overline uppercase text-text-muted">
            {copy.earnings.paidToDate}
          </Text>
          <Amount value={s.paidToDate} size="lg" testID="earnings-paid" />
        </Card>
      </View>
      {/* R9: services the buyer hasn't approved yet (the server sends it only when there is some). */}
      {s.inEscrow ? (
        <Card className="gap-1" testID="earnings-escrow-card">
          <View className="-my-3 -mr-3 flex-row items-center justify-between">
            <Text className="font-display text-overline uppercase text-text-muted">
              {copy.earnings.inEscrow}
            </Text>
            <InfoButton explainer="service_escrow" testID="earnings-escrow-info" />
          </View>
          <Amount value={s.inEscrow} size="lg" testID="earnings-escrow" />
          <Text className="text-xs text-text-muted">{copy.earnings.inEscrowBody}</Text>
        </Card>
      ) : null}
    </View>
  );
}

function NextPayout({ summary: s }: { summary: EarningsSummary }) {
  const { colors } = useTheme();
  if (s.nextPayout) {
    const card = (
      <Card className="flex-row items-center gap-3" testID="earnings-next-payout">
        <Ionicons name="calendar-outline" size={22} color={colors.text} />
        <View className="flex-1">
          <Text className="text-sm font-display text-text">{copy.earnings.nextPayout}</Text>
          <Text className="text-xs text-text-muted" testID="earnings-next-payout-date">
            {copy.earnings.nextPayoutOn(longDate(s.nextPayout.date))}
          </Text>
        </View>
        <Amount value={s.nextPayout.amount} testID="earnings-next-payout-amount" />
        <InfoButton explainer="payouts" className="-my-3 -mr-3" testID="earnings-payouts-info" />
      </Card>
    );
    // F12 Part C: when the team paused this payout, the server says so in its own words.
    return s.nextPayout.notice ? (
      <View className="gap-2">
        {card}
        <Card className="gap-1 border-warning bg-warning-bg" testID="earnings-next-payout-notice">
          <Text className="text-sm text-text">{s.nextPayout.notice}</Text>
        </Card>
      </View>
    ) : (
      card
    );
  }
  if (s.payoutGuard)
    return <PayoutGuardCard guard={s.payoutGuard} testID="earnings-payout-guard" />;
  const reason = s.noPayoutReason;
  const route = reason ? reasonRoute[reason] : undefined;
  const action = reason ? copy.reasonActions[reason] : undefined;
  return (
    <Card className="gap-2 bg-surface-muted" testID={`earnings-no-payout-${reason ?? 'none'}`}>
      <Text className="text-sm font-display text-text">
        {reason ? copy.reasonTitles[reason] : copy.earnings.noPayout}
      </Text>
      {s.noPayoutMessage ? (
        <Text className="text-sm text-text-muted" testID="earnings-no-payout-message">
          {s.noPayoutMessage}
        </Text>
      ) : null}
      {route && action ? (
        <Button
          label={action}
          size="sm"
          className="self-start"
          onPress={() => router.push(route as never)}
          testID="earnings-no-payout-action"
        />
      ) : null}
    </Card>
  );
}

function TierNotice({ summary: s }: { summary: EarningsSummary }) {
  const t = s.tierLimit!;
  const hidden = useHideAmounts((h) => h.hidden);
  const fmt = (m: typeof t.limit) => (hidden ? copy.earnings.hidden : formatKobo(m.amountKobo));
  return (
    <Card className="gap-2 border-warning bg-warning-bg" testID="earnings-tier">
      <Text className="text-sm text-text" testID="earnings-tier-text">
        {copy.tier.notice(t.tier, fmt(t.limit))}
      </Text>
      <Text className="text-xs text-text-muted">
        {copy.tier.received(fmt(t.received), fmt(t.limit))}
      </Text>
      <Button
        label={copy.tier.action(t.tier)}
        size="sm"
        variant="secondary"
        className="self-start"
        onPress={() => router.push('/seller/verification')}
        testID="earnings-tier-action"
      />
    </Card>
  );
}

/** Part 1 flow 3: the first sale, celebrated once (remembered on the phone). */
function FirstSaleCard({
  summary: s,
  items,
}: {
  summary: EarningsSummary;
  items: EarningsTransaction[];
}) {
  const [seen, setSeen] = useState<string | null | undefined>(undefined);
  // When the screen opened: the card's age check must not read the clock while rendering.
  const [openedAt] = useState(() => Date.now());
  useEffect(() => {
    void secureStorage.getFirstSaleSeen().then(setSeen);
  }, []);
  if (!s.firstSale || seen === undefined || seen === s.firstSale.transactionId) return null;
  // Only a recent first sale is a moment: a long-time seller on a new phone (or a reinstall)
  // must not be congratulated on a sale from months ago. The date is the server's.
  if (openedAt - Date.parse(s.firstSale.at) > FIRST_SALE_CARD_DAYS * DAY_MS) return null;
  const tx = items.find((t) => t.id === s.firstSale!.transactionId);
  return (
    <Card className="items-center gap-3 border-border-strong" testID="earnings-first-sale">
      <Celebration
        place="first-sale"
        headline={copy.firstSale.title}
        testID="earnings-first-sale-moment"
      />
      {tx ? (
        <>
          <Text className="text-center text-body text-text">
            {copy.firstSale.body(tx.order?.productTitle ?? '', tx.buyerFirstName)}
          </Text>
          <View className="flex-row items-center gap-1">
            <Amount value={tx.gross} size="sm" tone="muted" />
            <Text className="text-xs text-text-muted">{copy.row.fee}</Text>
            <Amount value={tx.fee} size="sm" tone="muted" />
            <Text className="text-xs text-text-muted">{copy.row.equals}</Text>
            <Amount value={tx.net} size="sm" testID="earnings-first-sale-net" />
          </View>
          {tx.availableAt ? (
            <Text className="text-center text-caption text-text-muted">
              {copy.firstSale.availableOn(longDate(tx.availableAt))}
            </Text>
          ) : null}
        </>
      ) : null}
      {s.nextPayout ? (
        <Text className="text-center text-caption text-text-muted">
          {copy.firstSale.payoutOn(longDate(s.nextPayout.date))}
        </Text>
      ) : null}
      <Button
        label={copy.firstSale.dismiss}
        fullWidth
        onPress={() => {
          setSeen(s.firstSale!.transactionId);
          void secureStorage.setFirstSaleSeen(s.firstSale!.transactionId);
          // F9: right after the first sale is the moment to offer sale notifications.
          void maybeAskForPush('first_sale');
        }}
        testID="earnings-first-sale-dismiss"
      />
    </Card>
  );
}

function LinkChip({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: 'cash-outline' | 'document-text-outline' | 'card-outline' | 'analytics-outline';
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      className="flex-1 items-center gap-1 rounded-md border border-border px-1 py-3">
      <Ionicons name={icon} size={20} color={colors.text} />
      {/* Centred: a long label ("Bank account") wraps on small phones and large text sizes. */}
      <Text className="text-center text-xs text-text">{label}</Text>
    </Pressable>
  );
}
