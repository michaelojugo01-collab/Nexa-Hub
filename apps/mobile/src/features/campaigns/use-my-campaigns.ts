import type {
  BrandApplication,
  CampaignEstimateRequest,
  CampaignSubmitRequest,
  CampaignType,
  CampaignUpdate,
  Money,
  MyCampaign,
  PaymentMethod,
  SubmissionEscalateRequest,
  SubmissionRejectRequest,
} from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { startPayment } from '@/features/checkout/pay';
import { appVersion } from '@/features/legal/use-legal';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

import { addVideo, type PickedVideo } from './asset-upload';
import { useSignedIn } from './use-campaigns';

/** R14 campaigns, the owner's side (all proposed). One hook per endpoint; every figure is served. */
const put = (campaign: MyCampaign) => {
  queryClient.setQueryData(queryKeys.myCampaign(campaign.id), campaign);
  void queryClient.invalidateQueries({ queryKey: queryKeys.myCampaigns });
};
/** Someone else changed it, or it moved on: show what the server has now. */
const refresh = (id: string) =>
  void queryClient.invalidateQueries({ queryKey: queryKeys.myCampaign(id) });

export type PostGroup = 'waiting' | 'approved' | 'rejected' | 'with_nexa';

/** GET /v1/me/campaigns */
export function useMyCampaigns() {
  const on = useFeatureFlag('campaigns');
  return useInfiniteQuery({
    queryKey: queryKeys.myCampaigns,
    queryFn: ({ pageParam }) => api.listMyCampaigns({ cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** GET /v1/me/campaigns/{id} */
export function useMyCampaign(id: string) {
  const on = useFeatureFlag('campaigns');
  return useQuery({
    queryKey: queryKeys.myCampaign(id),
    queryFn: () => api.getMyCampaign(id),
    enabled: on && !!id,
  });
}

/** POST /v1/me/campaigns */
export function useCreateCampaign() {
  return useMutation({
    mutationFn: (type: CampaignType) => api.createCampaign(type),
    onSuccess: put,
  });
}

/** PATCH /v1/me/campaigns/{id} */
export function useUpdateCampaign(id: string) {
  return useMutation({
    mutationFn: (body: CampaignUpdate) => api.updateCampaign(id, body),
    onSuccess: put,
    onError: () => refresh(id),
  });
}

/** DELETE /v1/me/campaigns/{id} */
export function useDeleteCampaign(id: string) {
  return useMutation({
    mutationFn: () => api.deleteCampaign(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.myCampaigns }),
  });
}

/** POST /v1/me/campaigns/estimate: reach, fee, total and problems for what is typed so far. */
export function useCampaignQuote(request: CampaignEstimateRequest) {
  return useQuery({
    queryKey: queryKeys.campaignQuote(JSON.stringify(request)),
    queryFn: () => api.estimateCampaign(request),
    placeholderData: keepPreviousData,
  });
}

/** POST /v1/me/campaigns/{id}/assets: a link, or a video and its upload. */
export function useAddAsset(id: string) {
  return useMutation({
    mutationFn: async (
      asset: { link: { title: string; url: string } } | { video: PickedVideo },
    ) => {
      if ('link' in asset) await api.addCampaignAsset(id, { kind: 'link', ...asset.link });
      else await addVideo(id, asset.video);
      return api.getMyCampaign(id);
    },
    onSuccess: put,
    onError: () => refresh(id),
  });
}

/** DELETE /v1/me/campaigns/{id}/assets/{assetId} */
export function useRemoveAsset(id: string) {
  return useMutation({
    mutationFn: (assetId: string) => api.removeCampaignAsset(id, assetId),
    onSuccess: put,
  });
}

/** POST /v1/me/campaigns/{id}/submit, with the document versions this phone showed. */
export function useSubmitCampaign(id: string) {
  return useMutation({
    mutationFn: (body: Omit<CampaignSubmitRequest, 'appVersion'>) =>
      api.submitCampaign(id, { ...body, appVersion: appVersion() }),
    onSuccess: put,
    onError: () => refresh(id),
  });
}

/**
 * POST /v1/me/campaigns/{id}/fund, then a payment on that order (F6). The server keeps one order
 * per approval whatever the key, so trying again never makes a second one.
 */
export function useFundCampaign(id: string) {
  return useMutation({
    mutationFn: async (v: { total: Money; method: PaymentMethod; key: string }) => {
      const order = await api.fundCampaign(id, v.total, `fund-${v.key}`);
      return { orderId: order.id, start: await startPayment(order.id, v.method, v.key) };
    },
    onSettled: () => refresh(id),
  });
}

/** POST …/pause, …/resume and …/end */
export function useCampaignAction(campaign: Pick<MyCampaign, 'id' | 'version'>) {
  return useMutation({
    mutationFn: (action: 'pause' | 'resume' | 'end') =>
      api.actOnCampaign(campaign.id, action, campaign.version),
    onSuccess: put,
    onError: () => refresh(campaign.id),
  });
}

/** GET /v1/me/campaigns/{id}/submissions */
export function useCampaignPosts(id: string, group: PostGroup) {
  const on = useFeatureFlag('campaigns');
  return useInfiniteQuery({
    queryKey: queryKeys.campaignPosts(id, group),
    queryFn: ({ pageParam }) => api.listCampaignSubmissions(id, { group, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on && !!id,
  });
}

export type Decision =
  | { kind: 'approve'; version: number }
  | { kind: 'reject'; body: SubmissionRejectRequest }
  | { kind: 'escalate'; body: SubmissionEscalateRequest };

/** Approve, reject or send to Nexa. The list and the budget are read again either way. */
export function useDecidePost(campaignId: string) {
  return useMutation({
    mutationFn: ({ postId, decision: d }: { postId: string; decision: Decision }) =>
      d.kind === 'approve'
        ? api.approveSubmission(campaignId, postId, d.version)
        : d.kind === 'reject'
          ? api.rejectSubmission(campaignId, postId, d.body)
          : api.escalateSubmission(campaignId, postId, d.body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.myCampaignsAll }),
  });
}

/** GET /v1/me/campaigns/{id}/statement */
export function useCampaignStatement(id: string) {
  const on = useFeatureFlag('campaigns');
  return useQuery({
    queryKey: queryKeys.campaignStatement(id),
    queryFn: () => api.getCampaignStatement(id),
    enabled: on && !!id,
  });
}

/** GET /v1/me/brand (D15) */
export function useBrand() {
  const campaigns = useFeatureFlag('campaigns');
  const brands = useFeatureFlag('brandAccounts');
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.brand,
    queryFn: () => api.getBrand(),
    enabled: campaigns && brands && signedIn,
  });
}

/** PUT /v1/me/brand: send the details, or send them again after a no. */
export function useApplyBrand() {
  return useMutation({
    mutationFn: (body: BrandApplication) => api.applyBrand(body),
    onSuccess: (brand) => {
      queryClient.setQueryData(queryKeys.brand, brand);
      void queryClient.invalidateQueries({ queryKey: queryKeys.campaignOptions });
    },
  });
}
