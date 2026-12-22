import { useQuery } from '@tanstack/react-query';

import { adminApi } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';

/** Is a release module on? Off while loading, so nothing about it flashes up. */
export function useFlag(key: string) {
  const flags = useQuery({ queryKey: queryKeys.flags, queryFn: () => adminApi.listFlags() });
  return !!flags.data?.data.find((f) => f.key === key)?.enabled;
}
