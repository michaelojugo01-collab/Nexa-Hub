import type { Cart, CartItemAdd, CartItemUpdate } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { withAttribution } from '@/features/attribution/attribution-store';

/**
 * R5 cart (proposed endpoints). One hook per endpoint. Every price, total, stock limit and
 * warning is the server's: the app shows the cart it gets back and never adds anything up.
 */

/** The cart every mutation returns becomes the cached cart; delivery quotes are refetched. */
function applyCart(cart: Cart) {
  queryClient.setQueryData(queryKeys.cart, cart);
  void queryClient.invalidateQueries({ queryKey: ['cart', 'quotes'] });
}

/** GET /v1/cart (signed-in buyers while `physicalOrders` is on). */
export function useCart() {
  const on = useFeatureFlag('physicalOrders');
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: queryKeys.cart,
    queryFn: () => api.getCart(),
    enabled: on && signedIn,
  });
}

/** POST /v1/cart/items (`replace` empties another seller's cart after the buyer agreed). */
export function useAddToCart() {
  return useMutation({
    mutationFn: (body: CartItemAdd) => api.addCartItem(withAttribution(body)),
    onSuccess: applyCart,
  });
}

/** PATCH /v1/cart/items/{lineId} */
export function useUpdateCartLine() {
  return useMutation({
    mutationFn: ({ lineId, ...body }: CartItemUpdate & { lineId: string }) =>
      api.updateCartItem(lineId, body),
    onSuccess: applyCart,
  });
}

/** DELETE /v1/cart/items/{lineId} */
export function useRemoveCartLine() {
  return useMutation({
    mutationFn: (lineId: string) => api.removeCartItem(lineId),
    onSuccess: applyCart,
  });
}

/** DELETE /v1/cart */
export function useClearCart() {
  return useMutation({
    mutationFn: () => api.clearCart(),
    onSuccess: applyCart,
  });
}
