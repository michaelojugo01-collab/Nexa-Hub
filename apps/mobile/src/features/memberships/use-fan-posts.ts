import type { PostPage, ReportReason } from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

/**
 * R3 Part B, fan side. Who can see a post, when it unlocks and what it says are the server's:
 * every read is asked again on open (staleTime 0) and forgotten once nothing shows it
 * (gcTime 0), so members-only text is never shown from a cache after access ends.
 */
const FRESH = { staleTime: 0, gcTime: 0, refetchOnMount: 'always', retry: false } as const;

function useViewerKey() {
  return useAuthStore((s) => (s.status === 'signedIn' ? (s.user?.id ?? 'me') : 'guest'));
}

/** GET /v1/stores/{slug}/posts: newest first, as this viewer sees them (locked ones carry no body). */
export function useStorePosts(slug: string) {
  const on = useFeatureFlag('memberships');
  const viewer = useViewerKey();
  return useInfiniteQuery({
    queryKey: [...queryKeys.storePosts(slug), viewer] as const,
    queryFn: ({ pageParam }) => api.listStorePosts(slug, pageParam ? { cursor: pageParam } : {}),
    initialPageParam: null as string | null,
    getNextPageParam: (last: PostPage) => last.nextCursor,
    enabled: on && !!slug,
    ...FRESH,
  });
}

/** GET /v1/posts/{id}: asked on every open; a lock comes back as 403 with the server's reason. */
export function usePost(id: string) {
  const on = useFeatureFlag('memberships');
  const viewer = useViewerKey();
  return useQuery({
    queryKey: [...queryKeys.post(id), viewer] as const,
    queryFn: () => api.getPost(id),
    enabled: on && !!id,
    ...FRESH,
  });
}

/**
 * GET /v1/posts/{id}/attachments/{attachmentId}/access: a short-lived signed URL, asked on
 * every open. It lives only in this query (never on disk or in logs).
 */
export function usePostFileAccess(postId: string, attachmentId: string) {
  const on = useFeatureFlag('memberships');
  return useQuery({
    queryKey: queryKeys.postAttachmentAccess(postId, attachmentId),
    queryFn: () => api.getPostAttachmentAccess(postId, attachmentId),
    enabled: on && !!postId && !!attachmentId,
    ...FRESH,
  });
}

/** POST /v1/reports with a post target (reports go to the admin moderation queue). */
export function useReportPost(postId: string) {
  return useMutation({
    mutationFn: (reason: ReportReason) =>
      api.createReport({ target: { type: 'post', id: postId }, reason }),
  });
}
