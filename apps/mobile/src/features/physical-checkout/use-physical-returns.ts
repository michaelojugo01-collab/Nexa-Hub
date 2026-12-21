import type {
  Order,
  OrderUpdatesSetting,
  PhysicalProblemCreate,
  ReturnCreate,
  ReturnInfo,
} from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/**
 * R5 Part B for the buyer (proposed endpoints): returns, escalation, report a problem, and the
 * WhatsApp order updates setting. One hook per endpoint; the server decides what is allowed
 * (`physical.can`, `problemKinds`) and every amount.
 */

/** After a change the order is asked for again (its `physical` part holds the return). */
function refreshOrder(orderId: string) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.order(orderId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
}

/** POST /v1/orders/{id}/return */
export function useRequestReturn(orderId: string) {
  return useMutation({
    mutationFn: (body: ReturnCreate) => api.requestReturn(orderId, body),
    onSuccess: (_: ReturnInfo) => refreshOrder(orderId),
  });
}

/** POST /v1/orders/{id}/return/escalate */
export function useEscalateReturn(orderId: string) {
  return useMutation({
    mutationFn: (note: string | null) => api.escalateReturn(orderId, { note }),
    onSuccess: () => refreshOrder(orderId),
  });
}

/** POST /v1/orders/{id}/problem */
export function useReportPhysicalProblem(orderId: string) {
  return useMutation({
    mutationFn: (body: PhysicalProblemCreate) => api.reportPhysicalProblem(orderId, body),
    onSuccess: (order: Order) => {
      queryClient.setQueryData(queryKeys.order(orderId), order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
    },
  });
}

/** GET /v1/me/order-updates (only while `whatsappOrderMessages` is on). */
export function useOrderUpdates() {
  const on = useFeatureFlag('whatsappOrderMessages');
  return useQuery({
    queryKey: queryKeys.orderUpdates,
    queryFn: () => api.getOrderUpdates(),
    enabled: on,
  });
}

/** PUT /v1/me/order-updates */
export function useSetOrderUpdates() {
  return useMutation({
    mutationFn: (body: OrderUpdatesSetting) => api.setOrderUpdates(body),
    onSuccess: (setting) => queryClient.setQueryData(queryKeys.orderUpdates, setting),
  });
}
