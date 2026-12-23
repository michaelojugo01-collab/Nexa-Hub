import { appStoreUrl, playStoreUrl } from '@nexa/config/site';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useEffect, useRef } from 'react';
import { BackHandler, Keyboard, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, EmptyState } from '@/components';
import { publicApi } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { openExternal } from '@/lib/open-external';
import { isClosed, useAppStatus } from '@/stores/app-status-store';

import { appStatusCopy as copy } from './copy';

const FIVE_MINUTES = 5 * 60;
const storeUrl = () => (Platform.OS === 'ios' ? appStoreUrl : playStoreUrl());

/**
 * Maintenance and forced updates (addition 3). The server decides and writes the words; this covers
 * the app without closing what is underneath, so nobody loses what they were typing. A failed
 * check changes nothing: the app never closes because it couldn't ask.
 */
export function AppStatusGate() {
  const query = useQuery({
    queryKey: queryKeys.appStatus,
    queryFn: () =>
      publicApi.getAppStatus({
        platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
        version: Constants.expoConfig?.version ?? '0',
      }),
    // Coming back to the app asks again if the last answer is older than this.
    staleTime: 60_000,
    refetchInterval: (q) => (q.state.data?.checkAgainSec ?? FIVE_MINUTES) * 1000,
    retry: 1,
  });
  const keep = useAppStatus((s) => s.set);
  const status = useAppStatus((s) => s.status);
  const closed = useAppStatus(isClosed);

  useEffect(() => {
    if (query.data) keep(query.data);
  }, [query.data, keep]);

  const wasClosed = useRef(false);
  useEffect(() => {
    if (closed) Keyboard.dismiss();
    // Open again: what failed meanwhile is asked for again.
    else if (wasClosed.current)
      void queryClient.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== queryKeys.appStatus[0],
      });
    wasClosed.current = closed;
  }, [closed]);

  // Android's back button must not move the screens underneath.
  useEffect(() => {
    if (!closed) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [closed]);

  if (!closed || !status) return null;
  const update = status.state === 'update_required';
  return (
    <SafeAreaView className="absolute inset-0 bg-bg" testID="app-closed" accessibilityViewIsModal>
      <EmptyState
        icon={update ? 'cloud-download-outline' : 'construct-outline'}
        title={status.title ?? ''}
        description={status.message ?? undefined}
        className="flex-1"
        testID="app-closed-state"
      />
      <View className="gap-2 px-5 pb-4">
        {update ? (
          <Button
            label={copy.update}
            fullWidth
            onPress={() => void openExternal(storeUrl())}
            testID="app-closed-update"
          />
        ) : null}
        <Button
          label={copy.tryAgain}
          variant={update ? 'ghost' : 'primary'}
          fullWidth
          loading={query.isFetching}
          onPress={() => void query.refetch()}
          testID="app-closed-retry"
        />
      </View>
    </SafeAreaView>
  );
}
