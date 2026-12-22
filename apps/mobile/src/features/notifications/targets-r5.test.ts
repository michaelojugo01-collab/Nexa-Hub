import { hrefFor } from './targets';

describe('R5 notification targets', () => {
  it('a physical sale opens the seller’s order; no id opens the Orders inbox', () => {
    expect(hrefFor({ type: 'physical_sale', id: 'ord_px_paid' })).toBe(
      '/seller/orders/ord_px_paid',
    );
    expect(hrefFor({ type: 'physical_sale' })).toBe('/seller/orders');
  });

  it('a buyer’s physical order update opens the order (the tracker)', () => {
    expect(hrefFor({ type: 'order', id: 'ord_px_paid' })).toBe('/orders/ord_px_paid');
  });
});
