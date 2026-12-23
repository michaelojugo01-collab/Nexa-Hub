import type { PhysicalStage } from '@nexa/api-contract';

import { ORDER_STATUS, type OrderStatusChip } from '@/features/orders/status';

/** The server's stage of a physical order, in the shared wording. */
export const STAGE: Record<PhysicalStage, OrderStatusChip> = {
  awaiting_payment: ORDER_STATUS.notPaid,
  to_accept: ORDER_STATUS.waitingForSeller,
  to_pack: ORDER_STATUS.beingPrepared,
  to_dispatch: ORDER_STATUS.beingPrepared,
  in_transit: ORDER_STATUS.onTheWay,
  ready_for_pickup: ORDER_STATUS.readyForPickup,
  delivered: ORDER_STATUS.delivered,
  done: ORDER_STATUS.completed,
  returns: ORDER_STATUS.return,
  cancelled: ORDER_STATUS.cancelled,
};

/** The same, on the seller's side: an order to accept is theirs to act on. */
export const SELLER_STAGE: Record<PhysicalStage, OrderStatusChip> = {
  ...STAGE,
  to_accept: ORDER_STATUS.newOrder,
};
