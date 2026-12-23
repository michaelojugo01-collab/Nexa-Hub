import type { Bundle } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import {
  Avatar,
  Badge,
  BottomBar,
  Button,
  EmptyState,
  ErrorState,
  PriceText,
  Skeleton,
  Text,
} from '@/components';
import { NotAvailableScreen } from '@/features/flags/NotAvailableScreen';
import { BuySheet } from '@/features/checkout/BuySheet';
import { LinkScreenFrame } from '@/features/links/LinkScreenFrame';
import { useReturnTo } from '@/features/stores/return-to';
import { errorCode, errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

import { BundleCover } from './BundleCover';
import { copy } from './copy';
import { usePublicBundle } from './use-bundles';

/**
 * /bundle/[store]/[bundle] (R1): cover, title, price, the server's "Worth" and "Save", every
 * item, the seller, and Buy. Signed-in buyers see what they already own ("You own 2 of 5").
 */
export function BundleScreen() {
  const params = useLocalSearchParams<{ store: string; bundle: string }>();
  const store = (params.store ?? '').toLowerCase();
  const slug = (params.bundle ?? '').toLowerCase();
  const on = useFeatureFlag('bundles');
  const query = usePublicBundle(on ? store : '', slug);
  const signedIn = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);
  const [buying, setBuying] = useState(false);
  const { refetch } = query;

  useEffect(() => {
    if (signedIn && on) void refetch();
  }, [signedIn, on, refetch]);

  if (!on) return <NotAvailableScreen testID="bundle-unavailable" />;

  let body;
  if (query.isError && ['NOT_FOUND', 'FEATURE_OFF'].includes(errorCode(query.error) ?? '')) {
    body = (
      <EmptyState
        className="flex-1"
        icon="albums-outline"
        title={copy.page.unavailable}
        description={copy.page.unavailableBody}
        actionLabel="Visit the store"
        onAction={() => router.replace({ pathname: '/store/[slug]', params: { slug: store } })}
        testID="bundle-unavailable"
      />
    );
  } else if (query.isPending) {
    body = (
      <View className="gap-3 px-5" testID="bundle-loading">
        <Skeleton className="aspect-square w-full rounded-lg" />
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-16 w-full" />
      </View>
    );
  } else if (query.isError) {
    body = (
      <ErrorState
        className="flex-1"
        error={query.error}
        message={errorMessage(query.error)}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
        testID="bundle-error"
      />
    );
  } else {
    body = (
      <BundleView
        bundle={query.data}
        onBuy={() => {
          if (!signedIn) {
            useReturnTo.getState().set(`/bundle/${store}/${slug}`);
            router.push('/welcome');
            return;
          }
          setBuying(true);
        }}
      />
    );
  }

  return (
    <LinkScreenFrame testID="bundle-screen">
      {body}
      {query.data && signedIn ? (
        <BuySheet
          visible={buying}
          onClose={() => setBuying(false)}
          product={{
            kind: 'bundle',
            id: query.data.id,
            title: query.data.title,
            storeName: query.data.seller.name,
            coverUrl: query.data.cover.imageUrls[0] ?? null,
            price: query.data.price,
            note: query.data.viewer?.priceNote ?? null,
          }}
        />
      ) : null}
    </LinkScreenFrame>
  );
}

function BundleView({ bundle, onBuy }: { bundle: Bundle; onBuy: () => void }) {
  const viewer = bundle.viewer;
  return (
    <View className="flex-1" testID="bundle-view">
      <ScrollView contentContainerClassName="gap-5 px-5 pb-8">
        <BundleCover cover={bundle.cover} testID="bundle-cover" />
        <View className="gap-2">
          <Text variant="overline" className="text-text-muted">
            {copy.list.items(bundle.itemCount)}
          </Text>
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {bundle.title}
          </Text>
          <View className="flex-row flex-wrap items-center gap-2">
            <Text className="text-body-sm text-text-muted" testID="bundle-worth">
              {bundle.worthLabel}
            </Text>
            {bundle.savingsLabel ? (
              <Badge
                label={bundle.savingsLabel}
                variant="success"
                icon="pricetag"
                testID="bundle-savings"
              />
            ) : null}
          </View>
          {viewer?.ownershipLabel ? (
            <Badge
              label={viewer.ownershipLabel}
              variant="neutral"
              icon="library"
              className="self-start"
              testID="bundle-ownership"
            />
          ) : null}
          {viewer?.priceNote ? (
            <Text className="text-caption text-text-muted" testID="bundle-price-note">
              {viewer.priceNote}
            </Text>
          ) : null}
        </View>
        {bundle.description ? (
          <Text className="text-body-lg text-text">{bundle.description}</Text>
        ) : null}

        <View className="gap-1" testID="bundle-items">
          <Text variant="label" accessibilityRole="header" className="text-text">
            {copy.page.items}
          </Text>
          {bundle.items.map((item) => (
            <Pressable
              key={item.productId}
              onPress={() => router.push(`/product/${bundle.seller.slug}/${item.slug}` as never)}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}, ${item.typeName}${item.owned ? `, ${copy.page.owned}` : ''}`}
              className="min-h-12 flex-row items-center gap-3 border-b border-border py-3"
              testID={`bundle-item-${item.productId}`}>
              {item.imageUrl ? (
                <Image
                  source={{ uri: item.imageUrl }}
                  contentFit="cover"
                  className="h-14 w-14 rounded-md bg-surface-muted"
                  accessible={false}
                />
              ) : (
                <View className="h-14 w-14 rounded-md bg-surface-muted" />
              )}
              <View className="flex-1">
                <Text className="font-display text-sm text-text" numberOfLines={2}>
                  {item.title}
                </Text>
                <Text className="text-caption text-text-muted">{item.typeName}</Text>
              </View>
              {item.owned ? (
                <Badge label={copy.page.owned} variant="neutral" icon="checkmark" />
              ) : (
                <PriceText amountKobo={item.price.amountKobo} size="sm" />
              )}
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={() =>
            router.push({ pathname: '/store/[slug]', params: { slug: bundle.seller.slug } })
          }
          accessibilityRole="button"
          accessibilityLabel={`Sold by ${bundle.seller.name}. Visit store`}
          className="flex-row items-center gap-3 rounded-lg bg-surface p-4 active:bg-surface-muted"
          testID="bundle-store">
          <Avatar
            name={bundle.seller.name}
            uri={bundle.seller.avatarUrl}
            ring={bundle.seller.verified}
          />
          <Text className="flex-1 font-display text-subheading text-text">
            {bundle.seller.name}
          </Text>
        </Pressable>
      </ScrollView>
      <BottomBar safeBottom className="flex-row items-center gap-4" testID="bundle-bar">
        <PriceText amountKobo={bundle.price.amountKobo} size="lg" testID="bundle-price" />
        <View className="flex-1">
          {viewer?.isOwnBundle ? (
            <Text
              className="rounded-full bg-surface-muted px-5 py-3 text-center text-body-sm text-text-muted"
              testID="bundle-own">
              {copy.page.own}
            </Text>
          ) : viewer?.ownsAll ? (
            <Button
              label={copy.page.openLibrary}
              onPress={() => router.push('/library')}
              fullWidth
              testID="bundle-open-library"
            />
          ) : (
            <Button label={copy.page.buy} onPress={onBuy} fullWidth testID="bundle-buy" />
          )}
        </View>
      </BottomBar>
    </View>
  );
}
