import type { BundleUpdate } from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/** GET /v1/stores/{slug}/bundles (R1): live bundles on a store page. */
export function useStoreBundles(slug: string) {
  const on = useFeatureFlag('bundles');
  return useQuery({
    queryKey: queryKeys.storeBundles(slug),
    queryFn: () => api.listStoreBundles(slug),
    enabled: on && slug.length > 0,
  });
}

/** GET /v1/products/{id}/bundles (R1): "Also in this bundle" on a product page. */
export function useBundlesWithProduct(productId: string | undefined) {
  const on = useFeatureFlag('bundles');
  return useQuery({
    queryKey: queryKeys.bundlesWithProduct(productId ?? ''),
    queryFn: () => api.listBundlesWithProduct(productId!),
    enabled: on && !!productId,
  });
}

/** GET /v1/stores/{store}/bundles/{bundle} (R1): the bundle page, with what the viewer owns. */
export function usePublicBundle(store: string, bundle: string) {
  return useQuery({
    queryKey: queryKeys.publicBundle(store, bundle),
    queryFn: () => api.getPublicBundle(store, bundle),
    enabled: store.length > 0 && bundle.length > 0,
  });
}

/** GET /v1/bundles (R1, seller): the seller's bundles, every state. */
export function useMyBundles() {
  const on = useFeatureFlag('bundles');
  return useInfiniteQuery({
    queryKey: queryKeys.myBundles,
    queryFn: ({ pageParam }) => api.listMyBundles(pageParam ? { cursor: pageParam } : {}),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** GET /v1/bundles/{id} (R1, seller). */
export function useOwnBundle(id: string) {
  return useQuery({
    queryKey: queryKeys.ownBundle(id),
    queryFn: () => api.getOwnBundle(id),
    enabled: id.length > 0,
  });
}

/** GET /v1/bundles/candidates?q= (R1, seller): own products and whether each can go in. */
export function useBundleCandidates(q: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.bundleCandidates(q),
    queryFn: ({ pageParam }) =>
      api.listBundleCandidates({
        ...(q ? { q } : {}),
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

function refreshBundles() {
  void queryClient.invalidateQueries({ queryKey: queryKeys.bundles });
  void queryClient.invalidateQueries({ queryKey: queryKeys.onboarding });
}

/** POST /v1/bundles: a new draft. */
export function useCreateBundle() {
  return useMutation({
    mutationFn: (body: BundleUpdate = {}) => api.createBundle(body),
    onSuccess: (b) => {
      queryClient.setQueryData(queryKeys.ownBundle(b.id), b);
      refreshBundles();
    },
  });
}

/** PATCH /v1/bundles/{id}: autosave. The server answers with worth, savings and the fee. */
export function useUpdateBundle(id: string) {
  return useMutation({
    mutationFn: (body: BundleUpdate) => api.updateBundle(id, body),
    onSuccess: (b) => queryClient.setQueryData(queryKeys.ownBundle(id), b),
    onSettled: refreshBundles,
  });
}

/** Publish, unpublish or delete one bundle. */
export function useBundleAction(id: string) {
  return useMutation({
    mutationFn: async (action: 'publish' | 'unpublish' | 'delete') => {
      if (action === 'delete') {
        await api.deleteBundle(id);
        return null;
      }
      return action === 'publish' ? api.publishBundle(id) : api.unpublishBundle(id);
    },
    onSuccess: (b) => {
      if (b) queryClient.setQueryData(queryKeys.ownBundle(id), b);
      else queryClient.removeQueries({ queryKey: queryKeys.ownBundle(id) });
      refreshBundles();
    },
  });
}
