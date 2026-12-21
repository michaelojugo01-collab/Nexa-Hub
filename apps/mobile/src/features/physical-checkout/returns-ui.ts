import type { PhysicalProblemKind, ReturnReason, ReturnStatus } from '@nexa/api-contract';

import type { BadgeVariant } from '@/components/Badge';

type Icon =
  | 'time-outline'
  | 'checkmark-circle-outline'
  | 'close-circle-outline'
  | 'people-outline'
  | 'cube-outline'
  | 'checkmark-done-outline'
  | 'lock-closed-outline';

/** Words and an icon for the server's return status (never colour alone). Proposed copy. */
export const RETURN_STATUS: Record<
  ReturnStatus,
  { label: string; variant: BadgeVariant; icon: Icon }
> = {
  requested: { label: 'Waiting for the seller', variant: 'warning', icon: 'time-outline' },
  approved: { label: 'Approved', variant: 'success', icon: 'checkmark-circle-outline' },
  declined: { label: 'Declined', variant: 'neutral', icon: 'close-circle-outline' },
  escalated: { label: 'Nexa is deciding', variant: 'warning', icon: 'people-outline' },
  received: { label: 'Item returned', variant: 'neutral', icon: 'cube-outline' },
  refunded: { label: 'Refunded', variant: 'success', icon: 'checkmark-done-outline' },
  closed: { label: 'Closed', variant: 'neutral', icon: 'lock-closed-outline' },
};

/** The reasons the contract allows, in the order the buyer sees them. */
export const RETURN_REASONS: { key: ReturnReason; label: string; detail: string }[] = [
  { key: 'wrong_item', label: 'Wrong item', detail: 'It’s not what I ordered.' },
  { key: 'damaged', label: 'Damaged', detail: 'It came broken, torn or spoilt.' },
  {
    key: 'not_as_described',
    label: 'Not as described',
    detail: 'The size, colour or quality isn’t what the listing said.',
  },
];

export const RETURN_REASON_LABEL: Record<ReturnReason, string> = {
  wrong_item: 'Wrong item',
  damaged: 'Damaged',
  not_as_described: 'Not as described',
};

/** Words for the problem kinds; which ones show is the server's (`problemKinds`). */
export const PROBLEM_KIND: Record<PhysicalProblemKind, { label: string; detail: string }> = {
  not_received: {
    label: 'It never arrived',
    detail: 'It says sent or delivered, but I don’t have it.',
  },
  damaged_late: {
    label: 'It’s damaged',
    detail: 'Returns have closed, but something is wrong with it.',
  },
  other: { label: 'Something else', detail: 'Tell us what happened.' },
};

/** wa.me wants the number without "+". The number is never shown, only opened. */
export function whatsappLink(e164: string) {
  return `https://wa.me/${e164.replace(/^\+/, '')}`;
}
