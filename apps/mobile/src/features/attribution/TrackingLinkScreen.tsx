import Ionicons from '@expo/vector-icons/Ionicons';
import { lightColors } from '@nexa/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import {
  Button,
  CopyButton,
  EmptyState,
  ErrorState,
  IconButton,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { formatValue } from '@/features/analytics/format';
import { HideAmountsButton } from '@/features/analytics/AnalyticsScreen';
import { TrendChart } from '@/features/analytics/charts/TrendChart';
import { RangeBar } from '@/features/analytics/RangeBar';
import { useRangeQuery } from '@/features/analytics/range-store';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { logger } from '@/lib/logger';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { LinkStat } from './TrackingLinksScreen';
import { useArchiveTrackingLink, useTrackingLink } from './use-tracking-links';

const words = copy.detail;
const QR_SIZE = 180;

/** /seller/links/{id}: one link's URL, QR, figures for the range and orders over time. */
export function TrackingLinkScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('vendorAnalytics');
  const { colors } = useTheme();
  const range = useRangeQuery();
  const hidden = useHideAmounts((s) => s.hidden);
  const query = useTrackingLink(id, range);
  const archive = useArchiveTrackingLink();
  const [confirming, setConfirming] = useState(false);
  const link = query.data?.link;

  async function share() {
    if (!link) return;
    try {
      await Share.share(
        Platform.select({
          ios: { message: link.name, url: link.url },
          default: { message: link.url },
        }),
      );
    } catch (error) {
      logger.warn('Share failed', error);
      toast.show('Couldn’t open sharing. Copy the link instead.', 'error');
    }
  }

  function doArchive() {
    archive.mutate(id, {
      onSuccess: () => {
        setConfirming(false);
        toast.show(words.archived, 'success');
      },
      onError: (error) => toast.show(errorMessage(error), 'error'),
    });
  }

  const header = (
    <View className="flex-row items-center gap-2 px-5 py-2">
      <IconButton
        icon="arrow-back"
        accessibilityLabel={copy.back}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/seller/links'))}
        className="-ml-3"
        testID="tracking-link-back"
      />
      <Text
        className="flex-1 font-display text-title uppercase text-text"
        accessibilityRole="header"
        numberOfLines={1}>
        {link?.name ?? copy.title}
      </Text>
      {on ? <HideAmountsButton /> : null}
    </View>
  );

  if (!on) {
    return (
      <Screen testID="tracking-link" edges={['top', 'bottom']} padded={false}>
        {header}
        <EmptyState className="flex-1" icon="link-outline" title={copy.unavailable} />
      </Screen>
    );
  }

  return (
    <Screen
      testID="tracking-link"
      edges={['top', 'bottom']}
      padded={false}
      scroll
      footer={
        link ? (
          <Button
            label={words.share}
            onPress={() => void share()}
            icon={<Ionicons name="share-outline" size={18} color={colors.textInverse} />}
            fullWidth
            testID="tracking-link-share"
          />
        ) : undefined
      }>
      {header}
      <RangeBar comparable={false} testID="tracking-link-range" />
      {query.isPending ? (
        <View className="gap-3 px-5 pt-4" testID="tracking-link-loading">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </View>
      ) : !link ? (
        <ErrorState
          variant={isOfflineError(query.error) ? 'offline' : 'error'}
          message={errorMessage(query.error, words.notFound)}
          onRetry={() => void query.refetch()}
          testID="tracking-link-error"
        />
      ) : (
        <View className="gap-5 px-5 pt-4 pb-8">
          <View className="gap-2">
            <Text className="text-body-sm text-text-muted">
              {link.target.kind === 'store' ? copy.forStore : link.target.title}
            </Text>
            <Text className="text-body-sm text-text" selectable testID="tracking-link-url">
              {link.url}
            </Text>
            <CopyButton
              value={link.url}
              label={words.copy}
              accessibilityLabel={words.copy}
              onCopied={() => toast.show(words.copied, 'success')}
              testID="tracking-link-copy"
            />
          </View>

          <View className="flex-row gap-3 rounded-md border border-border p-4">
            <LinkStat
              label={copy.clicks}
              value={formatValue(link.stats.clicks, 'count')}
              estimated
              testID="tracking-link-clicks"
            />
            <LinkStat
              label={copy.orders}
              value={formatValue(link.stats.orders, 'count')}
              testID="tracking-link-orders"
            />
            <LinkStat
              label={copy.units}
              value={formatValue(link.stats.units, 'count')}
              testID="tracking-link-units"
            />
          </View>
          <View className="rounded-md border border-border p-4">
            <LinkStat
              label={copy.revenue}
              value={formatValue(link.stats.revenue.amountKobo, 'kobo', hidden)}
              testID="tracking-link-revenue"
            />
          </View>

          <View className="gap-2">
            <Text className="font-display text-subheading uppercase text-text">{words.chart}</Text>
            <TrendChart
              points={query.data?.series ?? []}
              unit="count"
              hidden={hidden}
              summary={query.data?.summary ?? ''}
              testID="tracking-link-chart"
            />
            <Text className="text-caption text-text-muted">{copy.exactNote}</Text>
            <Text className="text-caption text-text-muted">{copy.clicksNote}</Text>
          </View>

          <View className="items-center gap-3 rounded-md border border-border p-4">
            <Text className="font-display text-subheading uppercase text-text">{words.qr}</Text>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={`${words.qr}: ${link.name}`}
              testID="tracking-link-qr">
              <QRCode
                value={link.qrUrl}
                size={QR_SIZE}
                // Dark on light in both themes: many scanners can't read an inverted code.
                color={lightColors.text}
                backgroundColor={lightColors.surface}
                quietZone={12}
                ecl="M"
              />
            </View>
            <Text className="text-center text-caption text-text-muted">{words.qrHint}</Text>
          </View>

          {link.archivedAt ? null : (
            <Button
              label={words.archive}
              variant="ghost"
              onPress={() => setConfirming(true)}
              fullWidth
              testID="tracking-link-archive"
            />
          )}
        </View>
      )}
      <Sheet
        visible={confirming}
        onClose={() => setConfirming(false)}
        title={words.archiveTitle}
        testID="tracking-link-archive-sheet">
        <View className="gap-4">
          <Text className="text-body text-text">{words.archiveBody}</Text>
          <Button
            label={words.archiveConfirm}
            variant="destructive"
            onPress={doArchive}
            loading={archive.isPending}
            fullWidth
            testID="tracking-link-archive-confirm"
          />
          <Button
            label={words.cancel}
            variant="ghost"
            onPress={() => setConfirming(false)}
            fullWidth
            testID="tracking-link-archive-cancel"
          />
        </View>
      </Sheet>
    </Screen>
  );
}
