import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  ErrorState,
  PendingPulse,
  Screen,
  Skeleton,
  SuccessMark,
  Text,
} from '@/components';
import { campusCopy } from '@/features/campus/copy';
import { useFeatureFlag } from '@/lib/flags';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { storeLinkLabel } from '@/lib/store-links';
import { ShareStoreSheet } from '@/features/stores/ShareStoreSheet';
import { launchCopy } from '@/features/launch/copy';
import { LaunchHeader } from '@/features/launch/LaunchHeader';
import { useLaunch } from '@/features/launch/launch-store';
import { useOnboarding } from '@/features/onboarding/use-onboarding';

import { useOwnProduct } from './use-own-product';

/**
 * After publishing: Share product is the main action. In the fast path (`?launch=1`) this is
 * step 3 of 3, with the server's tips on where sharing works best.
 */
export function ProductPublishedScreen() {
  const { id = '', launch } = useLocalSearchParams<{ id: string; launch?: string }>();
  const inLaunch = launch === '1';
  const product = useOwnProduct(id);
  const tips = useOnboarding().data?.shareTips ?? [];
  const [sharing, setSharing] = useState(false);
  const bookingOn = useFeatureFlag('servicesTab');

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
          {inLaunch ? (
            <Button
              label={launchCopy.share.done}
              variant="ghost"
              onPress={() => {
                useLaunch.getState().clear();
                router.dismissTo('/');
              }}
              fullWidth
              testID="product-published-done"
            />
          ) : (
            <Button
              label="Back to my store"
              variant="ghost"
              onPress={() => router.dismissTo('/store')}
              fullWidth
              testID="product-published-store"
            />
          )}
        </View>
      }>
      {inLaunch ? <LaunchHeader step={3} testID="published-launch" /> : null}
      <View className={inLaunch ? 'items-center gap-4 pb-8 pt-8' : 'items-center gap-4 pb-8 pt-16'}>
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
            : p.kind === 'service' && !bookingOn
              ? campusCopy.service.publishedNote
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
      {inLaunch && !inReview && tips.length ? (
        <Card className="mb-4 gap-2" testID="published-share-tips">
          <Text className="font-display text-label uppercase text-text-muted">
            {launchCopy.share.tipsTitle}
          </Text>
          {tips.map((tip) => (
            <View key={tip} className="flex-row gap-2">
              <Text className="text-body text-text-muted" accessible={false}>
                •
              </Text>
              <Text className="flex-1 text-body text-text">{tip}</Text>
            </View>
          ))}
        </Card>
      ) : null}
      {!inReview && !inLaunch ? (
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
