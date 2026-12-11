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
  typeLabel,
  featured = false,
  onPress,
  layout = 'grid',
  className,
  testID,
}: ProductCardProps) {
  const { colors } = useTheme();
  const a11yLabel = `${title} by ${storeName}, ${priceLabel ?? speakKobo(priceKobo)}${featured ? ', featured' : ''}`;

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
        {priceLabel ? (
          <Text
            className="font-display text-sm text-text"
            numberOfLines={2}
            testID={testID ? `${testID}-price-label` : undefined}>
            {priceLabel}
          </Text>
        ) : (
          <PriceText amountKobo={priceKobo} compareAtKobo={compareAtKobo} size="sm" />
        )}
      </View>
    </PressableScale>
  );
}
