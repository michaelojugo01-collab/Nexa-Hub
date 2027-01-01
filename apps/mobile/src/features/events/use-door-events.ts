import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

import { useSignedIn } from './use-events';

/** GET /v1/ticketing/door: events where I check tickets, as the organiser or as a helper. */
export function useDoorEvents(enabled = true) {
  const on = useFeatureFlag('events');
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.doorEvents,
    queryFn: () => api.listDoorEvents(),
    enabled: on && signedIn && enabled,
  });
}

const STATUS_EVERY_MS = 15_000;
/** GET /v1/ticketing/door/{id}: live counts from every phone at this door. */
export function useDoorStatus(id: string) {
  const on = useFeatureFlag('events');
  return useQuery({
    queryKey: queryKeys.doorStatus(id),
    queryFn: () => api.getDoorStatus(id),
    enabled: on && !!id,
    refetchInterval: STATUS_EVERY_MS,
    staleTime: 0,
  });
}
