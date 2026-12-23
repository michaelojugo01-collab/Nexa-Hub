/** `@/mocks/content-files` in a release build: the sample files are not in it (audit S-08). */
export async function sampleFileUri(): Promise<string> {
  throw new Error('Sample files are not in this build.');
}
