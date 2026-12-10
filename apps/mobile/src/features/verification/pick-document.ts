import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

export type PickedDocument = {
  uri: string;
  name: string;
  contentType: 'image/jpeg' | 'image/png' | 'application/pdf';
  sizeBytes: number;
  /** A photo the camera just took (a temporary copy we delete after upload). */
  fromCamera: boolean;
};

export type PickDocumentResult =
  | { status: 'picked'; document: PickedDocument }
  | { status: 'cancelled' }
  | { status: 'unsupported' }
  | { status: 'denied' };

const ALLOWED = ['image/jpeg', 'image/png', 'application/pdf'] as const;

function sizeOf(uri: string, reported?: number | null) {
  if (reported && reported > 0) return reported;
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
}

/** The camera (permission asked only now, in context). Same on iOS and Android. */
export async function takeDocumentPhoto(): Promise<PickDocumentResult> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return { status: 'denied' };
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.8,
    exif: false,
  });
  if (result.canceled || !result.assets[0]) return { status: 'cancelled' };
  const a = result.assets[0];
  return {
    status: 'picked',
    document: {
      uri: a.uri,
      name: a.fileName ?? 'photo.jpg',
      contentType: a.mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
      sizeBytes: sizeOf(a.uri, a.fileSize),
      fromCamera: true,
    },
  };
}

/** A photo or PDF from Files / Drive / Downloads (no permission prompt). */
export async function chooseDocumentFile(): Promise<PickDocumentResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [...ALLOWED],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return { status: 'cancelled' };
  const a = result.assets[0];
  const type = (ALLOWED as readonly string[]).includes(a.mimeType ?? '')
    ? (a.mimeType as PickedDocument['contentType'])
    : null;
  if (!type) return { status: 'unsupported' };
  return {
    status: 'picked',
    document: {
      uri: a.uri,
      name: a.name,
      contentType: type,
      sizeBytes: sizeOf(a.uri, a.size),
      fromCamera: false,
    },
  };
}
