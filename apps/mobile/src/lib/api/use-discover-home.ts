import { useQuery } from '@tanstack/react-query';

import { readHomeCache, writeHomeCache } from '@/lib/home-cache';
import { useAuthStore } from '@/stores/auth-store';

import { api } from './client';
import { queryKeys } from './query-keys';

/**
 * GET /v1/discover/home (F10: server-driven sections). Starts from the copy saved on the phone
 * (marked with its save time, so it is refreshed at once) and saves each new answer. Offline,
 * the saved copy stays on screen.
 */
export function useDiscoverHome() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  return useQuery({
    queryKey: [...queryKeys.discoverHome, userId],
    queryFn: async ({ signal }) => {
      const home = await api.getDiscoverHome({ signal });
      writeHomeCache(userId, home);
      return home;
    },
    initialData: () => readHomeCache(userId)?.home,
    initialDataUpdatedAt: () => readHomeCache(userId)?.savedAt,
  });
}
