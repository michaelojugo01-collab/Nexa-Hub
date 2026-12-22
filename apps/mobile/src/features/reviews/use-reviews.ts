import type {
  ReviewCreate,
  ReviewReportCreate,
  ReviewSort,
  ReviewUpdate,
} from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/**
 * R11 reviews (proposed endpoints). One hook per endpoint. Every number (averages, counts,
 * bars) and every rule (who may review, edit, reply, report) is the server's.
 */

/** After any change: every review read and the product/store pages that carry the summary. */
export function refreshReviewReads() {
  void queryClient.invalidateQueries({ queryKey: queryKeys.reviews });
  void queryClient.invalidateQueries({ queryKey: queryKeys.publicProducts });
  void queryClient.invalidateQueries({ queryKey: queryKeys.stores });
}

/** GET /v1/orders/{id}/review-eligibility. */
export function useReviewEligibility(orderId: string | null) {
  const on = useFeatureFlag('reviews');
  return useQuery({
    queryKey: queryKeys.reviewEligibility(orderId ?? ''),
    queryFn: () => api.getReviewEligibility(orderId!),
    enabled: on && !!orderId,
  });
}

/** GET /v1/products/{id}/reviews or /v1/stores/{slug}/reviews (summary on every page). */
export function useReviewList(
  kind: 'product' | 'store',
  id: string,
  sort: ReviewSort = 'recent',
  stars: number | null = null,
  limit?: number,
) {
  const on = useFeatureFlag('reviews');
  return useInfiniteQuery({
    queryKey: [
      ...(kind === 'product'
        ? queryKeys.productReviews(id, sort, stars)
        : queryKeys.storeReviews(id, sort, stars)),
      limit ?? 'all',
    ],
    queryFn: ({ pageParam }) => {
      const query = {
        sort,
        ...(stars ? { stars } : {}),
        ...(limit ? { limit } : {}),
        ...(pageParam ? { cursor: pageParam } : {}),
      };
      return kind === 'product'
        ? api.listProductReviews(id, query)
        : api.listStoreReviews(id, query);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (limit ? undefined : (last.nextCursor ?? undefined)),
    placeholderData: keepPreviousData,
    enabled: on && id.length > 0,
  });
}

/** GET /v1/me/reviews: the buyer's reviews, plus orders waiting for one (first page). */
export function useMyReviews() {
  const on = useFeatureFlag('reviews');
  return useInfiniteQuery({
    queryKey: queryKeys.myReviews,
    queryFn: ({ pageParam }) => api.listMyReviews(pageParam ? { cursor: pageParam } : {}),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** POST /v1/reviews. */
export function useCreateReview() {
  return useMutation({
    mutationFn: (body: ReviewCreate) => api.createReview(body),
    onSuccess: () => refreshReviewReads(),
  });
}

/** PATCH /v1/reviews/{id} (the author, once, within the server's edit window). */
export function useUpdateReview() {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ReviewUpdate }) => api.updateReview(id, body),
    onSuccess: () => refreshReviewReads(),
  });
}

/** DELETE /v1/reviews/{id} (the author only). */
export function useDeleteReview() {
  return useMutation({
    mutationFn: (id: string) => api.deleteReview(id),
    onSuccess: () => refreshReviewReads(),
  });
}

/** POST /v1/reviews/{id}/reports. */
export function useReportReview() {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ReviewReportCreate }) =>
      api.reportReview(id, body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.reviews }),
  });
}

// ── Seller (R11) ─────────────────────────────────────────────────────────────

export type SellerReviewFilter = 'all' | 'unreplied' | 'low';

/** GET /v1/seller/reviews: the seller's reviews, the server's summary and unreplied count. */
export function useSellerReviews(filter: SellerReviewFilter) {
  const on = useFeatureFlag('reviews');
  return useInfiniteQuery({
    queryKey: queryKeys.sellerReviews(filter),
    queryFn: ({ pageParam }) =>
      api.listSellerReviews({ filter, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    enabled: on,
  });
}

/** GET /v1/seller/reviews/{id}: one review with the reply rules (canReply, canEditReply). */
export function useSellerReview(id: string) {
  const on = useFeatureFlag('reviews');
  return useQuery({
    queryKey: queryKeys.sellerReview(id),
    queryFn: () => api.getSellerReview(id),
    enabled: on && id.length > 0,
  });
}

/** PUT /v1/reviews/{id}/reply: one reply per review, editable (never the review itself). */
export function useReplyToReview(id: string) {
  return useMutation({
    mutationFn: (text: string) => api.replyToReview(id, { text }),
    onSuccess: (review) => {
      queryClient.setQueryData(queryKeys.sellerReview(id), review);
      refreshReviewReads();
    },
  });
}

/** GET /v1/analytics/reviews: the server's weekly rating points and sentence. */
export function useReviewAnalytics() {
  const on = useFeatureFlag('reviews');
  return useQuery({
    queryKey: queryKeys.reviewAnalytics,
    queryFn: () => api.getReviewAnalytics({ range: '90d' }),
    enabled: on,
  });
}

// ── Badges (R11, `sellerBadges`) ─────────────────────────────────────────────

/** GET /v1/me/badges: each badge with its criteria and the server's progress words. */
export function useMyBadges() {
  const on = useFeatureFlag('sellerBadges');
  return useQuery({
    queryKey: queryKeys.myBadges,
    queryFn: () => api.getMyBadges(),
    enabled: on,
  });
}
