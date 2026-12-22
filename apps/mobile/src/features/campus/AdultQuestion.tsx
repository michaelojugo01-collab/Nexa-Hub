import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { useTheme } from '@/theme/ThemeProvider';

import { campusCopy } from './copy';

const copy = campusCopy.adult;

/** "Are you 18 or older?" (decision R7-1). A yes or no; never a date of birth. */
export function AdultQuestion({
  value,
  onChange,
  error,
  testID = 'adult',
}: {
  value: boolean | null;
  onChange: (adult: boolean) => void;
  error?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="gap-2" testID={testID}>
      <Text accessibilityRole="header" className="font-display text-subheading text-text">
        {copy.question}
      </Text>
      <Text className="text-body-sm text-text-muted">{copy.why}</Text>
      <View accessibilityRole="radiogroup">
        {([true, false] as const).map((adult) => (
          <Pressable
            key={String(adult)}
            onPress={() => onChange(adult)}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === adult }}
            accessibilityLabel={adult ? copy.yes : copy.no}
            testID={`${testID}-${adult ? 'yes' : 'no'}`}
            className="min-h-12 flex-row items-center gap-3 active:opacity-80">
            <Ionicons
              name={value === adult ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={value === adult ? colors.primary : colors.textSubtle}
            />
            <Text className="flex-1 text-body text-text">{adult ? copy.yes : copy.no}</Text>
          </Pressable>
        ))}
      </View>
      {error ? <Text className="text-body-sm text-error">{error}</Text> : null}
      {value === false ? (
        <InlineNotice tone="info" message={copy.underNote} testID={`${testID}-under-note`} />
      ) : null}
    </View>
  );
}
