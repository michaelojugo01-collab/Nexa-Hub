import type { FeedItem } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { Avatar, Badge, IconButton, ProductCard, Text } from '@/components';
import { PressableScale } from '@/components/internal/PressableScale';
import { smallImage } from '@/features/discover/navigation';
import { useTheme } from '@/theme/ThemeProvider';

import { feedCopy as copy } from './copy';

/** Kinds this app version can draw; anything else is skipped (the server can add kinds). */
export const KNOWN_FEED_KINDS = ['product', 'store', 'collection'] as const;
export const isKnownFeedItem = (item: FeedItem) =>
  (KNOWN_FEED_KINDS as readonly string[]).includes(item.kind) &&
  !!(item.product || item.store || item.collection);

type IconName = ComponentProps<typeof Ionicons>['name'];

/** An icon for the server's reason code (decoration only; the words carry the meaning). */
const REASON_ICON: Record<string, IconName> = {
  popular_near_you: 'location-outline',
  because_you_like: 'heart-outline',
  new_from_followed: 'storefront-outline',
  trending_on_campus: 'school-outline',
  trending: 'trending-up-outline',
  new_arrival: 'sparkles-outline',
  featured: 'star-outline',
  collection: 'albums-outline',
};

function ReasonRow({
  item,
  title,
  onMore,
  testID,
}: {
  item: FeedItem;
  title: string;
  onMore: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-2">
      <Ionicons
        name={REASON_ICON[item.reason.code] ?? 'sparkles-outline'}
        size={16}
        color={colors.textMuted}
        accessible={false}
      />
      <Text
        className="flex-1 text-caption text-text-muted"
        numberOfLines={1}
        testID={`${testID}-reason`}>
        {item.reason.text}
      </Text>
      {item.featured ? (
        <Badge
          label={item.featured.label}
          variant="chrome"
          icon={item.featured.kind === 'sponsored' ? 'megaphone-outline' : 'star'}
          testID={`${testID}-featured`}
        />
      ) : null}
      <IconButton
        icon="ellipsis-horizontal"
        accessibilityLabel={copy.more(title)}
        onPress={onMore}
        testID={`${testID}-more`}
      />
    </View>
  );
}

const titleOf = (item: FeedItem) =>
  item.product?.title ?? item.store?.name ?? item.collection?.title ?? '';

/**
 * One For You card: the server's reason line (and its Featured label) over a product, store
 * or collection. ⋯ opens the feedback sheet. Nothing here decides anything.
 */
export function FeedCard({
  item,
  onOpen,
  onMore,
  testID,
}: {
  item: FeedItem;
  onOpen: () => void;
  onMore: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const title = titleOf(item);
  let body: React.ReactNode = null;
  if (item.product) {
    const p = item.product;
    body = (
      <ProductCard
        layout="row"
        title={p.title}
        storeName={p.store.name}
        priceKobo={p.price.amountKobo}
        compareAtKobo={p.compareAtPrice?.amountKobo}
        priceLabel={p.pricing?.mode === 'pwyw' ? p.pricing.label : null}
        imageUrl={smallImage(p)}
        priceFrom={p.priceFrom}
        availability={p.availability}
        typeLabel={p.typeName}
        onPress={onOpen}
        testID={`${testID}-open`}
      />
    );
  } else if (item.store) {
    const s = item.store;
    body = (
      <PressableScale
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${s.name}${s.verified ? ', verified' : ''}${s.location ? `, ${s.location}` : ''}. ${copy.viewStore}`}
        className="flex-row items-center gap-3 rounded-lg border border-border bg-surface p-3"
        testID={`${testID}-open`}>
        <Avatar name={s.name} uri={s.avatarUrl} size="lg" ring={s.verified} />
        <View className="flex-1 gap-1">
          <Text className="font-display text-subheading text-text" numberOfLines={1}>
            {s.name}
          </Text>
          {s.location ? (
            <Text className="text-body-sm text-text-muted" numberOfLines={1}>
              {s.location}
            </Text>
          ) : null}
          {s.verified ? (
            <Badge
              label="Verified"
              variant="chrome"
              icon="checkmark-circle"
              className="self-start"
            />
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textSubtle} accessible={false} />
      </PressableScale>
    );
  } else if (item.collection) {
    const c = item.collection;
    body = (
      <PressableScale
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${c.title}. ${c.description} ${copy.collectionItems(c.itemCount)}`}
        className="overflow-hidden rounded-lg border border-border bg-surface"
        testID={`${testID}-open`}>
        {c.coverUrl ? (
          <Image
            source={{ uri: c.coverUrl }}
            contentFit="cover"
            transition={200}
            accessible={false}
            className="aspect-4/3 w-full bg-surface-muted"
          />
        ) : (
          <View className="aspect-4/3 w-full bg-surface-muted" />
        )}
        <View className="gap-1 p-3">
          <Text variant="overline" className="text-text-muted">
            {copy.collectionItems(c.itemCount)}
          </Text>
          <Text className="font-display text-subheading text-text" numberOfLines={2}>
            {c.title}
          </Text>
          <Text className="text-body-sm text-text-muted" numberOfLines={2}>
            {c.description}
          </Text>
        </View>
      </PressableScale>
    );
  }
  return (
    <View className="gap-1 px-5 py-2" testID={testID}>
      <ReasonRow item={item} title={title} onMore={onMore} testID={testID} />
      {body}
    </View>
  );
}
