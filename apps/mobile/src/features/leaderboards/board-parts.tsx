import type { LeaderboardHub } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { router } from 'expo-router';
import { useRef } from 'react';
import { ScrollView, View, type ScrollViewInstance } from 'react-native';

import { Chip, Skeleton } from '@/components';

import { copy } from './copy';

const ROWS = [0, 1, 2, 3, 4, 5];

export function BoardSkeleton() {
  return (
    <View className="gap-3 px-5 py-2" testID="leaderboards-loading">
      <Skeleton className="h-24 w-full rounded-lg" />
      {ROWS.map((i) => (
        <Skeleton key={i} className="h-14 w-full rounded-md" />
      ))}
    </View>
  );
}

/** One row of chips (tabs, months, categories). It opens with the chosen one in view. */
export function Filters({
  label,
  options,
  value,
  onChange,
  testID,
}: {
  label: string;
  options: { key: string | null; label: string }[];
  value: string | null;
  onChange: (key: string | null) => void;
  testID: string;
}) {
  const row = useRef<ScrollViewInstance>(null);
  const placed = useRef(false);
  return (
    <ScrollView
      ref={row}
      horizontal
      showsHorizontalScrollIndicator={false}
      className="grow-0"
      contentContainerClassName="gap-2 px-5"
      accessibilityLabel={label}
      testID={testID}>
      {options.map((o) => (
        <View
          key={o.key ?? 'all'}
          onLayout={(e) => {
            if (placed.current || value !== o.key) return;
            placed.current = true;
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

export function MonthFilter({ hub, month }: { hub: LeaderboardHub; month: string | null }) {
  return (
    <Filters
      label={copy.month}
      options={hub.months.map((m) => ({ key: m.key, label: m.label }))}
      value={month}
      onChange={(key) => router.setParams({ month: key ?? undefined })}
      testID="leaderboards-month"
    />
  );
}
