import type {
  DeclineRequest,
  ReturnAction,
  DispatchRequest,
  SellerOrder,
  SellerOrderTab,
  TrackingUpdateRequest,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/** GET /v1/me/sales/physical?tab= (the server's order and the server's counts per tab). */
export function usePhysicalSales(tab: SellerOrderTab) {
  const on = useFeatureFlag('physicalOrders');
  return useInfiniteQuery({
    queryKey: queryKeys.physicalSales(tab),
    queryFn: ({ pageParam }) => api.listPhysicalSales({ tab, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** GET /v1/me/sales/physical/{id} */
export function usePhysicalSale(id: string) {
  const on = useFeatureFlag('physicalOrders');
  return useQuery({
    queryKey: queryKeys.physicalSale(id),
    queryFn: () => api.getPhysicalSale(id),
    enabled: on && id.length > 0,
  });
}

/** Every action answers with the order as the server now sees it; the lists are asked again. */
function applySale(sale: SellerOrder) {
  queryClient.setQueryData(queryKeys.physicalSale(sale.id), sale);
  void queryClient.invalidateQueries({ queryKey: queryKeys.physicalSalesAll });
  void queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
}

export type SaleAction =
  | { type: 'accept'; key: string }
  | { type: 'decline'; body: DeclineRequest }
  | { type: 'pack' }
  | { type: 'dispatch'; body: DispatchRequest; key: string }
  | { type: 'tracking'; body: TrackingUpdateRequest }
  | { type: 'delivered' }
  | { type: 'pickup'; code: string }
  | { type: 'return'; action: 'approve' | 'decline' | 'received'; body?: ReturnAction };

function run(id: string, a: SaleAction): Promise<SellerOrder> {
  switch (a.type) {
    case 'accept':
      return api.acceptPhysicalSale(id, a.key);
    case 'decline':
      return api.declinePhysicalSale(id, a.body);
    case 'pack':
      return api.packPhysicalSale(id);
    case 'dispatch':
      return api.dispatchPhysicalSale(id, a.body, a.key);
    case 'tracking':
      return api.addTrackingUpdate(id, a.body);
    case 'delivered':
      return api.markPhysicalSaleDelivered(id);
    case 'pickup':
      return api.confirmPickup(id, a.code);
    case 'return':
      return api.actOnReturn(id, a.action, a.body ?? {});
  }
}

/** The seller's order actions (accept, decline, pack, dispatch, updates, delivered, pickup code). */
export function useSaleAction(id: string) {
  return useMutation({
    mutationFn: (a: SaleAction) => run(id, a),
    onSuccess: applySale,
    // A refusal can change what's allowed (a failed courier booking lets the seller's own
    // rider take it): ask the server again.
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.physicalSale(id) }),
  });
}

/** POST /v1/me/sales/physical/{id}/courier-quotes: fresh courier prices (Part B). */
export function useCourierQuotes(id: string) {
  return useMutation({
    mutationFn: () => api.quoteCourierForSale(id),
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.physicalSale(id) }),
  });
}
