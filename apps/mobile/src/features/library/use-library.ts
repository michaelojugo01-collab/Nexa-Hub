import type { LibraryItem, LibraryPage, LibraryTab } from '@nexa/api-contract';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

/** GET /v1/library: one tab (and search), 20 per page. */
export function useLibrary(tab: LibraryTab, q: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: queryKeys.libraryList(tab, q),
    queryFn: ({ pageParam }) =>
      api.listLibrary({ tab, q: q || undefined, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

/** Every library item already in the cache (any tab or search). */
export function cachedLibraryItems(): LibraryItem[] {
  const all = queryClient.getQueriesData<InfiniteData<LibraryPage>>({
    queryKey: queryKeys.library,
  });
  const seen = new Map<string, LibraryItem>();
  for (const [, data] of all) {
    if (!data || !('pages' in data)) continue;
    for (const page of data.pages) {
      for (const item of page.data ?? []) if (!seen.has(item.id)) seen.set(item.id, item);
    }
  }
  return [...seen.values()];
}

export function cachedLibraryItem(id: string) {
  return cachedLibraryItems().find((i) => i.id === id);
}

/** Changes one item everywhere it is cached (lists and single-item reads). */
export function patchLibraryItem(id: string, patch: (item: LibraryItem) => LibraryItem) {
  queryClient.setQueriesData<InfiniteData<LibraryPage> | LibraryItem | null>(
    { queryKey: queryKeys.library },
    (data) => {
      if (!data) return data;
      if ('pages' in data) {
        return {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            data: p.data.map((i) => (i.id === id ? patch(i) : i)),
          })),
        };
      }
      return 'product' in data && data.id === id ? patch(data) : data;
    },
  );
}

/** A new purchase goes to the top of the Products tab straight away. */
export function prependLibraryItem(item: LibraryItem) {
  queryClient.setQueryData<InfiniteData<LibraryPage>>(
    queryKeys.libraryList('products', ''),
    (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((p, i) =>
              i === 0 ? { ...p, data: [item, ...p.data.filter((x) => x.id !== item.id)] } : p,
            ),
          }
        : { pages: [{ data: [item], nextCursor: null }], pageParams: [undefined] },
  );
}
