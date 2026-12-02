import type { StoreSearchPage } from '@nexa/api-contract';
import { useMutation, type InfiniteData } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';
import { track } from '@/lib/analytics';

type Vars = { storeId: string; slug: string; follow: boolean };
type Pages = InfiniteData<StoreSearchPage>;

const storeSearches = { queryKey: ['search', 'stores'] };

function patch(storeId: string, change: { isFollowing: boolean; followerCount?: number }) {
  queryClient.setQueriesData<Pages>(storeSearches, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            data: page.data.map((s) =>
              s.id === storeId
                ? {
                    ...s,
                    isFollowing: change.isFollowing,
                    followerCount: change.followerCount ?? s.followerCount,
                  }
                : s,
            ),
          })),
        }
      : data,
  );
}

/**
 * Follow from a store row in search results. Optimistic on every cached store search, then
 * the server's answer (following, followerCount) wins; rolled back with a toast on error.
 */
export function useFollowResult() {
  return useMutation({
    mutationFn: ({ storeId, follow }: Vars) =>
      follow ? api.followStore(storeId) : api.unfollowStore(storeId),
    onMutate: async ({ storeId, follow }) => {
      await queryClient.cancelQueries(storeSearches);
      const previous = queryClient.getQueriesData<Pages>(storeSearches);
      patch(storeId, { isFollowing: follow });
      return { previous };
    },
    onError: (error, _vars, context) => {
      for (const [key, data] of context?.previous ?? []) queryClient.setQueryData(key, data);
      toast.show(
        isOfflineError(error)
          ? 'You’re offline. Try again when you’re connected.'
          : errorMessage(error, 'Couldn’t update. Please try again.'),
        'error',
      );
    },
    onSuccess: (state, { storeId, slug }) => {
      track(state.following ? 'follow' : 'unfollow', { storeId });
      patch(storeId, { isFollowing: state.following, followerCount: state.followerCount });
      void queryClient.invalidateQueries({ queryKey: queryKeys.store(slug) });
      // Home's "From stores you follow" changes.
      void queryClient.invalidateQueries({ queryKey: queryKeys.discoverHome });
    },
  });
}
