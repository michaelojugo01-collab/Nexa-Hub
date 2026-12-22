import type {
  AdminBrand,
  CampaignPlatform,
  CampaignState,
  SubmissionState,
} from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import type { QueryClient } from '@tanstack/react-query';

type Variant = 'neutral' | 'success' | 'warning' | 'error' | 'outline';

export const money = (m: { amountKobo: number }) => formatKobo(m.amountKobo);

export const CAMPAIGN_VARIANT: Record<CampaignState, Variant> = {
  draft: 'outline',
  in_review: 'warning',
  rejected: 'error',
  awaiting_funding: 'warning',
  scheduled: 'neutral',
  live: 'success',
  paused: 'warning',
  budget_exhausted: 'neutral',
  ended: 'neutral',
  settled: 'outline',
};
/** For the filter; a campaign itself shows the server's own label. Drafts never come here. */
export const CAMPAIGN_LABEL: Partial<Record<CampaignState, string>> = {
  in_review: 'In review',
  rejected: 'Rejected',
  awaiting_funding: 'Waiting for payment',
  scheduled: 'Scheduled',
  live: 'Live',
  paused: 'Paused',
  budget_exhausted: 'Budget used up',
  ended: 'Ended',
  settled: 'Settled',
};
export const POST_VARIANT: Record<SubmissionState, Variant> = {
  submitted: 'warning',
  pending_owner: 'warning',
  approved_tracking: 'success',
  rejected: 'error',
  escalated: 'warning',
  withdrawn: 'outline',
  views_locked: 'warning',
  verified: 'success',
  earnings_pending: 'warning',
  paid: 'success',
  not_qualified: 'neutral',
  voided: 'error',
};
export const PLATFORM_LABEL: Record<CampaignPlatform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  x: 'X',
};
export const BRAND_LABEL: Record<AdminBrand['state'], { label: string; variant: Variant }> = {
  none: { label: 'Not set up', variant: 'outline' },
  pending: { label: 'Waiting', variant: 'warning' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Not approved', variant: 'error' },
};

/** After any change here: queues, money held, the ledger and the audit log are read again. */
export function refreshCampaigns(queryClient: QueryClient) {
  for (const key of ['campaigns', 'ledger', 'audit'])
    void queryClient.invalidateQueries({ queryKey: ['admin', key] });
}
