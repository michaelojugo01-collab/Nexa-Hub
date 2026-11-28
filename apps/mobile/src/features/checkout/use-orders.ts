import type { OrderFilter } from '@nexa/api-contract';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';

/** GET /v1/orders (proposed): order history, 20 per page, optionally one status. */
export function useOrders(filter: OrderFilter | 'all') {
  return useInfiniteQuery({
    queryKey: queryKeys.orderList(filter),
    queryFn: ({ pageParam }) =>
      api.listOrders({
        status: filter === 'all' ? undefined : filter,
        cursor: pageParam,
        limit: 20,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** GET /v1/orders/{id} */
export function useOrder(id: string) {
  return useQuery({ queryKey: queryKeys.order(id), queryFn: () => api.getOrder(id) });
}
