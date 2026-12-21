import type {
  ReportReason,
  DeliverySettings,
  OwnProduct,
  ProductUpdate,
  StockAdjustRequest,
  VariantsRequest,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { applyOwnProduct } from '@/features/products/use-own-product';
import { useFeatureFlag } from '@/lib/flags';

/**
 * R4 physical listings (proposed endpoints). One hook per endpoint. The app never decides
 * stock, availability, categories or prices: it shows what these return.
 */

/** GET /v1/physical-categories (the allowlist and the "not allowed" words). */
export function usePhysicalCategories() {
  return useQuery({
    queryKey: queryKeys.physicalCategories,
    queryFn: () => api.listPhysicalCategories(),
    staleTime: 60 * 60_000,
  });
}

/** GET /v1/delivery-areas. */
export function useDeliveryAreas() {
  return useQuery({
    queryKey: queryKeys.deliveryAreas,
    queryFn: async () => (await api.listDeliveryAreas()).data,
    staleTime: 24 * 60 * 60_000,
  });
}

/** GET /v1/me/store/delivery-defaults. */
export function useDeliveryDefaults() {
  return useQuery({
    queryKey: queryKeys.deliveryDefaults,
    queryFn: () => api.getDeliveryDefaults(),
  });
}

/** PUT /v1/me/store/delivery-defaults (products that use them follow on the server). */
export function useSetDeliveryDefaults() {
  return useMutation({
    mutationFn: (body: DeliverySettings) => api.setDeliveryDefaults(body),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.deliveryDefaults, saved);
      void queryClient.invalidateQueries({ queryKey: queryKeys.myProducts });
    },
  });
}

/** PATCH /v1/products/{id} for the physical editor (details, stock, delivery). */
export function useSavePhysical(productId: string) {
  return useMutation({
    mutationFn: (body: ProductUpdate) => api.updateProduct(productId, body),
    onSuccess: applyOwnProduct,
  });
}

/** POST /v1/products/{id}/suggestions: the server's vision model, never the app. */
export function useSuggestion(productId: string) {
  return useMutation({
    mutationFn: (photoId: string) => api.suggestFromPhoto(productId, photoId),
  });
}

/** PUT /v1/products/{id}/photos: order (first = cover); left-out photos are removed. */
export function useArrangePhotos(productId: string) {
  return useMutation({
    mutationFn: (order: string[]) => api.arrangeProductPhotos(productId, order),
    onSuccess: (product: OwnProduct) => applyOwnProduct(product),
  });
}

/** PUT /v1/products/{id}/variants (expectedVersion; STALE_VERSION when another device saved). */
export function useSetVariants(productId: string) {
  return useMutation({
    mutationFn: (body: VariantsRequest) => api.setProductVariants(productId, body),
    onSuccess: (product: OwnProduct) => {
      applyOwnProduct(product);
      void queryClient.invalidateQueries({ queryKey: ['physical', 'inventory'] });
    },
  });
}

export type InventoryFilter = 'all' | 'low' | 'out';

/** GET /v1/me/inventory (cursor pages; the server sorts out → low → in and counts the chips). */
export function useInventory(filter: InventoryFilter) {
  const on = useFeatureFlag('physicalProducts');
  return useInfiniteQuery({
    queryKey: queryKeys.inventory(filter),
    queryFn: ({ pageParam }) => api.listInventory({ filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** GET /v1/me/inventory/{id}/movements (newest first). */
export function useStockMovements(itemId: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.stockMovements(itemId),
    queryFn: ({ pageParam }) => api.listStockMovements(itemId, { cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: itemId.length > 0,
  });
}

/** POST /v1/me/inventory/{id}/adjust (one idempotency key per attempt; expectedStock guards). */
export function useAdjustStock(itemId: string) {
  return useMutation({
    mutationFn: ({ body, key }: { body: StockAdjustRequest; key: string }) =>
      api.adjustStock(itemId, body, key),
    onSettled: () => {
      // Stock reads (list, counts, movements) and the seller's own products follow the server.
      void queryClient.invalidateQueries({ queryKey: ['physical', 'inventory'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stockMovements(itemId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myProducts });
    },
  });
}

/** POST / DELETE /v1/products/{id}/restock-alerts ("Notify me when back"; R4-2). */
export function useRestockAlert(productId: string, store: string, slug: string) {
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.publicProduct(store, slug) });
  const ask = useMutation({
    mutationFn: (variantId: string | undefined) => api.requestRestockAlert(productId, variantId),
    onSuccess: refresh,
  });
  const cancel = useMutation({
    mutationFn: (variantId: string | undefined) => api.cancelRestockAlert(productId, variantId),
    onSuccess: refresh,
  });
  return { ask, cancel };
}

/** POST /v1/reports for a listing (R4): the buyer has nothing in the Library to report from. */
export function useReportListing(productId: string) {
  return useMutation({
    mutationFn: (body: { reason: ReportReason; detail?: string }) =>
      api.createReport({ productId, reason: body.reason, detail: body.detail }),
  });
}
