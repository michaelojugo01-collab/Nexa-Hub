import type { LibraryItem } from '@nexa/api-contract';
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';

import { downloadOf } from './downloads';
import { cachedLibraryItem } from './use-library';

/**
 * One library item for the reader, player and other item screens: from the cached library
 * list, else this phone's download snapshot (offline), else by reading the library.
 */
export function useLibraryItem(id: string) {
  const cached = cachedLibraryItem(id) ?? (downloadOf(id)?.item as LibraryItem | undefined);
  return useQuery({
    queryKey: [...queryKeys.library, 'item', id],
    queryFn: async () => {
      let cursor: string | undefined;
      for (let i = 0; i < 10; i++) {
        const page = await api.listLibrary({ cursor, limit: 50 });
        const found = page.data.find((x) => x.id === id);
        if (found) return found;
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return null;
    },
    enabled: !cached,
    initialData: cached,
    staleTime: Infinity,
  });
}
