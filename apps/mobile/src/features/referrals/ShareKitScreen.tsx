import { Redirect, Stack } from 'expo-router';
import { View } from 'react-native';

import { ErrorState, Screen, Skeleton } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { ShareKit } from './ShareKit';
import { useReferralProgramme } from './use-referrals';

/** /account/refer/share — the share kit. The terms come first, also for a direct link here. */
export function ShareKitScreen() {
  const programme = useReferralProgramme();
  const p = programme.data;
  if (p && !p.terms.accepted) return <Redirect href="/account/refer/terms" />;
  return (
    <>
      <Stack.Screen options={{ title: copy.kit.title }} />
      {p ? (
        <ShareKit code={p.code} link={p.link} message={p.shareMessage} />
      ) : (
        <Screen testID="share-kit-waiting">
          {programme.isError ? (
            <ErrorState
              variant={isOfflineError(programme.error) ? 'offline' : 'error'}
              message={isOfflineError(programme.error) ? undefined : errorMessage(programme.error)}
              onRetry={() => void programme.refetch()}
              testID="share-kit-error"
            />
          ) : (
            <View className="gap-4 pt-4" testID="share-kit-loading">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-40 w-full" />
            </View>
          )}
        </Screen>
      )}
    </>
  );
}
