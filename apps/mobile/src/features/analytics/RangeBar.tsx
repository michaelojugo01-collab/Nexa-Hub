import { View } from 'react-native';

import { ChipRow, Text, Toggle } from '@/components';

import { RANGE_OPTIONS, useAnalyticsRange } from './range-store';

/** Range chips and the compare switch, at the top of every analytics screen (sticky). */
export function RangeBar({
  onCustom,
  comparable = true,
  testID = 'analytics-range',
}: {
  onCustom?: () => void;
  /** False where the server has nothing to compare (tracking links): no switch. */
  comparable?: boolean;
  testID?: string;
}) {
  const key = useAnalyticsRange((s) => s.key);
  const from = useAnalyticsRange((s) => s.from);
  const to = useAnalyticsRange((s) => s.to);
  const compare = useAnalyticsRange((s) => s.compare);
  const setRange = useAnalyticsRange((s) => s.setRange);
  const setCompare = useAnalyticsRange((s) => s.setCompare);
  const options: { key: string; label: string }[] = [
    ...RANGE_OPTIONS,
    ...(onCustom
      ? [{ key: 'custom', label: key === 'custom' && from && to ? `${from} – ${to}` : 'Custom…' }]
      : []),
  ];
  return (
    <View className="gap-2 border-b border-border bg-bg pb-2" testID={`${testID}-bar`}>
      <ChipRow
        label="Period"
        options={options}
        value={key as string}
        onChange={(next) => {
          if (next === 'custom') return onCustom?.();
          const option = RANGE_OPTIONS.find((o) => o.key === next);
          if (option) setRange(option.key);
        }}
        testID={testID}
      />
      {comparable ? (
        <View className="flex-row items-center justify-between px-5">
          <Text className="text-sm text-text-muted">Compare with the previous period</Text>
          <Toggle
            value={compare && key !== 'all'}
            disabled={key === 'all'}
            onValueChange={setCompare}
            accessibilityLabel="Compare with the previous period"
            testID={`${testID}-compare`}
          />
        </View>
      ) : null}
    </View>
  );
}
