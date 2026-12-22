import Ionicons from '@expo/vector-icons/Ionicons';
import type { RatingCompact } from '@nexa/api-contract';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';

const FIVE = [1, 2, 3, 4, 5] as const;

/**
 * A whole-number rating as five stars (one review's rating: an integer from the server). The
 * stars are decoration; the words carry the meaning for screen readers.
 */
export function StarRow({
  rating,
  size = 14,
  testID,
}: {
  rating: number;
  size?: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      className="flex-row gap-0.5"
      accessible
      accessibilityRole="image"
      accessibilityLabel={copy.stars.label(rating)}
      testID={testID}>
      {FIVE.map((n) => (
        <Ionicons
          key={n}
          name={n <= rating ? 'star' : 'star-outline'}
          size={size}
          color={n <= rating ? colors.text : colors.textSubtle}
        />
      ))}
    </View>
  );
}

/**
 * The compact rating on cards and rows: one star and the server's label ("4.6 (15)"). Shows
 * nothing until the server has an average (below its minimum the label would only say "New").
 */
export function RatingLabel({
  rating,
  className,
  testID,
}: {
  rating: RatingCompact | null | undefined;
  className?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  if (!rating || rating.average === null) return null;
  return (
    <View
      className={cn('flex-row items-center gap-1', className)}
      accessible
      accessibilityLabel={`Rated ${rating.average} out of 5 from ${rating.count} reviews`}
      testID={testID}>
      <Ionicons name="star" size={12} color={colors.text} />
      <Text className="text-caption text-text-muted" numberOfLines={1}>
        {rating.label}
      </Text>
    </View>
  );
}

/** Choosing 1–5 stars (the review sheet). Each star is a 48-point radio. */
export function StarPicker({
  value,
  onChange,
  testID = 'star-picker',
}: {
  value: number | null;
  onChange: (n: number) => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      className="flex-row justify-center"
      accessibilityRole="radiogroup"
      accessibilityLabel={copy.stars.group}
      testID={testID}>
      {FIVE.map((n) => {
        const on = value !== null && n <= value;
        return (
          <Pressable
            key={n}
            onPress={() => {
              haptics.selection();
              onChange(n);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: value === n }}
            accessibilityLabel={copy.stars.pick(n)}
            className="h-14 w-14 items-center justify-center"
            testID={`${testID}-${n}`}>
            <Ionicons
              name={on ? 'star' : 'star-outline'}
              size={36}
              color={on ? colors.text : colors.textMuted}
            />
          </Pressable>
        );
      })}
    </View>
  );
}
