import { hrefFor } from '../targets';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/features/checkout/open-orders', () => ({ handleOrderUpdate: jest.fn() }));

describe('service order notifications (R9)', () => {
  it('open the seller’s order, or the inbox of service orders', () => {
    expect(hrefFor({ type: 'service_sale', id: 'ord_1' })).toBe('/seller/services/ord_1');
    expect(hrefFor({ type: 'service_sale', id: null })).toBe('/seller/services');
  });
});
