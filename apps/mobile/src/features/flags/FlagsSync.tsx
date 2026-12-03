import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { publicApi } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';
import { useServerFlags } from '@/lib/flags';

const FIVE_MINUTES = 5 * 60_000;

/**
 * Keeps the server's feature flags (F12, set from the admin panel) in `useServerFlags`.
 * Failures are silent: the app keeps the last values, or its built-in defaults.
 */
export function FlagsSync() {
  const setValues = useServerFlags((s) => s.setValues);
  const query = useQuery({
    queryKey: queryKeys.appFlags,
    queryFn: () => publicApi.getAppFlags(),
    staleTime: FIVE_MINUTES,
    refetchInterval: FIVE_MINUTES,
    retry: 1,
  });
  useEffect(() => {
    if (query.data) setValues(query.data.flags);
  }, [query.data, setValues]);
  return null;
}
