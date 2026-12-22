import {
  PHYSICAL_PHOTO_LONG_EDGE,
  PHYSICAL_PHOTO_MAX_BYTES,
  PHYSICAL_PHOTO_QUALITY,
} from '@nexa/api-contract';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { uploader } from '@/features/products/upload';
import { keepForUpload } from '@/features/products/upload/files';

/**
 * R4-8: photos of physical items. Picked from the library (several at once, no permission
 * prompt) or taken with the camera (asked in context, our card first), shrunk on the phone
 * (1600 px long edge, JPEG 80%) and sent through the one uploader as `kind: photo`.
 */

export type PickedPhoto = {
  uri: string;
  width: number;
  height: number;
  /** The phone's file name (kept so the seller recognises it; the server may read it). */
  fileName: string;
  sizeBytes: number;
};

export type PhotoPick =
  | { status: 'picked'; photos: PickedPhoto[]; skippedTooBig: number }
  | { status: 'cancelled' }
  | { status: 'denied' };

function sizeOf(uri: string, reported?: number | null) {
  if (reported && reported > 0) return reported;
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
}

function toPicked(assets: ImagePicker.ImagePickerAsset[]): {
  photos: PickedPhoto[];
  skippedTooBig: number;
} {
  let skippedTooBig = 0;
  const photos: PickedPhoto[] = [];
  for (const a of assets) {
    if (a.type === 'video' || a.mimeType === 'image/gif') continue;
    const sizeBytes = sizeOf(a.uri, a.fileSize);
    // 10 MB before shrinking (R4-8).
    if (sizeBytes > PHYSICAL_PHOTO_MAX_BYTES) {
      skippedTooBig += 1;
      continue;
    }
    photos.push({
      uri: a.uri,
      width: a.width,
      height: a.height,
      fileName: a.fileName ?? `photo-${Date.now()}.jpg`,
      sizeBytes,
    });
  }
  return { photos, skippedTooBig };
}

/** The photo library: up to `limit` photos in one go. */
export async function choosePhotos(limit: number): Promise<PhotoPick> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    allowsEditing: false,
    quality: 1,
  });
  if (result.canceled || result.assets.length === 0) return { status: 'cancelled' };
  return { status: 'picked', ...toPicked(result.assets.slice(0, limit)) };
}

/** The camera (permission asked only now). */
export async function takePhoto(): Promise<PhotoPick> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return { status: 'denied' };
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets[0]) return { status: 'cancelled' };
  return { status: 'picked', ...toPicked(result.assets) };
}

/** Shrinks to 1600 px on the long edge (never upscales) and re-encodes as JPEG 80%. */
export async function shrinkPhoto(photo: PickedPhoto) {
  const longEdge = Math.max(photo.width, photo.height);
  const context = ImageManipulator.manipulate(photo.uri);
  if (longEdge > PHYSICAL_PHOTO_LONG_EDGE) {
    context.resize(
      photo.width >= photo.height
        ? { width: PHYSICAL_PHOTO_LONG_EDGE }
        : { height: PHYSICAL_PHOTO_LONG_EDGE },
    );
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    compress: PHYSICAL_PHOTO_QUALITY,
    format: SaveFormat.JPEG,
  });
  let sizeBytes = sizeOf(saved.uri);
  if (!sizeBytes) sizeBytes = Math.ceil(saved.width * saved.height * 0.3);
  return { uri: saved.uri, sizeBytes };
}

/** Shrinks and starts the upload. Resolves with the upload job id. */
export async function uploadPhoto(
  productId: string,
  photo: PickedPhoto,
  /** `photo` for physical items; `cover` for a service's gallery (R9). */
  kind: 'photo' | 'cover' = 'photo',
) {
  const small = await shrinkPhoto(photo);
  const fileName = photo.fileName.replace(/\.[a-z0-9]+$/i, '') + '.jpg';
  return uploader.start({
    productId,
    kind,
    fileUri: keepForUpload(small.uri, fileName),
    fileName,
    contentType: 'image/jpeg',
    sizeBytes: small.sizeBytes,
  });
}
