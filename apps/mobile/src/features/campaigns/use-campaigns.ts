import type {
  CampaignJoinRequest,
  CampaignSubmissionCreate,
  SocialAccount,
  SocialAccountCreate,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { appVersion } from '@/features/legal/use-legal';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

import { addInsights, type PickedImage } from './asset-upload';

/**
 * R14 campaigns, the clipper's side (all proposed). One hook per endpoint. Who can join, what a
 * post can earn, view counts, deadlines and refusals are the server's; the app shows them.
 */
export const useSignedIn = () => useAuthStore((s) => s.status === 'signedIn');

export type CampaignFilters = NonNullable<Parameters<typeof api.listCampaigns>[0]>;

/** GET /v1/campaigns/options: names, limits and choices. */
export function useCampaignOptions() {
  const on = useFeatureFlag('campaigns');
  return useQuery({
    queryKey: queryKeys.campaignOptions,
    queryFn: () => api.getCampaignOptions(),
    enabled: on,
  });
}

/** GET /v1/campaigns */
export function useCampaigns(filters: CampaignFilters) {
  const on = useFeatureFlag('campaigns');
  return useInfiniteQuery({
    queryKey: queryKeys.campaigns(JSON.stringify(filters)),
    queryFn: ({ pageParam }) => api.listCampaigns({ ...filters, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** GET /v1/campaigns/{id} */
export function useCampaign(id: string) {
  const on = useFeatureFlag('campaigns');
  return useQuery({
    queryKey: queryKeys.campaign(id),
    queryFn: () => api.getCampaign(id),
    enabled: on && !!id,
  });
}

/** POST /v1/campaigns/{id}/join, with the document versions this phone showed. */
export function useJoinCampaign(id: string) {
  return useMutation({
    mutationFn: (acceptances: CampaignJoinRequest['acceptances']) =>
      api.joinCampaign(id, { acceptances, appVersion: appVersion() }),
    onSuccess: (campaign) => {
      queryClient.setQueryData(queryKeys.campaign(id), campaign);
      void queryClient.invalidateQueries({ queryKey: ['campaigns', 'list'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.legal });
    },
    // New documents, no budget left…: show what the server says now.
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.campaign(id) }),
  });
}

/** GET /v1/campaigns/{id}/assets (only once joined; links expire, so never kept). */
export function useCampaignAssets(id: string, joined: boolean) {
  return useQuery({
    queryKey: queryKeys.campaignAssets(id),
    queryFn: () => api.listCampaignAssets(id),
    enabled: joined,
    staleTime: 0,
  });
}

/** POST /v1/campaigns/{id}/submissions */
export function useSubmitPost(id: string) {
  return useMutation({
    mutationFn: ({ body, key }: { body: CampaignSubmissionCreate; key: string }) =>
      api.submitCampaignPost(id, body, key),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.campaign(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.mySubmissionsAll });
    },
  });
}

/** GET /v1/me/submissions */
export function useMySubmissions(group: 'active' | 'done') {
  const on = useFeatureFlag('campaigns');
  const signedIn = useSignedIn();
  return useInfiniteQuery({
    queryKey: queryKeys.mySubmissions(group),
    queryFn: ({ pageParam }) => api.listMySubmissions({ group, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on && signedIn,
  });
}

/** GET /v1/me/submissions/{id} */
export function useMySubmission(id: string) {
  const on = useFeatureFlag('campaigns');
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.mySubmission(id),
    queryFn: () => api.getMySubmission(id),
    enabled: on && signedIn && !!id,
  });
}

/** POST /v1/me/submissions/{id}/withdraw */
export function useWithdrawSubmission(id: string) {
  return useMutation({
    mutationFn: () => api.withdrawSubmission(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.mySubmissionsAll }),
  });
}

/** POST /v1/me/submissions/{id}/insights, then the upload. */
export function useAddInsights(id: string) {
  return useMutation({
    mutationFn: (image: PickedImage) => addInsights(id, image),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.mySubmissionsAll }),
  });
}

/** POST /v1/me/submissions/{id}/dispute: Nexa looks at the owner's rejection. */
export function useDisputePost(id: string) {
  return useMutation({
    mutationFn: (message: string) => api.disputeSubmission(id, { message }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.mySubmissionsAll }),
  });
}

/** GET /v1/me/social-accounts */
export function useSocialAccounts() {
  const on = useFeatureFlag('campaigns');
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.socialAccounts,
    queryFn: () => api.listSocialAccounts(),
    enabled: on && signedIn,
  });
}

const refreshAccounts = () => {
  void queryClient.invalidateQueries({ queryKey: queryKeys.socialAccounts });
  void queryClient.invalidateQueries({ queryKey: ['campaigns', 'one'] });
};

/** POST /v1/me/social-accounts */
export function useAddSocialAccount() {
  return useMutation({
    mutationFn: (body: SocialAccountCreate) => api.addSocialAccount(body),
    onSettled: refreshAccounts,
  });
}

/** One account's next step: check the bio, a new code, or remove it. */
export function useSocialAccountAction(account: Pick<SocialAccount, 'id'>) {
  return useMutation({
    mutationFn: async (action: 'check' | 'code' | 'remove') => {
      if (action === 'check') await api.checkSocialAccount(account.id);
      else if (action === 'code') await api.renewSocialAccountCode(account.id);
      else await api.removeSocialAccount(account.id);
    },
    onSettled: refreshAccounts,
  });
}
