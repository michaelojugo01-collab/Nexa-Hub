import { Pressable, View } from 'react-native';
import { Text } from '@/components';

type Props = {
  title: string;
  onSeeAll?: () => void;
  testID?: string;
};

/** A section title, with "See all" when the section has a full list. */
export function SectionHeader({ title, onSeeAll, testID }: Props) {
  return (
    <View className="flex-row items-center justify-between px-5 pb-2 pt-5" testID={testID}>
      <Text accessibilityRole="header" className="flex-1 text-lg font-display text-text">
        {title}
      </Text>
      {onSeeAll ? (
        <Pressable
          onPress={onSeeAll}
          accessibilityRole="button"
          accessibilityLabel={`See all: ${title}`}
          hitSlop={12}
          testID={testID ? `${testID}-see-all` : undefined}>
          <Text className="text-sm font-display text-text-muted">See all</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
