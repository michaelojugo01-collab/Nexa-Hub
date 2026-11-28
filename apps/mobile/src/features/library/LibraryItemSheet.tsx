import type { LibraryItem } from '@nexa/api-contract';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { ListItem, Sheet } from '@/components';

import { DownloadControls } from './DownloadControls';
import { kindAction, reportStatusWords } from './library-ui';

/** "⋯" on a library item: open, download, devices, report. */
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
                  subtitle="Up to 2 devices per item"
                  onPress={() => {
                    onClose();
                    router.push(`/library/${item.id}/devices`);
                  }}
                  testID="library-item-sheet-devices"
                />
              ) : null}
            </>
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
