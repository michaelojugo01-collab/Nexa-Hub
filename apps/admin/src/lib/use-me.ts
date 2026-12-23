import type { RuleLine } from '@nexa/api-contract';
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

/** One rule in the server's words, with its number (M-03). Empty until the server has answered. */
export function useRule(id: RuleLine['id']) {
  return useMe().data?.rules.find((r) => r.id === id)?.text ?? '';
}
