import type { Order, PaymentMethod, PaymentStart, PaymentStatus } from '@nexa/api-contract';
import { router } from 'expo-router';

import { api } from '@/lib/api/client';
import { track } from '@/lib/analytics';
import { secureStorage } from '@/lib/auth/secure-storage';
import { onSignOut } from '@/lib/auth/sign-out';

import { newIdempotencyKey } from './keys';
import { addOpenOrder } from './open-orders';
import { openHostedCheckout } from './payment-browser';

/** The provider has not finished with these; the other statuses are final. */
const OPEN_PAYMENT: PaymentStatus[] = ['initiated', 'pending'];

type PayableOrder = Pick<Order, 'id'> & { payment?: Order['payment'] };

/**
 * One idempotency key per payment attempt (audit M-01): the same order, way to pay and last
 * finished attempt. A double tap or a retry after a lost reply reuses it, so the server returns
 * the same attempt instead of starting a second one. Once the server has answered, or the
 * attempt it made has failed, the next Pay is a new attempt.
 */
const keys = new Map<string, string>();
onSignOut(() => keys.clear());

function payKeyFor(order: PayableOrder, method: PaymentMethod) {
  const last = order.payment;
  const finished = last && !OPEN_PAYMENT.includes(last.status) ? last.id : '';
  const slot = `${order.id}:${method}:${finished}`;
  let key = keys.get(slot);
  if (!key) {
    key = newIdempotencyKey('pay');
    keys.set(slot, key);
  }
  return { slot, key };
}

/**
 * Starts a payment attempt (POST /pay) and remembers the order on the phone. Whatever the
 * browser says on the way back (a "success" redirect, a cancel, the buyer closing it), the next
 * stop is always the order's status screen, which asks the server.
 */
export async function startPayment(
  order: PayableOrder,
  method: PaymentMethod,
): Promise<PaymentStart> {
  const { slot, key } = payKeyFor(order, method);
  const start = await api.payOrder(order.id, method, key);
  keys.delete(slot);
  await addOpenOrder(order.id);
  void secureStorage.setLastPaymentMethod(method);
  track('checkout_opened', { orderId: order.id, method });
  return start;
}

/** Opens the hosted checkout, then always goes to the order's status screen. */
export async function openCheckoutThenStatus(
  orderId: string,
  start: PaymentStart,
  { replace = false }: { replace?: boolean } = {},
) {
  const result = await openHostedCheckout(start);
  const via = result.type === 'redirect' ? 'redirect' : 'closed';
  const target = { pathname: '/orders/[id]/status' as const, params: { id: orderId, via } };
  if (replace) router.replace(target);
  else router.push(target);
  return result;
}

/** Pay again from the status screen: a new attempt on the same order. */
export async function payAndOpenCheckout(
  order: PayableOrder,
  method: PaymentMethod,
  options: { replace?: boolean } = {},
) {
  const start = await startPayment(order, method);
  return openCheckoutThenStatus(order.id, start, options);
}
