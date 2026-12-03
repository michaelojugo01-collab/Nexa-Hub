import { ScrollView, Text, View } from 'react-native';

import { Chip, Toggle } from '@/components';

import { RANGE_OPTIONS, useAnalyticsRange } from './range-store';

/** Range chips and the compare switch, at the top of every analytics screen (sticky). */
export function RangeBar({
  onCustom,
  testID = 'analytics-range',
}: {
  onCustom?: () => void;
  testID?: string;
}) {
  const key = useAnalyticsRange((s) => s.key);
  const from = useAnalyticsRange((s) => s.from);
  const to = useAnalyticsRange((s) => s.to);
  const compare = useAnalyticsRange((s) => s.compare);
  const setRange = useAnalyticsRange((s) => s.setRange);
  const setCompare = useAnalyticsRange((s) => s.setCompare);
  const chip = (id: string, label: string, selected: boolean, onPress: () => void) => (
    <Chip key={id} label={label} selected={selected} onPress={onPress} testID={`${testID}-${id}`} />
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
        <Toggle
          value={compare && key !== 'all'}
          disabled={key === 'all'}
          onValueChange={setCompare}
          accessibilityLabel="Compare with the previous period"
          testID={`${testID}-compare`}
        />
      </View>
    </View>
  );
}
