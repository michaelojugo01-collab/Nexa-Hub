import type { AmbassadorSignup } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { EmptyState, ErrorState, Screen, SkeletonListItem } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { SignupRow } from './SignupRow';
import { useAmbassadorSignups } from './use-referrals';

/** /account/ambassador/signups?period= — everyone who joined with the ambassador's code. */
export function AmbassadorSignupsScreen() {
  const { period } = useLocalSearchParams<{ period?: string }>();
  const signups = useAmbassadorSignups(period ?? null);
  const items = signups.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen padded={false} testID="ambassador-signups-screen">
      <Stack.Screen options={{ title: copy.ambassador.signups }} />
      {signups.isPending ? (
        <View className="px-5" testID="ambassador-signups-loading">
          <SkeletonListItem />
          <SkeletonListItem />
          <SkeletonListItem />
        </View>
      ) : signups.isError && !items.length ? (
        <ErrorState
          variant={isOfflineError(signups.error) ? 'offline' : 'error'}
          message={isOfflineError(signups.error) ? undefined : errorMessage(signups.error)}
          onRetry={() => void signups.refetch()}
          testID="ambassador-signups-screen-error"
        />
      ) : !items.length ? (
        <EmptyState
          icon="people-outline"
          title={copy.ambassador.joinedEmpty}
          description={copy.ambassador.joinedEmptyBody}
          testID="ambassador-signups-screen-empty"
        />
      ) : (
        <FlashList<AmbassadorSignup>
          testID="ambassador-signups-screen-list"
          data={items}
          keyExtractor={(s) => s.id}
          renderItem={({ item, index }) => (
            <View className="px-5">
              <SignupRow signup={item} last={index === items.length - 1} />
            </View>
          )}
          onEndReached={() => {
            if (signups.hasNextPage && !signups.isFetchingNextPage) void signups.fetchNextPage();
          }}
        />
      )}
    </Screen>
  );
}
