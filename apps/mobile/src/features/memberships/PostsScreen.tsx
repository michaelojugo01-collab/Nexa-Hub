import type { OwnPost } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { longDate } from './membership-ui';
import { useDeletePost, useMyPosts } from './use-posts';

/**
 * /seller/memberships/posts (R3): the creator's drafts and published posts. Who can see each
 * post ("Standard and above · unlocks 7 days after joining") is the server's label.
 */
export function PostsScreen() {
  const posts = useMyPosts();
  const remove = useDeletePost();
  const [deleting, setDeleting] = useState<OwnPost | null>(null);
  const all = posts.data?.pages.flatMap((p) => p.data) ?? [];
  const drafts = all.filter((p) => p.state === 'draft');
  const published = all.filter((p) => p.state === 'published');

  function confirmDelete() {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: () => {
        setDeleting(null);
        toast.show(copy.posts.deleted, 'success');
      },
      onError: (error) => {
        setDeleting(null);
        toast.show(isOfflineError(error) ? copy.tiers.offline : errorMessage(error), 'error');
      },
    });
  }

  let body;
  if (posts.isPending) {
    body = (
      <View className="gap-4" testID="posts-loading">
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
      </View>
    );
  } else if (!posts.data) {
    body = (
      <ErrorState
        variant={isOfflineError(posts.error) ? 'offline' : 'error'}
        message={errorMessage(posts.error)}
        onRetry={() => void posts.refetch()}
        retrying={posts.isFetching}
        testID="posts-error"
      />
    );
  } else if (all.length === 0) {
    body = (
      <EmptyState
        icon="document-text-outline"
        title={copy.posts.empty}
        description={copy.posts.emptyBody}
        testID="posts-empty"
      />
    );
  } else {
    body = (
      <View className="gap-5">
        <Text className="text-body text-text-muted">{copy.posts.intro}</Text>
        {[
          { key: 'drafts', title: copy.posts.drafts, rows: drafts },
          { key: 'published', title: copy.posts.published, rows: published },
        ]
          .filter((g) => g.rows.length > 0)
          .map((g) => (
            <View key={g.key} className="gap-3" testID={`posts-${g.key}`}>
              <Text variant="overline" className="text-text-muted" accessibilityRole="header">
                {g.title}
              </Text>
              {g.rows.map((p) => (
                <PostRow
                  key={p.id}
                  post={p}
                  onEdit={() =>
                    router.push({ pathname: '/seller/memberships/post', params: { id: p.id } })
                  }
                  onDelete={() => setDeleting(p)}
                />
              ))}
            </View>
          ))}
        {posts.hasNextPage ? (
          <Button
            label="Show more"
            variant="ghost"
            onPress={() => void posts.fetchNextPage()}
            loading={posts.isFetchingNextPage}
            testID="posts-more"
          />
        ) : null}
      </View>
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        posts.data ? (
          <Button
            label={copy.posts.new}
            onPress={() => router.push('/seller/memberships/post')}
            fullWidth
            testID="posts-new"
          />
        ) : undefined
      }
      testID="posts">
      <ItemHeader title={copy.posts.title} testID="posts-header" />
      <View className="px-5 py-4">{body}</View>
      <Sheet
        visible={deleting !== null}
        onClose={() => setDeleting(null)}
        title={copy.posts.deleteTitle}
        testID="posts-delete-sheet">
        <View className="gap-4">
          <Text className="text-body text-text">{copy.posts.deleteBody}</Text>
          <Button
            label={copy.posts.deleteConfirm}
            variant="destructive"
            onPress={confirmDelete}
            loading={remove.isPending}
            fullWidth
            testID="posts-delete-confirm"
          />
          <Button
            label={copy.posts.deleteCancel}
            variant="ghost"
            onPress={() => setDeleting(null)}
            fullWidth
            testID="posts-delete-cancel"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function PostRow({
  post,
  onEdit,
  onDelete,
}: {
  post: OwnPost;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const id = `post-row-${post.id}`;
  const title = post.title ?? copy.posts.untitled;
  return (
    <Card className="gap-3" testID={id}>
      <View className="flex-row items-start justify-between gap-3">
        <Text className="flex-1 font-display text-subheading text-text" numberOfLines={2}>
          {title}
        </Text>
        {post.removedNote ? (
          <Badge label={copy.posts.removedBadge} variant="error" testID={`${id}-removed`} />
        ) : post.state === 'draft' ? (
          <Badge label={copy.posts.draftBadge} variant="neutral" icon="create-outline" />
        ) : (
          <Badge label={copy.posts.publishedBadge} variant="success" />
        )}
      </View>
      {post.body ? (
        <Text className="text-body-sm text-text-muted" numberOfLines={2}>
          {post.body}
        </Text>
      ) : null}
      <Text className="text-body-sm text-text" testID={`${id}-audience`}>
        {post.audienceLabel}
      </Text>
      <Text className="text-caption text-text-muted">
        {[
          post.publishedAt ? longDate(post.publishedAt) : null,
          post.attachments.length ? copy.posts.files(post.attachments.length) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {post.removedNote ? (
        <Text className="text-body-sm text-text" testID={`${id}-removed-note`}>
          {post.removedNote}
        </Text>
      ) : null}
      <View className="flex-row gap-2">
        {!post.removedNote ? (
          <Button
            label={copy.posts.edit}
            variant="secondary"
            size="sm"
            onPress={onEdit}
            accessibilityLabel={`${copy.posts.edit} ${title}`}
            testID={`${id}-edit`}
          />
        ) : null}
        <Button
          label={copy.posts.delete}
          variant="ghost"
          size="sm"
          onPress={onDelete}
          accessibilityLabel={`${copy.posts.delete} ${title}`}
          testID={`${id}-delete`}
        />
      </View>
    </Card>
  );
}
