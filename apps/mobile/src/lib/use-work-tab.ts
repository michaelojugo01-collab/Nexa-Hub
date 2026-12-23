import { useState } from 'react';

/**
 * The tab an inbox opens on: the first one with something in it, from the counts the server
 * sends with the first page. After that only the person changes it. `settling` is true until
 * the counts are in, so an empty first tab is never shown for a moment.
 */
export function useWorkTab<T extends string>(first: T, order: readonly T[]) {
  const [tab, setTab] = useState<T>(first);
  const [settled, setSettled] = useState(false);
  /** Call while rendering with the counts of the loaded page. */
  const settle = (counts: Partial<Record<string, number>> | undefined) => {
    if (settled || !counts) return;
    setSettled(true);
    const withWork = order.find((t) => (counts[t] ?? 0) > 0);
    if (withWork && withWork !== tab) setTab(withWork);
  };
  const choose = (next: T) => {
    setSettled(true);
    setTab(next);
  };
  return { tab, choose, settle };
}
