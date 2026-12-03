import Ionicons from '@expo/vector-icons/Ionicons';
import { LIBRARY_DEVICE_LIMIT, type LibraryDevice } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, ErrorState, ListItem, Screen, Sheet, Skeleton } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useTheme } from '@/theme/ThemeProvider';

import { ItemHeader } from './ItemHeader';
import { forgetContentAccess } from './use-content-access';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/**
 * The devices using one item, and why there is a limit of 2. Removing one (proposed
 * DELETE /v1/library/{id}/devices/{deviceId}) is allowed once every 30 days.
 */
export function DevicesScreen({ entitlementId, title }: { entitlementId: string; title: string }) {
  const { colors } = useTheme();
  const devices = useQuery({
    queryKey: queryKeys.libraryDevices(entitlementId),
    queryFn: () => api.listLibraryDevices(entitlementId),
  });
  const [removing, setRemoving] = useState<LibraryDevice | null>(null);
  const remove = useMutation({
    mutationFn: (deviceId: string) => api.removeLibraryDevice(entitlementId, deviceId),
    onSuccess: (page) => {
      queryClient.setQueryData(queryKeys.libraryDevices(entitlementId), page);
      forgetContentAccess(entitlementId);
      setRemoving(null);
    },
  });
  const page = devices.data;
  const hasCurrent = page?.data.some((d) => d.isCurrent);
  const full = (page?.data.length ?? 0) >= LIBRARY_DEVICE_LIMIT;

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll testID="devices-screen">
      <ItemHeader title="Devices" subtitle={title} testID="devices-header" />
      <View className="gap-4 px-5 py-4">
        <Text className="text-sm text-text-muted">
          Each purchase works on up to {LIBRARY_DEVICE_LIMIT} devices, so it stays yours. A phone is
          added the first time you open the item on it.
        </Text>
        {devices.isPending ? (
          <View className="gap-3" testID="devices-loading">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </View>
        ) : devices.isError ? (
          <ErrorState
            variant={isOfflineError(devices.error) ? 'offline' : 'error'}
            message={isOfflineError(devices.error) ? undefined : errorMessage(devices.error)}
            onRetry={() => void devices.refetch()}
            retrying={devices.isRefetching}
            testID="devices-error"
          />
        ) : (
          <>
            <Card flush className="px-5">
              {page!.data.map((d, i) => (
                <ListItem
                  key={d.id}
                  icon="phone-portrait-outline"
                  title={d.isCurrent ? `${d.name} (this phone)` : d.name}
                  subtitle={`Last used ${day(d.lastUsedAt)}`}
                  right={
                    page!.removalAvailableAt ? undefined : (
                      <Button
                        label="Remove"
                        size="sm"
                        variant="ghost"
                        onPress={() => setRemoving(d)}
                        testID={`devices-remove-${d.id}`}
                      />
                    )
                  }
                  last={i === page!.data.length - 1}
                  testID={`devices-row-${d.id}`}
                />
              ))}
              {page!.data.length === 0 ? (
                <Text className="py-4 text-sm text-text-muted">No devices yet.</Text>
              ) : null}
            </Card>
            {page!.removalAvailableAt ? (
              <Text className="text-sm text-text-muted" testID="devices-cooldown">
                You removed a device recently. You can remove another on{' '}
                {day(page!.removalAvailableAt)}.
              </Text>
            ) : (
              <Text className="text-xs text-text-muted">
                You can remove one device every 30 days.
              </Text>
            )}
            {!hasCurrent && !full ? (
              <View className="gap-2" testID="devices-free">
                <View className="flex-row items-center gap-2">
                  <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                  <Text className="flex-1 text-sm text-text">
                    There’s a free place for this phone.
                  </Text>
                </View>
                <Button
                  label="Open it on this phone"
                  onPress={() => router.replace(`/library/${entitlementId}`)}
                  testID="devices-open"
                />
              </View>
            ) : null}
          </>
        )}
      </View>
      <Sheet
        visible={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name ?? 'device'}?`}
        testID="devices-remove-sheet">
        <View className="gap-3 pb-2">
          <Text className="text-sm text-text-muted">
            {removing?.isCurrent
              ? 'This phone won’t open the item until you add it again.'
              : 'That device won’t open this item any more. You can then use it here.'}{' '}
            You can only remove one device every 30 days.
          </Text>
          {remove.isError ? (
            <Text className="text-sm text-error" testID="devices-remove-error">
              {errorMessage(remove.error)}
            </Text>
          ) : null}
          <Button
            label="Remove device"
            loading={remove.isPending}
            onPress={() => removing && remove.mutate(removing.id)}
            testID="devices-remove-confirm"
          />
          <Button label="Keep it" variant="ghost" onPress={() => setRemoving(null)} />
        </View>
      </Sheet>
    </Screen>
  );
}
