import type { LibraryItem } from '@nexa/api-contract';
import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';

import { Card, EmptyState, Screen } from '@/components';
import { formatBytes } from '@/features/products/product-ui';

import { DownloadControls } from './DownloadControls';
import { totalDownloadedBytes, useDownloadStore } from './downloads';
import { ItemHeader } from './ItemHeader';
import { LibraryItemRow } from './LibraryItemRow';
import { cachedLibraryItem } from './use-library';

/** Everything downloaded (or downloading) on this phone, and the space it uses. */
export function DownloadsScreen() {
  const byId = useDownloadStore((s) => s.entries);
  const entries = Object.values(byId);
  const used = entries.length ? totalDownloadedBytes() : 0;
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="downloads-screen">
      <ItemHeader
        title="Downloads"
        subtitle={entries.length ? `${formatBytes(used)} on this phone` : null}
        testID="downloads-header"
      />
      {!entries.length ? (
        <EmptyState
          icon="cloud-download-outline"
          title="Nothing downloaded yet"
          description="Download items from your library to open them without internet. They stay inside Nexa Hub."
          testID="downloads-empty"
        />
      ) : (
        <ScrollView contentContainerClassName="pb-8">
          <Text className="px-4 py-3 text-xs text-text-muted">
            Downloads are saved inside Nexa Hub only, not in your phone’s Downloads folder. Deleting
            one frees space but doesn’t give the download back.
          </Text>
          {entries.map((e) => {
            const item = (cachedLibraryItem(e.entitlementId) ?? e.item) as LibraryItem;
            return (
              <View key={e.entitlementId} testID={`downloads-entry-${e.entitlementId}`}>
                <LibraryItemRow
                  item={item}
                  onPress={() => router.push(`/library/${e.entitlementId}`)}
                />
                <Card className="mx-4 my-2">
                  <DownloadControls item={item} testID={`downloads-${e.entitlementId}`} />
                </Card>
              </View>
            );
          })}
        </ScrollView>
      )}
    </Screen>
  );
}
