import { Redirect, Stack } from 'expo-router';
import { View } from 'react-native';

import { ErrorState, Screen, Skeleton } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { ShareKit } from './ShareKit';
import { useAmbassador, useReferralProgramme } from './use-referrals';

/** /account/ambassador/share — the campus link, QR code and poster. The terms come first. */
export function AmbassadorShareScreen() {
  const me = useAmbassador();
  const programme = useReferralProgramme();
  const d = me.data;
  const failed = me.error ?? programme.error;
  if (programme.data && !programme.data.terms.accepted) {
    return <Redirect href="/account/refer/terms" />;
  }
  return (
    <>
      <Stack.Screen options={{ title: copy.ambassador.kit }} />
      {d && programme.data ? (
        <ShareKit
          code={d.code}
          link={d.link}
          message={`${d.posterTitle}. ${d.posterLine} ${d.link}`}
          headline={d.posterTitle}
          source="ambassador"
          testID="ambassador-kit"
        />
      ) : (
        <Screen testID="ambassador-kit-waiting">
          {failed ? (
            <ErrorState
              variant={isOfflineError(failed) ? 'offline' : 'error'}
              message={isOfflineError(failed) ? undefined : errorMessage(failed)}
              onRetry={() => {
                void me.refetch();
                void programme.refetch();
              }}
              testID="ambassador-kit-error"
            />
          ) : (
            <View className="gap-4 pt-4" testID="ambassador-kit-loading">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-40 w-full" />
            </View>
          )}
        </Screen>
      )}
    </>
  );
}
