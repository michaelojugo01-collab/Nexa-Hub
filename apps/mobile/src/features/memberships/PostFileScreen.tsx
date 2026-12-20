import type { PostAttachment } from '@nexa/api-contract';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { File } from 'expo-file-system';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { Button, EmptyState, ErrorState, Screen, Skeleton, Text } from '@/components';
import { fetchToFile, readerDir, resolveSignedUrl } from '@/features/library/content';
import { ItemHeader } from '@/features/library/ItemHeader';
import { PdfView } from '@/features/library/PdfView';
import { useSecureScreen } from '@/features/library/use-secure-screen';
import { WatermarkOverlay } from '@/features/library/WatermarkOverlay';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { lockTitle, postActionLabel, postLockOf, runPostAction } from './post-ui';
import { usePost, usePostFileAccess } from './use-fan-posts';

/**
 * A post's file, view only (R3-6). Both the post and a short-lived signed URL are asked
 * from the server on every open; the URL lives only in its query and the PDF copy is deleted
 * when the viewer closes. A lapsed member's old link stops working at the gateway.
 */
export function PostFileScreen() {
  useSecureScreen('nexa-post-file');
  const { id = '', attachmentId = '' } = useLocalSearchParams<{
    id: string;
    attachmentId: string;
  }>();
  const post = usePost(id);
  const access = usePostFileAccess(id, attachmentId);
  const file = post.data?.attachments.find((a) => a.id === attachmentId) ?? null;
  const [uri, setUri] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const url = access.data?.url ?? null;

  useEffect(() => {
    if (!url || !file) return;
    let live = true;
    // The PDF reader is phone-only: there it reads a private copy, deleted on close. The web
    // preview build has no file system and shows "Open this in the app" instead.
    const copy = file.kind === 'file' && Platform.OS !== 'web';
    const session = copy ? new File(readerDir(), `post-${file.id}.pdf`) : null;
    void (async () => {
      try {
        if (session) {
          await fetchToFile(url, session, file.sizeBytes);
          if (live) setUri(session.uri);
        } else {
          const local = await resolveSignedUrl(url);
          if (live) setUri(local);
        }
      } catch (error) {
        if (live) setLoadError(error);
      }
    })();
    return () => {
      live = false;
      try {
        if (session?.exists) session.delete();
      } catch {
        // nothing to delete
      }
    };
  }, [url, file]);

  const error = post.error ?? access.error ?? loadError;
  let body;
  if (error) {
    const lock = postLockOf(error);
    body = lock ? (
      <EmptyState
        icon="lock-closed-outline"
        title={lockTitle(lock)}
        description={lock.message}
        actionLabel={lock.action ? postActionLabel(lock.action) : undefined}
        onAction={
          lock.action && lock.storeSlug
            ? () => runPostAction(lock.action!, lock.storeSlug!, `/posts/${id}`)
            : undefined
        }
        testID="post-file-locked"
      />
    ) : (
      <ErrorState
        variant={isOfflineError(error) ? 'offline' : 'error'}
        message={errorMessage(error, copy.fanPosts.fileError)}
        onRetry={() => {
          setLoadError(null);
          void post.refetch();
          void access.refetch();
        }}
        retrying={post.isRefetching || access.isRefetching}
        testID="post-file-error"
      />
    );
  } else if (!file || !uri) {
    body = (
      <View className="gap-4 px-5 pt-4" testID="post-file-loading" accessibilityLabel="Loading">
        <Skeleton className="aspect-video w-full" />
        <Skeleton className="h-4 w-1/2" />
      </View>
    );
  } else {
    body = <Viewer file={file} uri={uri} watermark={access.data?.watermark ?? null} />;
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      testID="post-file"
      footer={
        error ? undefined : (
          <Button
            label={copy.fanPosts.backToPost}
            variant="secondary"
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace({ pathname: '/posts/[id]', params: { id } })
            }
            fullWidth
            testID="post-file-back"
          />
        )
      }>
      <ItemHeader
        title={file?.fileName ?? copy.fanPosts.filesHeading}
        subtitle={post.data?.store.name}
        testID="post-file-header"
      />
      {body}
    </Screen>
  );
}

function Viewer({
  file,
  uri,
  watermark,
}: {
  file: PostAttachment;
  uri: string;
  watermark: string | null;
}) {
  switch (file.kind) {
    case 'image':
      return (
        <View className="flex-1" testID="post-file-image">
          <Image
            source={{ uri }}
            contentFit="contain"
            style={{ flex: 1 }}
            accessibilityLabel={file.fileName}
          />
        </View>
      );
    case 'file':
      return (
        <View className="flex-1" testID="post-file-pdf">
          <PdfView
            testID="post-file-pdf-view"
            source={{ uri, cache: false }}
            trustAllCerts={false}
            enableAnnotationRendering={false}
            enableDoubleTapZoom
            minScale={1}
            maxScale={4}
            style={{ flex: 1 }}
          />
          <WatermarkOverlay label={watermark} testID="post-file-watermark" />
        </View>
      );
    case 'video':
      return <VideoViewer file={file} uri={uri} />;
    case 'audio':
      return <AudioViewer file={file} uri={uri} />;
  }
}

function VideoViewer({ file, uri }: { file: PostAttachment; uri: string }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.staysActiveInBackground = false;
    p.showNowPlayingNotification = false;
  });
  return (
    <View className="aspect-video w-full bg-primary" testID="post-file-video">
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        allowsPictureInPicture={false}
        style={{ width: '100%', height: '100%' }}
        accessibilityLabel={`Video: ${file.fileName}`}
      />
    </View>
  );
}

function AudioViewer({ file, uri }: { file: PostAttachment; uri: string }) {
  const { colors } = useTheme();
  const player = useAudioPlayer({ uri }, { updateInterval: 1000 });
  const status = useAudioPlayerStatus(player);
  return (
    <View className="flex-1 items-center justify-center gap-4 px-6" testID="post-file-audio">
      <Text className="text-center font-display text-subheading text-text">{file.fileName}</Text>
      {status.isLoaded ? (
        <Button
          label={status.playing ? copy.fanPosts.pause : copy.fanPosts.play}
          onPress={() => (status.playing ? player.pause() : player.play())}
          testID="post-file-audio-toggle"
        />
      ) : (
        <ActivityIndicator color={colors.textMuted} />
      )}
    </View>
  );
}
