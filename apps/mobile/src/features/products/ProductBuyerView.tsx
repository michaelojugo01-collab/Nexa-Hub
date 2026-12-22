import type {
  Category,
  ContentMode,
  Money,
  ProductPreview,
  ServiceDetails,
  StoreSummary,
  Tag,
} from '@nexa/api-contract';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Pressable, ScrollView, View } from 'react-native';

import { Avatar, Badge, BottomBar, Button, PriceText, Text } from '@/components';
import { ServicePackages } from '@/features/campus/ServicePackages';
import { StudentBadge } from '@/features/campus/StudentBadge';

import { formatBytes, formatDuration, modeWords } from './product-ui';
import { PreviewAudio, PreviewPages, PreviewVideo } from './PreviewPlayers';

export type BuyerViewProduct = {
  title: string;
  typeName: string;
  contentMode: ContentMode;
  price: Money | null;
  compareAtPrice: Money | null;
  /** R1: the server's price words for pay what you want ("Pay what you want · from ₦500"). */
  priceLabel?: string | null;
  /** R7: a campus service's packages and format, and the server's words about booking. */
  service?: ServiceDetails | null;
  priceFrom?: boolean;
  bookingMessage?: string | null;
  coverUrl: string | null;
  description: string | null;
  preview: ProductPreview;
  category: Category | null;
  tags: Tag[];
  content: {
    pageCount: number | null;
    durationSeconds: number | null;
    fileSizeBytes: number | null;
    fileLabel: string | null;
  };
  store: Pick<
    StoreSummary,
    'slug' | 'name' | 'avatarUrl' | 'verified' | 'location' | 'studentBadge'
  > & {
    followerCount?: number;
  };
};

/**
 * What buyers see: used by the product page and by the seller's "Preview as buyer".
 * Shows only public things (cover, preview, facts), never files or the link.
 */
export function ProductBuyerView({
  product,
  onBuy,
  buyDisabled = false,
  footer,
  action,
  secondary,
  testID = 'buyer-view',
}: {
  product: BuyerViewProduct;
  onBuy?: () => void;
  buyDisabled?: boolean;
  footer?: React.ReactNode;
  /** Replaces the Buy button (e.g. "Open in library" when the viewer owns it). */
  action?: React.ReactNode;
  /** Under the main action (e.g. "Ask the seller"). */
  secondary?: React.ReactNode;
  testID?: string;
}) {
  const facts = [
    product.typeName,
    product.content.fileLabel,
    product.content.pageCount ? `${product.content.pageCount} pages` : null,
    product.content.durationSeconds ? formatDuration(product.content.durationSeconds) : null,
    product.content.fileSizeBytes ? formatBytes(product.content.fileSizeBytes) : null,
  ].filter(Boolean);

  return (
    <View className="flex-1" testID={testID}>
      <ScrollView className="flex-1" contentContainerClassName="gap-4 pb-10">
        <View
          className="w-full bg-surface-muted"
          style={{ aspectRatio: 4 / 3 }}
          testID={`${testID}-cover`}>
          {product.coverUrl ? (
            <Image
              source={{ uri: product.coverUrl }}
              contentFit="cover"
              accessibilityLabel={`Cover of ${product.title}`}
              className="h-full w-full"
            />
          ) : (
            <View className="flex-1 items-center justify-center">
              <Text className="text-sm text-text-muted">No cover yet</Text>
            </View>
          )}
        </View>
        <View className="gap-4 px-5">
          <View className="gap-2">
            <Text
              className="font-display text-overline uppercase text-text-muted"
              testID={`${testID}-facts`}>
              {facts.join(' · ')}
            </Text>
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {product.title || 'Untitled product'}
            </Text>
            <Text className="text-body-sm text-text-muted">
              {modeWords[product.contentMode].you}
            </Text>
          </View>
          {secondary ? <View className="flex-row">{secondary}</View> : null}
          {product.description ? (
            <Text className="text-body-lg text-text">{product.description}</Text>
          ) : null}

          {product.service ? (
            <ServicePackages
              service={product.service}
              message={product.bookingMessage ?? null}
              testID={`${testID}-service`}
            />
          ) : null}

          {product.preview.pages.length ? (
            <View className="gap-2">
              <Text className="font-display text-label uppercase text-text-muted">Preview</Text>
              <PreviewPages pages={product.preview.pages} testID={`${testID}-pages`} />
            </View>
          ) : null}
          {product.preview.clipUrl && product.preview.clipKind === 'video' ? (
            <PreviewVideo uri={product.preview.clipUrl} testID={`${testID}-video`} />
          ) : null}
          {product.preview.clipUrl && product.preview.clipKind === 'audio' ? (
            <PreviewAudio uri={product.preview.clipUrl} testID={`${testID}-audio`} />
          ) : null}

          <Pressable
            onPress={() =>
              router.push({ pathname: '/store/[slug]', params: { slug: product.store.slug } })
            }
            accessibilityRole="button"
            accessibilityLabel={`Sold by ${product.store.name}${product.store.studentBadge ? `, verified ${product.store.studentBadge.label}` : ''}. Visit store`}
            className="flex-row items-center gap-3 rounded-lg bg-surface p-4 active:bg-surface-muted"
            testID={`${testID}-store`}>
            <Avatar
              name={product.store.name}
              uri={product.store.avatarUrl}
              ring={product.store.verified}
            />
            <View className="flex-1">
              <Text className="font-display text-subheading text-text">{product.store.name}</Text>
              <Text className="text-body-sm text-text-muted">
                {[
                  product.store.location,
                  product.store.followerCount !== undefined
                    ? `${product.store.followerCount.toLocaleString('en-NG')} followers`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Visit store'}
              </Text>
              {product.store.studentBadge ? (
                <StudentBadge badge={product.store.studentBadge} testID={`${testID}-student`} />
              ) : null}
            </View>
          </Pressable>

          {product.category || product.tags.length ? (
            <View className="flex-row flex-wrap gap-2" testID={`${testID}-tags`}>
              {product.category ? <Badge label={product.category.name} variant="chrome" /> : null}
              {product.tags.map((t) => (
                <Badge key={t.slug} label={`#${t.name}`} />
              ))}
            </View>
          ) : null}
          {footer}
        </View>
      </ScrollView>
      {/* Thumb zone: the price and the one action, always in reach (flow 1: two taps to pay). */}
      <BottomBar safeBottom className="flex-row items-center gap-4" testID={`${testID}-bar`}>
        {product.priceLabel ? (
          <Text
            className="max-w-1/2 font-display text-label text-text"
            numberOfLines={2}
            testID={`${testID}-price-label`}>
            {product.priceLabel}
          </Text>
        ) : product.price ? (
          <View>
            {product.priceFrom ? (
              <Text className="font-display text-overline uppercase text-text-muted">From</Text>
            ) : null}
            <PriceText
              amountKobo={product.price.amountKobo}
              compareAtKobo={product.compareAtPrice?.amountKobo}
              size="lg"
            />
          </View>
        ) : (
          <Text className="text-body text-text-muted">No price yet</Text>
        )}
        <View className="flex-1">
          {action ??
            (product.service ? null : (
              <Button
                label="Buy"
                onPress={onBuy}
                disabled={buyDisabled || !onBuy}
                fullWidth
                testID={`${testID}-buy`}
              />
            ))}
        </View>
      </BottomBar>
    </View>
  );
}
