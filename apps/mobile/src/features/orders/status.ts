import type { BadgeVariant } from '@/components/Badge';

type Icon =
  | 'arrow-undo-outline'
  | 'bicycle-outline'
  | 'card-outline'
  | 'checkmark-done-outline'
  | 'close-circle-outline'
  | 'create-outline'
  | 'cube-outline'
  | 'hammer-outline'
  | 'people-outline'
  | 'refresh-outline'
  | 'return-down-back-outline'
  | 'storefront-outline';

export type OrderStatusChip = { label: string; variant: BadgeVariant; icon?: Icon };

/**
 * One wording for where an order stands, whatever was bought (audit D-04). Digital, physical and
 * service orders have their own server states; `chipFor`, `STAGE` and `SERVICE_STAGE` map each
 * one to an entry here, so the same situation always has the same words, colour and icon.
 * Colours: warning = someone must act, info = under way, success = there, neutral = over.
 * Without an `icon`, `Badge` shows its own mark for that colour.
 */
export const ORDER_STATUS = {
  notPaid: { label: 'Not paid', variant: 'neutral', icon: 'card-outline' },
  pending: { label: 'Pending', variant: 'warning' },
  failed: { label: 'Failed', variant: 'error' },
  paid: { label: 'Paid', variant: 'success' },
  /** The seller's words for the same moment: the order waits for them. */
  newOrder: { label: 'New order', variant: 'warning' },
  waitingForSeller: { label: 'Waiting for seller', variant: 'warning' },
  needsBrief: { label: 'Needs brief', variant: 'warning', icon: 'create-outline' },
  beingPrepared: { label: 'Being prepared', variant: 'info', icon: 'cube-outline' },
  inProgress: { label: 'In progress', variant: 'info', icon: 'hammer-outline' },
  changes: { label: 'Changes', variant: 'info', icon: 'refresh-outline' },
  onTheWay: { label: 'On the way', variant: 'info', icon: 'bicycle-outline' },
  readyForPickup: { label: 'Ready for pickup', variant: 'success', icon: 'storefront-outline' },
  delivered: { label: 'Delivered', variant: 'success' },
  completed: { label: 'Completed', variant: 'success', icon: 'checkmark-done-outline' },
  return: { label: 'Return', variant: 'warning', icon: 'return-down-back-outline' },
  inDispute: { label: 'In dispute', variant: 'warning', icon: 'people-outline' },
  refunded: { label: 'Refunded', variant: 'neutral', icon: 'arrow-undo-outline' },
  cancelled: { label: 'Cancelled', variant: 'neutral', icon: 'close-circle-outline' },
} as const satisfies Record<string, OrderStatusChip>;
