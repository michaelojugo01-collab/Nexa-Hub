import type { BadgeVariant } from '@/components/Badge';
import type { ReferralEarningStatus, ReferralStatus } from '@nexa/api-contract';

/**
 * R8 screen words (proposed, for the owner's review). Amounts, statuses, rules, the headline,
 * the share message and every note are the server's: they are not here.
 */
export const copy = {
  profileRow: 'Refer and earn',
  profileRowBody: 'Bring sellers to Nexa and earn from their sales',
  refer: {
    title: 'Refer and earn',
    totals: { earned: 'Earned', pending: 'Pending', available: 'Ready for payout', paid: 'Paid' },
    yourCode: 'Your code',
    yourLink: 'Your link',
    copyLink: 'Copy link',
    linkCopied: 'Link copied',
    share: 'Share your link',
    changeCode: 'Change your code',
    people: 'People you referred',
    seeAll: 'See all',
    earnings: 'Referral earnings',
    earningsBody: 'Every commission, reversal and payout',
    referredBy: (name: string) => `You were referred by ${name}`,
    emptyTitle: 'No one yet',
    emptyBody: 'Share your link with someone who wants to sell. You earn when they make sales.',
    terms: {
      title: 'Before you share',
      body: 'Read and accept the referral programme terms. You only do this once.',
      read: 'Read the terms',
      tick: 'I have read and accept the referral programme terms',
      accept: 'Accept and continue',
      accepted: 'Terms accepted. You can share now.',
    },
    error: 'We couldn’t load your referrals.',
    payHold: 'Pay on hold',
    verify: 'Verify your identity',
    inReview: 'In review',
    attachOpen: (date: string) =>
      `Were you invited by someone? You can add their code until ${date}.`,
  },
  kit: {
    title: 'Share kit',
    whatsapp: 'Share on WhatsApp',
    whatsappMissing: 'WhatsApp isn’t installed. We opened your share options instead.',
    other: 'Instagram and other apps',
    qr: 'QR code',
    qrHint: 'Scanning opens Nexa with your code already filled in.',
    qrShare: 'Share or save QR image',
    card: 'Share image',
    cardHint: 'A picture with your code, for your status or story.',
    cardShare: 'Share image',
    cardHeadline: 'Sell with me on Nexa Hub',
    cardUse: 'Use my code',
    failed: 'Couldn’t open sharing. Copy the link instead.',
  },
  code: {
    title: 'Your referral code',
    label: 'New code',
    save: 'Save code',
    saved: 'Your new code is ready',
    nextChange: (date: string) => `You can change it again on ${date}.`,
    oldWorks: 'Your old code keeps working for a while, so links you shared still count.',
  },
  people: {
    title: 'People you referred',
    sales: (n: number) => (n === 1 ? '1 completed sale' : `${n} completed sales`),
    joined: (date: string) => `Joined ${date}`,
    detail: 'Referral',
    progress: 'Progress',
    commission: 'Commission from them',
    noEarnings: 'Nothing earned from them yet.',
    error: 'We couldn’t load this referral.',
  },
  earnings: {
    title: 'Referral earnings',
    empty: 'No referral earnings yet',
    emptyBody: 'When someone you referred makes a sale, your share shows here.',
    availableOn: (date: string) => `Ready on ${date}`,
    inF7: 'Referral earnings are paid with your weekly payout.',
  },
} as const;

/** Status chips: a status always has an icon and words (Badge), never colour alone. */
export const referredChip: Record<ReferralStatus, BadgeVariant> = {
  signed_up: 'neutral',
  verified: 'info',
  selling: 'success',
  under_review: 'warning',
  not_counted: 'error',
};

export const earningChip: Record<ReferralEarningStatus, BadgeVariant> = {
  held: 'warning',
  pending: 'neutral',
  available: 'info',
  paid: 'success',
  reversed: 'error',
  recovered: 'error',
  voided: 'error',
};
