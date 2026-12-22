import type { Campus, CampusType, PickupPoint, PickupPointSuggestion } from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

import { useGuestCampus } from './guest-campus';

export const CAMPUS_SERVICES_GROUP = 'campus-services' as const;

/** R7 (proposed endpoints). One hook per endpoint; the server searches, ranks and decides. */

/** GET /v1/campuses, best match first. */
export function useCampuses(q: string, type: CampusType | null) {
  const text = q.trim();
  return useInfiniteQuery({
    queryKey: queryKeys.campusList(text, type),
    queryFn: ({ pageParam, signal }) =>
      api.listCampuses(
        { q: text || undefined, type: type ?? undefined, cursor: pageParam, limit: 20 },
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 60 * 60_000,
  });
}

/** GET /v1/campuses/{id}, for the name of a campus that only came as an id (a search link). */
export function useCampus(id: string | null) {
  const on = useFeatureFlag('studentMarketplace');
  return useQuery({
    queryKey: queryKeys.campusOne(id ?? ''),
    queryFn: () => api.getCampus(id!),
    enabled: on && !!id,
    staleTime: 60 * 60_000,
  });
}

/**
 * The campus this person browses: GET /v1/me/campus when signed in (a pick made as a guest is
 * used until there is one), or the guest's own pick.
 */
export function useMyCampus() {
  const on = useFeatureFlag('studentMarketplace');
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const guest = useGuestCampus((s) => s.campus);
  const query = useQuery({
    queryKey: queryKeys.myCampus,
    queryFn: () => api.getMyCampus(),
    enabled: on && signedIn,
  });
  return {
    campus: (signedIn ? query.data?.campus : null) ?? guest,
    recent: signedIn ? (query.data?.recent ?? []) : [],
    nearby: signedIn ? (query.data?.nearby ?? []) : [],
    /** Signed in and the server hasn't answered (or failed): `query` has the details. */
    waiting: on && signedIn && !query.data && !guest,
    query,
  };
}

/** PUT /v1/me/campus (guests: kept on the phone). Home's student section follows the campus. */
export function useChooseCampus() {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return useMutation({
    mutationFn: async (campus: Campus) =>
      signedIn ? api.setMyCampus({ campusId: campus.id }) : null,
    onSuccess: (mine, campus) => {
      if (!mine) return useGuestCampus.getState().setCampus(campus);
      useGuestCampus.getState().setCampus(null);
      queryClient.setQueryData(queryKeys.myCampus, mine);
      void queryClient.invalidateQueries({ queryKey: queryKeys.discoverHome });
    },
  });
}

/** GET /v1/campuses/{id}/pickup-points: approved ones, plus my own still waiting. */
export function usePickupPoints(campusId: string) {
  return useQuery({
    queryKey: queryKeys.pickupPoints(campusId),
    queryFn: async () => (await api.listPickupPoints(campusId)).data,
  });
}

/** POST /v1/campuses/{id}/pickup-point-suggestions (the admin team approves it). */
export function useSuggestPickupPoint(campusId: string) {
  return useMutation({
    mutationFn: (body: PickupPointSuggestion) => api.suggestPickupPoint(campusId, body),
    onSuccess: (point) => {
      queryClient.setQueryData<PickupPoint[]>(queryKeys.pickupPoints(campusId), (list) =>
        list ? [...list, point] : list,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.pickupPoints(campusId) });
    },
  });
}

/** GET /v1/student-marketplace for one campus. */
export function useStudentMarketplace(campusId: string | null) {
  return useQuery({
    queryKey: queryKeys.studentMarketplace(campusId ?? ''),
    queryFn: () => api.getStudentMarketplace({ campusId: campusId! }),
    enabled: !!campusId,
  });
}
