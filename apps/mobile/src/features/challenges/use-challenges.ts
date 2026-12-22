import type { ChallengeStatus, RewardClaimRequest } from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/**
 * R12 challenges and rewards (proposed). One hook per endpoint. Progress, milestones, who can
 * join, who won and what is in stock are all the server's.
 */

/** GET /v1/challenges */
export function useChallenges(status: ChallengeStatus) {
  const on = useFeatureFlag('challenges');
  return useInfiniteQuery({
    queryKey: queryKeys.challenges(status),
    queryFn: ({ pageParam }) => api.listChallenges({ status, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** GET /v1/challenges/{id} */
export function useChallenge(id: string) {
  const on = useFeatureFlag('challenges');
  return useQuery({
    queryKey: queryKeys.challenge(id),
    queryFn: () => api.getChallenge(id),
    enabled: on && !!id,
  });
}

/** POST /v1/challenges/{id}/join */
export function useJoinChallenge(id: string) {
  return useMutation({
    mutationFn: () => api.joinChallenge(id),
    onSuccess: (challenge) => {
      queryClient.setQueryData(queryKeys.challenge(id), challenge);
      void queryClient.invalidateQueries({ queryKey: queryKeys.challenges(challenge.status) });
    },
  });
}

/** GET /v1/challenges/{id}/results */
export function useChallengeResults(id: string) {
  const on = useFeatureFlag('challenges');
  return useInfiniteQuery({
    queryKey: queryKeys.challengeResults(id),
    queryFn: ({ pageParam }) => api.listChallengeResults(id, { cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on && !!id,
  });
}

/** GET /v1/me/rewards */
export function useRewards() {
  const on = useFeatureFlag('rewards');
  return useInfiniteQuery({
    queryKey: queryKeys.rewards,
    queryFn: ({ pageParam }) => api.listMyRewards({ cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** GET /v1/me/rewards/{id} */
export function useReward(id: string) {
  const on = useFeatureFlag('rewards');
  return useQuery({
    queryKey: queryKeys.reward(id),
    queryFn: () => api.getMyReward(id),
    enabled: on && !!id,
  });
}

/** POST /v1/me/rewards/{id}/claim */
export function useClaimReward(id: string) {
  return useMutation({
    mutationFn: (body: RewardClaimRequest) => api.claimReward(id, body),
    onSuccess: (reward) => {
      queryClient.setQueryData(queryKeys.reward(id), reward);
      void queryClient.invalidateQueries({ queryKey: queryKeys.rewards });
    },
    // Out of stock or already claimed: show what the server has now.
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.reward(id) }),
  });
}
