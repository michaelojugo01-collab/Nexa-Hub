import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';

/** GET /v1/onboarding/product-ideas (proposed): the server's ideas, by category. */
export function useProductIdeas(category: string | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.productIdeas(category),
    queryFn: () => api.listProductIdeas({ category: category ?? undefined, limit: 50 }),
    enabled,
    staleTime: 60 * 60_000,
  });
}
