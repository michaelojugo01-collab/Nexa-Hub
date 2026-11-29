import {
  emptyFilters,
  filterChips,
  nairaInputToKobo,
  parseSearchParams,
  removeChip,
  toApiQuery,
  toRouteParams,
} from '../search-params';

describe('search params', () => {
  it('round-trips the route parameters (kobo in the route)', () => {
    const filters = {
      q: 'aso ebi',
      type: 'A3',
      category: 'fashion',
      minKobo: 200_000,
      maxKobo: 500_000,
      sort: 'price_asc' as const,
    };
    const params = toRouteParams(filters, 'products');
    expect(params).toEqual({
      q: 'aso ebi',
      type: 'A3',
      category: 'fashion',
      min: '200000',
      max: '500000',
      sort: 'price_asc',
    });
    expect(parseSearchParams(params)).toEqual({ filters, kind: 'products' });
    expect(toRouteParams(emptyFilters)).toEqual({});
  });

  it('ignores bad values from a link', () => {
    const { filters, kind } = parseSearchParams({
      min: '12.5',
      max: 'abc',
      sort: 'cheapest',
      kind: 'x',
    });
    expect(filters).toEqual(emptyFilters);
    expect(kind).toBe('products');
  });

  it('turns what the buyer types in naira into kobo', () => {
    expect(nairaInputToKobo('2,000')).toBe(200_000);
    expect(nairaInputToKobo('₦1500.50')).toBe(150_050);
    expect(nairaInputToKobo('')).toBeNull();
    expect(nairaInputToKobo('two')).toBe('invalid');
  });

  it('sends kobo to the API; stores get only what applies to them', () => {
    const f = {
      ...emptyFilters,
      q: 'beat',
      type: 'A4',
      minKobo: 100_000,
      sort: 'price_desc' as const,
    };
    expect(toApiQuery(f)).toEqual({
      q: 'beat',
      type: 'A4',
      category: undefined,
      minPriceKobo: 100_000,
      maxPriceKobo: undefined,
      sort: 'price_desc',
      exact: undefined,
    });
    expect(toApiQuery(f, 'stores')).toEqual({
      q: 'beat',
      exact: undefined,
      category: undefined,
      sort: 'relevance',
    });
  });

  it('shows active filters as chips with server labels, and removes them', () => {
    const f = { ...emptyFilters, q: 'x', type: 'A1', maxKobo: 199_999, sort: 'newest' as const };
    const chips = filterChips(f, {
      type: () => 'Ebooks and guides',
      priceRanges: [{ label: 'Under ₦2,000', minPriceKobo: null, maxPriceKobo: 199_999, count: 3 }],
    });
    expect(chips.map((c) => c.label)).toEqual(['Ebooks and guides', 'Under ₦2,000', 'Newest']);
    expect(filterChips({ ...emptyFilters, minKobo: 500_000 })[0]!.label).toBe('From ₦5,000');
    expect(removeChip(f, 'price')).toEqual({ ...f, maxKobo: null });
    expect(removeChip(f, 'sort').sort).toBe('relevance');
  });
});
