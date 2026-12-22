import {
  activeFilterCount,
  clearedParams,
  emptyFilters,
  filterChips,
  parseSearchParams,
  removeChip,
  toApiQuery,
  toRouteParams,
} from '../search-params';
import { canSearch } from '../use-search';

describe('campus search filters (R7)', () => {
  const params = {
    campus: 'cmp_unilag',
    scope: 'nearby',
    students: '1',
    cdelivery: 'campus_pickup',
  };
  const { filters } = parseSearchParams(params);

  it('live in the route and go to the server as asked', () => {
    expect(toRouteParams(filters)).toEqual(params);
    expect(toApiQuery(filters)).toMatchObject({
      campus: 'cmp_unilag',
      campusScope: 'nearby',
      verifiedStudents: true,
      campusDelivery: 'campus_pickup',
    });
    expect(activeFilterCount(filters)).toBe(3);
    expect(parseSearchParams({ campus: 'x', scope: 'moon' }).filters.campusScope).toBe(
      'everywhere',
    );
  });

  it('can be removed one by one, and every route key can be cleared', () => {
    expect(filterChips(filters, { campus: 'UNILAG' }).map((c) => c.label)).toEqual([
      'Near UNILAG',
      'Verified students',
      'Campus pickup',
    ]);
    const none = (['campus', 'students', 'campusDelivery'] as const).reduce(removeChip, filters);
    expect(activeFilterCount(none)).toBe(0);
    for (const key of Object.keys(toRouteParams(filters)))
      expect(clearedParams).toHaveProperty(key);
  });

  it('browse products without a query, but not stores', () => {
    const f = { ...emptyFilters, campus: 'cmp_unilag' };
    expect(canSearch(f)).toBe(true);
    expect(canSearch(f, 'stores')).toBe(false);
  });
});
