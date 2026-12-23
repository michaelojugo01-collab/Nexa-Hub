import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { publicApi } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFlagOverrides, useServerFlags } from '@/lib/flags';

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

  // A module switched on or off changes other answers too (product counts, badges, Home), so
  // saved answers from before the change are asked for again (U-04).
  const overrides = JSON.stringify(useFlagOverrides((s) => s.overrides));
  const server = query.data ? JSON.stringify(query.data.flags) : null;
  const known = useRef({ overrides, server });
  useEffect(() => {
    const before = known.current;
    known.current = { overrides, server };
    const changed =
      before.overrides !== overrides || (before.server !== null && before.server !== server);
    if (!changed) return;
    void queryClient.invalidateQueries({
      predicate: (q) => q.queryKey[0] !== queryKeys.appFlags[0],
    });
  }, [overrides, server]);
  return null;
}
