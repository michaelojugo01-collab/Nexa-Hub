import Ionicons from '@expo/vector-icons/Ionicons';
import type { Post, PostAttachment, ReportReason } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  ListItem,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { longDate } from './membership-ui';
import { lockTitle, postActionLabel, postLockOf, runPostAction } from './post-ui';
import { usePost, useReportPost } from './use-fan-posts';

const FILE_ICON = {
  image: 'image-outline',
  file: 'document-text-outline',
  audio: 'musical-notes-outline',
  video: 'videocam-outline',
} as const;

const REASONS: ReportReason[] = ['spam', 'scam', 'harassment', 'inappropriate', 'other'];

/**
 * A post (R3), asked from the server on every open. When the server says no (403), its
 * reason and one-tap action show instead (Join, Upgrade, Follow, Sign in, Re-join, or the
 * unlock date for drip). Nothing from an earlier open is shown: once access ends, the text
 * and files are gone. Read only: no comments or replies (spec).
 */
export function PostScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const post = usePost(id);
  const [reporting, setReporting] = useState(false);

  let body;
  if (post.isPending) {
    body = (
      <View className="gap-4 px-5 pt-4" testID="post-loading" accessibilityLabel="Loading">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-40 w-full" />
      </View>
    );
  } else if (post.isError) {
    const lock = postLockOf(post.error);
    if (lock) return <LockedPost lock={lock} postId={id} />;
    const code = errorCode(post.error);
    body =
      code === 'NOT_FOUND' ? (
        <EmptyState
          icon="help-circle-outline"
          title={copy.fanPosts.notFound}
          description={copy.fanPosts.notFoundBody}
          testID="post-not-found"
        />
      ) : code === 'MEMBERSHIPS_UNAVAILABLE' ? (
        <EmptyState
          icon="lock-closed-outline"
          title={copy.fanPosts.unavailable}
          testID="post-unavailable"
        />
      ) : (
        <ErrorState
          variant={isOfflineError(post.error) ? 'offline' : 'error'}
          message={errorMessage(post.error)}
          onRetry={() => void post.refetch()}
          retrying={post.isRefetching}
          testID="post-error"
        />
      );
  } else {
    return (
      <Screen padded={false} scroll edges={['top', 'bottom']} testID="post">
        <ItemHeader
          title={post.data.store.name}
          onReport={() => setReporting(true)}
          testID="post-header"
        />
        <PostBody post={post.data} />
        <ReportPostSheet
          visible={reporting}
          onClose={() => setReporting(false)}
          postId={post.data.id}
        />
      </Screen>
    );
  }
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="post">
      <ItemHeader title={copy.fanPosts.heading} testID="post-header" />
      {body}
    </Screen>
  );
}

function PostBody({ post }: { post: Post }) {
  const action = post.access.action;
  return (
    <View className="gap-4 px-5 pb-8 pt-4">
      <Pressable
        onPress={() =>
          router.push({ pathname: '/store/[slug]', params: { slug: post.store.slug } })
        }
        accessibilityRole="link"
        accessibilityLabel={post.store.name}
        className="min-h-12 flex-row items-center gap-3"
        testID="post-store">
        <Avatar name={post.store.name} uri={post.store.avatarUrl} size="sm" />
        <View className="flex-1">
          <Text className="font-display text-label text-text">{post.store.name}</Text>
          <Text className="text-caption text-text-muted" testID="post-meta">
            {longDate(post.publishedAt)} · {post.audienceLabel}
          </Text>
        </View>
      </Pressable>

      {post.access.message ? (
        // Unlocked but with something to fix (a payment due): the server's words and action.
        <Card className="gap-3" testID="post-notice">
          <Text className="text-body text-text">{post.access.message}</Text>
          {action ? (
            <Button
              label={postActionLabel(action)}
              size="sm"
              onPress={() => runPostAction(action, post.store.slug, `/posts/${post.id}`)}
              testID="post-notice-action"
            />
          ) : null}
        </Card>
      ) : null}

      {post.title ? (
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {post.title}
        </Text>
      ) : null}
      {post.body ? (
        <Text selectable className="text-body-lg text-text" testID="post-body">
          {post.body}
        </Text>
      ) : null}

      {post.attachments.length > 0 ? (
        <View className="gap-2" testID="post-files">
          <Text className="font-display text-overline text-text-muted">
            {copy.fanPosts.filesHeading}
          </Text>
          <Card className="py-0">
            {post.attachments.map((a, i) => (
              <FileRow
                key={a.id}
                postId={post.id}
                file={a}
                last={i === post.attachments.length - 1}
              />
            ))}
          </Card>
          <Text className="text-caption text-text-muted">{copy.fanPosts.viewOnly}</Text>
        </View>
      ) : null}
    </View>
  );
}

function FileRow({ postId, file, last }: { postId: string; file: PostAttachment; last: boolean }) {
  return (
    <ListItem
      title={file.fileName}
      subtitle={fileFacts(file)}
      icon={FILE_ICON[file.kind]}
      last={last}
      onPress={() =>
        router.push({
          pathname: '/posts/[id]/file/[attachmentId]',
          params: { id: postId, attachmentId: file.id },
        })
      }
      testID={`post-file-${file.id}`}
    />
  );
}

function fileFacts(file: PostAttachment) {
  if (file.pageCount) return file.pageCount === 1 ? '1 page' : `${file.pageCount} pages`;
  if (file.durationSec) {
    const min = Math.max(1, Math.round(file.durationSec / 60));
    return `${min} min`;
  }
  return undefined;
}

function LockedPost({
  lock,
  postId,
}: {
  lock: ReturnType<typeof postLockOf> & {};
  postId: string;
}) {
  const { colors } = useTheme();
  const action = lock.action;
  const slug = lock.storeSlug;
  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      testID="post-locked"
      footer={
        action && slug ? (
          <Button
            label={postActionLabel(action)}
            onPress={() => runPostAction(action, slug, `/posts/${postId}`)}
            fullWidth
            testID="post-locked-action"
          />
        ) : slug ? (
          <Button
            label={copy.welcome.store}
            variant="secondary"
            onPress={() => router.push({ pathname: '/store/[slug]', params: { slug } })}
            fullWidth
            testID="post-locked-store"
          />
        ) : undefined
      }>
      <View className="flex-row items-center px-5 py-1">
        <IconButton
          icon="chevron-back"
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          testID="post-locked-back"
        />
      </View>
      <View className="flex-1 items-center justify-center gap-3 px-6">
        <Ionicons
          name={lock.code === 'CONTENT_LOCKED_UNTIL' ? 'time-outline' : 'lock-closed-outline'}
          size={40}
          color={colors.textMuted}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        <Text
          accessibilityRole="header"
          className="text-center font-display text-heading text-text"
          testID="post-locked-title">
          {lockTitle(lock)}
        </Text>
        <Text className="text-center text-body text-text-muted" testID="post-locked-message">
          {lock.message}
        </Text>
        {lock.code === 'CONTENT_LOCKED_UNTIL' ? (
          <InfoButton explainer="drip_content" testID="post-locked-drip-info" />
        ) : lock.code === 'SUBSCRIPTION_LAPSED' ? (
          <InfoButton explainer="grace_period" testID="post-locked-grace-info" />
        ) : null}
      </View>
    </Screen>
  );
}

function ReportPostSheet({
  visible,
  onClose,
  postId,
}: {
  visible: boolean;
  onClose: () => void;
  postId: string;
}) {
  const report = useReportPost(postId);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={copy.fanPosts.report}
      testID="post-report-sheet">
      <View className="pb-2">
        {REASONS.map((reason, i) => (
          <ListItem
            key={reason}
            title={copy.fanPosts.reasons[reason as keyof typeof copy.fanPosts.reasons]}
            last={i === REASONS.length - 1}
            disabled={report.isPending}
            onPress={() =>
              report.mutate(reason, {
                onSuccess: () => {
                  onClose();
                  toast.show(copy.fanPosts.reportSent, 'success');
                },
                onError: (e) => toast.show(errorMessage(e), 'error'),
              })
            }
            testID={`post-report-${reason}`}
          />
        ))}
      </View>
    </Sheet>
  );
}
