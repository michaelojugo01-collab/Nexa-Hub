import { isApiError, LibraryErrorCode } from '@nexa/api-contract';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, EmptyState, ErrorState } from '@/components';

/**
 * Plain-words screens for when the server refuses to open an item. The server's `message` is
 * shown where it says something specific (dates, limits); the titles are ours.
 */
export function AccessErrorState({
  error,
  entitlementId,
  onRetry,
  retrying,
  testID = 'access-error',
}: {
  error: unknown;
  entitlementId: string;
  onRetry?: () => void;
  retrying?: boolean;
  testID?: string;
}) {
  const code = isApiError(error) ? error.code : null;
  const message = isApiError(error) ? error.message : undefined;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/library'));

  switch (code) {
    case LibraryErrorCode.ENTITLEMENT_REVOKED:
      return (
        <EmptyState
          icon="return-down-back-outline"
          title="You were refunded, so this item was removed"
          description="Your money went back to you, so the item is no longer in your library. If you think this is a mistake, contact support."
          actionLabel="Back to library"
          onAction={back}
          testID={`${testID}-revoked`}
        />
      );
    case LibraryErrorCode.ENTITLEMENT_EXPIRED:
      return (
        <EmptyState
          icon="time-outline"
          title="Your access has ended"
          description={message ?? 'The access period for this item is over.'}
          actionLabel="Back to library"
          onAction={back}
          testID={`${testID}-expired`}
        />
      );
    case LibraryErrorCode.DEVICE_LIMIT_REACHED:
      return (
        <View testID={`${testID}-device-limit`}>
          <EmptyState
            icon="phone-portrait-outline"
            title="Already on 2 devices"
            description="Each purchase works on up to 2 devices. Remove one to use it on this phone."
          />
          <View className="gap-3 px-6">
            <Button
              label="See devices"
              onPress={() => router.replace(`/library/${entitlementId}/devices`)}
              testID={`${testID}-devices`}
            />
            <Button label="Back to library" variant="ghost" onPress={back} />
          </View>
        </View>
      );
    case LibraryErrorCode.DOWNLOAD_LIMIT_REACHED:
      return (
        <EmptyState
          icon="cloud-download-outline"
          title="No downloads left"
          description={
            message ?? 'You’ve used all your downloads. You can still open it in the app.'
          }
          actionLabel="Back to library"
          onAction={back}
          testID={`${testID}-download-limit`}
        />
      );
    case LibraryErrorCode.ENTITLEMENT_NOT_FOUND:
      return (
        <EmptyState
          icon="search-outline"
          title="Not in your library"
          description="We couldn’t find this item in your library."
          actionLabel="Back to library"
          onAction={back}
          testID={`${testID}-not-found`}
        />
      );
    default:
      if (isApiError(error) && error.isNetworkError) {
        return (
          <ErrorState
            variant="offline"
            message="Connect to the internet to open this. Downloaded items open offline."
            onRetry={onRetry}
            retrying={retrying}
            testID={`${testID}-offline`}
          />
        );
      }
      return (
        <ErrorState
          message={message}
          onRetry={onRetry}
          retrying={retrying}
          testID={`${testID}-error`}
        />
      );
  }
}
