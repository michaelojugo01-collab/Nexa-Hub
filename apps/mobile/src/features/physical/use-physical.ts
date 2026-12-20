import type {
  DeliverySettings,
  OwnProduct,
  ProductUpdate,
  VariantsRequest,
} from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { applyOwnProduct } from '@/features/products/use-own-product';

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
