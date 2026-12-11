import type { Guide } from '@nexa/api-contract';
import { View } from 'react-native';

import { Sheet, Text } from '@/components';

/** One Help guide (the server's words): a summary and numbered steps. */
export function GuideSheet({
  guide,
  onClose,
  testID = 'guide-sheet',
}: {
  guide: Guide | null;
  onClose: () => void;
  testID?: string;
}) {
  return (
    <Sheet visible={!!guide} onClose={onClose} title={guide?.title} testID={testID}>
      <View className="gap-4 pb-2">
        <Text className="text-sm text-text-muted">{guide?.summary}</Text>
        {guide?.steps.map((step, i) => (
          <View key={i} className="flex-row gap-3" testID={`${testID}-step-${i}`}>
            <View className="h-8 w-8 items-center justify-center rounded-full bg-surface-muted">
              <Text className="font-display text-label text-text">{String(i + 1)}</Text>
            </View>
            <Text className="flex-1 text-body text-text">{step}</Text>
          </View>
        ))}
      </View>
    </Sheet>
  );
}
