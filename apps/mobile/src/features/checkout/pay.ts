import type { Order, PaymentMethod, PaymentStart } from '@nexa/api-contract';
import { router } from 'expo-router';

import { api } from '@/lib/api/client';
import { track } from '@/lib/analytics';
import { secureStorage } from '@/lib/auth/secure-storage';

import { newIdempotencyKey } from './keys';
import { addOpenOrder } from './open-orders';
import { openHostedCheckout } from './payment-browser';

/**
 * Starts a payment attempt for an order and opens the hosted checkout. Whatever the browser
 * says on the way back (a "success" redirect, a cancel, the buyer closing it), the next stop is
 * always the order's status screen, which asks the server.
 *
 * `payKey` is one per Pay tap: a double tap or a network retry of the same tap reuses it, so
 * the server returns the same attempt instead of starting a second one.
 */
/** Starts a payment attempt (POST /pay) and remembers the order on the phone. */
export async function startPayment(
  orderId: string,
  method: PaymentMethod,
  payKey: string = newIdempotencyKey('pay'),
): Promise<PaymentStart> {
  const start = await api.payOrder(orderId, method, payKey);
  await addOpenOrder(orderId);
  void secureStorage.setLastPaymentMethod(method);
  track('checkout_opened', { orderId, method });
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
  order: Pick<Order, 'id'>,
  method: PaymentMethod,
  payKey: string = newIdempotencyKey('pay'),
  options: { replace?: boolean } = {},
) {
  const start = await startPayment(order.id, method, payKey);
  return openCheckoutThenStatus(order.id, start, options);
}
