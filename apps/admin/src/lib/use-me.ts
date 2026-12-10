import { useQuery } from '@tanstack/react-query';

import { adminApi } from './api';
import { queryKeys } from './query-keys';
import { useSession } from './session';

/** The signed-in admin (role, sections, permissions). Display only: the server decides. */
export function useMe() {
  const { token } = useSession();
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: () => adminApi.getMe(),
    enabled: !!token,
    staleTime: 60_000,
  });
}
