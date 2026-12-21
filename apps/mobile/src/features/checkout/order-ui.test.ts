import { isReady } from './order-ui';

describe('isReady', () => {
  it('a product waits for its entitlement', () => {
    expect(isReady({ type: 'product', status: 'paid', entitlementId: null })).toBe(false);
    expect(isReady({ type: 'product', status: 'fulfilled', entitlementId: 'ent_1' })).toBe(true);
  });

  it('a physical order (R5) is ready once the server says it is paid; it is never fulfilled', () => {
    expect(isReady({ type: 'physical', status: 'pending', entitlementId: null })).toBe(false);
    expect(isReady({ type: 'physical', status: 'paid', entitlementId: null })).toBe(true);
    expect(isReady({ type: 'physical', status: 'accepted', entitlementId: null })).toBe(true);
    expect(isReady({ type: 'physical', status: 'refunded', entitlementId: null })).toBe(false);
  });
});
