import { Directory, File, Paths } from 'expo-file-system';

/**
 * Every file and folder the app keeps on the phone, and what happens to it when the person signs
 * out. A test reads the source and fails when a new one is missing here (`local-files.test.ts`).
 */
export const DELETED_ON_SIGN_OUT = {
  document: [
    /^nexa-product-draft-/,
    /^nexa-service-draft-/,
    /^nexa-uploads-v1\.json$/,
    /^uploads$/, // copies of files being uploaded
    /^nexa-downloads-v1\.json$/,
    /^library$/, // downloaded purchases
    /^nexa-library-progress-v1\.json$/,
    /^nexa-recent-searches-v1\.json$/,
    /^nexa-events-queue-v1\.json$/,
    /^nexa-feed-v1\.json$/,
    /^nexa-home-v1\.json$/,
    /^nexa-guidance\.json$/,
    /^earner-moments\.json$/,
    /^nexa-door-/, // R15: encrypted guest lists and scans waiting to be sent
  ],
  cache: [
    /^statements$/,
    /^analytics$/,
    /^imports$/, // customer lists from another platform
    /^exports$/, // "Download my data"
    /^nexa-order-files$/,
    /^nexa-reader$/,
    /^nexa-.+\.png$/, // share images and QR codes
  ],
};

/** About the phone, not the person: these stay. */
export const KEPT_ON_SIGN_OUT = {
  document: [/^display-prefs\.json$/, /^nexa-analytics-id-v1\.json$/, /^nexa-mock-/],
  cache: [] as RegExp[],
};

/** The names of our own files in the documents folder that match. */
export function documentNames(rule: RegExp): string[] {
  try {
    return new Directory(Paths.document)
      .list()
      .map((f) => decodeURIComponent(f.uri.replace(/\/+$/, '').split('/').pop() ?? ''))
      .filter((name) => rule.test(name));
  } catch {
    return [];
  }
}

/** Deletes everything on the list. Never throws: signing out must always finish. */
export function deleteLocalFiles() {
  for (const place of ['document', 'cache'] as const) {
    let entries: (File | Directory)[] = [];
    try {
      entries = new Directory(Paths[place]).list();
    } catch {
      continue; // nothing there (or the web preview, which has no files)
    }
    for (const entry of entries) {
      const name = decodeURIComponent(entry.uri.replace(/\/+$/, '').split('/').pop() ?? '');
      if (!DELETED_ON_SIGN_OUT[place].some((rule) => rule.test(name))) continue;
      try {
        entry.delete();
      } catch {
        // Try the next one.
      }
    }
  }
}
