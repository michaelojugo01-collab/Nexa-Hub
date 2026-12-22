import type { ReferralProgramme } from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useAnyFlag, useFeatureFlag } from '@/lib/flags';

/**
 * R8 (proposed). One hook per endpoint. Every figure, status, label and sentence comes from
 * the server; nothing here adds, ranks or decides.
 */

/** GET /v1/referrals/me */
export function useReferralProgramme(enabled = true) {
  const flag = useAnyFlag(['referrals', 'ambassadors', 'affiliateLeaderboard']);
  return useQuery({
    queryKey: queryKeys.referralProgramme,
    queryFn: () => api.getMyReferrals(),
    enabled: flag && enabled,
  });
}

/** GET /v1/referrals/referred */
export function useReferredPeople(limit = 20) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.referredPeople, limit],
    queryFn: ({ pageParam }) => api.listReferredPeople({ cursor: pageParam, limit }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** GET /v1/referrals/referred/{id} */
export function useReferredPerson(id: string) {
  return useQuery({
    queryKey: queryKeys.referredPerson(id),
    queryFn: () => api.getReferredPerson(id),
  });
}

/** GET /v1/referrals/earnings (optionally for one referred person) */
export function useReferralEarnings(referredId: string | null = null) {
  return useInfiniteQuery({
    queryKey: queryKeys.referralEarnings(referredId),
    queryFn: ({ pageParam }) =>
      api.listReferralEarnings({
        cursor: pageParam,
        limit: 20,
        referredId: referredId ?? undefined,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

function keep(next: ReferralProgramme) {
  queryClient.setQueryData(queryKeys.referralProgramme, next);
}

/** PUT /v1/referrals/me/code */
export function useSetReferralCode() {
  return useMutation({
    mutationFn: (code: string) => api.setReferralCode({ code }),
    onSuccess: keep,
  });
}

/** PATCH /v1/referrals/settings */
export function useUpdateReferralSettings() {
  return useMutation({
    mutationFn: (leaderboardOptOut: boolean) => api.updateReferralSettings({ leaderboardOptOut }),
    onSuccess: (next) => {
      keep(next);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.referralLeaderboard(null).slice(0, 2),
      });
    },
  });
}

/** GET /v1/referrals/leaderboard (null: the current month) */
export function useReferralLeaderboard(month: string | null) {
  return useInfiniteQuery({
    queryKey: queryKeys.referralLeaderboard(month),
    queryFn: ({ pageParam }) =>
      api.getReferralLeaderboard({ month: month ?? undefined, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** GET /v1/ambassador/me */
export function useAmbassador() {
  return useQuery({ queryKey: queryKeys.ambassador, queryFn: () => api.getAmbassador() });
}

/** GET /v1/ambassador/signups (null: the current month) */
export function useAmbassadorSignups(period: string | null = null, limit = 20) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.ambassadorSignups(period), limit],
    queryFn: ({ pageParam }) =>
      api.listAmbassadorSignups({ period: period ?? undefined, cursor: pageParam, limit }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** GET /v1/ambassador/periods */
export function useAmbassadorPeriods() {
  return useQuery({
    queryKey: queryKeys.ambassadorPeriods,
    queryFn: () => api.listAmbassadorPeriods(),
  });
}

/** GET /v1/ambassador/periods/{id} */
export function useAmbassadorPeriod(id: string) {
  return useQuery({
    queryKey: queryKeys.ambassadorPeriod(id),
    queryFn: () => api.getAmbassadorPeriod(id),
  });
}

/** Whether to offer the ambassador dashboard: the flag, and the server says I am one. */
export function useIsAmbassador() {
  const flag = useFeatureFlag('ambassadors');
  return !!useReferralProgramme(flag).data?.isAmbassador && flag;
}

/** After the terms are accepted (F13 legal), the programme says so: refresh it. */
export function refreshReferrals() {
  return queryClient.invalidateQueries({ queryKey: queryKeys.referrals });
}
