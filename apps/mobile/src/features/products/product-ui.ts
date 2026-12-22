import type { AssetStatus, ContentMode, OwnProduct, ProductState } from '@nexa/api-contract';

import type { BadgeVariant } from '@/components/Badge';

/**
 * Words for the contract's enums (content modes, states). Product TYPES are never named here:
 * their names, groups and rules come from GET /v1/product-types.
 */
// `buyer` explains a mode to the seller; `you` says the same thing to the buyer.
export const modeWords: Record<ContentMode, { short: string; buyer: string; you: string }> = {
  STREAM_ONLY: {
    short: 'Stream in the app',
    buyer: 'Buyers watch or listen in the app.',
    you: 'Watch or listen in the app.',
  },
  DOWNLOAD_LIMITED: {
    short: 'File',
    buyer: 'Buyers open or download the file in the app (up to 5 downloads).',
    you: 'Open or download it in the app, up to 5 times.',
  },
  LINK: {
    short: 'Link',
    buyer: 'Buyers get your link after they pay.',
    you: 'You get the link right after you pay.',
  },
  // R9 (services): work done to the buyer's brief, held in escrow until approved.
  SERVICE: {
    short: 'You do the work',
    buyer: 'You do the work and deliver it in the order.',
    you: 'The seller does the work and delivers it in your order.',
  },
  // R4 (physical products): the seller sends the item; delivery itself comes with R5.
  PHYSICAL: {
    short: 'Physical',
    buyer: 'You send the item to the buyer.',
    you: 'The seller sends it to you.',
  },
};

export const stateBadge: Record<ProductState, { label: string; variant: BadgeVariant }> = {
  live: { label: 'Live', variant: 'success' },
  draft: { label: 'Draft', variant: 'neutral' },
  pending_review: { label: 'In review', variant: 'warning' },
  unpublished: { label: 'Unpublished', variant: 'neutral' },
};

/** The seller's badge: the state, or "Not approved" when moderation sent it back. */
export function productBadge(product: Pick<OwnProduct, 'state' | 'review'>) {
  if (product.review?.status === 'not_approved') {
    return { label: 'Not approved', variant: 'error' as BadgeVariant };
  }
  return stateBadge[product.state];
}

/** What the seller reads about moderation (the note is the moderator's, from the server). */
export function reviewText(product: Pick<OwnProduct, 'review'>) {
  if (!product.review) return null;
  return product.review.status === 'not_approved'
    ? `Not approved: ${product.review.note ?? 'this listing doesn’t follow our rules.'} Fix it, then publish it again.`
    : 'In review: our team checks listings like this one before they go on sale. We’ll let you know.';
}

export const assetWords: Record<AssetStatus, string> = {
  uploading: 'Uploading',
  scanning: 'Checking for viruses…',
  processing: 'Processing…',
  ready: 'Ready',
  rejected: 'Rejected',
};

export function formatBytes(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace(/\.0$/, '')} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1).replace(/\.0$/, '')} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h) return `${h} h ${m} min`;
  if (m) return s ? `${m} min ${s} s` : `${m} min`;
  return `${s} s`;
}

/** Large uploads on mobile data get a warning first. */
export const MOBILE_DATA_WARNING_BYTES = 20 * 1024 * 1024;
