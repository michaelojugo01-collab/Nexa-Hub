import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, EmptyState, ErrorState, Screen, SkeletonListItem, Text } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { SupporterRow } from './SupporterRow';
import { useStoreTipSettings, useTopSupporters } from './use-tips';

/**
 * /supporters/[slug] (R1): the full Top Supporters list for one month, months from the server.
 * Public tips only, ranks and names only (never amounts, phone numbers or emails).
 */
export function SupportersScreen() {
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const [month, setMonth] = useState<string | null>(null);
  const list = useTopSupporters(slug, month);
  const settings = useStoreTipSettings(slug);
  const first = list.data?.pages[0];
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const owner = !!settings.data?.isOwnStore;

  let body;
  if (list.isPending) {
    body = (
      <View className="px-5" testID="supporters-loading">
        {[0, 1, 2, 3, 4].map((i) => (
          <SkeletonListItem key={i} />
        ))}
      </View>
    );
  } else if (list.isError && rows.length === 0) {
    body = (
      <ErrorState
        variant={isOfflineError(list.error) ? 'offline' : 'error'}
        message={errorMessage(list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
        testID="supporters-error"
      />
    );
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        icon="heart-outline"
        title={copy.supporters.emptyTitle}
        description={owner ? copy.supporters.emptyOwner : copy.supporters.empty}
        testID="supporters-empty"
      />
    );
  } else {
    body = (
      <FlashList
        data={rows}
        keyExtractor={(s) => `${s.rank}`}
        renderItem={({ item }) => (
          <View className="px-5">
            <SupporterRow supporter={item} testID={`supporter-${item.rank}`} />
          </View>
        )}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        testID="supporters-list"
      />
    );
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="supporters">
      <ItemHeader title={copy.supporters.title} testID="supporters-header" />
      {first ? (
        <View className="gap-2 pt-3">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 px-5"
            accessibilityLabel={copy.supporters.month}
            testID="supporters-months">
            {first.months.map((m) => (
              <Chip
                key={m.value}
                label={m.label}
                selected={m.value === first.month.value}
                onPress={() => setMonth(m.value)}
                testID={`supporters-month-${m.value}`}
              />
            ))}
          </ScrollView>
          <Text className="px-5 text-caption text-text-muted">{copy.supporters.note}</Text>
        </View>
      ) : null}
      <View className="flex-1 pt-2">{body}</View>
    </Screen>
  );
}
