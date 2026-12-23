import type { Order } from '@nexa/api-contract';

import { OrderCard } from '@/features/orders/OrderCard';
import { STAGE } from '@/features/physical-checkout/stage';
import { SERVICE_STAGE } from '@/features/services/stage';

import { chipFor, orderLine, phaseOf, shortDate } from './order-ui';

/** One order in the history: item, amount (from the server), date and status. */
export function OrderRow({ order, onPress }: { order: Order; onPress: () => void }) {
  // R5, R9: a physical or service order shows the server's stage (paid orders go on through several).
  const status = order.physical
    ? STAGE[order.physical.stage]
    : order.service
      ? SERVICE_STAGE[order.service.stage]
      : chipFor[phaseOf(order)];
  const line = orderLine(order);
  return (
    <OrderCard
      title={line.title}
      meta={`${line.storeName} · ${shortDate(order.createdAt)}`}
      amountKobo={order.price.amountKobo}
      status={status}
      imageUrl={line.imageUrl ?? null}
      accessibilityLabel={`${line.title}, ${status.label}`}
      onPress={onPress}
      testID={`order-row-${order.id}`}
    />
  );
}
