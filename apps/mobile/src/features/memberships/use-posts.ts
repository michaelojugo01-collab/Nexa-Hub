import type {
  OwnPost,
  OwnPostPage,
  PostUpdate,
  SubscriberFilter,
  SubscriberPage,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/**
 * R3 Part B, creator side: one hook per endpoint. Audience words, drip labels, locks, unlock
 * dates and member counts are all the server's.
 */
function refreshPosts(post?: OwnPost) {
  if (post) queryClient.setQueryData(queryKeys.myPost(post.id), post);
  void queryClient.invalidateQueries({ queryKey: queryKeys.myPosts });
  void queryClient.invalidateQueries({ queryKey: ['memberships', 'posts', 'store'] });
}

/** GET /v1/me/store/posts (drafts first, then newest). */
export function useMyPosts() {
  const on = useFeatureFlag('memberships');
  return useInfiniteQuery({
    queryKey: queryKeys.myPosts,
    queryFn: ({ pageParam }) => api.listMyPosts(pageParam ? { cursor: pageParam } : {}),
    initialPageParam: null as string | null,
    getNextPageParam: (last: OwnPostPage) => last.nextCursor,
    enabled: on,
  });
}

/** GET /v1/me/store/posts/{id} */
export function useMyPost(id: string | undefined) {
  const on = useFeatureFlag('memberships');
  return useQuery({
    queryKey: queryKeys.myPost(id ?? ''),
    queryFn: () => api.getMyPost(id!),
    enabled: on && !!id,
  });
}

/** POST /v1/me/store/posts (a draft) */
export function useCreatePost() {
  return useMutation({
    mutationFn: (body: PostUpdate) => api.createPost(body),
    onSuccess: refreshPosts,
  });
}

/** PATCH /v1/me/store/posts/{id} */
export function useUpdatePost() {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: PostUpdate }) => api.updatePost(id, body),
    onSuccess: refreshPosts,
  });
}

/** POST /v1/me/store/posts/{id}/publish */
export function usePublishPost() {
  return useMutation({
    mutationFn: (id: string) => api.publishPost(id),
    onSuccess: refreshPosts,
  });
}

/** DELETE /v1/me/store/posts/{id} */
export function useDeletePost() {
  return useMutation({
    mutationFn: (id: string) => api.deletePost(id),
    onSuccess: (_r, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.myPost(id) });
      refreshPosts();
    },
  });
}

/** GET /v1/me/store/posts/{id}/preview: the post as an audience sees it (locks from the server). */
export function usePostPreview(id: string | null, as: string, memberDay: number) {
  return useQuery({
    queryKey: queryKeys.postPreview(id ?? '', as, memberDay),
    queryFn: () => api.previewPost(id!, { as, memberDay }),
    enabled: !!id,
    staleTime: 0,
  });
}

/** GET /v1/me/store/subscribers (first name or username only). */
export function useSubscribers(status: SubscriberFilter | null, tierId: string | null) {
  const on = useFeatureFlag('memberships');
  return useInfiniteQuery({
    queryKey: queryKeys.subscribers(status, tierId),
    queryFn: ({ pageParam }) =>
      api.listMySubscribers({
        ...(status ? { status } : {}),
        ...(tierId ? { tierId } : {}),
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: SubscriberPage) => last.nextCursor,
    enabled: on,
  });
}

/** GET /v1/me/store/subscribers/summary */
export function useSubscriberSummary() {
  const on = useFeatureFlag('memberships');
  return useQuery({
    queryKey: queryKeys.subscriberSummary,
    queryFn: () => api.getSubscriberSummary(),
    enabled: on,
  });
}
