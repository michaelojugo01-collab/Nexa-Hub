import { useEffect } from 'react';
import { ApiError } from '@nexa/api-contract';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { EmptyState, ErrorState, Screen, Skeleton } from '@/components';
import { isOfflineError } from '@/lib/api/error-message';

import { AccessErrorState } from './AccessErrorState';
import { DevicesScreen } from './DevicesScreen';
import { FileItemScreen } from './FileItemScreen';
import { ItemHeader } from './ItemHeader';
import { LinkRevealScreen } from './LinkRevealScreen';
import { MediaPlayerScreen } from './MediaPlayerScreen';
import { PdfReaderScreen } from './PdfReaderScreen';
import { useLibraryItem } from './use-library-item';
import { track } from '@/lib/analytics';

/** /library/[id]: opens an item with the right screen for its content kind. */
export function OpenItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useLibraryItem(id);

  // F11 content engagement: one "opened" per item per visit.
  const openedProduct = item.data?.product.id;
  useEffect(() => {
    if (openedProduct) track('content_opened', { productId: openedProduct });
  }, [openedProduct]);

  if (!item.data) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="open-item">
        <ItemHeader title="Library" testID="open-item-header" />
        {item.isPending ? (
          <View className="gap-3 px-5 py-4" testID="open-item-loading">
            <Skeleton className="aspect-4/3 w-full" />
            <Skeleton className="h-6 w-1/2" />
          </View>
        ) : item.isError ? (
          <ErrorState
            variant={isOfflineError(item.error) ? 'offline' : 'error'}
            onRetry={() => void item.refetch()}
            testID="open-item-error"
          />
        ) : (
          <EmptyState
            title="Not in your library"
            description="We couldn’t find this item in your library."
            testID="open-item-missing"
          />
        )}
      </Screen>
    );
  }

  const data = item.data;
  // Refunded and expired items explain themselves without asking for access.
  if (data.status !== 'active') {
    const code = data.status === 'revoked' ? 'ENTITLEMENT_REVOKED' : 'ENTITLEMENT_EXPIRED';
    const when = data.expiresAt
      ? new Date(data.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
      : null;
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="open-item">
        <ItemHeader title={data.product.title} testID="open-item-header" />
        <AccessErrorState
          error={
            new ApiError(data.status === 'revoked' ? 410 : 403, {
              code,
              message:
                data.status === 'revoked'
                  ? 'You were refunded, so this item was removed from your library.'
                  : when
                    ? `Your access to this item ended on ${when}.`
                    : 'The access period for this item is over.',
            })
          }
          entitlementId={data.id}
          testID="item-blocked"
        />
      </Screen>
    );
  }

  switch (data.contentKind) {
    case 'pdf':
      return <PdfReaderScreen item={data} />;
    case 'video':
    case 'audio':
      return <MediaPlayerScreen item={data} />;
    case 'link':
      return <LinkRevealScreen item={data} />;
    default:
      return <FileItemScreen item={data} />;
  }
}

/** /library/[id]/devices */
export function ItemDevicesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useLibraryItem(id);
  return <DevicesScreen entitlementId={id} title={item.data?.product.title ?? ''} />;
}
