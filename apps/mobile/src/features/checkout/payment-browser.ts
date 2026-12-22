import type { PaymentStart } from '@nexa/api-contract';
import { site } from '@nexa/config/site';
import { MOCK_CHECKOUT_ORIGIN } from '@nexa/mocks';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { config } from '@/lib/config';
import { logger } from '@/lib/logger';

/**
 * Opens the provider's hosted checkout and waits until the buyer is back.
 *
 * Real API: an in-app browser auth session (expo-web-browser) that ends when the provider
 * redirects to `returnUrl` (nexahub://checkout/return?…) or when the buyer closes it.
 * Mock mode: the MOCK CHECKOUT screen (in-app browsers only open web addresses, so a local
 * mock page can't load there). Either way the result says nothing about the payment: the caller
 * always asks the server next (GET /v1/orders/{id}).
 */
export type BrowserResult = { type: 'redirect'; url: string } | { type: 'closed' };

let pendingMock: ((result: BrowserResult) => void) | null = null;

export function isMockCheckout(url: string) {
  return config.useMocks && url.startsWith(MOCK_CHECKOUT_ORIGIN);
}

/**
 * Only the payment provider's own pages (https, an allowed host) and our own return link.
 * A checkout URL from anywhere else is never opened: the buyer goes straight to the status
 * screen, which asks the server.
 */
export function isAllowedCheckout(start: Pick<PaymentStart, 'checkoutUrl' | 'returnUrl'>) {
  const m = /^https:\/\/([^/?#:]+)(?:[/?#]|$)/i.exec(start.checkoutUrl);
  const host = m?.[1]?.toLowerCase();
  const hostOk = !!host && (site.paymentCheckoutHosts as readonly string[]).includes(host);
  const returnOk = start.returnUrl.startsWith(`${site.scheme}://checkout/return`);
  return hostOk && returnOk;
}

/** Payments, and R3's hosted card page (only the two addresses are needed). */
export async function openHostedCheckout(
  start: Pick<PaymentStart, 'checkoutUrl' | 'returnUrl'>,
): Promise<BrowserResult> {
  if (isMockCheckout(start.checkoutUrl)) {
    pendingMock?.({ type: 'closed' });
    return new Promise<BrowserResult>((resolve) => {
      pendingMock = resolve;
      router.push({
        pathname: '/checkout/mock-provider',
        params: { url: start.checkoutUrl, returnUrl: start.returnUrl },
      });
    });
  }
  if (!isAllowedCheckout(start)) {
    logger.warn('Refused a checkout URL outside the allow-list');
    return { type: 'closed' };
  }
  try {
    const result = await WebBrowser.openAuthSessionAsync(start.checkoutUrl, start.returnUrl, {
      showInRecents: false,
      preferEphemeralSession: true,
    });
    return result.type === 'success' ? { type: 'redirect', url: result.url } : { type: 'closed' };
  } catch (error) {
    logger.warn('Checkout browser failed to open', error);
    return { type: 'closed' };
  }
}

/** The mock checkout screen reports how the "browser" ended. */
export function finishMockCheckout(result: BrowserResult) {
  const resolve = pendingMock;
  pendingMock = null;
  resolve?.(result);
}
