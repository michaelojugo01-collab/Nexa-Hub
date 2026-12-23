import type { LibraryItem } from '@nexa/api-contract';
import { router, type Href } from 'expo-router';
import { View } from 'react-native';

import { useRule } from '@/features/guidance/use-explainers';
import { ListItem, Sheet, Text } from '@/components';
import { copy as disputeCopy } from '@/features/disputes/copy';
import { copy as reviewCopy } from '@/features/reviews/copy';
import { useFeatureFlag } from '@/lib/flags';

import { DownloadControls } from './DownloadControls';
import { kindAction, reportStatusWords } from './library-ui';

/**
 * "⋯" on a library item: open, download, devices, Report a problem with the order (refund
 * or help: Phase 5's shortcut, two taps from the Library) and Report this content.
 */
export function LibraryItemSheet({
  item,
  onClose,
  onOpen,
  onReport,
}: {
  item: LibraryItem | null;
  onClose: () => void;
  onOpen: (item: LibraryItem) => void;
  onReport: (item: LibraryItem) => void;
}) {
  const deviceLimit = useRule('device_limit');
  const reviewsOn = useFeatureFlag('reviews');
  return (
    <Sheet
      visible={!!item}
      onClose={onClose}
      title={item?.product.title}
      testID="library-item-sheet">
      {item ? (
        <View className="gap-2 pb-2">
          {!item.product.onSale ? (
            <Text className="text-xs text-text-muted" testID="library-item-sheet-not-on-sale">
              No longer on sale. You keep access because you bought it.
            </Text>
          ) : null}
          {item.status === 'active' ? (
            <>
              <ListItem
                icon="open-outline"
                title={kindAction[item.contentKind]}
                onPress={() => onOpen(item)}
                testID="library-item-sheet-open"
              />
              {item.accessMode === 'DOWNLOAD_LIMITED' ? (
                <View className="py-2">
                  <DownloadControls item={item} testID="sheet-download" />
                </View>
              ) : null}
              {item.contentKind !== 'link' ? (
                <ListItem
                  icon="phone-portrait-outline"
                  title="Devices"
                  subtitle={deviceLimit}
                  onPress={() => {
                    onClose();
                    router.push(`/library/${item.id}/devices`);
                  }}
                  testID="library-item-sheet-devices"
                />
              ) : null}
            </>
          ) : null}
          {item.orderId && reviewsOn ? (
            <ListItem
              icon="star-outline"
              title={reviewCopy.prompt.action}
              onPress={() => {
                const orderId = item.orderId!;
                onClose();
                router.push(`/account/reviews?write=${encodeURIComponent(orderId)}` as Href);
              }}
              testID="library-item-sheet-review"
            />
          ) : null}
          {item.orderId ? (
            <ListItem
              icon="help-buoy-outline"
              title={disputeCopy.report.button}
              subtitle={disputeCopy.report.fromLibrary}
              onPress={() => {
                const orderId = item.orderId!;
                onClose();
                router.push({
                  pathname: '/orders/[id]/report',
                  params: { id: orderId, from: 'library' },
                });
              }}
              testID="library-item-sheet-problem"
            />
          ) : null}
          <ListItem
            icon="flag-outline"
            title="Report this content"
            subtitle={item.report ? reportStatusWords[item.report.status] : undefined}
            onPress={() => onReport(item)}
            testID="library-item-sheet-report"
            last
          />
        </View>
      ) : null}
    </Sheet>
  );
}
