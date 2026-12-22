import type { Dispute, DisputeListStatus, RefundReason } from '@nexa/api-contract';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

/** GET /v1/orders/{id}/refund-eligibility (proposed). The server's yes or no, and why. */
export function useRefundEligibility(orderId: string, reason: RefundReason | null) {
  return useQuery({
    queryKey: queryKeys.refundEligibility(orderId, reason ?? 'any'),
    queryFn: () => api.getRefundEligibility(orderId, reason ?? undefined),
    // Always ask again: the window and the buyer's history can change at any time.
    staleTime: 0,
  });
}

/** GET /v1/disputes/{id} (proposed) */
export function useDispute(id: string) {
  return useQuery({ queryKey: queryKeys.dispute(id), queryFn: () => api.getDispute(id) });
}

/** GET /v1/disputes (proposed), one side and one group, 20 per page. */
export function useDisputes(role: 'buyer' | 'seller', status?: DisputeListStatus) {
  return useInfiniteQuery({
    queryKey: queryKeys.disputeList(role, status ?? 'all'),
    queryFn: ({ pageParam }) => api.listDisputes({ role, status, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** The Store tab badge: how many cases wait for the seller (counted by the server). */
export function useNeedsAttention(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.disputeList('seller', 'attention'),
    queryFn: () => api.listDisputes({ role: 'seller', status: 'open', limit: 1 }),
    select: (page) => page.needsAttention,
    enabled,
  });
}

/**
 * After any change the server answers with the whole case: store it, and refresh what it
 * touches (the order and its timeline, the lists, the library, earnings).
 */
export function applyDispute(d: Dispute) {
  queryClient.setQueryData(queryKeys.dispute(d.id), d);
  void queryClient.invalidateQueries({ queryKey: queryKeys.disputes });
  void queryClient.invalidateQueries({ queryKey: queryKeys.order(d.orderId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
  if (d.orderType === 'service') {
    // R9: the seller's order and the escrow follow the case.
    void queryClient.invalidateQueries({ queryKey: queryKeys.serviceSalesAll });
    void queryClient.invalidateQueries({ queryKey: queryKeys.serviceSale(d.orderId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
  }
  if (d.status === 'refunded') {
    void queryClient.invalidateQueries({ queryKey: queryKeys.library });
    void queryClient.invalidateQueries({ queryKey: queryKeys.libraryAccessAll });
    void queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
  }
}
