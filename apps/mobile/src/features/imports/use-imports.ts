import type {
  Import,
  ImportBulkUpdate,
  ImportConsentPurpose,
  ImportConsentRequest,
  ImportInviteSend,
  ImportKind,
  ImportMappingUpdate,
  ImportOutcome,
  ImportPreview,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/** R2 (proposed). One hook per endpoint; the server decides every count and outcome. */

const RUNNING_POLL_MS = 1000;

/** GET /v1/imports/sources?kind= : presets (some unconfirmed) and how to get the file. */
export function useImportSources(kind: ImportKind) {
  const on = useFeatureFlag('imports');
  return useQuery({
    queryKey: queryKeys.importSources(kind),
    queryFn: () => api.listImportSources(kind),
    enabled: on,
    staleTime: 10 * 60_000,
  });
}

/** GET /v1/imports : the seller's import history. */
export function useImports() {
  const on = useFeatureFlag('imports');
  return useInfiniteQuery({
    queryKey: queryKeys.importList,
    queryFn: ({ pageParam }) => api.listImports(pageParam ? { cursor: pageParam } : {}),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
    refetchInterval: (q) =>
      q.state.data?.pages.some((p) => p.data.some((i) => i.status === 'running'))
        ? RUNNING_POLL_MS
        : false,
  });
}

/** GET /v1/imports/{id} : polled while the job runs (progress is the server's). */
export function useImport(id: string) {
  return useQuery({
    queryKey: queryKeys.importOne(id),
    queryFn: () => api.getImport(id),
    enabled: id.length > 0,
    refetchInterval: (q) => (q.state.data?.status === 'running' ? RUNNING_POLL_MS : false),
  });
}

/** GET /v1/imports/{id}/preview : columns, the server's matches, first rows and counts. */
export function useImportPreview(id: string) {
  return useQuery({
    queryKey: queryKeys.importPreview(id),
    queryFn: () => api.getImportPreview(id),
    enabled: id.length > 0,
  });
}

/** GET /v1/imports/{id}/rows?outcome= : the dry run before confirm, the report after. */
export function useImportRows(id: string, outcome: ImportOutcome | null) {
  return useInfiniteQuery({
    queryKey: queryKeys.importRows(id, outcome),
    queryFn: ({ pageParam }) =>
      api.listImportRows(id, {
        ...(outcome ? { outcome } : {}),
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: id.length > 0,
  });
}

/** GET /v1/imports/{id}/todo : drafts still to finish, with what each one misses. */
export function useImportTodo(id: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.importTodo(id),
    queryFn: ({ pageParam }) => api.getImportTodo(id, pageParam ? { cursor: pageParam } : {}),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: id.length > 0,
  });
}

/** GET /v1/imports/consent-text?purpose= : the versioned words (DRAFT until the lawyer). */
export function useImportConsentText(purpose: ImportConsentPurpose, enabled = true) {
  return useQuery({
    queryKey: queryKeys.importConsentText(purpose),
    queryFn: () => api.getImportConsentText(purpose),
    enabled,
  });
}

/** GET /v1/imports/{id}/invite : the email preview and, once sent, the result. */
export function useImportInvite(id: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.importInvite(id),
    queryFn: () => api.getImportInvite(id),
    enabled: enabled && id.length > 0,
  });
}

/** POST /v1/imports/{id}/report-link : a short-lived link to the report CSV, used once. */
export function useImportReportLink(id: string) {
  return useMutation({ mutationFn: () => api.createImportReportLink(id) });
}

/** POST /v1/imports/consents : the seller's recorded consent (single use, short-lived). */
export function useRecordImportConsent() {
  return useMutation({ mutationFn: (body: ImportConsentRequest) => api.recordImportConsent(body) });
}

/** POST /v1/imports/{id}/invite : one email per list, in the seller's name (one key per tap). */
export function useSendImportInvite(id: string) {
  return useMutation({
    mutationFn: (v: { body: ImportInviteSend; key: string }) =>
      api.sendImportInvite(id, v.body, v.key),
    onSuccess: (invite) => {
      queryClient.setQueryData(queryKeys.importInvite(id), invite);
      void queryClient.invalidateQueries({ queryKey: queryKeys.importOne(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.importList });
    },
  });
}

/** DELETE /v1/imports/{id}/contacts : the seller removes the customer list. */
export function useDeleteImportContacts(id: string) {
  return useMutation({
    mutationFn: () => api.deleteImportContacts(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.importOne(id) }),
  });
}

function storeImport(imp: Import) {
  queryClient.setQueryData(queryKeys.importOne(imp.id), imp);
  void queryClient.invalidateQueries({ queryKey: queryKeys.importList });
}

/** PUT /v1/imports/{id}/mapping : the answer is the new preview (version checked). */
export function useSaveImportMapping(id: string) {
  return useMutation({
    mutationFn: (body: ImportMappingUpdate) => api.saveImportMapping(id, body),
    onSuccess: (preview: ImportPreview) => {
      queryClient.setQueryData(queryKeys.importPreview(id), preview);
      void queryClient.invalidateQueries({ queryKey: queryKeys.importRows(id, null) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.importOne(id) });
    },
  });
}

/** POST /v1/imports/{id}/confirm (one key per tap). */
export function useConfirmImport(id: string) {
  return useMutation({
    mutationFn: (v: { expectedVersion: number; key: string }) =>
      api.confirmImport(id, v.expectedVersion, v.key),
    onSuccess: (imp) => {
      // The dry-run rows are gone: the report asks again once the job has run.
      queryClient.removeQueries({ queryKey: queryKeys.importAllRows(id) });
      storeImport(imp);
    },
  });
}

/** POST /v1/imports/{id}/cancel : drafts already made stay. */
export function useCancelImport(id: string) {
  return useMutation({
    mutationFn: () => api.cancelImport(id),
    onSuccess: (imp) => {
      storeImport(imp);
      void queryClient.invalidateQueries({ queryKey: queryKeys.importOne(id) });
    },
  });
}

/** POST /v1/imports/{id}/drafts/bulk : one price or one category for many drafts. */
export function useBulkUpdateImportDrafts(id: string) {
  return useMutation({
    mutationFn: (body: ImportBulkUpdate) => api.bulkUpdateImportDrafts(id, body),
    onSettled: () => refreshDrafts(id),
  });
}

/** POST /v1/imports/{id}/publish : the normal F4 publish for each selected draft. */
export function usePublishImportDrafts(id: string) {
  return useMutation({
    mutationFn: (v: { productIds: string[]; key: string }) =>
      api.publishImportDrafts(id, { productIds: v.productIds }, v.key),
    onSettled: () => refreshDrafts(id),
  });
}

function refreshDrafts(id: string) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.importTodo(id) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.importOne(id) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.myProducts });
}
