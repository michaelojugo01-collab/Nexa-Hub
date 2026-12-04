import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  ErrorState,
  PendingPulse,
  Screen,
  Skeleton,
  SuccessMark,
  Text,
} from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { storeLinkLabel } from '@/lib/store-links';
import { ShareStoreSheet } from '@/features/stores/ShareStoreSheet';

import { useOwnProduct } from './use-own-product';

/** After publishing: Share product is the main action. */
export function ProductPublishedScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const product = useOwnProduct(id);
  const [sharing, setSharing] = useState(false);

  if (product.isPending) {
    return (
      <Screen testID="product-published-loading">
        <Skeleton className="mt-16 h-40 w-full rounded-lg" />
      </Screen>
    );
  }
  if (product.isError) {
    return (
      <Screen testID="product-published-error">
        <ErrorState
          className="flex-1"
          variant={isOfflineError(product.error) ? 'offline' : 'error'}
          message={errorMessage(product.error)}
          onRetry={() => void product.refetch()}
        />
      </Screen>
    );
  }
  const p = product.data;
  const inReview = p.state === 'pending_review';
  const link = `${storeLinkLabel(p.store.slug)}/${p.slug}`;

  const viewProduct = () =>
    router.push({
      pathname: '/product/[store]/[product]',
      params: { store: p.store.slug, product: p.slug },
    });

  return (
    <Screen
      testID="product-published"
      edges={['top', 'bottom']}
      scroll
      footer={
        <View className="gap-2">
          {inReview ? (
            <Button
              label="Add another product"
              onPress={() => router.replace('/seller/products/new')}
              fullWidth
              testID="product-published-another"
            />
          ) : (
            <Button
              label="Share product"
              onPress={() => setSharing(true)}
              fullWidth
              testID="product-published-share"
            />
          )}
          <Button
            label="Back to my store"
            variant="ghost"
            onPress={() => router.dismissTo('/store')}
            fullWidth
            testID="product-published-store"
          />
        </View>
      }>
      <View className="items-center gap-4 pb-8 pt-16">
        {inReview ? (
          <PendingPulse icon="time-outline" testID="product-published-pending" />
        ) : (
          <SuccessMark size={80} testID="product-published-mark" />
        )}
        <Text accessibilityRole="header" className="text-center text-title font-display text-text">
          {inReview ? 'Sent for review' : 'Your product is live'}
        </Text>
        <Text className="text-center text-subheading font-display text-text">{p.title}</Text>
        <Text className="text-center text-body text-text-muted" testID="product-published-note">
          {inReview
            ? 'Our team checks listings like this one before they go on sale. We’ll let you know.'
            : p.visibility === 'unlisted'
              ? 'It’s unlisted: only people with the link can find it. Share the link with your buyers.'
              : 'It’s in your store now. Share the link on WhatsApp, Instagram and your status.'}
        </Text>
        {!inReview ? (
          <Text
            className="rounded-full bg-surface px-4 py-2 text-center text-body-sm text-text"
            selectable
            testID="product-published-link">
            {link}
          </Text>
        ) : null}
      </View>
      {!inReview ? (
        <View className="gap-2">
          <Button
            label="View product"
            variant="secondary"
            onPress={viewProduct}
            fullWidth
            testID="product-published-view"
          />
          <Button
            label="Add another product"
            variant="ghost"
            onPress={() => router.replace('/seller/products/new')}
            fullWidth
            testID="product-published-another"
          />
        </View>
      ) : null}
      <ShareStoreSheet
        visible={sharing}
        onClose={() => setSharing(false)}
        store={p.store}
        product={{ slug: p.slug, title: p.title }}
      />
    </Screen>
  );
}
