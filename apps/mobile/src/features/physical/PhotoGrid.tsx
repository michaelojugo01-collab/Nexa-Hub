import { PHYSICAL_PHOTOS_MAX, type OwnProduct, type ProductPhoto } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, IconButton, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { cameraStanding, type PermissionStanding } from '@/features/guidance/permissions';
import { PermissionPrimer } from '@/features/guidance/PermissionPrimer';
import {
  restoreUploads,
  uploader,
  useUploadJobs,
  type UploadJob,
} from '@/features/products/upload';
import { errorMessage } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { choosePhotos, takePhoto, uploadPhoto, type PhotoPick } from './photos';
import { useArrangePhotos } from './use-physical';

const ACTIVE = new Set(['uploading', 'retrying', 'paused', 'failed', 'completing']);

/** Photo uploads still on their way for this product (done ones appear in the product). */
function usePhotoJobs(productId: string): UploadJob[] {
  const jobs = useUploadJobs((s) => s.jobs);
  return useMemo(
    () =>
      Object.values(jobs)
        .filter((j) => j.productId === productId && j.kind === 'photo' && ACTIVE.has(j.status))
        .sort((a, b) => a.createdAt - b.createdAt),
    [jobs, productId],
  );
}

/**
 * R4-8: up to 5 photos, the first is the cover. No drag-to-reorder library (owner's rule):
 * arrows move a photo, "Make cover" sends it to the front. The server keeps the order.
 */
export function PhotoGrid({
  product,
  testID = 'photo-grid',
}: {
  product: OwnProduct;
  testID?: string;
}) {
  const photos = useMemo(
    () => [...(product.physical?.photos ?? [])].sort((a, b) => a.position - b.position),
    [product.physical?.photos],
  );
  const jobs = usePhotoJobs(product.id);
  const arrange = useArrangePhotos(product.id);
  const { colors } = useTheme();
  const [primer, setPrimer] = useState<Exclude<PermissionStanding, 'granted'> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const room = PHYSICAL_PHOTOS_MAX - photos.length - jobs.length;

  useEffect(() => {
    void restoreUploads();
  }, []);

  // A finished upload is attached by the server: read the product again.
  useEffect(
    () =>
      uploader.subscribe((job) => {
        if (job.productId === product.id && job.kind === 'photo' && job.status === 'done') {
          void queryClient.invalidateQueries({ queryKey: queryKeys.ownProduct(product.id) });
        }
      }),
    [product.id],
  );

  async function startAll(pick: PhotoPick) {
    if (pick.status !== 'picked') return;
    setNotice(pick.skippedTooBig > 0 ? copy.photos.tooBig : null);
    for (const photo of pick.photos.slice(0, Math.max(room, 0))) {
      try {
        await uploadPhoto(product.id, photo);
      } catch (error) {
        toast.show(errorMessage(error, copy.photos.failed), 'error');
      }
    }
  }

  async function onChoose() {
    if (room <= 0) return;
    await startAll(await choosePhotos(room));
  }

  async function shoot() {
    const pick = await takePhoto();
    if (pick.status === 'denied') {
      setPrimer('blocked');
      return;
    }
    await startAll(pick);
  }

  async function onTake() {
    if (room <= 0) return;
    const standing = await cameraStanding();
    if (standing === 'granted') await shoot();
    else setPrimer(standing);
  }

  function send(order: string[]) {
    arrange.mutate(order, {
      onError: (error) => toast.show(errorMessage(error), 'error'),
    });
  }

  function move(index: number, by: -1 | 1) {
    const ids = photos.map((p) => p.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    send(ids);
  }

  return (
    <View className="gap-3" testID={testID}>
      <View className="flex-row items-baseline justify-between">
        <Text
          className="font-display text-subheading uppercase text-text"
          accessibilityRole="header">
          {copy.photos.title}
        </Text>
        <Text className="text-caption text-text-muted" testID={`${testID}-count`}>
          {copy.photos.count(photos.length, PHYSICAL_PHOTOS_MAX)}
        </Text>
      </View>
      <Text className="text-body-sm text-text-muted">{copy.photos.intro}</Text>
      {notice ? <InlineNotice tone="error" message={notice} testID={`${testID}-notice`} /> : null}

      {photos.map((photo, i) => (
        <PhotoRow
          key={photo.id}
          photo={photo}
          index={i}
          count={photos.length}
          busy={arrange.isPending}
          onMove={(by) => move(i, by)}
          onCover={() =>
            send([photo.id, ...photos.filter((p) => p.id !== photo.id).map((p) => p.id)])
          }
          onRemove={() => send(photos.filter((p) => p.id !== photo.id).map((p) => p.id))}
          testID={`${testID}-photo-${i}`}
        />
      ))}
      {jobs.map((job) => (
        <JobRow key={job.id} job={job} testID={`${testID}-job`} />
      ))}

      {room > 0 ? (
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button
              label={copy.photos.take}
              icon={<Ionicons name="camera-outline" size={18} color={colors.text} />}
              variant="secondary"
              onPress={() => void onTake()}
              fullWidth
              testID={`${testID}-take`}
            />
          </View>
          <View className="flex-1">
            <Button
              label={copy.photos.choose}
              icon={<Ionicons name="images-outline" size={18} color={colors.text} />}
              variant="secondary"
              onPress={() => void onChoose()}
              fullWidth
              testID={`${testID}-choose`}
            />
          </View>
        </View>
      ) : (
        <Text className="text-caption text-text-muted" testID={`${testID}-full`}>
          {copy.photos.full}
        </Text>
      )}

      <PermissionPrimer
        standing={primer}
        words={copy.photos.cameraPrimer}
        onContinue={() => void shoot()}
        onInstead={() => void onChoose()}
        onClose={() => setPrimer(null)}
        testID={`${testID}-camera-primer`}
      />
    </View>
  );
}

function PhotoRow({
  photo,
  index,
  count,
  busy,
  onMove,
  onCover,
  onRemove,
  testID,
}: {
  photo: ProductPhoto;
  index: number;
  count: number;
  busy: boolean;
  onMove: (by: -1 | 1) => void;
  onCover: () => void;
  onRemove: () => void;
  testID: string;
}) {
  const n = index + 1;
  return (
    <View
      className="flex-row items-center gap-3 rounded-lg border border-border p-2"
      testID={testID}>
      <View className="h-20 w-20 overflow-hidden rounded-md bg-surface-muted">
        {photo.image ? (
          <Image
            source={{ uri: photo.image.small }}
            contentFit="cover"
            className="h-full w-full"
            accessible={false}
          />
        ) : null}
      </View>
      <View className="flex-1 gap-1">
        <View className="flex-row justify-end">
          <IconButton
            icon="arrow-up"
            accessibilityLabel={`${copy.photos.moveLeft}: photo ${n}`}
            onPress={() => onMove(-1)}
            disabled={busy || index === 0}
            testID={`${testID}-up`}
          />
          <IconButton
            icon="arrow-down"
            accessibilityLabel={`${copy.photos.moveRight}: photo ${n}`}
            onPress={() => onMove(1)}
            disabled={busy || index === count - 1}
            testID={`${testID}-down`}
          />
          <IconButton
            icon="trash-outline"
            accessibilityLabel={`${copy.photos.remove} ${n}`}
            onPress={onRemove}
            disabled={busy}
            testID={`${testID}-remove`}
          />
        </View>
        <View className="items-start">
          {index === 0 ? (
            <Badge
              label={copy.photos.cover}
              variant="neutral"
              icon="star-outline"
              testID={`${testID}-cover`}
            />
          ) : (
            <Button
              label={copy.photos.makeCover}
              size="sm"
              variant="ghost"
              onPress={onCover}
              disabled={busy}
              accessibilityLabel={`${copy.photos.makeCover}: photo ${n}`}
              testID={`${testID}-make-cover`}
            />
          )}
        </View>
      </View>
    </View>
  );
}

function JobRow({ job, testID }: { job: UploadJob; testID: string }) {
  const failed = job.status === 'failed';
  return (
    <View
      className="flex-row items-center gap-3 rounded-lg border border-border p-2"
      testID={testID}>
      <View className="h-20 w-20 overflow-hidden rounded-md bg-surface-muted">
        <Image
          source={{ uri: job.fileUri }}
          contentFit="cover"
          className="h-full w-full"
          accessible={false}
        />
      </View>
      <View className="flex-1 gap-1">
        <Badge
          label={failed ? copy.photos.failed : copy.photos.uploading}
          variant={failed ? 'error' : 'info'}
          icon={failed ? 'alert-circle-outline' : 'cloud-upload-outline'}
        />
        {failed && job.error ? (
          <Text className="text-caption text-text-muted">{job.error.message}</Text>
        ) : null}
      </View>
      {failed ? (
        <Button
          label={copy.photos.retry}
          size="sm"
          variant="secondary"
          onPress={() => void uploader.resume(job.id)}
          testID={`${testID}-retry`}
        />
      ) : null}
      <IconButton
        icon="close"
        accessibilityLabel={copy.photos.remove}
        onPress={() => void uploader.cancel(job.id)}
        testID={`${testID}-cancel`}
      />
    </View>
  );
}
