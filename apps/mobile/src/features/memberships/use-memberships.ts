import type {
  PaymentMethod,
  Subscription,
  SubscriptionPage,
  TierChangeRequest,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { newIdempotencyKey } from '@/features/checkout/keys';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

/**
 * R3, fan side: one hook per endpoint. Every price, charge, date, state and notice is the
 * server's. Anything that changes a membership refreshes every memberships read (the prefix),
 * so the store page, the Library tab, banners and Manage never disagree.
 */
export function refreshMemberships() {
  return queryClient.invalidateQueries({ queryKey: queryKeys.memberships });
}

/** Put the server's answer in place at once, then refresh the rest. */
function applySubscription(s: Subscription) {
  queryClient.setQueryData(queryKeys.subscription(s.id), s);
  void refreshMemberships();
}

/** GET /v1/stores/{slug}/tiers: live tiers, the public count, and the viewer's membership. */
export function useStoreTiers(slug: string) {
  const on = useFeatureFlag('memberships');
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: [...queryKeys.storeTiers(slug), signedIn ? 'me' : 'guest'] as const,
    queryFn: () => api.listStoreTiers(slug),
    enabled: on && !!slug,
  });
}

/** GET /v1/me/subscriptions (cursor-paginated). */
export function useMySubscriptions(enabled = true) {
  const on = useFeatureFlag('memberships');
  return useInfiniteQuery({
    queryKey: queryKeys.mySubscriptions,
    queryFn: ({ pageParam }) => api.listMySubscriptions(pageParam ? { cursor: pageParam } : {}),
    initialPageParam: null as string | null,
    getNextPageParam: (last: SubscriptionPage) => last.nextCursor,
    enabled: on && enabled,
  });
}

/** GET /v1/me/subscriptions/{id}: asked fresh every time Manage opens. */
export function useSubscription(id: string) {
  const on = useFeatureFlag('memberships');
  return useQuery({
    queryKey: queryKeys.subscription(id),
    queryFn: () => api.getMySubscription(id),
    enabled: on && !!id,
    staleTime: 0,
  });
}

/** GET /v1/me/subscriptions/{id}/invoices */
export function useSubscriptionInvoices(id: string) {
  const on = useFeatureFlag('memberships');
  return useInfiniteQuery({
    queryKey: queryKeys.subscriptionInvoices(id),
    queryFn: ({ pageParam }) =>
      api.listSubscriptionInvoices(id, pageParam ? { cursor: pageParam } : {}),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: on && !!id,
  });
}

/** GET /v1/me/subscriptions/{id}/cycles (R9 retainers): the paid months, newest first. */
export function useRetainerCycles(id: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.retainerCycles(id),
    queryFn: ({ pageParam }) => api.listRetainerCycles(id, pageParam ? { cursor: pageParam } : {}),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: !!id,
    staleTime: 0,
  });
}

/** GET /v1/me/subscriptions/{id}/change-tier-preview: the server's charge and dates. */
export function useTierChangePreview(id: string, tierId: string | null) {
  return useQuery({
    queryKey: queryKeys.tierChangePreview(id, tierId ?? ''),
    queryFn: () => api.previewTierChange(id, tierId!),
    enabled: !!tierId,
    staleTime: 0,
    gcTime: 0,
  });
}

/** POST /v1/me/subscriptions/{id}/cancel */
export function useCancelSubscription() {
  return useMutation({
    mutationFn: (id: string) => api.cancelSubscription(id),
    onSuccess: applySubscription,
  });
}

/** POST /v1/me/subscriptions/{id}/resume */
export function useResumeSubscription() {
  return useMutation({
    mutationFn: (id: string) => api.resumeSubscription(id),
    onSuccess: applySubscription,
  });
}

/**
 * POST /v1/me/subscriptions/{id}/change-tier. One key per confirm screen (the caller keeps it),
 * so a double tap or a retry returns the same change and the same upgrade order.
 */
export function useChangeTier() {
  return useMutation({
    mutationFn: ({ id, body, key }: { id: string; body: TierChangeRequest; key: string }) =>
      api.changeSubscriptionTier(id, body, key),
    onSuccess: (result) => applySubscription(result.subscription),
  });
}

/** POST /v1/me/subscriptions/{id}/pay: the open invoice's order, paid like any order (F6). */
export function usePaySubscription() {
  return useMutation({
    mutationFn: ({ id, key }: { id: string; key: string; method: PaymentMethod }) =>
      api.paySubscription(id, key),
    onSuccess: (result) => applySubscription(result.subscription),
  });
}

/** POST /v1/me/subscriptions/{id}/update-card: the provider's hosted card page. */
export function useUpdateCard() {
  return useMutation({
    mutationFn: (id: string) => api.updateSubscriptionCard(id),
  });
}

/** One idempotency key per subscription action screen (join, pay, change tier). */
export function newMembershipKey(kind: 'join' | 'pay' | 'chg') {
  return newIdempotencyKey(kind);
}

/**
 * GET /v1/me/subscriptions/alerts: memberships that need the fan now (a renewal that didn't go
 * through, or one that just ended). Drives the banners on Home, the Library and creator pages.
 */
export function useSubscriptionAlerts() {
  const on = useFeatureFlag('memberships');
  const signedIn = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);
  return useQuery({
    queryKey: queryKeys.subscriptionAlerts,
    queryFn: () => api.listSubscriptionAlerts(),
    enabled: on && signedIn,
  });
}
