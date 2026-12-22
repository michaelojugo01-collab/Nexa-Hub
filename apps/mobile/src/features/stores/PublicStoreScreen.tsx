import { spacing } from '@nexa/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Post, ProductSummary, Store } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import {
  Appear,
  Button,
  EmptyState,
  ErrorState,
  ProductCard,
  Screen,
  Skeleton,
  StoreHeader,
  Text,
} from '@/components';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { StudentBadge } from '@/features/campus/StudentBadge';
import { cn } from '@/lib/cn';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { copy as chatCopy } from '@/features/chat/copy';
import { StartChatButton } from '@/features/chat/StartChatButton';
import { StoreBundles } from '@/features/bundles/BundleLists';
import { copy as postCopy } from '@/features/memberships/copy';
import { PostCard } from '@/features/memberships/PostCard';
import { StoreMemberships } from '@/features/memberships/StoreMemberships';
import { useStorePosts } from '@/features/memberships/use-fan-posts';
import { TipButton } from '@/features/tips/TipButton';
import { TopSupportersCard } from '@/features/tips/TopSupportersCard';
import { copy as reviewCopy } from '@/features/reviews/copy';
import { ReviewsSection } from '@/features/reviews/ReviewsSection';
import { StoreBadges } from '@/features/reviews/StoreBadges';
import { RatingLabel } from '@/features/reviews/Stars';
import { useTheme } from '@/theme/ThemeProvider';

import { ShareStoreSheet } from './ShareStoreSheet';
import { AffiliateBadgeChip } from '@/features/referrals/AffiliateBadgeChip';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { useFollowStore } from './use-follow-store';
import { useStore } from './use-store';
import { useStoreProducts } from './use-store-products';
import { track } from '@/lib/analytics';
import { parseSource } from '@/lib/events/source';
import { useGuideScreen, useTipWhen } from '@/features/guidance/guide';
import { GuideTarget } from '@/features/guidance/GuideTarget';
import { useGuidance } from '@/lib/guidance/store';

type Tab = 'products' | 'posts' | 'services' | 'reviews' | 'about';

type Item =
  | { kind: 'header'; key: string }
  | { kind: 'tabs'; key: string }
  | { kind: 'product'; key: string; product: ProductSummary; index: number }
  | { kind: 'state'; key: string; state: 'loading' | 'empty' | 'error' }
  | { kind: 'about'; key: string }
  | { kind: 'reviews'; key: string }
  | { kind: 'post'; key: string; post: Post; index: number }
  | { kind: 'more'; key: string };

const memberSince = (iso: string) =>
  new Date(iso).toLocaleDateString('en-NG', { month: 'long', year: 'numeric' });

/** Public store page: /store/{slug} (also opened by nexahub://store/{slug}). */
export function PublicStoreScreen() {
  const params = useLocalSearchParams<{ slug: string; as?: string; src?: string }>();
  const slug = (params.slug ?? '').toLowerCase();
  const store = useStore(slug);

  // F11: one store view per store per visit (the server drops the owner's own views).
  const viewed = useRef<string | null>(null);
  const loadedStore = store.data;
  useEffect(() => {
    if (!loadedStore || viewed.current === loadedStore.id || loadedStore.isOwner) return;
    viewed.current = loadedStore.id;
    track('store_view', { storeId: loadedStore.id, source: parseSource(params.src) });
  }, [loadedStore, params.src]);
  const redirectTo = store.data?.redirectTo;

  // Old slug: the server says where the store lives now; replace the route (no back to it).
  useEffect(() => {
    if (!redirectTo || redirectTo === slug || !store.data) return;
    queryClient.setQueryData(queryKeys.store(redirectTo), { ...store.data, redirectTo: null });
    router.replace({
      pathname: '/store/[slug]',
      params: { slug: redirectTo, ...(params.as ? { as: params.as } : {}) },
    });
  }, [redirectTo, slug, store.data, params.as]);

  let body;
  if (store.isPending || (redirectTo && redirectTo !== slug)) {
    body = <StoreSkeleton />;
  } else if (store.isError) {
    const code = errorCode(store.error);
    body =
      code === 'STORE_PRIVATE' ? (
        <EmptyState
          className="flex-1"
          icon="lock-closed-outline"
          title="This store is private"
          description="The seller has hidden this store for now. Check back later."
          testID="store-private"
        />
      ) : code === 'NOT_FOUND' ? (
        <EmptyState
          className="flex-1"
          icon="help-circle-outline"
          title="Store not found"
          description="This link doesn’t match any store. Check the spelling, or ask the seller for their link."
          actionLabel="Go home"
          onAction={() => router.replace('/')}
          testID="store-not-found"
        />
      ) : (
        <ErrorState
          className="flex-1"
          variant={isOfflineError(store.error) ? 'offline' : 'error'}
          message={errorMessage(store.error)}
          onRetry={() => void store.refetch()}
          retrying={store.isFetching}
          testID="store-load-error"
        />
      );
  } else {
    body = <StoreBody store={store.data} asBuyer={params.as === 'buyer'} />;
  }

  return (
    <Screen padded={false} testID="public-store">
      <TopBar />
      <View className="flex-1">{body}</View>
    </Screen>
  );
}

function TopBar() {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center px-5 py-2">
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={12}
        testID="store-back">
        <Ionicons name="arrow-back" size={24} color={colors.text} />
      </Pressable>
    </View>
  );
}

function StoreSkeleton() {
  return (
    <View className="gap-3" testID="store-loading" accessibilityLabel="Loading store">
      <Skeleton className="h-32 w-full" />
      <View className="gap-3 px-5">
        <Skeleton className="h-24 w-24 rounded-full" />
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-4 w-3/4" />
      </View>
    </View>
  );
}

function StoreBody({ store, asBuyer }: { store: Store; asBuyer: boolean }) {
  const { colors } = useTheme();
  const levels = useFeatureFlag('earnerLevels');
  const servicesEnabled = useFeatureFlag('services');
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const postsOn = useFeatureFlag('memberships');
  const reviewsOn = useFeatureFlag('reviews');
  // `?tab=posts` opens the Posts tab (R3: straight to members-only posts after joining).
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(postsOn && tabParam === 'posts' ? 'posts' : 'products');
  const [sharing, setSharing] = useState(false);
  const follow = useFollowStore(store.slug);
  const products = useStoreProducts(
    store.slug,
    tab === 'products' || (servicesEnabled && tab === 'services'),
    // R9: the Services tab is the same list, only services.
    tab === 'services' ? 'service' : undefined,
  );
  const posts = useStorePosts(postsOn && tab === 'posts' ? store.slug : '');
  const owner = store.isOwner && !asBuyer;
  // Guidance: "Follow to see their new products on Home" from the second store opened.
  const visit = useGuideScreen('store_page');
  useEffect(() => {
    if (visit !== null) useGuidance.getState().noteStore(store.slug);
  }, [visit, store.slug]);
  const storesSeen = useGuidance((s) => s.seenStores.length);
  useTipWhen(
    visit,
    'follow-store',
    signedIn && !store.isOwner && !store.isFollowing && storesSeen >= 2,
  );

  // Back from signing up to follow (?follow=1): follow once, then drop the param.
  const { follow: followParam } = useLocalSearchParams<{ follow?: string }>();
  const resumed = useRef(false);
  useEffect(() => {
    if (followParam !== '1' || !signedIn || resumed.current) return;
    resumed.current = true;
    if (!store.isFollowing && !store.isOwner) follow.mutate({ storeId: store.id, follow: true });
    router.setParams({ follow: undefined });
  }, [followParam, signedIn, store, follow]);

  function onFollow() {
    if (!signedIn) {
      // Sign up, then back here and the follow happens (?follow=1).
      promptSignUp('follow', `/store/${store.slug}?follow=1`);
      return;
    }
    follow.mutate({ storeId: store.id, follow: !store.isFollowing });
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: 'products', label: 'Products' },
    ...(postsOn ? [{ key: 'posts' as const, label: postCopy.fanPosts.heading }] : []),
    ...(servicesEnabled ? [{ key: 'services' as const, label: 'Services' }] : []),
    ...(reviewsOn ? [{ key: 'reviews' as const, label: reviewCopy.list.title }] : []),
    { key: 'about', label: 'About' },
  ];

  const items: Item[] = [
    { kind: 'header', key: 'header' },
    { kind: 'tabs', key: 'tabs' },
  ];
  if (tab === 'products' || tab === 'services') {
    const all = products.data?.pages.flatMap((p) => p.data) ?? [];
    if (products.isPending) items.push({ kind: 'state', key: 'loading', state: 'loading' });
    else if (products.isError && all.length === 0)
      items.push({ kind: 'state', key: 'error', state: 'error' });
    else if (all.length === 0) items.push({ kind: 'state', key: 'empty', state: 'empty' });
    else {
      all.forEach((p, index) => items.push({ kind: 'product', key: p.id, product: p, index }));
      if (products.isFetchingNextPage) items.push({ kind: 'more', key: 'more' });
    }
  } else if (tab === 'posts') {
    // R3: as this viewer sees them; locked ones show the server's teaser and action.
    const all = posts.data?.pages.flatMap((p) => p.data) ?? [];
    if (posts.isPending) items.push({ kind: 'state', key: 'posts-loading', state: 'loading' });
    else if (posts.isError) items.push({ kind: 'state', key: 'posts-error', state: 'error' });
    else if (all.length === 0) items.push({ kind: 'state', key: 'posts-empty', state: 'empty' });
    else {
      all.forEach((p, index) => items.push({ kind: 'post', key: p.id, post: p, index }));
      if (posts.isFetchingNextPage) items.push({ kind: 'more', key: 'more' });
    }
  } else if (tab === 'reviews') {
    items.push({ kind: 'reviews', key: 'reviews' });
  } else {
    items.push({ kind: 'about', key: 'about' });
  }

  return (
    <>
      <FlashList<Item>
        testID="store-list"
        data={items}
        numColumns={2}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        overrideItemLayout={(layout, item) => {
          if (item.kind !== 'product') layout.span = 2;
        }}
        onEndReached={() => {
          if (tab === 'posts' && posts.hasNextPage && !posts.isFetchingNextPage) {
            void posts.fetchNextPage();
          }
          if (
            (tab === 'products' || tab === 'services') &&
            products.hasNextPage &&
            !products.isFetchingNextPage
          ) {
            void products.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingBottom: spacing[6] }}
        renderItem={({ item }) => {
          switch (item.kind) {
            case 'header':
              return (
                <View>
                  <StoreHeader
                    name={store.name}
                    slug={store.slug}
                    location={store.location}
                    bio={store.bio}
                    avatarUrl={store.avatar?.medium ?? store.avatarUrl}
                    coverUrl={store.banner?.large ?? store.coverUrl}
                    followerCount={store.followerCount}
                    productCount={store.productCount}
                    verified={store.verified}
                    studentBadge={
                      store.studentBadge ? <StudentBadge badge={store.studentBadge} info /> : null
                    }
                    badge={<AffiliateBadgeChip badge={store.affiliateBadge} />}
                    level={levels ? store.earnerLevel : null}
                    badges={store.badges ? <StoreBadges badges={store.badges} /> : undefined}
                    following={store.isFollowing}
                    onFollowPress={store.isOwner ? undefined : onFollow}
                    wrapFollow={(b) => <GuideTarget name="store-follow">{b}</GuideTarget>}
                    action={
                      owner ? (
                        <Button
                          label="Edit store"
                          size="sm"
                          variant="secondary"
                          onPress={() => router.push('/seller/edit')}
                          testID="store-edit"
                        />
                      ) : undefined
                    }
                    testID="store-header"
                  />
                  {reviewsOn && store.ratingSummary?.minimumReached ? (
                    <Pressable
                      className="self-start px-5 pt-3"
                      onPress={() => setTab('reviews')}
                      accessibilityRole="button"
                      accessibilityLabel={store.ratingSummary.headline}
                      hitSlop={12}
                      testID="store-rating">
                      <RatingLabel
                        rating={{
                          average: store.ratingSummary.average,
                          count: store.ratingSummary.count,
                          label: store.ratingSummary.headline,
                        }}
                      />
                    </Pressable>
                  ) : null}
                  <View className="flex-row items-center gap-3 px-5 pt-3">
                    {store.category ? (
                      <Text className="text-sm text-text-muted" testID="store-category">
                        {store.category.name}
                      </Text>
                    ) : null}
                    <View className="flex-1" />
                    {!store.isOwner ? (
                      <TipButton storeSlug={store.slug} storeName={store.name} testID="store-tip" />
                    ) : null}
                    {signedIn && !store.isOwner ? (
                      <StartChatButton
                        to={{ storeSlug: store.slug }}
                        label={chatCopy.start.messageStore}
                        size="sm"
                        testID="store-message"
                      />
                    ) : null}
                    <Pressable
                      onPress={() => setSharing(true)}
                      accessibilityRole="button"
                      accessibilityLabel="Share store"
                      hitSlop={8}
                      testID="store-share">
                      <Ionicons name="share-outline" size={22} color={colors.text} />
                    </Pressable>
                  </View>
                  {store.isOwner && asBuyer ? (
                    <Text
                      className="mx-5 mt-3 rounded-md bg-surface-muted px-3 py-2 text-sm text-text-muted"
                      testID="store-viewing-as-buyer">
                      You’re viewing your store as a buyer sees it.
                    </Text>
                  ) : null}
                  <StoreMemberships storeSlug={store.slug} storeName={store.name} />
                  <TopSupportersCard storeSlug={store.slug} />
                  <StoreBundles storeSlug={store.slug} />
                </View>
              );
            case 'tabs':
              return (
                <View
                  className="mt-4 flex-row border-b border-border px-5"
                  accessibilityRole="tablist">
                  {tabs.map((t) => (
                    <Pressable
                      key={t.key}
                      onPress={() => setTab(t.key)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: tab === t.key }}
                      testID={`store-tab-${t.key}`}
                      className={cn(
                        'mr-6 border-b-2 py-3',
                        tab === t.key ? 'border-primary' : 'border-transparent',
                      )}>
                      <Text
                        className={cn(
                          'text-base font-display',
                          tab === t.key ? 'text-text' : 'text-text-muted',
                        )}>
                        {t.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              );
            case 'product':
              return (
                <Appear
                  index={item.index}
                  className={cn('pt-4', item.index % 2 === 0 ? 'pl-5 pr-1.5' : 'pl-1.5 pr-5')}>
                  <ProductCard
                    testID={`store-product-${item.product.id}`}
                    title={item.product.title}
                    storeName={item.product.store.name}
                    priceKobo={item.product.price.amountKobo}
                    compareAtKobo={item.product.compareAtPrice?.amountKobo}
                    priceLabel={
                      item.product.pricing?.mode === 'pwyw' ? item.product.pricing.label : null
                    }
                    imageUrl={item.product.imageUrl}
                    priceFrom={item.product.priceFrom}
                    availability={item.product.availability}
                    rating={item.product.rating}
                    typeLabel={item.product.typeName}
                    studentLabel={item.product.store.studentBadge?.label}
                    featured={item.product.featured}
                  />
                </Appear>
              );
            case 'post':
              return (
                <Appear index={item.index} className="px-5 pt-4">
                  <PostCard
                    post={item.post}
                    returnTo={`/store/${store.slug}?tab=posts`}
                    testID={`store-post-${item.post.id}`}
                  />
                </Appear>
              );
            case 'more':
              return (
                <View className="items-center py-4">
                  <ActivityIndicator color={colors.textMuted} />
                </View>
              );
            case 'reviews':
              return (
                <View className="px-5 pt-4">
                  <ReviewsSection
                    kind="store"
                    id={store.slug}
                    summary={store.ratingSummary}
                    testID="store-reviews"
                  />
                </View>
              );
            case 'about':
              return (
                <View className="gap-4 px-5 pt-4" testID="store-about">
                  <AboutRow label="About" value={store.bio ?? 'No bio yet.'} />
                  <AboutRow label="Category" value={store.category?.name ?? '—'} />
                  <AboutRow label="Member since" value={memberSince(store.createdAt)} />
                  {store.location ? <AboutRow label="Location" value={store.location} /> : null}
                </View>
              );
            case 'state':
              if (tab === 'posts') {
                if (item.state === 'loading') {
                  return (
                    <View className="gap-3 px-5 pt-4" testID="store-posts-loading">
                      <Skeleton className="h-32 w-full rounded-lg" />
                      <Skeleton className="h-32 w-full rounded-lg" />
                    </View>
                  );
                }
                if (item.state === 'error') {
                  return (
                    <ErrorState
                      variant={isOfflineError(posts.error) ? 'offline' : 'error'}
                      message={errorMessage(posts.error)}
                      onRetry={() => void posts.refetch()}
                      retrying={posts.isFetching}
                      testID="store-posts-error"
                    />
                  );
                }
                return (
                  <EmptyState
                    icon="newspaper-outline"
                    title={postCopy.fanPosts.empty}
                    description={postCopy.fanPosts.emptyBody}
                    testID="store-posts-empty"
                  />
                );
              }
              if (item.state === 'loading') {
                return (
                  <View className="flex-row gap-3 px-5 pt-4" testID="store-products-loading">
                    <Skeleton className="aspect-square flex-1 rounded-lg" />
                    <Skeleton className="aspect-square flex-1 rounded-lg" />
                  </View>
                );
              }
              if (item.state === 'error') {
                return (
                  <ErrorState
                    variant={isOfflineError(products.error) ? 'offline' : 'error'}
                    message={errorMessage(products.error)}
                    onRetry={() => void products.refetch()}
                    retrying={products.isFetching}
                    testID="store-products-error"
                  />
                );
              }
              return (
                <EmptyState
                  icon="pricetag-outline"
                  title={tab === 'services' ? 'No services yet' : 'No products yet'}
                  description={
                    !owner
                      ? 'Check back soon.'
                      : tab === 'services'
                        ? 'Offer your work in packages. You’re paid when the buyer approves it.'
                        : 'Add your first product to start selling.'
                  }
                  actionLabel={
                    !owner ? undefined : tab === 'services' ? 'Offer a service' : 'Add product'
                  }
                  onAction={
                    owner
                      ? () =>
                          router.push(
                            tab === 'services'
                              ? '/seller/products/new?q=service'
                              : '/seller/products/new',
                          )
                      : undefined
                  }
                  testID="store-products-empty"
                />
              );
          }
        }}
      />
      <ShareStoreSheet visible={sharing} onClose={() => setSharing(false)} store={store} />
    </>
  );
}

function AboutRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-1">
      <Text className="text-xs uppercase text-text-muted">{label}</Text>
      <Text className="text-base text-text">{value}</Text>
    </View>
  );
}
