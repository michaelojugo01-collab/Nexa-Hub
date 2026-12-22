import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, EmptyState, ErrorState, Skeleton, Text } from '@/components';
import { AlsoInBundles } from '@/features/bundles/BundleLists';
import { BuySheet } from '@/features/checkout/BuySheet';
import { FollowSeller } from '@/features/campus/FollowSeller';
import { track } from '@/lib/analytics';
import { parseSource } from '@/lib/events/source';
import { setAttributionEntry } from '@/features/attribution/attribution-store';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { LinkScreenFrame } from '@/features/links/LinkScreenFrame';
import { usePublicProduct } from '@/features/links/use-public-product';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { TrustSheet } from '@/features/guidance/TrustSheet';
import { useTrustGate } from '@/features/guidance/use-trust-gate';
import { useAuthStore } from '@/stores/auth-store';
import { copy as chatCopy } from '@/features/chat/copy';
import { StartChatButton } from '@/features/chat/StartChatButton';

import { PhysicalBuyerView } from '@/features/physical/PhysicalBuyerView';
import { CartButton } from '@/features/cart/CartButton';

import { ReviewsSection } from '@/features/reviews/ReviewsSection';

import { ProductBuyerView } from './ProductBuyerView';

/**
 * Buyer product page (/product/{store}/{product}; web links /{store}/{product} open here).
 * Live public and unlisted products open; unpublished ones say "No longer available".
 */
export function ProductScreen() {
  const params = useLocalSearchParams<{
    store: string;
    product: string;
    buy?: string;
    src?: string;
  }>();
  const store = (params.store ?? '').toLowerCase();
  const slug = (params.product ?? '').toLowerCase();
  const query = usePublicProduct(store, slug);
  const signedIn = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);

  const [buying, setBuying] = useState(false);
  // "How buying works" before the first buy (onboarding Phase 4), then straight to the buy sheet.
  const [trusting, setTrusting] = useState(false);
  const trust = useTrustGate();
  const { refetch } = query;

  // F11: one product view per product per visit (the server drops the seller's own views).
  const viewed = useRef<string | null>(null);
  const loaded = query.data;
  useEffect(() => {
    if (!loaded || viewed.current === loaded.id) return;
    viewed.current = loaded.id;
    // R6: where the buyer came from, sent with a cart add or order (the server decides).
    setAttributionEntry(params.src ? parseSource(params.src) : 'product_page');
    track('product_view', {
      productId: loaded.id,
      storeId: loaded.storeInfo.id,
      source: parseSource(params.src),
    });
  }, [loaded, params.src]);

  // Signed in on this page (or came back from signing in): ask again, so `viewer` is known.
  useEffect(() => {
    if (signedIn) void refetch();
  }, [signedIn, refetch]);

  // Back from signing in (…?buy=1): straight back to the buy sheet, once.
  const [autoDismissed, setAutoDismissed] = useState(false);
  const viewer = query.data?.viewer;
  const autoBuy =
    params.buy === '1' &&
    signedIn &&
    !!query.data &&
    !!viewer &&
    !viewer.owned &&
    !viewer.isOwnProduct &&
    !autoDismissed &&
    trust.ready;

  function buy(productId: string) {
    track('buy_tapped', { productId });
    if (!signedIn) {
      // Looking around: sign up, then straight back to this product's buy sheet.
      promptSignUp('buy', `/product/${store}/${slug}?buy=1`);
      return;
    }
    if (trust.needed) setTrusting(true);
    else setBuying(true);
  }

  const continueToBuy = () => {
    trust.markSeen();
    setTrusting(false);
    setBuying(true);
  };

  let body;
  if (query.isPending) {
    body = (
      <View className="gap-3" testID="product-loading">
        <Skeleton className="aspect-4/3 w-full" />
        <View className="gap-3 px-5">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-12 w-full" />
        </View>
      </View>
    );
  } else if (query.isError) {
    const code = errorCode(query.error);
    body =
      code === 'PRODUCT_UNPUBLISHED' ? (
        <EmptyState
          className="flex-1"
          icon="archive-outline"
          title="No longer available"
          description="The seller has taken this product off sale. If you bought it, it’s still in your library."
          actionLabel="Visit the store"
          onAction={() => router.replace({ pathname: '/store/[slug]', params: { slug: store } })}
          testID="product-unpublished"
        />
      ) : code === 'NOT_FOUND' ? (
        <EmptyState
          className="flex-1"
          icon="help-circle-outline"
          title="Product not found"
          description="It may have been removed, or the link is wrong."
          actionLabel="Go home"
          onAction={() => router.replace('/')}
          testID="product-not-found"
        />
      ) : (
        <ErrorState
          className="flex-1"
          variant={isOfflineError(query.error) ? 'offline' : 'error'}
          message={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
          testID="product-error"
        />
      );
  } else if (query.data.kind === 'physical' && query.data.physical) {
    body = (
      <PhysicalBuyerView
        product={query.data}
        storeSlug={store}
        productSlug={slug}
        signedIn={signedIn}
      />
    );
  } else {
    const p = query.data;
    // R7-5: services are browsed only; Follow takes Buy's place until booking exists (R9).
    const isService = p.kind === 'service';
    body = (
      <ProductBuyerView
        product={{
          title: p.title,
          typeName: p.typeName,
          contentMode: p.contentMode,
          price: p.price,
          compareAtPrice: p.compareAtPrice,
          priceLabel: p.pricing?.mode === 'pwyw' ? p.pricing.label : null,
          service: p.service ?? null,
          priceFrom: !!p.priceFrom,
          bookingMessage: p.booking?.message ?? null,
          coverUrl: p.images[0] ?? p.imageUrl,
          description: p.description,
          preview: p.preview,
          category: p.category,
          tags: p.tags,
          content: p.content,
          store: p.storeInfo,
        }}
        onBuy={isService ? undefined : () => buy(p.id)}
        footer={
          <>
            <AlsoInBundles productId={p.id} />
            <ReviewsSection kind="product" id={p.id} summary={p.ratingSummary} />
          </>
        }
        secondary={
          signedIn && p.viewer && !p.viewer.isOwnProduct ? (
            <StartChatButton
              to={{ storeSlug: p.storeInfo.slug }}
              context={{ productId: p.id }}
              label={chatCopy.start.askSeller}
              variant="secondary"
              size="sm"
              testID="product-ask-seller"
            />
          ) : undefined
        }
        action={
          p.viewer?.isOwnProduct ? (
            <Text
              className="rounded-full bg-surface-muted px-5 py-3 text-center text-body-sm text-text-muted"
              testID="product-own">
              This is your product
            </Text>
          ) : p.viewer?.owned ? (
            <Button
              label="Open in library"
              onPress={() =>
                router.push(
                  p.viewer?.entitlementId ? `/library/${p.viewer.entitlementId}` : '/library',
                )
              }
              fullWidth
              testID="product-open-library"
            />
          ) : isService ? (
            <FollowSeller storeSlug={p.storeInfo.slug} storeName={p.storeInfo.name} />
          ) : undefined
        }
        testID="product-view"
      />
    );
  }

  return (
    <LinkScreenFrame
      testID="product-screen"
      right={query.data?.kind === 'physical' ? <CartButton testID="product-cart" /> : undefined}>
      {body}
      {query.data && signedIn && query.data.kind !== 'service' ? (
        <TrustSheet
          visible={trusting || (autoBuy && trust.needed)}
          onContinue={continueToBuy}
          onClose={() => {
            // Closing counts as seen (shown once); the buy is cancelled.
            trust.markSeen();
            setTrusting(false);
            setAutoDismissed(true);
          }}
        />
      ) : null}
      {query.data && signedIn && query.data.kind !== 'service' ? (
        <BuySheet
          visible={(buying || autoBuy) && !trusting && !(autoBuy && trust.needed)}
          onClose={() => {
            setBuying(false);
            setAutoDismissed(true);
          }}
          product={{
            id: query.data.id,
            title: query.data.title,
            storeName: query.data.storeInfo.name,
            coverUrl: query.data.images[0] ?? query.data.imageUrl,
            price: query.data.price,
            pricing: query.data.pricing ?? null,
          }}
        />
      ) : null}
    </LinkScreenFrame>
  );
}
