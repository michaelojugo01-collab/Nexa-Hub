import type { LeaderboardHub } from '@nexa/api-contract';
import { router } from 'expo-router';
import { View } from 'react-native';

import { ChipRow, Skeleton } from '@/components';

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

export function MonthFilter({ hub, month }: { hub: LeaderboardHub; month: string | null }) {
  return (
    <ChipRow
      label={copy.month}
      options={hub.months.map((m) => ({ key: m.key, label: m.label }))}
      value={month}
      onChange={(key) => router.setParams({ month: key ?? undefined })}
      testID="leaderboards-month"
    />
  );
}
