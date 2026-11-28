import type { SampleFile } from '@nexa/mocks';
import { Asset } from 'expo-asset';

/**
 * The sample files the mock library serves (apps/mobile/assets/mock-content, made by
 * scripts/make-mock-content.mjs). Mock mode only. `expo-asset` ships with the `expo` package.
 */
const modules: Record<SampleFile, number> = {
  'sample.pdf': require('../../assets/mock-content/sample.pdf'),
  'sample.mp4': require('../../assets/mock-content/sample.mp4'),
  'sample.m4a': require('../../assets/mock-content/sample.m4a'),
  'sample.zip': require('../../assets/mock-content/sample.zip'),
  'page-1.jpg': require('../../assets/mock-content/page-1.jpg'),
};

/** A local file:// URI for a sample file (copied out of the app bundle on first use). */
export async function sampleFileUri(file: SampleFile): Promise<string> {
  const asset = Asset.fromModule(modules[file]);
  await asset.downloadAsync();
  return asset.localUri ?? asset.uri;
}
