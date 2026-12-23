import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Reanimated from 'react-native-reanimated';

import { IconButton, Text } from '@/components';
import { fillTipText } from '@/lib/guidance/rules';
import { useGuidance } from '@/lib/guidance/store';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { guidanceCopy as copy } from './copy';
import { dismissTip, useTipWhen } from './guide';
import { useExplainers } from './use-explainers';

/**
 * An inline tip: a small card in the page (or inside a sheet it belongs to). Triggered like
 * any tip and shown only when the guidance rules pick it; dismissed means never again.
 * `visitId` is the screen's (useGuideScreen); leave it out inside a sheet to use the visit
 * the sheet opened over.
 */
export function InlineTip({
  tipId,
  visitId,
  when = true,
  vars,
  className,
  testID,
}: {
  tipId: string;
  visitId?: number | null;
  when?: boolean;
  vars?: Record<string, string>;
  className?: string;
  testID?: string;
}) {
  const current = useGuidance((s) => s.visit?.id ?? null);
  useTipWhen(visitId === undefined ? current : visitId, tipId, when, vars);
  const shown = useGuidance((s) => s.active?.tipId === tipId);
  const tip = useExplainers().data?.tips.find((t) => t.id === tipId);
  const m = useMotion();
  const text = tip ? fillTipText(tip.text, vars) : '';

  useEffect(() => {
    if (shown && text) AccessibilityInfo.announceForAccessibility(text);
  }, [shown, text]);

  if (!shown || !tip) return null;
  return (
    <Reanimated.View entering={m.entering('fade')} className={className}>
      <TipCard text={text} onDismiss={() => dismissTip(tipId)} testID={testID ?? `tip-${tipId}`} />
    </Reanimated.View>
  );
}

/** How an inline tip looks: a bulb, the server's words and a close button. */
export function TipCard({
  text,
  onDismiss,
  testID,
}: {
  text: string;
  onDismiss: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      className="flex-row items-center gap-3 rounded-lg border border-border-strong bg-surface-raised py-1 pl-4"
      testID={testID}>
      <Ionicons
        name="bulb-outline"
        size={20}
        color={colors.text}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Text className="flex-1 py-2 text-sm text-text">{text}</Text>
      <IconButton
        icon="close"
        accessibilityLabel={copy.dismissTip}
        onPress={onDismiss}
        testID={`${testID}-dismiss`}
      />
    </View>
  );
}
