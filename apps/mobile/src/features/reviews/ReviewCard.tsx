import Ionicons from '@expo/vector-icons/Ionicons';
import type { Review } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { View } from 'react-native';

import { Badge, Button, Text } from '@/components';
import { shortDate } from '@/features/checkout/order-ui';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { StarRow } from './Stars';

/**
 * One public review: stars, "Verified purchase", the reviewer's first name and initial, the
 * text, photos, and the seller's reply. Report shows only when the server says `canReport`.
 */
export function ReviewCard({
  review,
  onReport,
  showProduct = false,
  guest = false,
  footer,
  testID = `review-${review.id}`,
}: {
  review: Review;
  onReport?: (review: Review) => void;
  /** Store-wide lists name the product the review is about. */
  showProduct?: boolean;
  /** Signed out: Report shows and asks for an account (the server's flags are all false). */
  guest?: boolean;
  footer?: React.ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="gap-2 border-b border-border py-4" testID={testID}>
      <View className="flex-row items-center justify-between gap-2">
        <StarRow rating={review.rating} testID={`${testID}-stars`} />
        <Text className="text-caption text-text-muted">
          {shortDate(review.createdAt)}
          {review.editedAt ? ` · ${copy.card.edited}` : ''}
        </Text>
      </View>
      <View className="flex-row flex-wrap items-center gap-2">
        <Text className="font-display text-label text-text">{review.reviewerName}</Text>
        <Badge label={copy.card.verified} variant="success" testID={`${testID}-verified`} />
        {review.viewer.isMine ? <Badge label={copy.card.yours} /> : null}
      </View>
      {showProduct || review.variantLabel ? (
        <Text className="text-caption text-text-muted" numberOfLines={1}>
          {[showProduct ? review.product.title : null, review.variantLabel]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}
      {review.text ? (
        <Text className="text-body text-text" testID={`${testID}-text`}>
          {review.text}
        </Text>
      ) : null}
      {review.photos.length ? (
        <View className="flex-row gap-2">
          {review.photos.map((uri, i) => (
            <Image
              key={uri}
              source={{ uri }}
              contentFit="cover"
              accessibilityLabel={copy.card.photo(i + 1)}
              className="h-20 w-20 rounded-md bg-surface-muted"
            />
          ))}
        </View>
      ) : null}
      {review.reply ? (
        <View className="gap-1 rounded-md bg-surface-muted p-3" testID={`${testID}-reply`}>
          <View className="flex-row items-center gap-2">
            <Ionicons name="storefront-outline" size={14} color={colors.textMuted} />
            <Text className="font-display text-overline uppercase text-text-muted">
              {copy.card.reply(review.reply.storeName)}
            </Text>
          </View>
          <Text className="text-body-sm text-text">{review.reply.text}</Text>
        </View>
      ) : null}
      {onReport && (guest || review.viewer.canReport || review.viewer.reported) ? (
        <View className="-ml-4 flex-row">
          <Button
            label={review.viewer.reported ? copy.card.reported : copy.card.report}
            variant="ghost"
            size="sm"
            disabled={review.viewer.reported}
            onPress={() => onReport(review)}
            icon={<Ionicons name="flag-outline" size={16} color={colors.text} />}
            testID={`${testID}-report`}
          />
        </View>
      ) : null}
      {footer}
    </View>
  );
}
