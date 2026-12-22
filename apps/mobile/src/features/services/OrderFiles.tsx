import type { ServiceFile, ServiceFileUploadRequest } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Button, IconButton, Text } from '@/components';
import { formatBytes } from '@/features/products/product-ui';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { openOrderFile, pickOrderFiles, uploadOrderFile, type PickedFile } from './order-files';

const words = copy.files;

const iconFor = (contentType: string) =>
  contentType.startsWith('image/')
    ? 'image-outline'
    : contentType.startsWith('video/')
      ? 'videocam-outline'
      : contentType.startsWith('audio/')
        ? 'musical-notes-outline'
        : 'document-outline';

/** A file in the brief or a delivery: tap to open it with a fresh link from the server. */
export function FileRow({
  orderId,
  file,
  testID,
}: {
  orderId: string;
  file: ServiceFile;
  testID: string;
}) {
  const { colors } = useTheme();
  const [opening, setOpening] = useState(false);

  async function open() {
    setOpening(true);
    try {
      await openOrderFile(orderId, file);
    } catch (error) {
      toast.show(errorMessage(error, words.cantOpen), 'error');
    } finally {
      setOpening(false);
    }
  }

  return (
    <Pressable
      onPress={() => void open()}
      disabled={opening}
      accessibilityRole="button"
      accessibilityLabel={words.open(file.fileName)}
      accessibilityState={{ busy: opening }}
      className="min-h-14 flex-row items-center gap-3 rounded-md border border-border px-3 py-2 active:bg-surface-muted"
      testID={testID}>
      <Ionicons name={iconFor(file.contentType)} size={20} color={colors.text} accessible={false} />
      <View className="flex-1">
        <Text className="text-body text-text" numberOfLines={1}>
          {file.fileName}
        </Text>
        <Text className="text-caption text-text-muted">{formatBytes(file.sizeBytes)}</Text>
      </View>
      {opening ? (
        <ActivityIndicator size="small" color={colors.textMuted} />
      ) : (
        <Ionicons name="download-outline" size={20} color={colors.text} accessible={false} />
      )}
    </Pressable>
  );
}

type Pending = { key: number; file: PickedFile; failed: string | null };
let seq = 0;

/** Adds files to a brief or a delivery: each uploads on its own, with retry and remove. */
export function FilePickerField({
  orderId,
  purpose,
  files,
  max,
  onChange,
  onBusy,
  testID,
}: {
  orderId: string;
  purpose: ServiceFileUploadRequest['purpose'];
  files: ServiceFile[];
  max: number;
  onChange: (files: ServiceFile[]) => void;
  /** True while something is still uploading. */
  onBusy?: (busy: boolean) => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const [pending, setPending] = useState<Pending[]>([]);
  // Uploads can finish out of order: always add to the latest list.
  const latest = useRef(files);
  useEffect(() => {
    latest.current = files;
  }, [files]);
  const removed = useRef(new Set<number>());
  const busy = pending.some((p) => !p.failed);
  useEffect(() => onBusy?.(busy), [busy, onBusy]);
  const room = max - files.length - pending.length;

  async function send(p: Pending) {
    try {
      const uploaded = await uploadOrderFile(orderId, purpose, p.file);
      setPending((all) => all.filter((x) => x.key !== p.key));
      if (removed.current.has(p.key)) return;
      latest.current = [...latest.current, uploaded];
      onChange(latest.current);
    } catch (error) {
      setPending((all) =>
        all.map((x) => (x.key === p.key ? { ...x, failed: errorMessage(error) } : x)),
      );
    }
  }

  async function add() {
    const picked = await pickOrderFiles(room);
    const rows = picked.map((file) => ({ key: ++seq, file, failed: null }));
    setPending((all) => [...all, ...rows]);
    rows.forEach((row) => void send(row));
  }

  function retry(p: Pending) {
    const again = { ...p, failed: null };
    setPending((all) => all.map((x) => (x.key === p.key ? again : x)));
    void send(again);
  }

  return (
    <View className="gap-2" testID={testID}>
      {files.map((f, i) => (
        <View
          key={f.id}
          className="min-h-14 flex-row items-center gap-3 rounded-md border border-border pl-3"
          testID={`${testID}-file-${i}`}>
          <Ionicons
            name={iconFor(f.contentType)}
            size={20}
            color={colors.text}
            accessible={false}
          />
          <View className="flex-1 py-2">
            <Text className="text-body text-text" numberOfLines={1}>
              {f.fileName}
            </Text>
            <Text className="text-caption text-text-muted">{formatBytes(f.sizeBytes)}</Text>
          </View>
          <IconButton
            icon="close"
            accessibilityLabel={words.remove(f.fileName)}
            onPress={() => onChange(files.filter((x) => x.id !== f.id))}
            testID={`${testID}-file-${i}-remove`}
          />
        </View>
      ))}
      {pending.map((p) => (
        <View
          key={p.key}
          className="min-h-14 flex-row items-center gap-3 rounded-md border border-border pl-3"
          testID={`${testID}-pending`}>
          {p.failed ? (
            <Ionicons name="alert-circle" size={20} color={colors.error} accessible={false} />
          ) : (
            <ActivityIndicator size="small" color={colors.textMuted} />
          )}
          <View className="flex-1 gap-1 py-2">
            <Text className="text-body text-text" numberOfLines={1}>
              {p.file.name}
            </Text>
            <Text className={p.failed ? 'text-caption text-error' : 'text-caption text-text-muted'}>
              {p.failed ?? words.uploading}
            </Text>
          </View>
          {p.failed ? (
            <Button
              label={words.retry}
              size="sm"
              variant="ghost"
              onPress={() => retry(p)}
              testID={`${testID}-retry`}
            />
          ) : null}
          <IconButton
            icon="close"
            accessibilityLabel={words.remove(p.file.name)}
            onPress={() => {
              removed.current.add(p.key);
              setPending((all) => all.filter((x) => x.key !== p.key));
            }}
            testID={`${testID}-pending-remove`}
          />
        </View>
      ))}
      {room > 0 ? (
        <Button
          label={copy.briefForm.addFile}
          variant="secondary"
          size="sm"
          icon={<Ionicons name="attach-outline" size={16} color={colors.text} />}
          onPress={() => void add()}
          className="self-start"
          testID={`${testID}-add`}
        />
      ) : null}
    </View>
  );
}
