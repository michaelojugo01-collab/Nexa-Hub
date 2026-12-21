import type { PhysicalStage } from '@nexa/api-contract';

import type { BadgeVariant } from '@/components/Badge';

type Icon =
  | 'time-outline'
  | 'cube-outline'
  | 'bicycle-outline'
  | 'storefront-outline'
  | 'home-outline'
  | 'checkmark-done-outline'
  | 'return-down-back-outline'
  | 'close-circle-outline'
  | 'card-outline';

/** Words and an icon for the server's stage (a status is never colour alone). */
export const STAGE: Record<PhysicalStage, { label: string; variant: BadgeVariant; icon: Icon }> = {
  awaiting_payment: { label: 'Not paid', variant: 'neutral', icon: 'card-outline' },
  to_accept: { label: 'Waiting for seller', variant: 'warning', icon: 'time-outline' },
  to_pack: { label: 'Being prepared', variant: 'neutral', icon: 'cube-outline' },
  to_dispatch: { label: 'Being prepared', variant: 'neutral', icon: 'cube-outline' },
  in_transit: { label: 'On the way', variant: 'neutral', icon: 'bicycle-outline' },
  ready_for_pickup: { label: 'Ready for pickup', variant: 'success', icon: 'storefront-outline' },
  delivered: { label: 'Delivered', variant: 'success', icon: 'home-outline' },
  done: { label: 'Completed', variant: 'success', icon: 'checkmark-done-outline' },
  returns: { label: 'Return', variant: 'warning', icon: 'return-down-back-outline' },
  cancelled: { label: 'Cancelled', variant: 'neutral', icon: 'close-circle-outline' },
};
