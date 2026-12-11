import type { ProductTypeDef, ProductTypePage } from '@nexa/api-contract';
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';

const typesQuery = {
  queryKey: queryKeys.productTypes,
  queryFn: () => api.listProductTypes(),
  staleTime: 60 * 60_000,
};

/** GET /v1/product-types: the catalogue of digital types (data, never hard-coded). */
export function useProductTypes() {
  return useQuery({ ...typesQuery, select: (page: ProductTypePage) => page.data });
}

/** The server's selling rules from the same response: minimum price and fee label (D6). */
export function useProductPricing() {
  return useQuery({ ...typesQuery, select: (page: ProductTypePage) => page.pricing });
}

export function typeOf(types: ProductTypeDef[] | undefined, code: string) {
  return types?.find((t) => t.code === code);
}
