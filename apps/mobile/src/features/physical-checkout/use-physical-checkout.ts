import type { AddressInput, Order, PhysicalCheckoutRequest } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';

import { newIdempotencyKey } from '@/features/checkout/keys';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { withAttribution } from '@/features/attribution/attribution-store';

/**
 * R5 checkout and delivery (proposed endpoints). One hook per endpoint. Quotes, fees, totals
 * and holds are the server's; the app shows them and sends the buyer's choices.
 */

/** GET /v1/me/addresses */
export function useAddresses() {
  const orders = useFeatureFlag('physicalOrders');
  // R12: a won hoodie needs somewhere to go, even while physical orders are off.
  const rewards = useFeatureFlag('rewards');
  const on = orders || rewards;
  return useQuery({
    queryKey: queryKeys.addresses,
    queryFn: async () => (await api.listAddresses()).data,
    enabled: on,
  });
}

/** POST /v1/me/addresses */
export function useCreateAddress() {
  return useMutation({
    mutationFn: (body: AddressInput) => api.createAddress(body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.addresses }),
  });
}

/**
 * POST /v1/cart/delivery-quotes as a read: the options and prices for the cart and address
 * (pickup only without one). Quotes expire (the server re-quotes at checkout).
 */
export function useDeliveryQuotes(addressId: string | null, enabled = true) {
  const on = useFeatureFlag('physicalOrders');
  return useQuery({
    queryKey: queryKeys.deliveryQuotes(addressId),
    queryFn: () => api.quoteDelivery({ addressId }),
    enabled: on && enabled,
    staleTime: 60_000,
  });
}

/**
 * POST /v1/checkout/physical. One idempotency key per attempt: a retry of the same choices
 * reuses it (same order); new choices get a new key.
 */
export function useCreatePhysicalOrder() {
  const last = useRef<{ fingerprint: string; key: string } | null>(null);
  return useMutation({
    mutationFn: (body: PhysicalCheckoutRequest) => {
      const fingerprint = JSON.stringify([body.cartVersion, body.quoteId, body.addressId ?? null]);
      if (!last.current || last.current.fingerprint !== fingerprint) {
        last.current = { fingerprint, key: newIdempotencyKey('phys') };
      }
      return api.createPhysicalOrder(withAttribution(body), last.current.key);
    },
    onSuccess: (order: Order) => {
      queryClient.setQueryData(queryKeys.order(order.id), order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.cart });
    },
  });
}

/** POST /v1/orders/{id}/confirm-received ("I've received it"). */
export function useConfirmReceived(orderId: string) {
  return useMutation({
    mutationFn: () => api.confirmReceived(orderId),
    onSuccess: (order: Order) => {
      queryClient.setQueryData(queryKeys.order(orderId), order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
    },
  });
}
