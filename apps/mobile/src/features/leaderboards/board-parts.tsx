import type { LeaderboardHub } from '@nexa/api-contract';
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Chip, SegmentedControl, Skeleton } from '@/components';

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

/** One row of filter chips (months, categories). */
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
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2 px-5"
      accessibilityLabel={label}
      testID={testID}>
      {options.map((o) => (
        <Chip
          key={o.key ?? 'all'}
          label={o.label}
          selected={value === o.key}
          onPress={() => onChange(o.key)}
          testID={`${testID}-${o.key ?? 'all'}`}
        />
      ))}
    </ScrollView>
  );
}

/** The server's tabs (none with only one) and its months. */
export function BoardTabs({
  hub,
  tab,
}: {
  hub: LeaderboardHub;
  tab: LeaderboardHub['tabs'][number]['key'];
}) {
  if (hub.tabs.length < 2) return null;
  return (
    <SegmentedControl
      className="mx-5"
      options={hub.tabs.map((t) => ({ value: t.key, label: t.label }))}
      value={tab}
      onChange={(key) => router.setParams({ tab: key })}
      testID="leaderboards-tabs"
    />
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
