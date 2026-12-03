import Ionicons from '@expo/vector-icons/Ionicons';
import type { AnalyticsInsight } from '@nexa/api-contract';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

/** 1–3 tips the server wrote, dismissible (dismissal is stored on the server). */
export function InsightsStrip({
  insights,
  onDismiss,
  onOpen,
}: {
  insights: AnalyticsInsight[];
  onDismiss: (id: string) => void;
  onOpen: (metric: string) => void;
}) {
  const { colors } = useTheme();
  if (!insights.length) return null;
  return (
    <View className="gap-2 px-5 pt-3" testID="analytics-insights">
      {insights.map((i) => (
        <View
          key={i.id}
          className={cn(
            'flex-row items-start gap-2 rounded-md px-3 py-2',
            i.tone === 'warning'
              ? 'bg-warning-bg'
              : i.tone === 'positive'
                ? 'bg-success-bg'
                : 'bg-surface-muted',
          )}
          testID={`analytics-insight-${i.id}`}>
          <Ionicons
            name={i.tone === 'warning' ? 'alert-circle-outline' : 'bulb-outline'}
            size={18}
            color={i.tone === 'warning' ? colors.warning : colors.text}
          />
          <Pressable
            className="flex-1"
            onPress={i.metric ? () => onOpen(i.metric!) : undefined}
            disabled={!i.metric}
            accessibilityRole={i.metric ? 'button' : undefined}
            accessibilityLabel={i.text}>
            <Text className="text-sm text-text">{i.text}</Text>
          </Pressable>
          <Pressable
            onPress={() => onDismiss(i.id)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss tip"
            hitSlop={12}
            testID={`analytics-insight-${i.id}-dismiss`}>
            <Ionicons name="close" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
