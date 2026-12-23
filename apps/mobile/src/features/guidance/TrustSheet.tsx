import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { Button, Sheet, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { guidanceCopy as copy } from './copy';
import type { TrustKind } from './use-trust-gate';
import { useExplainers } from './use-explainers';

const ICONS: Record<string, ComponentProps<typeof Ionicons>['name']> = {
  pay: 'lock-closed-outline',
  library: 'library-outline',
  refund: 'refresh-outline',
  help: 'chatbubble-ellipses-outline',
  // R5 Part B: "How buying things works".
  held: 'shield-checkmark-outline',
  track: 'navigate-outline',
  return: 'return-down-back-outline',
};

/**
 * "How buying works": shown before a person's first buy (then `sheet:how-buying-works` is
 * seen), and from Help any time. Text and the refund window come from the server. One button
 * that goes straight on to the buy sheet. `kind="physical"` shows the server's "How buying things
 * works" (R5 Part B) instead.
 */
export function TrustSheet({
  visible,
  onContinue,
  onClose,
  actionLabel,
  kind = 'buying',
  testID = 'trust-sheet',
}: {
  visible: boolean;
  onContinue: () => void;
  onClose: () => void;
  /** Help shows "Close" instead of the server's "Got it, continue". */
  actionLabel?: string;
  kind?: TrustKind;
  testID?: string;
}) {
  const theme = useTheme();
  const data = useExplainers().data;
  const sheet = kind === 'physical' ? data?.physicalTrustSheet : data?.trustSheet;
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
