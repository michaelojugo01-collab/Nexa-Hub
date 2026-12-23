import Ionicons from '@expo/vector-icons/Ionicons';
import type { Availability, Product, PublicVariant } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Avatar, Badge, BottomBar, Button, Chip, PriceText, Text } from '@/components';
import { StudentBadge } from '@/features/campus/StudentBadge';
import { ReviewsSection } from '@/features/reviews/ReviewsSection';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { cartCopy } from '@/features/cart/copy';
import { SwitchSellerSheet } from '@/features/cart/SwitchSellerSheet';
import { useAddToCart, useCart } from '@/features/cart/use-cart';
import { StartChatButton } from '@/features/chat/StartChatButton';
import { checkoutCopy } from '@/features/physical-checkout/copy';
import { whatsappLink } from '@/features/physical-checkout/returns-ui';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { errorCode, errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { openExternal } from '@/lib/open-external';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { PhotoGallery } from './PhotoGallery';
import { ReportListingSheet } from './ReportListingSheet';
import { useRestockAlert } from './use-physical';

const words = copy.buyer;

const BADGE: Record<
  Availability['state'],
  {
    variant: 'success' | 'warning' | 'error';
    icon: 'checkmark-circle-outline' | 'alert-circle-outline' | 'close-circle-outline';
  }
> = {
  in_stock: { variant: 'success', icon: 'checkmark-circle-outline' },
  low_stock: { variant: 'warning', icon: 'alert-circle-outline' },
  sold_out: { variant: 'error', icon: 'close-circle-outline' },
};

/** The server's stock words for buyers ("Only 2 left", "Sold out"), with an icon. */
export function AvailabilityBadge({
  availability,
  testID,
}: {
  availability: Availability;
  testID?: string;
}) {
  const b = BADGE[availability.state];
  return <Badge label={availability.label} variant={b.variant} icon={b.icon} testID={testID} />;
}

/**
 * A physical product for buyers (R4): photos, the server's availability and prices per variant,
 * delivery lines and "Notify me when back". R5 (`physicalOrders`): Buy now and Add to cart when
 * the server's `purchase.available` says so; otherwise the action is Message the seller.
 */
export function PhysicalBuyerView({
  product,
  storeSlug,
  productSlug,
  signedIn,
  testID = 'physical-view',
}: {
  product: Product;
  storeSlug: string;
  productSlug: string;
  signedIn: boolean;
  testID?: string;
}) {
  const physical = product.physical!;
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [reporting, setReporting] = useState(false);
  const { colors } = useTheme();
  const alert = useRestockAlert(product.id, storeSlug, productSlug);
  const own = !!product.viewer?.isOwnProduct;
  const path = `/product/${storeSlug}/${productSlug}`;

  // The variant the buyer picked (all options chosen), as the server described it.
  const variant: PublicVariant | undefined =
    physical.options.length > 0 && physical.options.every((o) => chosen[o.name])
      ? physical.variants.find((v) =>
          physical.options.every((o) => v.options[o.name] === chosen[o.name]),
        )
      : undefined;
  const availability = variant?.availability ?? physical.availability;
  const price = variant?.price ?? product.price;
  const showFrom = !variant && !!product.priceFrom;
  const soldOut = availability.state === 'sold_out';

  // R5: buying, only where the server says it can happen.
  const ordersOn = useFeatureFlag('physicalOrders');
  const purchase = ordersOn ? (physical.purchase ?? null) : null;
  const canBuy = !!purchase?.available && !own && !soldOut;
  const add = useAddToCart();
  const cart = useCart();
  const [switching, setSwitching] = useState<{ message: string; then: 'stay' | 'buy' } | null>(
    null,
  );

  /** Puts one in the cart (or uses the line already there), then stays or goes to checkout. */
  function addToCart(then: 'stay' | 'buy', replace = false) {
    if (!signedIn) {
      promptSignUp('buy', path);
      return;
    }
    const missing = physical.options.filter((o) => !chosen[o.name]).map((o) => o.name);
    if (missing.length) {
      toast.show(cartCopy.chooseFirst(missing), 'info');
      return;
    }
    const variantId = variant?.id ?? null;
    const inCart = cart.data?.lines.some(
      (l) => l.productId === product.id && l.variantId === variantId,
    );
    if (then === 'buy' && inCart && !replace) {
      router.push('/checkout/physical');
      return;
    }
    add.mutate(
      { productId: product.id, variantId, quantity: 1, replace },
      {
        onSuccess: () => {
          setSwitching(null);
          if (then === 'buy') router.push('/checkout/physical');
          else toast.show(cartCopy.added, 'success', () => router.push('/cart'));
        },
        onError: (e) => {
          if (errorCode(e) === 'CART_DIFFERENT_SELLER') {
            setSwitching({ message: errorMessage(e), then });
          } else {
            toast.show(errorMessage(e), 'error');
          }
        },
      },
    );
  }

  /** The server's state for the variant this choice would pick (given the other choices). */
  function choiceSoldOut(optionName: string, value: string) {
    const want = { ...chosen, [optionName]: value };
    const match = physical.variants.find((v) =>
      physical.options.every((o) => !want[o.name] || v.options[o.name] === want[o.name]),
    );
    const complete = physical.options.every((o) => want[o.name]);
    return complete && match?.availability.state === 'sold_out';
  }

  function notify() {
    if (!signedIn) {
      promptSignUp('restock', path);
      return;
    }
    alert.ask.mutate(variant?.id, {
      onError: (e) => toast.show(errorMessage(e), 'error'),
    });
  }

  return (
    <View className="flex-1" testID={testID}>
      <ScrollView className="flex-1" contentContainerClassName="gap-4 pb-10">
        <PhotoGallery photos={physical.photos} title={product.title} testID={`${testID}-gallery`} />
        <View className="gap-4 px-5">
          <View className="gap-2">
            <Text className="font-display text-overline uppercase text-text-muted">
              {product.typeName}
            </Text>
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {product.title}
            </Text>
            <View className="flex-row flex-wrap items-center gap-2">
              <AvailabilityBadge availability={availability} testID={`${testID}-availability`} />
              {variant ? (
                <Text className="text-body-sm text-text-muted" testID={`${testID}-variant`}>
                  {variant.label}
                </Text>
              ) : null}
            </View>
          </View>

          {physical.options.map((o) => (
            <View
              key={o.name}
              className="gap-2"
              testID={`${testID}-option-${o.name.toLowerCase()}`}>
              <Text className="font-display text-label uppercase text-text-muted">{o.name}</Text>
              <View
                className="flex-row flex-wrap gap-2"
                accessibilityRole="radiogroup"
                accessibilityLabel={words.choose(o.name)}>
                {o.values.map((value) => {
                  const out = choiceSoldOut(o.name, value);
                  return (
                    <Chip
                      key={value}
                      label={value}
                      selected={chosen[o.name] === value}
                      onPress={() => setChosen((c) => ({ ...c, [o.name]: value }))}
                      accessibilityLabel={out ? words.unavailableChoice(value) : value}
                      className={out ? 'opacity-60' : undefined}
                      testID={`${testID}-choice-${o.name.toLowerCase()}-${value.toLowerCase()}`}
                    />
                  );
                })}
              </View>
            </View>
          ))}

          {soldOut && !own ? (
            physical.restockAlert ? (
              <View className="gap-2" testID={`${testID}-alert-on`}>
                <InlineNotice tone="info" message={words.notifyOn} />
                <Button
                  label={words.notifyCancel}
                  variant="ghost"
                  size="sm"
                  loading={alert.cancel.isPending}
                  onPress={() =>
                    alert.cancel.mutate(variant?.id, {
                      onError: (e) => toast.show(errorMessage(e), 'error'),
                    })
                  }
                  testID={`${testID}-alert-cancel`}
                />
              </View>
            ) : (
              <Button
                label={words.notifyMe}
                variant="secondary"
                loading={alert.ask.isPending}
                onPress={notify}
                testID={`${testID}-notify`}
              />
            )
          ) : null}

          {canBuy ? (
            <View className="gap-3" testID={`${testID}-buy-actions`}>
              <Button
                label={cartCopy.addToCart}
                variant="secondary"
                fullWidth
                loading={add.isPending && switching === null}
                onPress={() => addToCart('stay')}
                testID={`${testID}-add-to-cart`}
              />
              {signedIn ? (
                <StartChatButton
                  to={{ storeSlug: product.storeInfo.slug }}
                  context={{ productId: product.id }}
                  label={cartCopy.messageSeller}
                  variant="ghost"
                  testID={`${testID}-message-inline`}
                />
              ) : null}
              {product.physical?.sellerWhatsapp ? (
                <Button
                  label={checkoutCopy.chatWhatsapp}
                  variant="ghost"
                  fullWidth
                  onPress={() => void openExternal(whatsappLink(product.physical!.sellerWhatsapp!))}
                  testID={`${testID}-whatsapp`}
                />
              ) : null}
            </View>
          ) : purchase && !purchase.available && !soldOut && !own && purchase.reason ? (
            <InlineNotice tone="info" message={purchase.reason} testID={`${testID}-cannot-buy`} />
          ) : null}

          {product.description ? (
            <Text className="text-body-lg text-text">{product.description}</Text>
          ) : null}

          <View className="gap-2" testID={`${testID}-delivery`}>
            <Text className="font-display text-label uppercase text-text-muted">
              {words.delivery}
            </Text>
            {physical.delivery.length === 0 ? (
              <Text className="text-body-sm text-text-muted">{words.noDelivery}</Text>
            ) : (
              physical.delivery.map((d, i) => (
                <View key={i} className="gap-0.5">
                  <Text className="text-body text-text">{d.label}</Text>
                  {d.note ? <Text className="text-caption text-text-muted">{d.note}</Text> : null}
                </View>
              ))
            )}
          </View>

          {!own && !ordersOn ? (
            <InlineNotice tone="info" message={words.orderLater} testID={`${testID}-order-later`} />
          ) : null}

          <Pressable
            onPress={() =>
              router.push({ pathname: '/store/[slug]', params: { slug: product.storeInfo.slug } })
            }
            accessibilityRole="button"
            accessibilityLabel={`Sold by ${product.storeInfo.name}${product.storeInfo.studentBadge ? `, verified ${product.storeInfo.studentBadge.label}` : ''}. Visit store`}
            className="flex-row items-center gap-3 rounded-lg bg-surface p-4 active:bg-surface-muted"
            testID={`${testID}-store`}>
            <Avatar
              name={product.storeInfo.name}
              uri={product.storeInfo.avatarUrl}
              ring={product.storeInfo.verified}
            />
            <View className="flex-1 gap-1">
              <Text className="font-display text-subheading text-text">
                {product.storeInfo.name}
              </Text>
              {product.storeInfo.studentBadge ? (
                <StudentBadge badge={product.storeInfo.studentBadge} testID={`${testID}-student`} />
              ) : null}
            </View>
          </Pressable>

          <ReviewsSection kind="product" id={product.id} summary={product.ratingSummary} />

          {!own ? (
            <Button
              label={copy.report.open}
              variant="ghost"
              size="sm"
              icon={<Ionicons name="flag-outline" size={16} color={colors.textMuted} />}
              onPress={() => (signedIn ? setReporting(true) : promptSignUp('report', path))}
              className="self-start"
              testID={`${testID}-report`}
            />
          ) : null}
        </View>
      </ScrollView>
      {canBuy ? (
        <SwitchSellerSheet
          visible={switching !== null}
          message={switching?.message ?? ''}
          busy={add.isPending}
          onKeep={() => setSwitching(null)}
          onReplace={() => addToCart(switching?.then ?? 'stay', true)}
          testID={`${testID}-switch`}
        />
      ) : null}
      {signedIn && !own ? (
        <ReportListingSheet
          visible={reporting}
          onClose={() => setReporting(false)}
          productId={product.id}
          testID={`${testID}-report-sheet`}
        />
      ) : null}

      <BottomBar safeBottom className="flex-row items-center gap-4" testID={`${testID}-bar`}>
        {price ? (
          <View testID={`${testID}-price`}>
            {showFrom ? (
              <Text className="font-display text-overline uppercase text-text-muted">
                {words.from}
              </Text>
            ) : null}
            <PriceText amountKobo={price.amountKobo} size="lg" />
          </View>
        ) : null}
        <View className="flex-1">
          {own ? (
            <Text
              className="rounded-full bg-surface-muted px-5 py-3 text-center text-body-sm text-text-muted"
              testID={`${testID}-own`}>
              This is your product
            </Text>
          ) : canBuy ? (
            <Button
              label={cartCopy.buyNow}
              fullWidth
              loading={add.isPending && switching === null}
              onPress={() => addToCart('buy')}
              testID={`${testID}-buy-now`}
            />
          ) : signedIn ? (
            <StartChatButton
              to={{ storeSlug: product.storeInfo.slug }}
              context={{ productId: product.id }}
              label={words.message}
              variant="primary"
              testID={`${testID}-message`}
            />
          ) : (
            <Button
              label={words.message}
              onPress={() => promptSignUp('messages', path)}
              fullWidth
              testID={`${testID}-message`}
            />
          )}
        </View>
      </BottomBar>
    </View>
  );
}
