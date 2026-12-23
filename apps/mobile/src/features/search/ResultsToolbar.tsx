import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';
import { GuideTarget } from '@/features/guidance/GuideTarget';

import type { FilterChip } from './search-params';

type Props = {
  chips: FilterChip[];
  onRemove: (key: FilterChip['key']) => void;
  onOpenFilters: () => void;
  /** Guidance: mark the Filters button for the search-filters tip. */
  guideTarget?: string;
  activeCount: number;
  /** The server's total; null while the first page loads. */
  total: number | null;
  updating?: boolean;
  testID: string;
};

/** Result count, the active filters as removable chips, and the Filters button. */
export function ResultsToolbar({
  chips,
  onRemove,
  onOpenFilters,
  guideTarget,
  activeCount,
  total,
  updating,
  testID,
}: Props) {
  const { colors } = useTheme();
  return (
    <View className="gap-2 pb-2" testID={testID}>
      <View className="flex-row items-center justify-between px-3">
        <Text
          className="text-sm text-text-muted"
          accessibilityLiveRegion="polite"
          testID={`${testID}-count`}>
          {total === null
            ? 'Searching…'
            : `${total.toLocaleString('en-NG')} ${total === 1 ? 'result' : 'results'}${updating ? ' · updating…' : ''}`}
        </Text>
        <MaybeTarget name={guideTarget}>
          <Pressable
            onPress={onOpenFilters}
            accessibilityRole="button"
            accessibilityLabel={activeCount ? `Filters, ${activeCount} on` : 'Filters and sort'}
            hitSlop={4}
            testID={`${testID}-filters`}
            className="h-10 flex-row items-center gap-1 rounded-full border border-border px-3 active:opacity-80">
            <Ionicons name="options-outline" size={18} color={colors.text} />
            <Text className="text-sm font-display text-text">
              Filters{activeCount ? ` (${activeCount})` : ''}
            </Text>
          </Pressable>
        </MaybeTarget>
      </View>
      {chips.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 px-3">
          {chips.map((chip) => (
            <Pressable
              key={chip.key}
              onPress={() => onRemove(chip.key)}
              accessibilityRole="button"
              accessibilityLabel={`Remove filter: ${chip.label}`}
              testID={`${testID}-chip-${chip.key}`}
              hitSlop={4}
              className="h-10 flex-row items-center gap-1 rounded-full bg-primary px-3 active:opacity-80">
              <Text className="text-sm text-text-inverse" numberOfLines={1}>
                {chip.label}
              </Text>
              <Ionicons name="close" size={14} color={colors.textInverse} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function MaybeTarget({ name, children }: { name?: string; children: ReactNode }) {
  return name ? <GuideTarget name={name}>{children}</GuideTarget> : <>{children}</>;
}
