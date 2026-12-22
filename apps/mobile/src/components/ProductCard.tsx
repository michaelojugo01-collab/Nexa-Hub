import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { View } from 'react-native';

import { cn } from '@/lib/cn';
import { speakKobo } from '@/lib/money';
import { useTheme } from '@/theme/ThemeProvider';

import { Badge } from './Badge';
import { PressableScale } from './internal/PressableScale';
import { PriceText } from './PriceText';
import { Text } from './Text';

type ProductCardProps = {
  title: string;
  storeName: string;
  priceKobo: number;
  compareAtKobo?: number | null;
  /** The server's price words instead of a plain price (R1: "Pay what you want · from ₦500") */
  priceLabel?: string | null;
  imageUrl?: string | null;
  /** R4: the server says variants differ in price; the price is then the lowest ("From ₦X"). */
  priceFrom?: boolean;
  /** R4: the server's stock words for physical items ("Sold out", "Only 2 left"). */
  availability?: { state: 'in_stock' | 'low_stock' | 'sold_out'; label: string } | null;
  /** R7: the server's words for a verified student seller ("UNILAG student"). */
  studentLabel?: string | null;
  /** R11: the server's cached rating; shows only once the server has an average. */
  rating?: { average: number | null; count: number; label: string } | null;
  /** e.g. "Ebook", "Course" — shown as a small label */
  typeLabel?: string;
  featured?: boolean;
  onPress?: () => void;
  /** 'grid' fills its column; 'row' is a compact horizontal layout */
  layout?: 'grid' | 'row';
  className?: string;
  testID?: string;
};

export function ProductCard({
  title,
  storeName,
  priceKobo,
  compareAtKobo,
  priceLabel,
  imageUrl,
  priceFrom = false,
  availability,
  studentLabel,
  rating,
  typeLabel,
  featured = false,
  onPress,
  layout = 'grid',
  className,
  testID,
}: ProductCardProps) {
  const { colors } = useTheme();
  const spokenPrice = priceLabel ?? `${priceFrom ? 'from ' : ''}${speakKobo(priceKobo)}`;
  // Only the server's words; in stock says nothing (the card stays quiet).
  const stockWords = availability && availability.state !== 'in_stock' ? availability : null;
  const rated = rating && rating.average !== null ? rating : null;
  const a11yLabel = `${title} by ${storeName}, ${spokenPrice}${rated ? `, rated ${rated.average} out of 5 from ${rated.count} reviews` : ''}${stockWords ? `, ${stockWords.label}` : ''}${studentLabel ? `, verified ${studentLabel}` : ''}${featured ? ', featured' : ''}`;

  const image = imageUrl ? (
    <Image
      source={{ uri: imageUrl }}
      contentFit="cover"
      // Fades in over a quiet surface; with Reduce Motion it is still a crossfade (allowed).
      transition={200}
      accessible={false}
      className={cn(
        'bg-surface-muted',
        layout === 'grid' ? 'aspect-square w-full' : 'h-20 w-20 rounded-md',
      )}
    />
  ) : (
    <View
      className={cn(
        'items-center justify-center bg-surface-muted',
        layout === 'grid' ? 'aspect-square w-full' : 'h-20 w-20 rounded-md',
      )}>
      <Ionicons name="image-outline" size={24} color={colors.textSubtle} accessible={false} />
    </View>
  );

  return (
    <PressableScale
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={a11yLabel}
      className={cn(
        'overflow-hidden rounded-lg border border-border bg-surface',
        layout === 'row' && 'flex-row items-center gap-3 p-2',
        className,
      )}>
      <View>
        {image}
        {featured && layout === 'grid' ? (
          <Badge label="Featured" variant="chrome" className="absolute left-2 top-2" />
        ) : null}
      </View>
      <View className={cn('gap-1', layout === 'grid' ? 'p-3' : 'flex-1')}>
        {typeLabel ? (
          <Text className="font-display text-overline uppercase text-text-subtle" numberOfLines={1}>
            {typeLabel}
          </Text>
        ) : null}
        <Text
          className={cn('text-sm font-display text-text', layout === 'grid' && 'min-h-10')}
          numberOfLines={2}>
          {title}
        </Text>
        <Text className="text-xs text-text-muted" numberOfLines={1}>
          {storeName}
        </Text>
        {studentLabel ? (
          <Badge
            label={studentLabel}
            icon="school-outline"
            className="self-start"
            testID={testID ? `${testID}-student` : undefined}
          />
        ) : null}
        {rated ? (
          <View
            className="flex-row items-center gap-1"
            testID={testID ? `${testID}-rating` : undefined}>
            <Ionicons name="star" size={12} color={colors.text} accessible={false} />
            <Text className="text-caption text-text-muted" numberOfLines={1}>
              {rated.label}
            </Text>
          </View>
        ) : null}
        {priceLabel ? (
          <Text
            className="font-display text-sm text-text"
            numberOfLines={2}
            testID={testID ? `${testID}-price-label` : undefined}>
            {priceLabel}
          </Text>
        ) : (
          <View className="flex-row items-baseline gap-1">
            {priceFrom ? (
              <Text
                className="font-display text-overline uppercase text-text-muted"
                testID={testID ? `${testID}-from` : undefined}>
                From
              </Text>
            ) : null}
            <PriceText amountKobo={priceKobo} compareAtKobo={compareAtKobo} size="sm" />
          </View>
        )}
        {stockWords ? (
          <Badge
            label={stockWords.label}
            variant={stockWords.state === 'sold_out' ? 'error' : 'warning'}
            icon={stockWords.state === 'sold_out' ? 'close-circle-outline' : 'alert-circle-outline'}
            className="self-start"
            testID={testID ? `${testID}-stock` : undefined}
          />
        ) : null}
      </View>
    </PressableScale>
  );
}
