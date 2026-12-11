import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Card, Skeleton, Text } from '@/components';
import { useFeatureFlag } from '@/lib/flags';

import { copy } from './copy';
import { SupporterRow } from './SupporterRow';
import { useStoreTipSettings, useTopSupporters } from './use-tips';

/**
 * Store page: this month's top three supporters and "See all" (R1). Public tips only; hidden
 * while the flag is off, tips are off for the store, or there is nobody to show yet.
 */
export function TopSupportersCard({ storeSlug }: { storeSlug: string }) {
  const on = useFeatureFlag('tips');
  const settings = useStoreTipSettings(storeSlug);
  const top = useTopSupporters(storeSlug, null, 3);
  if (!on || !settings.data?.enabled) return null;
  if (top.isPending) {
    return (
      <View className="px-5 pt-4" testID="top-supporters-loading">
        <Skeleton className="h-28 w-full rounded-lg" />
      </View>
    );
  }
  const page = top.data?.pages[0];
  // A failed or empty read simply leaves the card out: it is extra, not the store's content.
  if (!page || page.data.length === 0) return null;
  return (
    <View className="px-5 pt-4">
      <Card className="gap-1" testID="top-supporters">
        <View className="flex-row items-center justify-between">
          <Text variant="label" accessibilityRole="header" className="text-text">
            {copy.supporters.title}
          </Text>
          <Text className="text-caption text-text-muted">{page.month.label}</Text>
        </View>
        {page.data.map((s) => (
          <SupporterRow key={s.rank} supporter={s} testID={`top-supporter-${s.rank}`} />
        ))}
        <Button
          label={copy.supporters.seeAll}
          variant="ghost"
          size="sm"
          onPress={() =>
            router.push({ pathname: '/supporters/[slug]', params: { slug: storeSlug } })
          }
          testID="top-supporters-see-all"
        />
      </Card>
    </View>
  );
}
