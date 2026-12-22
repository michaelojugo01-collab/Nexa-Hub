import type {
  StudentEmailStart,
  StudentIdSubmit,
  StudentIdUploadStart,
  StudentVerification,
} from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { sendDocument } from '@/features/verification/upload-verification-document';
import type { PickedDocument } from '@/features/verification/pick-document';
import { api, mockCampus } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

/** GET /v1/me/student-verification: status, dates and what can be done, all the server's. */
export function useStudentVerification() {
  const on = useFeatureFlag('studentMarketplace');
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: queryKeys.studentVerification,
    queryFn: () => api.getStudentVerification(),
    enabled: on && signedIn,
  });
}

/** The badge, the campus browsed and the checklist all follow the server's answer. */
function applyStudentVerification(v: StudentVerification) {
  queryClient.setQueryData(queryKeys.studentVerification, v);
  refreshWhatFollows();
}

/** A notification says a person decided: ask the server for the status and what follows it. */
export function refreshStudentVerification() {
  void queryClient.invalidateQueries({ queryKey: queryKeys.studentVerification });
  refreshWhatFollows();
}

function refreshWhatFollows() {
  for (const queryKey of [
    queryKeys.myCampus,
    queryKeys.onboarding,
    queryKeys.stores,
    queryKeys.myStore,
    queryKeys.discoverHome,
    queryKeys.earnings,
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/** POST …/email. The school email is only sent here: never logged, tracked or kept (gcTime 0). */
export function useStartStudentEmail() {
  return useMutation({
    gcTime: 0,
    mutationFn: (body: StudentEmailStart) => api.startStudentEmailVerification(body),
  });
}

/** POST …/email/verify */
export function useVerifyStudentEmail() {
  return useMutation({
    gcTime: 0,
    mutationFn: (code: string) => api.verifyStudentEmail({ code }),
    onSuccess: applyStudentVerification,
  });
}

/** POST …/id */
export function useSubmitStudentId() {
  return useMutation({
    mutationFn: (body: StudentIdSubmit) => api.submitStudentId(body),
    onSuccess: applyStudentVerification,
  });
}

/** POST …/uploads, then the file straight to private storage. Returns the upload id. */
export function uploadStudentDocument(
  kind: StudentIdUploadStart['kind'],
  doc: PickedDocument,
  onProgress: (fraction: number) => void,
) {
  return sendDocument(
    doc,
    async () => {
      const { id, uploadUrl } = await api.requestStudentIdUpload({
        kind,
        contentType: doc.contentType,
        sizeBytes: Math.max(1, doc.sizeBytes),
      });
      return { id, uploadUrl, method: 'PUT', headers: { 'Content-Type': doc.contentType } };
    },
    onProgress,
    mockCampus ? () => true : undefined,
  );
}
