import {
  isApiError,
  type EventReviewCreate,
  type EventTicket,
  type TicketCheckout,
  type TicketQuote,
  type TicketReservationCreate,
  type TicketSelection,
  type TicketTransferAccept,
  type TicketTransferCreate,
} from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

import { dropTicket, keepTicket, savedTicket, savedTickets } from './saved-tickets';

/**
 * R15 events and tickets for guests (all proposed). One hook per endpoint. Prices, discounts,
 * places, deadlines and who may do what are the server's; the app sends choices and shows answers.
 */
export const useSignedIn = () => useAuthStore((s) => s.status === 'signedIn');
const useOn = () => useFeatureFlag('events');

export type EventFilters = Omit<
  NonNullable<Parameters<typeof api.listEvents>[0]>,
  'cursor' | 'limit'
>;

/** GET /v1/ticketing/options: categories, states, dates, limits and who this person may host as. */
export function useEventOptions() {
  const on = useOn();
  return useQuery({
    queryKey: queryKeys.eventOptions,
    queryFn: () => api.getEventOptions(),
    enabled: on,
  });
}

/** GET /v1/ticketing/home: the sections, for one state. */
export function useEventSections(state: string | undefined, enabled = true) {
  const on = useOn();
  return useQuery({
    queryKey: queryKeys.eventSections(state ?? null),
    queryFn: () => api.getEventSections(state),
    enabled: on && enabled,
    placeholderData: keepPreviousData,
  });
}

/** GET /v1/ticketing/events */
export function useEventList(filters: EventFilters, enabled = true) {
  const on = useOn();
  return useInfiniteQuery({
    queryKey: queryKeys.events(JSON.stringify(filters)),
    queryFn: ({ pageParam }) => api.listEvents({ ...filters, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on && enabled,
  });
}

/** GET /v1/ticketing/events/{id} (the id or the web address's name) */
export function useEvent(id: string) {
  const on = useOn();
  return useQuery({
    queryKey: queryKeys.event(id),
    queryFn: () => api.getEvent(id),
    enabled: on && !!id,
  });
}

/** POST /v1/ticketing/events/{id}/quote: what this choice costs now. Nothing is held. */
export function useTicketQuote(id: string, body: TicketSelection) {
  return useQuery({
    queryKey: queryKeys.ticketQuote(id, JSON.stringify(body)),
    queryFn: () => api.quoteTickets(id, body),
    enabled: body.items.length > 0,
    placeholderData: (last: TicketQuote | undefined) => (body.items.length ? last : undefined),
    staleTime: 0,
  });
}

/** Places moved: the event and lists ask again. */
const placesChanged = () => {
  void queryClient.invalidateQueries({ queryKey: queryKeys.eventsAll });
};

/** POST /v1/ticketing/events/{id}/reservations: holds the places for a short time. */
export function useReserveTickets(id: string) {
  return useMutation({
    mutationFn: ({ body, key }: { body: TicketReservationCreate; key: string }) =>
      api.reserveTickets(id, body, key),
    onSuccess: (r) => queryClient.setQueryData(queryKeys.ticketReservation(r.id), r),
    onSettled: placesChanged,
  });
}

/** GET /v1/ticketing/reservations/{id} */
export function useTicketReservation(id: string) {
  const on = useOn();
  return useQuery({
    queryKey: queryKeys.ticketReservation(id),
    queryFn: () => api.getTicketReservation(id),
    enabled: on && !!id,
    staleTime: 0,
  });
}

/** DELETE /v1/ticketing/reservations/{id}: the buyer leaves, so others can have the places. */
export function useReleaseReservation(id: string) {
  return useMutation({
    mutationFn: () => api.releaseTicketReservation(id),
    onSuccess: (r) => queryClient.setQueryData(queryKeys.ticketReservation(id), r),
    onSettled: placesChanged,
  });
}

/** POST /v1/ticketing/reservations/{id}/checkout: free tickets come back at once; else an order. */
export function useTicketCheckout(id: string) {
  return useMutation({
    mutationFn: ({ body, key }: { body: TicketCheckout; key: string }) =>
      api.checkoutTickets(id, body, key),
    onSuccess: (done) => {
      if (done.order) queryClient.setQueryData(queryKeys.order(done.order.id), done.order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.myTicketsAll });
      void queryClient.invalidateQueries({ queryKey: queryKeys.legal });
    },
    // Time ran out, new terms…: show what the server says now.
    onError: () =>
      void queryClient.invalidateQueries({ queryKey: queryKeys.ticketReservation(id) }),
  });
}

/** GET /v1/me/tickets */
export function useMyTickets(group: 'upcoming' | 'past', enabled = true) {
  const on = useOn();
  const signedIn = useSignedIn();
  return useInfiniteQuery({
    queryKey: queryKeys.myTickets(group),
    queryFn: ({ pageParam }) => api.listMyTickets({ group, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on && signedIn && enabled,
  });
}

const JOIN_CHECK_MS = 60_000;

/** One ticket, and a copy kept on the phone for the door. */
async function fetchTicket(id: string): Promise<EventTicket> {
  try {
    const ticket = await api.getMyTicket(id);
    await keepTicket(ticket);
    return ticket;
  } catch (error) {
    // The server says it isn't this person's (any more): the copy goes too.
    if (isApiError(error) && error.status === 404) await dropTicket(id);
    throw error;
  }
}

/** GET /v1/me/tickets/{id}. Without network: the copy saved on this phone. */
export function useTicket(id: string) {
  const on = useOn();
  const online = useQuery({
    queryKey: queryKeys.myTicket(id),
    queryFn: () => fetchTicket(id),
    enabled: on && !!id,
    staleTime: 0,
    // An online event's Join button appears by itself when the server opens the room.
    refetchInterval: (q) => (q.state.data?.join && !q.state.data.join.open ? JOIN_CHECK_MS : false),
  });
  const unreachable = online.isError && isOfflineError(online.error);
  const saved = useQuery({
    queryKey: queryKeys.savedTicket(id),
    queryFn: () => savedTicket(id),
    enabled: on && !!id && unreachable && !online.data,
    staleTime: 0,
  });
  return { online, saved };
}

/** Every ticket on this phone (used only when the server can't be reached). */
export function useSavedTickets(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.savedTickets,
    queryFn: savedTickets,
    enabled,
    staleTime: 0,
  });
}

/** Saves each of these tickets on the phone, quietly: a failure only means "not saved yet". */
export async function saveForOffline(ids: string[]) {
  for (const id of ids) {
    await queryClient
      .fetchQuery({ queryKey: queryKeys.myTicket(id), queryFn: () => fetchTicket(id) })
      .catch(() => undefined);
  }
}

const transfersChanged = () => {
  void queryClient.invalidateQueries({ queryKey: queryKeys.myTicketsAll });
  void queryClient.invalidateQueries({ queryKey: queryKeys.ticketTransfersAll });
};

/** POST /v1/me/tickets/{id}/transfer */
export function useSendTicket(id: string) {
  return useMutation({
    mutationFn: (body: TicketTransferCreate) => api.transferTicket(id, body),
    onSuccess: (t) => queryClient.setQueryData(queryKeys.ticketTransfer(t.id), t),
    onSettled: transfersChanged,
  });
}

/** GET /v1/ticketing/transfers: waiting, both ways. */
export function useTicketTransfers(enabled = true) {
  const on = useFeatureFlag('eventTransfers');
  const events = useOn();
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.ticketTransfers,
    queryFn: () => api.listTicketTransfers(),
    enabled: on && events && signedIn && enabled,
  });
}

/** GET /v1/ticketing/transfers/{id} */
export function useTicketTransfer(id: string) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.ticketTransfer(id),
    queryFn: () => api.getTicketTransfer(id),
    enabled: signedIn && !!id,
    staleTime: 0,
  });
}

/** POST /v1/ticketing/transfers/{id}/accept: answers with the new ticket. */
export function useAcceptTransfer(id: string) {
  return useMutation({
    mutationFn: (body: TicketTransferAccept) => api.acceptTicketTransfer(id, body),
    onSuccess: (ticket) => {
      queryClient.setQueryData(queryKeys.myTicket(ticket.id), ticket);
      void keepTicket(ticket);
      void queryClient.invalidateQueries({ queryKey: queryKeys.legal });
    },
    onSettled: transfersChanged,
  });
}

/** POST /v1/ticketing/transfers/{id}/cancel: take it back, or say no. */
export function useCancelTransfer(id: string) {
  return useMutation({
    mutationFn: () => api.cancelTicketTransfer(id),
    onSuccess: (t) => queryClient.setQueryData(queryKeys.ticketTransfer(id), t),
    onSettled: transfersChanged,
  });
}

/** POST /v1/me/tickets/{id}/refund: the whole order, in full. The server says if it may. */
export function useRefundTicket(id: string) {
  return useMutation({
    mutationFn: () => api.refundTicketOrder(id),
    onSuccess: (ticket) => {
      queryClient.setQueryData(queryKeys.myTicket(id), ticket);
      void keepTicket(ticket);
      if (ticket.orderId)
        void queryClient.invalidateQueries({ queryKey: queryKeys.order(ticket.orderId) });
      placesChanged();
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.myTicketsAll }),
  });
}

/** PUT /v1/me/tickets/{id}/review: one per person and event; sending again changes it. */
export function useReviewEvent(id: string, eventId: string) {
  return useMutation({
    mutationFn: (body: EventReviewCreate) => api.reviewEvent(id, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myTicket(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
    },
  });
}

/** GET /v1/ticketing/events/{id}/updates: the organiser's messages, for guests. Read only. */
export function useEventUpdates(id: string) {
  const on = useOn();
  const signedIn = useSignedIn();
  return useInfiniteQuery({
    queryKey: queryKeys.eventUpdates(id),
    queryFn: ({ pageParam }) => api.listEventUpdates(id, { cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on && signedIn && !!id,
  });
}

/** GET /v1/ticketing/events/{id}/reviews: what guests said about this organiser's events. */
export function useEventReviews(id: string) {
  const on = useOn();
  return useInfiniteQuery({
    queryKey: queryKeys.eventReviews(id),
    queryFn: ({ pageParam }) => api.listEventReviews(id, { cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on && !!id,
  });
}
