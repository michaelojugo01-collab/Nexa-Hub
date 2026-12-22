import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/** GET /v1/collections (R10, proposed): live featured collections, in the server's order. */
export function useCollections() {
  const enabled = useFeatureFlag('featuredCollections');
  return useInfiniteQuery({
    queryKey: queryKeys.collections,
    enabled,
    queryFn: ({ pageParam, signal }) => api.listCollections({ cursor: pageParam }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** GET /v1/collections/{slug}: 404 not found, 410 ended (the server's message is shown). */
export function useCollection(slug: string) {
  return useQuery({
    queryKey: queryKeys.collection(slug),
    queryFn: ({ signal }) => api.getCollection(slug, { signal }),
  });
}
