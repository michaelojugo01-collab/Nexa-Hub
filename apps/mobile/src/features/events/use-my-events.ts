import type {
  CampusGroupCreate,
  EventCreate,
  EventImageCreate,
  EventInput,
  EventSubmit,
  MyEvent,
  PromoCodeInput,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { appVersion } from '@/features/legal/use-legal';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

import { addEventImage, type PickedImage } from './image-upload';

/** R15 events, the organiser's side (all proposed). One hook per endpoint; figures are served. */
const put = (event: MyEvent) => {
  queryClient.setQueryData(queryKeys.myEvent(event.id), event);
  void queryClient.invalidateQueries({ queryKey: queryKeys.myEvents });
};
/** Someone else changed it, or it moved on: show what the server has now. */
const refresh = (id: string) =>
  void queryClient.invalidateQueries({ queryKey: queryKeys.myEvent(id) });

/** The version the last answer gave, even if a render is one behind it. */
export const versionOf = (e: MyEvent) =>
  queryClient.getQueryData<MyEvent>(queryKeys.myEvent(e.id))?.version ?? e.version;

/** GET /v1/me/events */
export function useMyEvents() {
  const on = useFeatureFlag('events');
  return useInfiniteQuery({
    queryKey: queryKeys.myEvents,
    queryFn: ({ pageParam }) => api.listMyEvents({ cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
  });
}

/** GET /v1/me/events/{id} */
export function useMyEvent(id: string) {
  const on = useFeatureFlag('events');
  return useQuery({
    queryKey: queryKeys.myEvent(id),
    queryFn: () => api.getMyEvent(id),
    enabled: on && !!id,
  });
}

/** POST /v1/me/events, with the document versions this phone showed. */
export function useCreateEvent() {
  return useMutation({
    mutationFn: (body: Omit<EventCreate, 'appVersion'>) =>
      api.createEvent({ ...body, appVersion: appVersion() }),
    onSuccess: (event) => {
      put(event);
      void queryClient.invalidateQueries({ queryKey: queryKeys.eventOptions });
      void queryClient.invalidateQueries({ queryKey: queryKeys.legal });
    },
  });
}

/** PATCH /v1/me/events/{id} */
export function useUpdateEvent(id: string) {
  return useMutation({
    mutationFn: (body: { expectedVersion: number; input: EventInput }) => api.updateEvent(id, body),
    onSuccess: put,
    onError: () => refresh(id),
  });
}

/** DELETE /v1/me/events/{id} (drafts) */
export function useDeleteEvent(id: string) {
  return useMutation({
    mutationFn: () => api.deleteEvent(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.myEvents }),
  });
}

/** POST /v1/me/events/{id}/images and the upload. */
export function useAddEventImage(id: string) {
  return useMutation({
    mutationFn: ({ kind, image }: { kind: EventImageCreate['kind']; image: PickedImage }) =>
      addEventImage(id, kind, image),
    onSuccess: put,
    onError: () => refresh(id),
  });
}

/** DELETE /v1/me/events/{id}/images/{imageId} */
export function useRemoveEventImage(id: string) {
  return useMutation({
    mutationFn: (imageId: string) => api.removeEventImage(id, imageId),
    onSuccess: put,
  });
}

/** POST /v1/me/events/{id}/submit */
export function useSubmitEvent(id: string) {
  return useMutation({
    mutationFn: (body: Omit<EventSubmit, 'appVersion'>) =>
      api.submitEvent(id, { ...body, appVersion: appVersion() }),
    onSuccess: (event) => {
      put(event);
      void queryClient.invalidateQueries({ queryKey: queryKeys.eventsAll });
    },
    onError: () => refresh(id),
  });
}

/** POST /v1/me/events/{id}/pause and /resume */
export function useEventSales(e: MyEvent) {
  return useMutation({
    mutationFn: (action: 'pause' | 'resume') => api.setEventSales(e.id, action, versionOf(e)),
    onSuccess: (event) => {
      put(event);
      void queryClient.invalidateQueries({ queryKey: queryKeys.eventsAll });
    },
    onError: () => refresh(e.id),
  });
}

/** GET /v1/me/events/{id}/promo-codes */
export function usePromoCodes(id: string) {
  const on = useFeatureFlag('events');
  return useQuery({
    queryKey: queryKeys.eventPromoCodes(id),
    queryFn: () => api.listEventPromoCodes(id),
    enabled: on && !!id,
  });
}

/** POST or PATCH /v1/me/events/{id}/promo-codes */
export function useSavePromoCode(id: string) {
  return useMutation({
    mutationFn: ({
      codeId,
      active,
      input,
    }: {
      codeId: string | null;
      active: boolean;
      input: PromoCodeInput;
    }) =>
      codeId
        ? api.updateEventPromoCode(id, codeId, { active, input })
        : api.createEventPromoCode(id, input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.eventPromoCodes(id) }),
  });
}

/** GET /v1/me/campus-groups (also behind `studentMarketplace`) */
export function useCampusGroups() {
  const on = useFeatureFlag('events');
  const students = useFeatureFlag('studentMarketplace');
  return useQuery({
    queryKey: queryKeys.campusGroups,
    queryFn: () => api.listMyCampusGroups(),
    enabled: on && students,
  });
}

/** POST /v1/me/campus-groups */
export function useCreateCampusGroup() {
  return useMutation({
    mutationFn: (body: CampusGroupCreate) => api.createCampusGroup(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.campusGroups });
      void queryClient.invalidateQueries({ queryKey: queryKeys.eventOptions });
    },
  });
}
