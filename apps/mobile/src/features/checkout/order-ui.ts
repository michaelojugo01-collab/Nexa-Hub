import type { Order, PaymentFailureCode, PaymentMethod, PaymentStatus } from '@nexa/api-contract';

import { ORDER_STATUS, type OrderStatusChip } from '@/features/orders/status';

/**
 * Words for the server's order and payment states. These only label what the server
 * returned; the app never decides that a payment worked.
 */

export const methodWords: Record<PaymentMethod, { label: string; hint: string }> = {
  card: { label: 'Card', hint: 'Visa, Mastercard or Verve' },
  bank_transfer: { label: 'Bank transfer', hint: 'Pay from your bank app' },
  ussd: { label: 'USSD', hint: 'Dial a code on any phone' },
};

export const PAYMENT_METHODS: PaymentMethod[] = ['card', 'bank_transfer', 'ussd'];

export const FINAL: PaymentStatus[] = ['successful', 'failed', 'cancelled', 'expired'];

/** Paid, by the server's status (R5 physical orders move on after payment). */
const PAID_STATUSES: Order['status'][] = [
  'paid',
  'fulfilled',
  'completed',
  'accepted',
  'dispatched',
  'delivered',
  'confirmed',
  'returned',
  // R9: money held for a service, then released to the seller.
  'paid_in_escrow',
  'released',
];

export function isPaid(order: Pick<Order, 'status'>) {
  return PAID_STATUSES.includes(order.status);
}

/** What the order screen should show for the server's answer. */
export type OrderPhase = 'paid' | 'pending' | 'failed' | 'not_started' | 'refunded' | 'disputed';

export function phaseOf(order: Order): OrderPhase {
  if (isPaid(order)) return 'paid';
  if (order.status === 'refunded') return 'refunded';
  if (order.status === 'disputed') return 'disputed';
  const p = order.payment;
  if (!p || p.status === 'initiated') return 'not_started';
  if (p.status === 'pending') return 'pending';
  if (p.status === 'successful') return 'pending'; // paid at the provider, fulfilment on the way
  return 'failed';
}

/** The order's phase, in the shared wording. */
export const chipFor: Record<OrderPhase, OrderStatusChip> = {
  paid: ORDER_STATUS.paid,
  pending: ORDER_STATUS.pending,
  not_started: ORDER_STATUS.notPaid,
  failed: ORDER_STATUS.failed,
  refunded: ORDER_STATUS.refunded,
  disputed: ORDER_STATUS.inDispute,
};

const failureTitles: Record<PaymentFailureCode, string> = {
  declined: 'Your bank declined the payment',
  insufficient_funds: 'Not enough money in the account',
  cancelled: 'You cancelled the payment',
  expired: 'The payment timed out',
  not_completed: 'You didn’t finish paying',
  other: 'The payment didn’t go through',
};

/** A plain title for a failed attempt (the server's message is shown under it). */
export function failureTitle(order: Order): string {
  const p = order.payment;
  if (!p || p.status === 'initiated') return failureTitles.not_completed;
  if (p.failureCode) return failureTitles[p.failureCode];
  if (p.status === 'cancelled') return failureTitles.cancelled;
  if (p.status === 'expired') return failureTitles.expired;
  return failureTitles.other;
}

export function failureReason(order: Order): string {
  const p = order.payment;
  if (!p || p.status === 'initiated') return 'not_completed';
  return p.failureCode ?? p.status;
}

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** "8 Dec" this year, "8 Dec 2025" before: enough for a list row. */
export function shortDate(iso: string, now = new Date()) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/**
 * R1: what an order is for, whatever its type. A tip has no product (`item` is null): it
 * shows as "Tip for {store}". Words only; every amount stays the server's.
 */
export function orderLine(
  order: Pick<Order, 'type' | 'item' | 'tip' | 'bundle'> &
    Partial<Pick<Order, 'subscription' | 'campaign' | 'ticket'>>,
) {
  if (order.item) {
    return {
      title: order.item.title,
      imageUrl: order.item.imageUrl,
      storeName: order.item.store.name,
      storeSlug: order.item.store.slug,
      typeName: order.item.typeName,
      productSlug: order.type === 'product' || order.type === 'service' ? order.item.slug : null,
      productId: order.type === 'product' ? order.item.productId : null,
      contentMode: order.item.contentMode,
    };
  }
  // R3: a membership payment names the tier and the creator.
  if (order.type === 'campaign' && order.campaign) {
    // R14: the budget and fee of one campaign, paid to Nexa.
    return {
      title: `Campaign: ${order.campaign.title}`,
      imageUrl: null,
      storeName: 'Nexa Hub',
      storeSlug: '',
      typeName: 'Campaign budget',
      productSlug: null,
      productId: null,
      contentMode: null,
    };
  }
  if (order.type === 'ticket' && order.ticket) {
    // R15: tickets for one event. No chat with the organiser and no store behind it.
    return {
      title: order.ticket.eventTitle,
      imageUrl: order.ticket.coverUrl,
      storeName: order.ticket.organiserName,
      storeSlug: '',
      typeName: 'Event tickets',
      productSlug: null,
      productId: null,
      contentMode: null,
    };
  }
  if (order.type === 'subscription' && order.subscription) {
    const s = order.subscription;
    return {
      title: `${s.tierName} membership`,
      imageUrl: null,
      storeName: s.storeName,
      storeSlug: s.storeSlug,
      typeName: 'Membership',
      productSlug: null,
      productId: null,
      contentMode: null,
    };
  }
  const storeName = order.tip?.storeName ?? '';
  return {
    title: `Tip for ${storeName}`,
    imageUrl: order.tip?.storeAvatarUrl ?? null,
    storeName,
    storeSlug: order.tip?.storeSlug ?? '',
    typeName: 'Tip',
    productSlug: null,
    productId: null,
    contentMode: null,
  };
}

/**
 * Paid and ready: a product order once its entitlement exists; a bundle or tip (R1) once the
 * server says it is fulfilled (a bundle has one entitlement per item, a tip none).
 */
export function isReady(order: Pick<Order, 'type' | 'status' | 'entitlementId'>): boolean {
  if (order.type === 'product') return !!order.entitlementId;
  // R5: a physical order is never "fulfilled"; the server's paid status is the whole answer.
  // R9: a service neither: it is held in escrow until the buyer approves.
  if (order.type === 'physical' || order.type === 'service') return isPaid(order);
  return order.status === 'fulfilled' || order.status === 'completed';
}

/** Where "Open" goes after a purchase: the item, or the library for a bundle; none for a tip. */
export function openPath(order: Pick<Order, 'type' | 'entitlementId'>): string | null {
  if (['tip', 'subscription', 'campaign', 'service', 'ticket'].includes(order.type)) {
    return null;
  }
  if (order.type === 'bundle') return '/library';
  return order.entitlementId ? `/library/${order.entitlementId}` : null;
}
