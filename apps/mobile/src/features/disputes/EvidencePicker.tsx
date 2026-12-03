import Ionicons from '@expo/vector-icons/Ionicons';
import { EVIDENCE_MAX_FILES } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import type { EvidenceState } from './use-evidence';

/** Evidence photos: thumbnails with upload progress, Try again, Remove, and Add photo. */
export function EvidencePicker({
  evidence,
  label,
  testID = 'evidence',
}: {
  evidence: EvidenceState;
  label?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="gap-2" testID={testID}>
      {label ? <Text className="text-sm text-text">{label}</Text> : null}
      <View className="flex-row flex-wrap gap-2">
        {evidence.items.map((item, i) => (
          <View key={item.key} className="w-20 gap-1" testID={`${testID}-item-${i}`}>
            <View className="h-20 w-20 overflow-hidden rounded-md bg-surface-muted">
              <Image
                source={{ uri: item.localUri }}
                style={{ width: '100%', height: '100%' }}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
              <Pressable
                onPress={() => evidence.remove(item.key)}
                accessibilityRole="button"
                accessibilityLabel={copy.evidence.remove}
                hitSlop={8}
                testID={`${testID}-item-${i}-remove`}
                className="absolute right-1 top-1 rounded-full bg-surface p-0.5">
                <Ionicons name="close" size={14} color={colors.text} />
              </Pressable>
            </View>
            {item.status === 'uploading' ? (
              <Text className="text-xs text-text-muted" testID={`${testID}-item-${i}-progress`}>
                {copy.evidence.uploading(Math.round(item.progress * 100))}
              </Text>
            ) : item.status === 'failed' ? (
              <View className="gap-0.5">
                <Text className="text-xs text-error" testID={`${testID}-item-${i}-error`}>
                  {item.canRetry ? copy.evidence.failed : item.message}
                </Text>
                {item.canRetry ? (
                  <Pressable
                    onPress={() => evidence.retry(item.key)}
                    accessibilityRole="button"
                    testID={`${testID}-item-${i}-retry`}>
                    <Text className="text-xs font-display text-text underline">
                      {copy.evidence.retry}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <Ionicons
                name="checkmark-circle"
                size={14}
                color={colors.success}
                accessibilityLabel="Uploaded"
                testID={`${testID}-item-${i}-done`}
              />
            )}
          </View>
        ))}
        {!evidence.full ? (
          <Pressable
            onPress={() => void evidence.add()}
            accessibilityRole="button"
            accessibilityLabel={copy.evidence.add}
            testID={`${testID}-add`}
            className="h-20 w-20 items-center justify-center gap-1 rounded-md border border-dashed border-border-strong">
            <Ionicons name="camera-outline" size={20} color={colors.textMuted} />
            <Text className="text-xs text-text-muted">{copy.evidence.add}</Text>
          </Pressable>
        ) : null}
      </View>
      <Text className="text-xs text-text-subtle">{copy.evidence.limit(EVIDENCE_MAX_FILES)}</Text>
      {evidence.pickError ? (
        <Text className="text-xs text-error" testID={`${testID}-pick-error`}>
          {evidence.pickError}
        </Text>
      ) : null}
    </View>
  );
}
