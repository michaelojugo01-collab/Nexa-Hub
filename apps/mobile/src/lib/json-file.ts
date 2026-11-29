import { File, Paths } from 'expo-file-system';

/**
 * A small JSON file in the app's documents folder, for public, non-secret data the app keeps
 * on the phone (F10: the last Home and recent searches). Session data never goes here: it
 * lives in secure storage. Reads are synchronous so a screen can show the saved copy at once.
 */
export function jsonFile<T>(name: string) {
  const file = () => new File(Paths.document, name);
  return {
    read(): T | null {
      try {
        const f = file();
        return f.exists ? (JSON.parse(f.textSync()) as T) : null;
      } catch {
        return null;
      }
    },
    write(value: T) {
      try {
        const f = file();
        if (!f.exists) f.create();
        f.write(JSON.stringify(value));
      } catch {
        // Saving is best effort: the app works without it.
      }
    },
    remove() {
      try {
        const f = file();
        if (f.exists) f.delete();
      } catch {
        // ignore
      }
    },
  };
}
