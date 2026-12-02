import { ScrollView, Pressable, Switch, Text, View } from 'react-native';

import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { RANGE_OPTIONS, useAnalyticsRange } from './range-store';

/** Range chips and the compare switch, at the top of every analytics screen (sticky). */
export function RangeBar({
  onCustom,
  testID = 'analytics-range',
}: {
  onCustom?: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const key = useAnalyticsRange((s) => s.key);
  const from = useAnalyticsRange((s) => s.from);
  const to = useAnalyticsRange((s) => s.to);
  const compare = useAnalyticsRange((s) => s.compare);
  const setRange = useAnalyticsRange((s) => s.setRange);
  const setCompare = useAnalyticsRange((s) => s.setCompare);
  const chip = (id: string, label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={id}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      testID={`${testID}-${id}`}
      className={cn(
        'h-10 justify-center rounded-full border px-3 active:opacity-80',
        selected ? 'border-primary bg-primary' : 'border-border bg-surface',
      )}>
      <Text className={cn('text-sm', selected ? 'text-text-inverse' : 'text-text')}>{label}</Text>
    </Pressable>
  );
  return (
    <View className="gap-2 border-b border-border bg-bg pb-2" testID={testID}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2 px-4">
        {RANGE_OPTIONS.map((o) => chip(o.key, o.label, key === o.key, () => setRange(o.key)))}
        {onCustom
          ? chip(
              'custom',
              key === 'custom' && from && to ? `${from} – ${to}` : 'Custom…',
              key === 'custom',
              onCustom,
            )
          : null}
      </ScrollView>
      <View className="flex-row items-center justify-between px-4">
        <Text className="text-sm text-text-muted">Compare with the previous period</Text>
        <Switch
          value={compare && key !== 'all'}
          disabled={key === 'all'}
          onValueChange={setCompare}
          trackColor={{ true: colors.primary, false: colors.borderStrong }}
          thumbColor={colors.surface}
          accessibilityLabel="Compare with the previous period"
          testID={`${testID}-compare`}
        />
      </View>
    </View>
  );
}
