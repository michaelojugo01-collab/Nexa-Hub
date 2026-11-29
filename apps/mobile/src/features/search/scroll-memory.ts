/**
 * Where a list was scrolled to, per search (F10). The route keeps the query and filters; this
 * keeps the offset in memory, so a results screen that was closed and opened again with the
 * same parameters goes back to the same place. Not saved on the phone.
 */
const offsets = new Map<string, number>();
const MAX = 50;

export const scrollMemory = {
  get: (key: string) => offsets.get(key) ?? 0,
  set(key: string, offset: number) {
    offsets.delete(key);
    offsets.set(key, offset);
    if (offsets.size > MAX) offsets.delete(offsets.keys().next().value!);
  },
  clear: () => offsets.clear(),
};
