import type { AdminChallenge, AdminChallengeState, RewardClaimStatus } from '@nexa/api-contract';

export const STATE_LABEL: Record<AdminChallengeState, string> = {
  draft: 'Draft',
  upcoming: 'Upcoming',
  active: 'Running',
  ended: 'Ended',
};
export const STATE_VARIANT: Record<
  AdminChallengeState,
  'outline' | 'neutral' | 'success' | 'warning'
> = { draft: 'outline', upcoming: 'neutral', active: 'success', ended: 'neutral' };
export const REWARD_LABEL: Record<AdminChallenge['rewardType'], string> = {
  badge: 'Badge',
  hoodie: 'Hoodie',
  airdrop: 'Airdrop',
  featured_slot: 'Featured slot',
};
export const CLAIM_LABEL: Record<RewardClaimStatus, string> = {
  to_claim: 'Not claimed yet',
  claimed: 'Claimed',
  address_confirmed: 'Address confirmed',
  shipped: 'Shipped',
  delivered: 'Delivered',
};

/** A Lagos wall-clock time from a datetime-local input → an instant for the server, and back. */
export const lagosInstant = (local: string) => (local ? `${local}:00+01:00` : '');
export const lagosLocal = (iso: string) =>
  new Date(iso)
    .toLocaleString('sv-SE', { timeZone: 'Africa/Lagos', dateStyle: 'short', timeStyle: 'short' })
    .replace(' ', 'T');
