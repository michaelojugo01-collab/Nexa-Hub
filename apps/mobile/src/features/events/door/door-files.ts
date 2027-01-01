import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';

import { documentNames } from '@/lib/auth/local-files';
import { secureStorage } from '@/lib/auth/secure-storage';

/**
 * What a door phone keeps (R15): the guest list and the scans waiting to be sent, each in one
 * AES-GCM file. The key lives in secure storage and goes on sign-out, with the files
 * (`local-files.ts`). The name holds when to delete it, so old lists go without being opened.
 */
export type DoorFile = 'pack' | 'scans';

const NAME = /^nexa-door-(.+)\.(\d+)\.(pack|scans)$/;
const file = (eventId: string, deleteAt: number, kind: DoorFile) =>
  new File(Paths.document, `nexa-door-${eventId}.${deleteAt}.${kind}`);

const kept = () =>
  documentNames(NAME).map((name) => {
    const m = NAME.exec(name)!;
    return { eventId: m[1]!, deleteAt: Number(m[2]), kind: m[3] as DoorFile };
  });

function remove(f: ReturnType<typeof kept>[number]) {
  try {
    file(f.eventId, f.deleteAt, f.kind).delete();
  } catch {
    // Gone already.
  }
}

let making: Promise<AESEncryptionKey> | null = null;
/** One key for this person on this phone, made the first time it's needed. */
async function theKey(make: boolean): Promise<AESEncryptionKey | null> {
  const saved = await secureStorage.getDoorKey();
  if (saved) return AESEncryptionKey.import(saved, 'base64');
  if (!make) return null;
  making ??= (async () => {
    const key = await AESEncryptionKey.generate();
    await secureStorage.setDoorKey(await key.encoded('base64'));
    return key;
  })().finally(() => (making = null));
  return making;
}

export const doorFiles = {
  /** False: the phone couldn't keep it (full, or secure storage refused). */
  async write(eventId: string, deleteAt: number, kind: DoorFile, value: unknown) {
    try {
      const key = (await theKey(true))!;
      const sealed = await aesEncryptAsync(new TextEncoder().encode(JSON.stringify(value)), key);
      const text = await sealed.combined('base64');
      const f = file(eventId, deleteAt, kind);
      if (!f.exists) f.create();
      f.write(text);
      // A new list can have another delete time: the one it replaces goes.
      for (const old of kept())
        if (old.eventId === eventId && old.kind === kind && old.deleteAt !== deleteAt) remove(old);
      return true;
    } catch {
      return false;
    }
  },

  async read<T>(eventId: string, kind: DoorFile): Promise<{ value: T; deleteAt: number } | null> {
    const f = kept().find((x) => x.eventId === eventId && x.kind === kind);
    if (!f || f.deleteAt <= Date.now()) return null;
    try {
      const key = await theKey(false);
      if (!key) return null;
      const sealed = AESSealedData.fromCombined(await file(eventId, f.deleteAt, kind).text());
      const bytes = await aesDecryptAsync(sealed, key);
      return { value: JSON.parse(new TextDecoder().decode(bytes)) as T, deleteAt: f.deleteAt };
    } catch {
      return null;
    }
  },

  /** The event is over for this person: nothing of it stays. */
  remove(eventId: string) {
    for (const f of kept()) if (f.eventId === eventId) remove(f);
  },

  /** Deletes lists whose time is up. Returns the events that still have something here. */
  sweep(): string[] {
    const left = new Set<string>();
    for (const f of kept()) {
      if (f.deleteAt <= Date.now()) remove(f);
      else left.add(f.eventId);
    }
    return [...left];
  },
};
