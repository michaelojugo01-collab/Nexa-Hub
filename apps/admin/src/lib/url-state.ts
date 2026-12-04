import { useCallback } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Table state lives in the URL (filters, sort, page, columns), so a view can be shared,
 * reloaded and navigated with Back. Changing a filter or the sort goes back to page 1.
 */
export function useUrlState<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? ''])) as Record<K, string>;

  const update = useCallback(
    (patch: { [key in K | 'cursor' | 'back' | 'cols']?: string | null }, keepPage = false) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch) as [string, string | null][]) {
            if (v === null || v === '') next.delete(k);
            else next.set(k, v);
          }
          if (!keepPage) {
            next.delete('cursor');
            next.delete('back');
          }
          return next;
        },
        { replace: false },
      );
    },
    [setParams],
  );

  const cursor = params.get('cursor') ?? undefined;
  const back = (params.get('back') ?? '').split(',').filter(Boolean);
  const hiddenColumns = (params.get('cols') ?? '').split(',').filter(Boolean);

  /** Cursor paging: `back` remembers the cursors of the earlier pages ('-' = page 1). */
  const nextPage = (nextCursor: string) =>
    update({ cursor: nextCursor, back: [...back, cursor ?? '-'].join(',') }, true);
  const prevPage = () => {
    const prev = back[back.length - 1];
    update({ cursor: prev && prev !== '-' ? prev : null, back: back.slice(0, -1).join(',') }, true);
  };

  return {
    values,
    update,
    cursor,
    pageNumber: back.length + 1,
    nextPage,
    prevPage,
    hiddenColumns,
    setHiddenColumns: (cols: string[]) => update({ cols: cols.join(',') }, true),
  };
}
