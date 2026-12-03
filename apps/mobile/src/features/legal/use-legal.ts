import type { LegalAcceptanceItem, LegalDocumentId } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useAuthStore } from '@/stores/auth-store';

/** Sent with every acceptance so the server can record which app showed the text. */
export function appVersion() {
  return Constants.expoConfig?.version ?? 'unknown';
}

/** A date from the server, shown as "1 Dec 2026". */
export function formatLegalDate(isoOrDate: string) {
  const d = new Date(isoOrDate.length === 10 ? `${isoOrDate}T12:00:00Z` : isoOrDate);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** GET /v1/legal/documents (public; with a token it carries what this user accepted). */
export function useLegalDocuments() {
  return useQuery({
    queryKey: queryKeys.legalDocuments,
    queryFn: () => api.listLegalDocuments(),
  });
}

/** GET /v1/legal/documents/{id}: the text, with its version (memory only, never saved on the phone). */
export function useLegalDocument(id: LegalDocumentId, version: number | null) {
  return useQuery({
    queryKey: queryKeys.legalDocument(id, version),
    queryFn: () => api.getLegalDocument(id, version ?? undefined),
  });
}

/** GET /v1/legal/required: what this user still has to accept (the server decides). */
export function useRequiredLegal(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.legalRequired,
    queryFn: () => api.getRequiredLegal(),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useLegalAcceptances() {
  return useQuery({
    queryKey: queryKeys.legalAcceptances,
    queryFn: () => api.listMyLegalAcceptances(),
  });
}

/** POST /v1/legal/acceptances with the versions the app showed. */
export function useAcceptLegal() {
  return useMutation({
    mutationFn: (acceptances: LegalAcceptanceItem[]) =>
      api.acceptLegalDocuments({ acceptances, appVersion: appVersion() }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.legal }),
  });
}

/** The gate only runs for a signed-in user who finished onboarding. */
export function useLegalGateEnabled() {
  const status = useAuthStore((s) => s.status);
  const onboarding = useAuthStore((s) => s.onboarding);
  return status === 'signedIn' && !onboarding;
}
