import type { ReferredPerson } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { EmptyState, ErrorState, RefreshControl, Screen, SkeletonListItem } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { PersonRow } from './ReferScreen';
import { useReferredPeople } from './use-referrals';

/** /account/refer/people — everyone I referred, in the server's order, with its status. */
export function ReferredPeopleScreen() {
  const people = useReferredPeople();
  const [refreshing, setRefreshing] = useState(false);
  const items = people.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen padded={false} testID="referred-people">
      <Stack.Screen options={{ title: copy.people.title }} />
      {people.isPending ? (
        <View className="px-5" testID="referred-people-loading">
          <SkeletonListItem />
          <SkeletonListItem />
          <SkeletonListItem />
        </View>
      ) : people.isError && !items.length ? (
        <ErrorState
          variant={isOfflineError(people.error) ? 'offline' : 'error'}
          message={isOfflineError(people.error) ? undefined : errorMessage(people.error)}
          onRetry={() => void people.refetch()}
          testID="referred-people-error"
        />
      ) : !items.length ? (
        <EmptyState
          icon="people-outline"
          title={copy.refer.emptyTitle}
          description={copy.refer.emptyBody}
          testID="referred-people-empty"
        />
      ) : (
        <FlashList<ReferredPerson>
          testID="referred-people-list"
          data={items}
          keyExtractor={(p) => p.id}
          renderItem={({ item, index }) => (
            <View className="px-5">
              <PersonRow person={item} last={index === items.length - 1} />
            </View>
          )}
          onEndReached={() => {
            if (people.hasNextPage && !people.isFetchingNextPage) void people.fetchNextPage();
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await people.refetch();
                setRefreshing(false);
              }}
            />
          }
        />
      )}
    </Screen>
  );
}
