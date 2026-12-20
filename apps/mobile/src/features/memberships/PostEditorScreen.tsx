import type { OwnPost, PostUpdate, PostVisibility } from '@nexa/api-contract';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Screen,
  SegmentedControl,
  Sheet,
  Skeleton,
  Text,
  Toggle,
} from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import {
  pickDocument,
  pickMedia,
  uploadPostAttachment,
  type PickAttachmentResult,
} from './post-attachments';
import {
  useCreatePost,
  useMyPost,
  usePostPreview,
  usePublishPost,
  useUpdatePost,
} from './use-posts';
import { useMyTiers } from './use-tiers';

type FileRow = {
  id: string;
  fileName: string;
  kind: string;
  status: 'uploading' | 'processing' | 'ready' | 'failed';
};

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  image: 'image-outline',
  video: 'videocam-outline',
  audio: 'musical-notes-outline',
  file: 'document-outline',
};

/** /seller/memberships/post (R3): a new post, or `?id=` to edit one. */
export function PostEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const post = useMyPost(id);
  if (id && post.isPending) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="post-editor">
        <ItemHeader title={copy.composer.editTitle} testID="post-editor-header" />
        <View className="gap-4 px-5 py-4" testID="post-editor-loading">
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </View>
      </Screen>
    );
  }
  if (id && !post.data) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="post-editor">
        <ItemHeader title={copy.composer.editTitle} testID="post-editor-header" />
        <View className="px-5 py-4">
          <ErrorState
            variant={isOfflineError(post.error) ? 'offline' : 'error'}
            message={errorMessage(post.error)}
            onRetry={() => void post.refetch()}
            retrying={post.isFetching}
            testID="post-editor-error"
          />
        </View>
      </Screen>
    );
  }
  return <PostForm key={post.data ? post.data.id : 'new'} post={post.data} />;
}

function PostForm({ post }: { post?: OwnPost }) {
  const tiers = useMyTiers();
  const create = useCreatePost();
  const update = useUpdatePost();
  const publish = usePublishPost();
  const live = tiers.data?.data.filter((t) => t.state === 'live') ?? [];

  const [postId, setPostId] = useState<string | null>(post?.id ?? null);
  const [title, setTitle] = useState(post?.title ?? '');
  const [body, setBody] = useState(post?.body ?? '');
  const [visibility, setVisibility] = useState<PostVisibility>(post?.visibility ?? 'public');
  const [tierId, setTierId] = useState<string | null>(post?.minTier?.id ?? null);
  const [drip, setDrip] = useState(!!post?.dripDays);
  const [days, setDays] = useState(post?.dripDays ? String(post.dripDays) : '7');
  const [files, setFiles] = useState<FileRow[]>(
    post?.attachments.map((a) => ({
      id: a.id,
      fileName: a.fileName,
      kind: a.kind,
      status: a.status,
    })) ?? [],
  );
  const [errors, setErrors] = useState<{ days?: string; form?: string }>({});
  const [previewing, setPreviewing] = useState(false);

  const isDraft = !post || post.state === 'draft';
  const removed = !!post?.removedNote;
  const saving = create.isPending || update.isPending || publish.isPending;
  const uploading = files.some((f) => f.status === 'uploading');
  const dayCount = Number(days);
  const daysOk = Number.isInteger(dayCount) && dayCount >= 1 && dayCount <= 365;

  function fields(): PostUpdate {
    const members = visibility === 'tier';
    return {
      title: title.trim() || null,
      body: body.trim() || null,
      visibility,
      minTierId: members ? (tierId ?? live[0]?.id ?? null) : null,
      dripDays: members && drip && daysOk ? dayCount : null,
      attachmentIds: files.filter((f) => f.status !== 'failed').map((f) => f.id),
    };
  }

  function failed(error: unknown) {
    const message = isOfflineError(error) ? copy.composer.offline : errorMessage(error);
    if (error && typeof error === 'object' && 'code' in error) {
      const code = (error as { code: string }).code;
      if (code === 'VALIDATION_ERROR' || code === 'TIER_ARCHIVED') {
        setErrors({ form: message });
        return;
      }
    }
    toast.show(message, 'error');
  }

  /** The post's id, making a draft on the server first when there is none yet. */
  async function ensurePost() {
    if (postId) return postId;
    const created = await create.mutateAsync(fields());
    setPostId(created.id);
    return created.id;
  }

  async function save(): Promise<OwnPost | null> {
    if (visibility === 'tier' && drip && !daysOk) {
      setErrors({ days: copy.composer.dripInvalid });
      return null;
    }
    setErrors({});
    const id = await ensurePost();
    return update.mutateAsync({ id, body: fields() });
  }

  async function onSaveDraft() {
    try {
      if (await save()) toast.show(copy.composer.saved, 'success');
    } catch (error) {
      failed(error);
    }
  }

  async function onPublish() {
    if (!title.trim() && !body.trim() && files.length === 0) {
      setErrors({ form: copy.composer.needContent });
      return;
    }
    try {
      const saved = await save();
      if (!saved) return;
      if (saved.state === 'draft') {
        await publish.mutateAsync(saved.id);
        toast.show(copy.composer.published, 'success');
      } else {
        toast.show(copy.composer.saved, 'success');
      }
      router.back();
    } catch (error) {
      failed(error);
    }
  }

  async function addFile(pick: () => Promise<PickAttachmentResult>) {
    const picked = await pick();
    if (picked.status !== 'picked') return;
    let rowId: string | null = null;
    try {
      const id = await ensurePost();
      await uploadPostAttachment(id, picked.file, (attachmentId) => {
        rowId = attachmentId;
        setFiles((list) => [
          ...list,
          {
            id: attachmentId,
            fileName: picked.file.fileName,
            kind: picked.file.kind,
            status: 'uploading',
          },
        ]);
      });
      setFiles((list) => list.map((f) => (f.id === rowId ? { ...f, status: 'ready' } : f)));
    } catch (error) {
      if (rowId) {
        setFiles((list) => list.map((f) => (f.id === rowId ? { ...f, status: 'failed' } : f)));
      }
      failed(error);
    }
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        removed ? undefined : (
          <Button
            label={isDraft ? copy.composer.publish : copy.composer.save}
            onPress={() => void onPublish()}
            loading={saving}
            disabled={saving || uploading}
            fullWidth
            testID="post-editor-publish"
          />
        )
      }
      testID="post-editor">
      <ItemHeader
        title={post ? copy.composer.editTitle : copy.composer.newTitle}
        testID="post-editor-header"
      />
      <View className="gap-5 px-5 py-4">
        {removed ? (
          <Card className="gap-2" testID="post-editor-removed">
            <Badge label={copy.composer.removed} variant="error" />
            <Text className="text-body text-text">{post!.removedNote}</Text>
          </Card>
        ) : null}
        <Input
          label={copy.composer.title}
          value={title}
          onChangeText={setTitle}
          maxLength={120}
          disabled={removed}
          testID="post-editor-title"
        />
        <Input
          label={copy.composer.body}
          value={body}
          onChangeText={setBody}
          maxLength={10000}
          multiline
          disabled={removed}
          testID="post-editor-body"
        />

        <View className="gap-3">
          <Text variant="label" className="text-text" accessibilityRole="header">
            {copy.composer.audience}
          </Text>
          <SegmentedControl
            options={[
              { value: 'public', label: copy.composer.audiencePublic },
              { value: 'followers', label: copy.composer.audienceFollowers },
              { value: 'tier', label: copy.composer.audienceMembers },
            ]}
            value={visibility}
            onChange={setVisibility}
            accessibilityLabel={copy.composer.audience}
            testID="post-editor-audience"
          />
          <Text className="text-body-sm text-text-muted" testID="post-editor-audience-hint">
            {visibility === 'public'
              ? copy.composer.audiencePublicHint
              : visibility === 'followers'
                ? copy.composer.audienceFollowersHint
                : copy.composer.audienceMembersHint}
          </Text>
          {visibility === 'tier' ? (
            live.length === 0 && !tiers.isPending ? (
              <Card className="gap-3" testID="post-editor-no-tiers">
                <Text className="text-body text-text">{copy.composer.noTiers}</Text>
                <Button
                  label={copy.composer.addTier}
                  variant="secondary"
                  size="sm"
                  onPress={() => router.push('/seller/memberships/tier')}
                  testID="post-editor-add-tier"
                />
              </Card>
            ) : (
              <View className="gap-3">
                <Text className="text-body-sm text-text">{copy.composer.tierPick}</Text>
                <View className="flex-row flex-wrap gap-2" testID="post-editor-tiers">
                  {live.map((t) => (
                    <Chip
                      key={t.id}
                      label={t.name}
                      selected={(tierId ?? live[0]?.id) === t.id}
                      onPress={() => setTierId(t.id)}
                      testID={`post-editor-tier-${t.id}`}
                    />
                  ))}
                </View>
                <Card className="gap-3">
                  <View className="flex-row items-center justify-between gap-3">
                    <Text variant="label" className="flex-1 text-text">
                      {copy.composer.drip}
                    </Text>
                    <InfoButton explainer="drip_content" testID="post-editor-drip-info" />
                    <Toggle
                      value={drip}
                      onValueChange={setDrip}
                      accessibilityLabel={copy.composer.drip}
                      testID="post-editor-drip"
                    />
                  </View>
                  <Text className="text-body-sm text-text-muted">{copy.composer.dripHint}</Text>
                  {drip ? (
                    <Input
                      label={copy.composer.dripDays}
                      kind="number"
                      value={days}
                      onChangeText={setDays}
                      helper={copy.composer.dripDaysHelp}
                      error={errors.days}
                      maxLength={3}
                      testID="post-editor-drip-days"
                    />
                  ) : null}
                </Card>
              </View>
            )
          ) : null}
        </View>

        <View className="gap-3">
          <Text variant="label" className="text-text" accessibilityRole="header">
            {copy.composer.files}
          </Text>
          <Text className="text-body-sm text-text-muted">{copy.composer.filesHelp}</Text>
          {files.map((f) => (
            <FileLine
              key={f.id}
              file={f}
              onRemove={
                removed ? undefined : () => setFiles((list) => list.filter((x) => x.id !== f.id))
              }
            />
          ))}
          {!removed && files.length < 10 ? (
            <View className="flex-row flex-wrap gap-2">
              <Button
                label={copy.composer.addPhoto}
                variant="secondary"
                size="sm"
                onPress={() => void addFile(pickMedia)}
                testID="post-editor-add-media"
              />
              <Button
                label={copy.composer.addFile}
                variant="secondary"
                size="sm"
                onPress={() => void addFile(pickDocument)}
                testID="post-editor-add-file"
              />
            </View>
          ) : null}
        </View>

        {errors.form ? (
          <Text
            className="text-body-sm text-error"
            accessibilityLiveRegion="polite"
            testID="post-editor-form-error">
            {errors.form}
          </Text>
        ) : null}

        {!removed ? (
          <View className="gap-2">
            <Button
              label={copy.composer.preview}
              variant="secondary"
              onPress={async () => {
                try {
                  if (await save()) setPreviewing(true);
                } catch (error) {
                  failed(error);
                }
              }}
              disabled={saving}
              testID="post-editor-preview"
            />
            {isDraft ? (
              <Button
                label={copy.composer.saveDraft}
                variant="ghost"
                onPress={() => void onSaveDraft()}
                disabled={saving}
                testID="post-editor-save-draft"
              />
            ) : null}
          </View>
        ) : null}
      </View>
      <PreviewSheet
        postId={previewing ? postId : null}
        tiers={live.map((t) => ({ id: t.id, name: t.name }))}
        drip={visibility === 'tier' && drip && daysOk ? dayCount : null}
        onClose={() => setPreviewing(false)}
      />
    </Screen>
  );
}

function FileLine({ file, onRemove }: { file: FileRow; onRemove?: () => void }) {
  const { colors } = useTheme();
  const status =
    file.status === 'failed'
      ? copy.composer.uploadFailed
      : file.status === 'ready'
        ? copy.composer.ready
        : copy.composer.uploading;
  return (
    <View
      className="min-h-12 flex-row items-center gap-3 rounded-md bg-surface-muted px-3"
      testID={`post-editor-file-${file.id}`}>
      <Ionicons name={ICONS[file.kind] ?? 'document-outline'} size={20} color={colors.text} />
      <View className="flex-1">
        <Text className="text-body-sm text-text" numberOfLines={1}>
          {file.fileName}
        </Text>
        <Text
          className={
            file.status === 'failed' ? 'text-caption text-error' : 'text-caption text-text-muted'
          }
          testID={`post-editor-file-${file.id}-status`}>
          {status}
        </Text>
      </View>
      {onRemove ? (
        <IconButton
          icon="close"
          accessibilityLabel={copy.composer.removeFile(file.fileName)}
          onPress={onRemove}
          testID={`post-editor-file-${file.id}-remove`}
        />
      ) : null}
    </View>
  );
}

/** The saved post as an audience sees it: the server's locks, words and unlock date. */
function PreviewSheet({
  postId,
  tiers,
  drip,
  onClose,
}: {
  postId: string | null;
  tiers: { id: string; name: string }[];
  drip: number | null;
  onClose: () => void;
}) {
  const [as, setAs] = useState('public');
  const [day, setDay] = useState(0);
  const preview = usePostPreview(postId, as, day);
  const p = preview.data;
  const days = drip ? [0, Math.max(1, Math.floor(drip / 2)), drip] : [];
  return (
    <Sheet
      visible={postId !== null}
      onClose={onClose}
      title={copy.composer.previewTitle}
      testID="post-preview">
      <View className="gap-4">
        <Text variant="label" className="text-text">
          {copy.composer.previewAs}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          <Chip
            label={copy.composer.previewPublic}
            selected={as === 'public'}
            onPress={() => setAs('public')}
            testID="post-preview-as-public"
          />
          <Chip
            label={copy.composer.previewFollower}
            selected={as === 'follower'}
            onPress={() => setAs('follower')}
            testID="post-preview-as-follower"
          />
          {tiers.map((t) => (
            <Chip
              key={t.id}
              label={t.name}
              selected={as === `tier:${t.id}`}
              onPress={() => setAs(`tier:${t.id}`)}
              testID={`post-preview-as-${t.id}`}
            />
          ))}
        </View>
        {drip && as.startsWith('tier:') ? (
          <View className="gap-2">
            <Text className="text-body-sm text-text">{copy.composer.previewDayLabel}</Text>
            <View className="flex-row flex-wrap gap-2">
              {days.map((d) => (
                <Chip
                  key={d}
                  label={String(d)}
                  selected={day === d}
                  onPress={() => setDay(d)}
                  accessibilityLabel={copy.composer.previewDay(d)}
                  testID={`post-preview-day-${d}`}
                />
              ))}
            </View>
          </View>
        ) : null}
        <Card className="gap-2" testID="post-preview-card">
          {preview.isPending ? (
            <Skeleton className="h-20 w-full rounded-md" />
          ) : p ? (
            <>
              {p.title ? (
                <Text className="font-display text-subheading text-text">{p.title}</Text>
              ) : null}
              {p.access.state === 'unlocked' ? (
                p.body ? (
                  <Text className="text-body text-text" testID="post-preview-body">
                    {p.body}
                  </Text>
                ) : null
              ) : (
                <LockedLine message={p.access.message} testID="post-preview-locked" />
              )}
              <Text className="text-caption text-text-muted">{p.audienceLabel}</Text>
            </>
          ) : (
            <EmptyState
              icon="alert-circle-outline"
              title={errorMessage(preview.error)}
              testID="post-preview-error"
            />
          )}
        </Card>
      </View>
    </Sheet>
  );
}

/** A lock and the server's words ("Join Standard to see this", "Unlocks on 26 Dec"). */
export function LockedLine({ message, testID }: { message: string | null; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-2" testID={testID}>
      <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
      <Text className="flex-1 text-body text-text">{message}</Text>
    </View>
  );
}
