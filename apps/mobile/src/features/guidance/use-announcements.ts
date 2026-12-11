import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';
import { useAuthStore } from '@/stores/auth-store';

/** GET /v1/announcements (proposed): what's new, one entry per release flag. Signed in only. */
export function useAnnouncements() {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: queryKeys.announcements,
    queryFn: () => api.listAnnouncements({ limit: 20 }),
    enabled: signedIn,
    staleTime: 60 * 60 * 1000,
  });
}
