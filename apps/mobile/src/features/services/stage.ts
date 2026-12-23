import type { ServiceStage, ServiceTimelineEvent } from '@nexa/api-contract';

import { ORDER_STATUS, type OrderStatusChip } from '@/features/orders/status';

/** The server's stage of a service order, in the shared wording. */
export const SERVICE_STAGE: Record<ServiceStage, OrderStatusChip> = {
  awaiting_payment: ORDER_STATUS.notPaid,
  payment_closed: ORDER_STATUS.notPaid,
  needs_requirements: ORDER_STATUS.needsBrief,
  in_progress: ORDER_STATUS.inProgress,
  revision: ORDER_STATUS.changes,
  delivered: ORDER_STATUS.delivered,
  completed: ORDER_STATUS.completed,
  disputed: ORDER_STATUS.inDispute,
  refunded: ORDER_STATUS.refunded,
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
