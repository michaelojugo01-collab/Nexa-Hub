import Ionicons from '@expo/vector-icons/Ionicons';
import type { LibraryItem } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';

import { Badge, Text } from '@/components';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { useDownload } from './downloads';
import {
  downloadsLeftWords,
  kindIcon,
  progressWords,
  reportStatusWords,
  statusWords,
} from './library-ui';

/** One library item: cover, title, seller, type, progress, download status, expiry. */
export function LibraryItemRow({
  item,
  onPress,
  onMore,
}: {
  item: LibraryItem;
  onPress: () => void;
  onMore?: () => void;
}) {
  const { colors } = useTheme();
  const download = useDownload(item.id);
  const active = item.status === 'active';
  const progress = active ? progressWords(item.progress) : null;
  const status = statusWords(item);
  const downloadWords = !download
    ? item.downloads && active
      ? downloadsLeftWords(item.downloads)
      : null
    : download.status === 'done'
      ? 'Downloaded'
      : download.status === 'downloading'
        ? `Downloading ${Math.round((download.bytesWritten / Math.max(1, download.totalBytes)) * 100)}%`
        : download.status === 'paused'
          ? 'Download paused'
          : 'Download failed';

  return (
    <View
      className="flex-row items-center gap-3 border-b border-border px-5 py-3"
      testID={`library-row-${item.id}`}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.product.title}`}
        className="flex-1 flex-row items-center gap-3">
        {item.product.imageUrl ? (
          <Image
            source={{ uri: item.product.imageUrl }}
            contentFit="cover"
            className={cn('h-16 w-16 rounded-md bg-surface-muted', !active && 'opacity-50')}
            accessible={false}
          />
        ) : (
          <View
            className={cn(
              'h-16 w-16 items-center justify-center rounded-md bg-surface-muted',
              !active && 'opacity-50',
            )}>
            <Ionicons name={kindIcon[item.contentKind]} size={22} color={colors.textMuted} />
          </View>
        )}
        <View className="flex-1 gap-0.5">
          <Text className="text-sm font-display text-text" numberOfLines={2}>
            {item.product.title}
          </Text>
          <Text className="text-xs text-text-muted" numberOfLines={1}>
            {item.product.store.name} · {item.product.typeName}
          </Text>
          <View className="mt-1 flex-row flex-wrap items-center gap-2">
            {status ? (
              <Badge
                label={status}
                variant={active || item.status === 'revoked' ? 'neutral' : 'warning'}
                icon={item.status === 'revoked' ? 'arrow-undo' : undefined}
                testID={`library-row-${item.id}-status`}
              />
            ) : null}
            {progress ? (
              <Text className="text-xs text-text" testID={`library-row-${item.id}-progress`}>
                {progress}
              </Text>
            ) : null}
            {downloadWords ? (
              <Text className="text-xs text-text-muted" testID={`library-row-${item.id}-download`}>
                {downloadWords}
              </Text>
            ) : null}
          </View>
          {item.report ? (
            <Text className="text-xs text-text-muted" testID={`library-row-${item.id}-report`}>
              {reportStatusWords[item.report.status]}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {onMore ? (
        <Pressable
          onPress={onMore}
          accessibilityRole="button"
          accessibilityLabel={`More for ${item.product.title}`}
          hitSlop={8}
          testID={`library-row-${item.id}-more`}
          className="px-2 py-2">
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}
