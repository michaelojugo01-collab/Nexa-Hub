import type {
  Order,
  SellerServiceOrder,
  ServiceDeclineRequest,
  ServiceDeliveryRequest,
  ServiceRequirementsInput,
  ServiceSalesTab,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/**
 * R9 services (proposed endpoints), one hook per endpoint. The server decides every state,
 * amount, date and what this person may do now (`can`); each action answers with the order as
 * the server now sees it.
 */

/** GET /v1/service-categories: the ones this service type may use (the server decides). */
export function useServiceCategories(typeCode: string) {
  return useQuery({
    queryKey: queryKeys.serviceCategories(typeCode),
    queryFn: async () => (await api.listServiceCategories({ typeCode })).data,
    staleTime: 60 * 60_000,
  });
}

// ── Buyer ───────────────────────────────────────────────────────────────────

function applyOrder(order: Order) {
  queryClient.setQueryData(queryKeys.order(order.id), order);
  void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
}

/** PUT /v1/orders/{id}/requirements: save for later, or submit (the clock starts). */
export function useSaveRequirements(orderId: string) {
  return useMutation({
    mutationFn: (body: ServiceRequirementsInput) => api.saveServiceRequirements(orderId, body),
    onSuccess: applyOrder,
  });
}

export type BuyerAction =
  | { type: 'approve' }
  | { type: 'cancelLate' }
  | { type: 'revise'; note: string }
  | { type: 'note'; text: string };

/** Approve (releases the money), ask for changes, or add a note. */
export function useBuyerServiceAction(orderId: string) {
  return useMutation({
    mutationFn: (a: BuyerAction) =>
      a.type === 'approve'
        ? api.approveServiceOrder(orderId)
        : a.type === 'cancelLate'
          ? api.cancelLateServiceOrder(orderId)
          : a.type === 'revise'
            ? api.requestServiceRevision(orderId, { note: a.note })
            : api.addServiceOrderNote(orderId, { text: a.text }),
    onSuccess: applyOrder,
    // A refusal means the order moved on (the 72 hours passed): ask again.
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.order(orderId) }),
  });
}

// ── Seller ──────────────────────────────────────────────────────────────────

/** GET /v1/me/sales/services?tab= (the server's order and its count per tab). */
export function useServiceSales(tab: ServiceSalesTab) {
  const on = useFeatureFlag('services');
  return useInfiniteQuery({
    queryKey: queryKeys.serviceSales(tab),
    queryFn: ({ pageParam }) => api.listServiceSales({ tab, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** GET /v1/me/sales/services/{id} */
export function useServiceSale(id: string) {
  const on = useFeatureFlag('services');
  return useQuery({
    queryKey: queryKeys.serviceSale(id),
    queryFn: () => api.getServiceSale(id),
    enabled: on && id.length > 0,
  });
}

function applySale(sale: SellerServiceOrder) {
  queryClient.setQueryData(queryKeys.serviceSale(sale.id), sale);
  void queryClient.invalidateQueries({ queryKey: queryKeys.serviceSalesAll });
  void queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
}

export type SellerAction =
  | { type: 'deliver'; body: ServiceDeliveryRequest; key: string }
  | { type: 'note'; text: string }
  | { type: 'decline'; body: ServiceDeclineRequest }
  | { type: 'cancelNoBrief' };

/** GET /v1/orders?type=service: the buyer's service orders, still open or finished. */
export function useMyServiceOrders(state: 'active' | 'past') {
  const on = useFeatureFlag('services');
  return useInfiniteQuery({
    queryKey: queryKeys.serviceOrders(state),
    queryFn: ({ pageParam }) => api.listOrders({ type: 'service', state, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** Deliver (one Idempotency-Key per attempt), add a note, or give the order back (refunds). */
export function useSellerServiceAction(id: string) {
  return useMutation({
    mutationFn: (a: SellerAction) =>
      a.type === 'deliver'
        ? api.deliverServiceOrder(id, a.body, a.key)
        : a.type === 'decline'
          ? api.declineServiceOrder(id, a.body)
          : a.type === 'cancelNoBrief'
            ? api.cancelServiceOrderNoBrief(id)
            : api.addServiceSaleNote(id, { text: a.text }),
    onSuccess: applySale,
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.serviceSale(id) }),
  });
}
