import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

import { Text } from './Text';

export type TimelineItem = {
  id: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  /** Who and when. */
  meta: string;
  /** What they wrote, if anything. */
  note?: string | null;
  images?: { id: string; url: string; label: string }[];
};

/**
 * The one timeline (orders, services, problems, deliveries): what happened, in the order given,
 * with who and when. A record, not a conversation: no replies, no typing, no read receipts.
 */
export function EventTimeline({ items, testID }: { items: TimelineItem[]; testID: string }) {
  const { colors } = useTheme();
  return (
    <View testID={testID} accessibilityRole="list">
      {items.map((e, i) => (
        <View
          key={e.id}
          className="flex-row gap-3"
          accessible
          accessibilityLabel={[e.title, e.meta.replace(' · ', ', '), e.note]
            .filter(Boolean)
            .join(', ')}
          testID={`${testID}-${i}`}>
          <View className="items-center">
            <View className="h-8 w-8 items-center justify-center rounded-full bg-surface-muted">
              <Ionicons name={e.icon} size={16} color={colors.text} />
            </View>
            {i < items.length - 1 ? <View className="w-px flex-1 bg-border" /> : null}
          </View>
          <View className="flex-1 gap-1 pb-5">
            <Text className="text-body text-text" testID={`${testID}-${i}-type`}>
              {e.title}
            </Text>
            <Text className="text-caption text-text-muted" testID={`${testID}-${i}-meta`}>
              {e.meta}
            </Text>
            {e.note ? (
              <Text className="text-body-sm text-text" testID={`${testID}-${i}-note`}>
                {e.note}
              </Text>
            ) : null}
            {e.images?.length ? (
              <View className="flex-row flex-wrap gap-2">
                {e.images.map((image) => (
                  <View key={image.id} className="h-14 w-14 overflow-hidden rounded-sm">
                    <Image
                      source={{ uri: image.url }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      cachePolicy="none"
                      accessibilityLabel={image.label}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}
