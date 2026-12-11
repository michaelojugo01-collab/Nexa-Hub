import type { LibraryItem } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Card, Screen, Text } from '@/components';
import { isOfflineError } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';
import { formatBytes } from '@/features/products/product-ui';
import { InfoButton } from '@/features/guidance/InfoButton';

import { AccessErrorState } from './AccessErrorState';
import { resolveSignedUrl } from './content';
import { DownloadControls } from './DownloadControls';
import { downloadedFile } from './downloads';
import { ItemHeader } from './ItemHeader';
import { ReportSheet } from './ReportSheet';
import { stopTiming } from './timing';
import { forgetContentAccess, useContentAccess } from './use-content-access';
import { useSecureScreen } from './use-secure-screen';
import { WatermarkOverlay } from './WatermarkOverlay';

/**
 * Items the app can't show itself (ZIP, XLSX…) and single images. The server is asked first
 * (refunds and expiry block it); then the buyer downloads the file into Nexa Hub and can hand
 * it to another app.
 */
export function FileItemScreen({ item }: { item: LibraryItem }) {
  useSecureScreen('nexa-file');
  const online = useOnline();
  const [downloaded] = useState(() => downloadedFile(item.id));
  const access = useContentAccess(item.id, { enabled: online || !downloaded });
  const [remoteImageUri, setRemoteImageUri] = useState<string | null>(null);
  const imageUri = item.contentKind === 'image' ? (downloaded?.uri ?? remoteImageUri) : null;
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    if (access.data) stopTiming('file screen ready');
    if (item.contentKind !== 'image' || downloaded || !access.data?.url) return;
    resolveSignedUrl(access.data.url)
      .then(setRemoteImageUri)
      .catch(() => undefined);
  }, [access.data, item.contentKind, downloaded]);
  useEffect(() => () => forgetContentAccess(item.id), [item.id]);

  const offlineOk = !!downloaded && (!online || (access.isError && isOfflineError(access.error)));
  let body;
  if (access.isError && !offlineOk) {
    body = (
      <AccessErrorState
        error={access.error}
        entitlementId={item.id}
        onRetry={() => void access.refetch()}
        retrying={access.isFetching}
        testID="file-error"
      />
    );
  } else if (access.isPending && !offlineOk && online) {
    body = (
      <View className="mt-10" testID="file-loading">
        <ActivityIndicator />
      </View>
    );
  } else {
    body = (
      <View className="gap-4 px-5 py-4">
        {item.contentKind === 'image' && imageUri ? (
          <View>
            <Image
              source={{ uri: imageUri }}
              contentFit="contain"
              className="aspect-square w-full rounded-lg bg-surface-muted"
              accessibilityLabel={item.product.title}
            />
            <WatermarkOverlay label={access.data?.watermark.label} />
          </View>
        ) : item.product.imageUrl ? (
          <Image
            source={{ uri: item.product.imageUrl }}
            contentFit="cover"
            className="aspect-video w-full rounded-lg bg-surface-muted"
            accessible={false}
          />
        ) : null}
        <Card>
          <Text className="text-sm font-display text-text" testID="file-name">
            {item.fileName ?? 'File'}
          </Text>
          <Text className="text-xs text-text-muted">
            {[item.product.typeName, item.sizeBytes ? formatBytes(item.sizeBytes) : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {!item.product.onSale ? (
            <Text className="mt-2 text-xs text-text-muted" testID="file-not-on-sale">
              No longer on sale. You keep access because you bought it.
            </Text>
          ) : null}
        </Card>
        <DownloadControls item={item} testID="file-download" />
      </View>
    );
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll testID="file-screen">
      <ItemHeader
        title={item.product.title}
        subtitle={item.product.store.name}
        onReport={() => setReportOpen(true)}
        right={
          access.data?.watermark.label ? (
            <InfoButton explainer="watermark" testID="file-watermark-info" />
          ) : null
        }
        testID="file-header"
      />
      {body}
      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        productId={item.product.id}
        entitlementId={item.id}
        existing={item.report}
      />
    </Screen>
  );
}
