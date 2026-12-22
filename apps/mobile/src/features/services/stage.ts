import type { ServiceStage, ServiceTimelineEvent } from '@nexa/api-contract';

import type { BadgeVariant } from '@/components/Badge';

type Icon =
  | 'card-outline'
  | 'close-circle-outline'
  | 'create-outline'
  | 'hammer-outline'
  | 'refresh-outline'
  | 'gift-outline'
  | 'checkmark-done-outline'
  | 'people-outline'
  | 'arrow-undo-outline';

/** Words and an icon for the server's stage (a status is never colour alone). */
export const SERVICE_STAGE: Record<
  ServiceStage,
  { label: string; variant: BadgeVariant; icon: Icon }
> = {
  awaiting_payment: { label: 'Not paid', variant: 'neutral', icon: 'card-outline' },
  payment_closed: { label: 'Not paid', variant: 'neutral', icon: 'close-circle-outline' },
  needs_requirements: { label: 'Needs brief', variant: 'warning', icon: 'create-outline' },
  in_progress: { label: 'In progress', variant: 'info', icon: 'hammer-outline' },
  revision: { label: 'Changes', variant: 'info', icon: 'refresh-outline' },
  delivered: { label: 'Delivered', variant: 'success', icon: 'gift-outline' },
  completed: { label: 'Completed', variant: 'success', icon: 'checkmark-done-outline' },
  disputed: { label: 'In dispute', variant: 'warning', icon: 'people-outline' },
  refunded: { label: 'Refunded', variant: 'neutral', icon: 'arrow-undo-outline' },
};

export const EVENT_ICON = {
  ordered: 'cart-outline',
  paid: 'shield-checkmark-outline',
  requirements_submitted: 'create-outline',
  note: 'document-text-outline',
  delivered: 'gift-outline',
  revision_requested: 'refresh-outline',
  approved: 'checkmark-circle-outline',
  auto_approved: 'time-outline',
  released: 'cash-outline',
  late: 'alert-circle-outline',
  declined: 'close-circle-outline',
  cancelled_late: 'close-circle-outline',
  cancelled_no_brief: 'close-circle-outline',
  disputed: 'people-outline',
  dispute_closed: 'checkmark-circle-outline',
  refunded: 'arrow-undo-outline',
  payment_failed: 'close-circle-outline',
} as const satisfies Record<ServiceTimelineEvent['type'], string>;
