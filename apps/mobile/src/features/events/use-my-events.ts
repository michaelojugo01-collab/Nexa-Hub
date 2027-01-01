import type {
  CampusGroupCreate,
  EventCreate,
  EventDetailsChange,
  EventImageCreate,
  EventInput,
  EventPostpone,
  EventStaffCreate,
  EventSubmit,
  Money,
  MyEvent,
  PromoCodeInput,
} from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { appVersion } from '@/features/legal/use-legal';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

import { addEventImage, type PickedImage } from './image-upload';
import { shareTextFile } from './share-file';

export type GuestStatus = 'all' | 'in' | 'out';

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

/** Guests were told or refunded: their side of the event is out of date too. */
const eventMoved = (event: MyEvent) => {
  put(event);
  void queryClient.invalidateQueries({ queryKey: queryKeys.myEvent(event.id) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.eventsAll });
};

/** POST /v1/me/events/{id}/details: what may change once people have tickets. */
export function useChangeDetails(e: MyEvent) {
  return useMutation({
    mutationFn: (body: Omit<EventDetailsChange, 'expectedVersion'>) =>
      api.changeEventDetails(e.id, { ...body, expectedVersion: versionOf(e) }),
    onSuccess: eventMoved,
    onError: () => refresh(e.id),
  });
}

/** POST /v1/me/events/{id}/postpone: a new date, or none yet. */
export function usePostponeEvent(e: MyEvent) {
  return useMutation({
    mutationFn: (body: Omit<EventPostpone, 'expectedVersion'>) =>
      api.postponeEvent(e.id, { ...body, expectedVersion: versionOf(e) }),
    onSuccess: eventMoved,
    onError: () => refresh(e.id),
  });
}

/** POST /v1/me/events/{id}/cancel: the server refunds everyone in full. */
export function useCancelEvent(e: MyEvent) {
  return useMutation({
    mutationFn: (message: string) =>
      api.cancelEvent(e.id, { message, expectedVersion: versionOf(e) }),
    onSuccess: eventMoved,
    onError: () => refresh(e.id),
  });
}

/** GET /v1/me/events/{id}/money: sales, the early payout and the statement. */
export function useEventMoney(id: string, enabled = true) {
  const on = useFeatureFlag('events');
  return useQuery({
    queryKey: queryKeys.eventMoney(id),
    queryFn: () => api.getEventMoney(id),
    enabled: on && enabled && !!id,
    staleTime: 0,
  });
}

/** POST /v1/me/events/{id}/early-payout, for the amount this screen showed. */
export function useRequestEarlyPayout(id: string) {
  return useMutation({
    mutationFn: (expectedAmount: Money) => api.requestEarlyPayout(id, { expectedAmount }),
    onSuccess: (m) => {
      queryClient.setQueryData(queryKeys.eventMoney(id), m);
      void queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.eventMoney(id) }),
  });
}

/** GET /v1/me/events/{id}/attendees: searched and filtered by the server. */
export function useEventGuests(id: string, status: GuestStatus, q: string) {
  const on = useFeatureFlag('events');
  return useInfiniteQuery({
    queryKey: queryKeys.eventGuests(id, status, q),
    queryFn: ({ pageParam }) =>
      api.listEventAttendees(id, { status, q: q || undefined, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on && !!id,
    placeholderData: keepPreviousData,
  });
}

/** GET /v1/me/events/{id}/attendees/export, straight into the phone's share sheet. */
export function useExportGuests(id: string) {
  return useMutation({
    mutationFn: async () => {
      const file = await api.exportEventAttendees(id);
      return shareTextFile({
        name: file.fileName,
        text: file.csv,
        mimeType: 'text/csv',
        uti: 'public.comma-separated-values-text',
        personal: true,
      });
    },
  });
}

/** GET /v1/me/events/{id}/updates */
export function useEventMessages(id: string) {
  const on = useFeatureFlag('events');
  return useInfiniteQuery({
    queryKey: queryKeys.eventMessages(id),
    queryFn: ({ pageParam }) => api.listMyEventUpdates(id, { cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on && !!id,
  });
}

/** POST /v1/me/events/{id}/updates */
export function useSendMessage(id: string) {
  return useMutation({
    mutationFn: (message: string) => api.sendEventUpdate(id, { message }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.eventMessages(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.eventUpdates(id) });
    },
  });
}

/** GET /v1/me/events/{id}/staff */
export function useEventStaff(id: string) {
  const on = useFeatureFlag('events');
  return useQuery({
    queryKey: queryKeys.eventStaff(id),
    queryFn: () => api.listEventStaff(id),
    enabled: on && !!id,
  });
}

const staffChanged = (id: string) =>
  queryClient.invalidateQueries({ queryKey: queryKeys.eventStaff(id) });

/** POST /v1/me/events/{id}/staff */
export function useAddStaff(id: string) {
  return useMutation({
    mutationFn: (body: EventStaffCreate) => api.addEventStaff(id, body),
    onSettled: () => staffChanged(id),
  });
}

/** DELETE /v1/me/events/{id}/staff/{staffId} */
export function useRemoveStaff(id: string) {
  return useMutation({
    mutationFn: (staffId: string) => api.removeEventStaff(id, staffId),
    onSettled: () => staffChanged(id),
  });
}
