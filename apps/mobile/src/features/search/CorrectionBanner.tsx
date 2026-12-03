import { View } from 'react-native';
import { Text } from '@/components';

type Props = { corrected: string; original: string; onSearchOriginal: () => void };

/** "Showing results for X. Search instead for Y" when the server fixed a typo. */
export function CorrectionBanner({ corrected, original, onSearchOriginal }: Props) {
  return (
    <View
      className="mx-3 mb-2 gap-0.5 rounded-md bg-surface-muted px-3 py-2"
      testID="search-corrected"
      accessibilityLiveRegion="polite">
      <Text className="text-sm text-text">
        Showing results for <Text className="font-display">{corrected}</Text>
      </Text>
      <Text className="text-sm text-text-muted">
        Search instead for{' '}
        <Text
          onPress={onSearchOriginal}
          accessibilityRole="link"
          className="font-display text-text underline"
          testID="search-instead">
          {original}
        </Text>
      </Text>
    </View>
  );
}
