import { View } from 'react-native';

import { copy } from './copy';

import { Text } from '@/components';

/** Shown on every document the server marks `draft` (until the lawyer delivers). */
export function DraftBanner({ testID = 'legal-draft-banner' }: { testID?: string }) {
  return (
    <View
      className="gap-1 rounded-md border border-warning bg-warning-bg p-3"
      accessibilityRole="alert"
      accessibilityLabel={`${copy.draftBanner}. ${copy.draftBody}`}
      testID={testID}>
      <Text className="text-sm font-display text-warning">{copy.draftBanner}</Text>
      <Text className="text-xs text-text">{copy.draftBody}</Text>
    </View>
  );
}
