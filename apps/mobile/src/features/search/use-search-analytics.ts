import type { SearchKind } from '@nexa/api-contract';
import { useEffect, useRef } from 'react';

import { track } from '@/lib/analytics';

import { searchKey, type SearchFilters } from './search-params';

/**
 * search_performed once per search (query + filters + tab) when its first page arrives, and
 * search_no_results when the server found nothing, so we learn what people want.
 */
export function useSearchAnalytics(
  filters: SearchFilters,
  kind: SearchKind,
  total: number | null,
  settled: boolean,
) {
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!settled || total === null) return;
    const key = searchKey(filters, kind);
    if (seen.current.has(key)) return;
    seen.current.add(key);
    const props = {
      type: filters.type,
      category: filters.category,
      minPriceKobo: filters.minKobo,
      maxPriceKobo: filters.maxKobo,
      sort: filters.sort,
    };
    track('search_performed', { query: filters.q, kind, resultCount: total, filters: props });
    if (total === 0) track('search_no_results', { query: filters.q, kind, filters: props });
  }, [filters, kind, total, settled]);
}
