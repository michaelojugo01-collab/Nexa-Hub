import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { Button, EmptyState } from '@/components';
import { ShareStoreSheet } from '@/features/stores/ShareStoreSheet';
import { useMyStore } from '@/features/stores/use-my-store';
import { useTheme } from '@/theme/ThemeProvider';

/** DATA_NOT_READY: the server is still preparing the figures (checks again by itself). */
export function ProcessingCard({ testID = 'analytics-processing' }: { testID?: string }) {
  const { colors } = useTheme();
  return (
    <View
      className="mx-4 mt-4 items-center gap-2 rounded-lg bg-surface-muted p-6"
      testID={testID}
      accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.textMuted} />
      <Text className="text-center text-base font-semibold text-text">
        Your numbers are being prepared
      </Text>
      <Text className="text-center text-sm text-text-muted">
        This usually takes a few minutes. We’ll update this page by itself.
      </Text>
    </View>
  );
}

/** A new store: what they will see here, and the one thing that gets numbers moving. */
export function EmptyAnalytics() {
  const store = useMyStore().data ?? null;
  const [sharing, setSharing] = useState(false);
  return (
    <View testID="analytics-empty">
      <EmptyState
        icon="analytics-outline"
        title="Your numbers will show up here"
        description="Sales, earnings, buyers, store views and where your visitors come from, as soon as people visit your store. Share your link to get started."
      />
      {store ? (
        <View className="px-6">
          <Button
            label="Share your store"
            onPress={() => setSharing(true)}
            fullWidth
            testID="analytics-empty-share"
          />
          <ShareStoreSheet visible={sharing} onClose={() => setSharing(false)} store={store} />
        </View>
      ) : null}
    </View>
  );
}

/** Offline: the figures shown are the last ones loaded. */
export function OfflineNote({ asOf }: { asOf: string }) {
  const time = new Date(asOf).toLocaleString('en-GB', {
    timeZone: 'Africa/Lagos',
    hour: '2-digit',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
  });
  return (
    <View className="mx-4 mt-3 rounded-md bg-surface-muted px-3 py-2" testID="analytics-offline">
      <Text className="text-xs text-text-muted">You’re offline. Figures as of {time}.</Text>
    </View>
  );
}
