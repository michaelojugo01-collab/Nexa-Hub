/**
 * Stable cursors for the mock (F10). The first page of a list freezes the order of every
 * matching id in a snapshot; later pages read from it, so products added, re-priced or
 * re-ranked while someone pages never cause duplicates or skipped items. A product that stops
 * being public while someone pages is dropped from later pages (never shown), not replaced.
 *
 * The real backend needs the same guarantee, e.g. keyset pagination on fields that don't
 * change plus an "as of" time, or the search engine's point-in-time snapshots
 * (docs/decisions.md, F10).
 */

export type Snapshot<M> = { id: string; key: string; ids: string[]; meta: M; createdAt: number };

const MAX_SNAPSHOTS = 200;
const TTL_MS = 30 * 60_000;

export class SnapshotStore<M> {
  private readonly snapshots = new Map<string, Snapshot<M>>();
  private seq = 0;

  constructor(private readonly now: () => number) {}

  create(key: string, ids: string[], meta: M): Snapshot<M> {
    const id = `${(++this.seq).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
    const snapshot = { id, key, ids, meta, createdAt: this.now() };
    this.snapshots.set(id, snapshot);
    while (this.snapshots.size > MAX_SNAPSHOTS) {
      this.snapshots.delete(this.snapshots.keys().next().value!);
    }
    return snapshot;
  }

  /** The snapshot a cursor points at, if it is still kept and was made for the same list. */
  get(id: string, key: string): Snapshot<M> | null {
    const snapshot = this.snapshots.get(id);
    if (!snapshot || snapshot.key !== key || this.now() - snapshot.createdAt > TTL_MS) return null;
    return snapshot;
  }

  clear() {
    this.snapshots.clear();
  }
}

export const encodeSnapshotCursor = (snapshotId: string, offset: number) =>
  `snp_${snapshotId}_${offset.toString(36)}`;

export function decodeSnapshotCursor(cursor: string) {
  const match = /^snp_([a-z0-9]+)_([a-z0-9]+)$/.exec(cursor);
  if (!match) return null;
  const offset = parseInt(match[2]!, 36);
  return Number.isFinite(offset) ? { snapshotId: match[1]!, offset } : null;
}
