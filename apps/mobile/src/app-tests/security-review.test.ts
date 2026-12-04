import { isAllowedCheckout } from '@/features/checkout/payment-browser';
import { mapIncomingLink } from '@/lib/incoming-link';

jest.mock('@/lib/config', () => require('@/test/mock-config'));

/** Quick fixes from docs/app-security-review.md. */
describe('hosted checkout allow-list', () => {
  const returnUrl = 'nexahub://checkout/return?order=ord_1';
  it.each([
    ['https://checkout.paystack.com/abc123', true],
    ['https://checkout.flutterwave.com/v3/hosted/pay/xyz', true],
    ['http://checkout.paystack.com/abc123', false],
    ['https://checkout.paystack.com.evil.example/abc', false],
    ['https://evil.example/?u=https://checkout.paystack.com', false],
    ['https://user@checkout.paystack.com/abc', false],
    ['javascript:alert(1)', false],
  ])('%s → %s', (checkoutUrl, allowed) => {
    expect(isAllowedCheckout({ checkoutUrl, returnUrl })).toBe(allowed);
  });

  it('refuses a return link that is not ours', () => {
    expect(
      isAllowedCheckout({
        checkoutUrl: 'https://checkout.paystack.com/abc',
        returnUrl: 'https://evil.example/return',
      }),
    ).toBe(false);
  });
});

describe('developer screens from links', () => {
  const g = globalThis as { __DEV__?: boolean };
  const dev = g.__DEV__;
  afterEach(() => {
    g.__DEV__ = dev;
  });

  it('open Home in a release build', () => {
    g.__DEV__ = false;
    expect(mapIncomingLink('nexahub://dev/notifications')).toBe('/');
    expect(mapIncomingLink('https://nexahub.app/dev/settings')).toBe('/');
  });

  it('still open in development', () => {
    g.__DEV__ = true;
    expect(mapIncomingLink('nexahub://dev/settings')).toBe('/dev/settings');
  });
});
