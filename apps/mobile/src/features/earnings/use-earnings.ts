import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';

export type TxFilter = 'all' | 'sale' | 'refund' | 'payout' | 'referral';

/** GET /v1/earnings/summary */
export function useEarningsSummary(enabled = true) {
  return useQuery({
    queryKey: queryKeys.earningsSummary,
    queryFn: () => api.getEarningsSummary(),
    enabled,
  });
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
