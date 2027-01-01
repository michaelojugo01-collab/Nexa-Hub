import type { DoorFile } from './door-files';

/** The web preview has no files: lists live in memory and go on reload. */
const memory = new Map<string, { value: unknown; deleteAt: number }>();
const live = (key: string) => {
  const f = memory.get(key);
  return f && f.deleteAt > Date.now() ? f : null;
};

export const doorFiles = {
  async write(eventId: string, deleteAt: number, kind: DoorFile, value: unknown) {
    memory.set(`${eventId}.${kind}`, { value, deleteAt });
    return true;
  },
  async read<T>(eventId: string, kind: DoorFile) {
    return live(`${eventId}.${kind}`) as { value: T; deleteAt: number } | null;
  },
  remove(eventId: string) {
    memory.delete(`${eventId}.pack`);
    memory.delete(`${eventId}.scans`);
  },
  sweep() {
    for (const key of memory.keys()) if (!live(key)) memory.delete(key);
    return [...new Set([...memory.keys()].map((k) => k.slice(0, k.lastIndexOf('.'))))];
  },
};
