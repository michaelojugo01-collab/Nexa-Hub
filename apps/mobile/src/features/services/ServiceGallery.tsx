import { SERVICE_GALLERY_MAX, type OwnProduct } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef } from 'react';
import { View } from 'react-native';

import { Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { PhotoManager } from '@/features/physical/PhotoGrid';
import { applyOwnProduct } from '@/features/products/use-own-product';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';

/**
 * A service's pictures: the same photo manager as physical items, over the listing's cover
 * uploads. A finished upload is checked by the server first (scanning), then added to the
 * gallery; the server keeps the order and uses the first one as the cover.
 */
export function ServiceGallery({
  product,
  testID = 'service-gallery',
}: {
  product: OwnProduct;
  testID?: string;
}) {
  const gallery = product.service?.gallery ?? [];
  const save = useMutation({
    mutationFn: (galleryAssetIds: string[]) =>
      api.updateProduct(product.id, { service: { galleryAssetIds } }),
    onSuccess: applyOwnProduct,
    onError: (error) => toast.show(errorMessage(error), 'error'),
  });
  const inGallery = new Set(gallery.map((g) => g.assetId));
  const waiting = product.assets.filter((a) => a.kind === 'cover' && !inGallery.has(a.id));
  const checking = waiting.some((a) => a.status === 'scanning' || a.status === 'processing');
  const rejected = waiting.some((a) => a.status === 'rejected');
  const ready = waiting.filter((a) => a.status === 'ready').map((a) => a.id);
  const readyKey = ready.join(',');

  const tried = useRef(new Set<string>());
  const attach = useEffectEvent(() => {
    const fresh = ready.filter((id) => !tried.current.has(id));
    if (fresh.length === 0) return;
    fresh.forEach((id) => tried.current.add(id));
    save.mutate([...gallery.map((g) => g.assetId), ...fresh].slice(0, SERVICE_GALLERY_MAX));
  });
  // Several uploads can finish together: wait for a save to end before the next one.
  useEffect(() => {
    if (readyKey && !save.isPending) attach();
  }, [readyKey, save.isPending]);

  return (
    <View className="gap-3">
      <PhotoManager
        productId={product.id}
        kind="cover"
        photos={gallery.map((g) => ({ id: g.assetId, uri: g.url }))}
        max={SERVICE_GALLERY_MAX}
        words={copy.gallery}
        busy={save.isPending}
        onOrder={(order) => save.mutate(order)}
        testID={testID}
      />
      {checking ? (
        <Text className="text-caption text-text-muted" testID={`${testID}-checking`}>
          {copy.gallery.checking}
        </Text>
      ) : null}
      {rejected ? (
        <InlineNotice tone="error" message={copy.gallery.rejected} testID={`${testID}-rejected`} />
      ) : null}
    </View>
  );
}
