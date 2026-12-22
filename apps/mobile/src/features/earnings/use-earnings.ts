import { isApiError } from '@nexa/api-contract';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { isSeller } from '@/features/profile/is-seller';
import { useAuthStore } from '@/stores/auth-store';

export type TxFilter = 'all' | 'sale' | 'tip' | 'refund' | 'payout' | 'referral' | 'campaign';

/** GET /v1/earnings/summary */
export function useEarningsSummary(enabled = true) {
  return useQuery({
    queryKey: queryKeys.earningsSummary,
    queryFn: () => api.getEarningsSummary(),
    enabled,
  });
}

/**
 * R7: why payouts wait for an under-18 seller, in the server's words (null: they don't).
 * `waiting` holds a payout setup screen back until the server has said.
 */
export function usePayoutGuard(enabled = true) {
  const on = useFeatureFlag('studentMarketplace') && enabled;
  const summary = useEarningsSummary(on);
  return { guard: summary.data?.payoutGuard ?? null, waiting: on && summary.isPending };
}

/**
 * Who has earnings, payouts and identity checks: sellers, and buyers with referral or ambassador
 * pay (R8). The server decides (NOT_SELLER = no); `unknown` while asking or offline.
 */
export function usePayAccess(enabled = true): 'yes' | 'no' | 'unknown' {
  const user = useAuthStore((s) => s.user);
  const seller = isSeller(user);
  const summary = useEarningsSummary(enabled && !!user && !seller);
  if (seller) return 'yes';
  if (isApiError(summary.error) && summary.error.code === 'NOT_SELLER') return 'no';
  return summary.data ? 'yes' : 'unknown';
}

/** GET /v1/earnings/transactions */
export function useEarningsTransactions(filter: TxFilter) {
  return useInfiniteQuery({
    queryKey: queryKeys.earningsTransactions(filter),
    queryFn: ({ pageParam }) =>
      api.listEarningsTransactions({
        type: filter === 'all' ? undefined : filter,
        cursor: pageParam,
        limit: 20,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** GET /v1/payouts */
export function usePayouts() {
  return useInfiniteQuery({
    queryKey: queryKeys.payouts,
    queryFn: ({ pageParam }) => api.listPayouts({ cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** GET /v1/payouts/{id} */
export function usePayout(id: string) {
  return useQuery({ queryKey: queryKeys.payout(id), queryFn: () => api.getPayout(id) });
}

/** GET /v1/payout-account (null when there is none) */
export function usePayoutAccount() {
  return useQuery({
    queryKey: queryKeys.payoutAccount,
    queryFn: async () => {
      try {
        return await api.getPayoutAccount();
      } catch (error) {
        if ((error as { status?: number }).status === 404) return null;
        throw error;
      }
    },
  });
}

/** GET /v1/banks */
export function useBanks() {
  return useQuery({
    queryKey: queryKeys.banks,
    queryFn: () => api.listBanks(),
    staleTime: 24 * 3_600_000,
  });
}
