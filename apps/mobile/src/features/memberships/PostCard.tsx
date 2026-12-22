import type { Post } from '@nexa/api-contract';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Avatar, Button, Card, Text } from '@/components';

import { copy } from './copy';
import { longDate } from './membership-ui';
import { LockedLine } from './PostEditorScreen';
import { postActionLabel, runPostAction } from './post-ui';

/**
 * One post as this viewer sees it (R3). Unlocked: the server's text (a few lines) and how many
 * files. Locked: the server's teaser line ("Join Standard to see this.", "Unlocks on 26 Dec")
 * and its one-tap action. The app never works out who can see a post or when it unlocks.
 */
export function PostCard({
  post,
  showStore = false,
  compact = false,
  returnTo,
  testID,
}: {
  post: Post;
  showStore?: boolean;
  compact?: boolean;
  returnTo: string;
  testID: string;
}) {
  const access = post.access;
  const unlocked = access.state === 'unlocked';
  const title = post.title ?? copy.fanPosts.untitled;
  const action = access.action;
  return (
    // The text opens the post; the server's action is a separate button (never nested in it).
    <Card className={compact ? 'w-post-card gap-3' : 'gap-3'} testID={testID}>
      <Pressable
        onPress={() => router.push({ pathname: '/posts/[id]', params: { id: post.id } })}
        accessibilityRole="button"
        accessibilityLabel={copy.fanPosts.open(title)}
        className="min-h-12 gap-2"
        testID={`${testID}-open`}>
        {showStore ? (
          <View className="flex-row items-center gap-2">
            <Avatar name={post.store.name} uri={post.store.avatarUrl} size="sm" />
            <Text className="flex-1 font-display text-label text-text" numberOfLines={1}>
              {post.store.name}
            </Text>
          </View>
        ) : null}
        {post.title ? (
          <Text className="font-display text-subheading text-text" numberOfLines={2}>
            {post.title}
          </Text>
        ) : null}
        <Text className="text-caption text-text-muted" testID={`${testID}-meta`}>
          {longDate(post.publishedAt)} · {post.audienceLabel}
        </Text>
        {unlocked ? (
          <>
            {post.body ? (
              <Text
                className="text-body text-text"
                numberOfLines={compact ? 2 : 4}
                testID={`${testID}-body`}>
                {post.body}
              </Text>
            ) : null}
            {post.attachments.length > 0 ? (
              <Text className="text-body-sm text-text-muted">
                {copy.fanPosts.files(post.attachments.length)}
              </Text>
            ) : null}
            {access.message ? (
              <Text className="text-body-sm text-text" testID={`${testID}-notice`}>
                {access.message}
              </Text>
            ) : null}
          </>
        ) : (
          <LockedLine message={access.message} testID={`${testID}-locked`} />
        )}
      </Pressable>
      {action && !compact ? (
        <Button
          label={postActionLabel(action)}
          size="sm"
          variant={unlocked ? 'secondary' : 'primary'}
          onPress={() => runPostAction(action, post.store.slug, returnTo)}
          testID={`${testID}-action`}
        />
      ) : null}
    </Card>
  );
}
