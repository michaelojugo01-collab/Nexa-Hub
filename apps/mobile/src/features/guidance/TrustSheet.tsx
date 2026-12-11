import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { Button, Sheet, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { guidanceCopy as copy } from './copy';
import { useExplainers } from './use-explainers';

const ICONS: Record<string, ComponentProps<typeof Ionicons>['name']> = {
  pay: 'lock-closed-outline',
  library: 'library-outline',
  refund: 'refresh-outline',
  help: 'chatbubble-ellipses-outline',
};

/**
 * "How buying works": shown before a person's first buy (then `sheet:how-buying-works` is
 * seen), and from Help any time. Text and the refund window come from the server. One button
 * that goes straight on to the buy sheet.
 */
export function TrustSheet({
  visible,
  onContinue,
  onClose,
  actionLabel,
  testID = 'trust-sheet',
}: {
  visible: boolean;
  onContinue: () => void;
  onClose: () => void;
  /** Help shows "Close" instead of the server's "Got it, continue". */
  actionLabel?: string;
  testID?: string;
}) {
  const theme = useTheme();
  const sheet = useExplainers().data?.trustSheet;
  return (
    <Sheet visible={visible} onClose={onClose} title={sheet?.title} testID={testID}>
      <View className="gap-4 pb-2">
        {sheet?.points.map((p) => (
          <View key={p.id} className="flex-row gap-3" testID={`${testID}-${p.id}`}>
            <View className="h-10 w-10 items-center justify-center rounded-full bg-surface-muted">
              <Ionicons
                name={ICONS[p.id] ?? 'information-circle-outline'}
                size={20}
                color={theme.colors.text}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
            </View>
            <View className="flex-1 gap-0.5">
              <Text className="text-base text-text">{p.title}</Text>
              <Text className="text-sm text-text-muted">{p.body}</Text>
            </View>
          </View>
        ))}
        <Button
          label={actionLabel ?? sheet?.action ?? copy.gotIt}
          onPress={onContinue}
          testID={`${testID}-continue`}
        />
      </View>
    </Sheet>
  );
}
