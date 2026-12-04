import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorState, Screen, Skeleton, SuccessMark, Text } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { storeLinkLabel } from '@/lib/store-links';

import { PayoutReminder } from './PayoutReminder';
import { ShareStoreSheet } from './ShareStoreSheet';
import { useMyStore } from './use-my-store';

/** After publishing: Share store is the main action. */
export function StorePublishedScreen() {
  const store = useMyStore();
  const [sharing, setSharing] = useState(false);

  if (store.isPending) {
    return (
      <Screen testID="store-published-loading">
        <Skeleton className="mt-16 h-40 w-full rounded-lg" />
      </Screen>
    );
  }
  if (store.isError || !store.data) {
    return (
      <Screen testID="store-published-error">
        <ErrorState
          className="flex-1"
          variant={isOfflineError(store.error) ? 'offline' : 'error'}
          message={store.isError ? errorMessage(store.error) : 'We couldn’t find your store.'}
          onRetry={() => void store.refetch()}
          retrying={store.isFetching}
        />
      </Screen>
    );
  }
  const data = store.data;

  return (
    <Screen
      testID="store-published"
      edges={['top', 'bottom']}
      scroll
      footer={
        <View className="gap-2">
          <Button
            label="Share store"
            onPress={() => setSharing(true)}
            fullWidth
            testID="store-published-share"
          />
          <Button
            label="Go to dashboard"
            variant="ghost"
            onPress={() => router.dismissTo('/store')}
            fullWidth
            testID="store-published-dashboard"
          />
        </View>
      }>
      <View className="items-center gap-4 pb-8 pt-16">
        <SuccessMark size={80} testID="store-published-mark" />
        <Text accessibilityRole="header" className="text-center text-title font-display text-text">
          Your store is live
        </Text>
        <Text className="text-center text-subheading font-display text-text">{data.name}</Text>
        <Text className="text-center text-body text-text-muted">
          Share your link on WhatsApp, Instagram and your status so buyers can find you.
        </Text>
        <Text
          className="rounded-full bg-surface px-4 py-2 text-center text-body-sm text-text"
          selectable
          testID="store-published-link">
          {storeLinkLabel(data.slug)}
        </Text>
      </View>
      <View className="gap-4">
        <Button
          label="View my store"
          variant="secondary"
          onPress={() => router.push({ pathname: '/store/[slug]', params: { slug: data.slug } })}
          fullWidth
          testID="store-published-view"
        />
        <PayoutReminder />
      </View>
      <ShareStoreSheet visible={sharing} onClose={() => setSharing(false)} store={data} />
    </Screen>
  );
}
