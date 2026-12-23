import { spacing } from '@nexa/ui';
import { useRef } from 'react';
import { ScrollView, View, type ScrollViewInstance } from 'react-native';

import { Chip } from './Chip';

/** One row of chips (tabs, periods, months, categories). It opens with the chosen one in view. */
export function ChipRow<K extends string | null>({
  label,
  options,
  value,
  onChange,
  className,
  testID,
}: {
  /** What the row chooses, for screen readers */
  label: string;
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  className?: string;
  /** Each chip is `${testID}-${key}` */
  testID: string;
}) {
  const row = useRef<ScrollViewInstance>(null);
  const placed = useRef<K | undefined>(undefined);
  return (
    <ScrollView
      ref={row}
      horizontal
      showsHorizontalScrollIndicator={false}
      className={className ?? 'grow-0'}
      contentContainerClassName="gap-2 px-5"
      accessibilityLabel={label}
      testID={testID}>
      {options.map((o) => (
        <View
          key={o.key ?? 'all'}
          onLayout={(e) => {
            if (placed.current !== undefined || value !== o.key) return;
            placed.current = o.key;
            row.current?.scrollTo({ x: e.nativeEvent.layout.x - spacing[5], animated: false });
          }}>
          <Chip
            label={o.label}
            selected={value === o.key}
            onPress={() => onChange(o.key)}
            testID={`${testID}-${o.key ?? 'all'}`}
          />
        </View>
      ))}
    </ScrollView>
  );
}
