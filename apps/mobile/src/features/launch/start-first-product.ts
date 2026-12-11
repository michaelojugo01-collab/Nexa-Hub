import { router } from 'expo-router';

import { api } from '@/lib/api/client';
import { applyOwnProduct } from '@/features/products/use-own-product';

/**
 * Fast path step 2: create the first product with the chosen type (the type picker is
 * skipped) and the chosen category, then open the editor in launch mode.
 */
export async function startFirstProduct(typeCode: string, categorySlug: string | null) {
  let product = await api.createProduct({ typeCode });
  if (categorySlug && product.categorySlug !== categorySlug) {
    product = await api.updateProduct(product.id, { categorySlug });
  }
  applyOwnProduct(product);
  router.replace({ pathname: '/seller/products/[id]', params: { id: product.id, launch: '1' } });
}
