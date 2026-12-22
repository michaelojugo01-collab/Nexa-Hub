import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

/**
 * R2: choosing the CSV. Any file can be picked (phones label CSVs in many ways); the server reads
 * the bytes and decides whether it is a CSV it can use. The app never parses it.
 */
export type PickedCsv = {
  uri: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  /** Web only: the browser's file (expo-file-system has no web support). */
  webFile?: Blob;
};

export type PickCsvResult = { status: 'picked'; file: PickedCsv } | { status: 'cancelled' };

export async function chooseCsvFile(): Promise<PickCsvResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'text/csv',
      'text/comma-separated-values',
      'text/plain',
      'application/vnd.ms-excel',
      '*/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return { status: 'cancelled' };
  const a = result.assets[0];
  return {
    status: 'picked',
    file: {
      uri: a.uri,
      name: a.name,
      contentType: a.mimeType ?? 'text/csv',
      sizeBytes: a.size ?? 0,
      webFile: a.file,
    },
  };
}

/** The file's bytes, for the mock "storage" (the real upload streams the file instead). */
export async function readCsvBytes(file: PickedCsv): Promise<Uint8Array> {
  if (file.webFile) return new Uint8Array(await file.webFile.arrayBuffer());
  return new File(file.uri).bytes();
}
