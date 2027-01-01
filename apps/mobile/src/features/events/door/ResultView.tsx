import Ionicons from '@expo/vector-icons/Ionicons';
import { spacing } from '@nexa/ui';
import { useEffect, type ComponentProps } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { doorCopy } from './copy';
import type { DoorResult } from './offline-check';

const words = doorCopy.scan;
/** Long enough to read a name, short enough for a queue. Only a "yes" goes by itself. */
const YES_MS = 2500;

const LOOK: Record<
  DoorResult['outcome'],
  { fill: string; icon: ComponentProps<typeof Ionicons>['name'] }
> = {
  valid: { fill: 'bg-success', icon: 'checkmark-circle' },
  already_used: { fill: 'bg-warning', icon: 'alert-circle' },
  revoked: { fill: 'bg-error', icon: 'close-circle' },
  wrong_event: { fill: 'bg-error', icon: 'calendar' },
  invalid: { fill: 'bg-error', icon: 'close-circle' },
};

/** The whole screen in one colour, with an icon and words: readable from arm's length. */
export function ResultView({ result: r, onNext }: { result: DoorResult; onNext: () => void }) {
  const { colors } = useTheme();
  const look = LOOK[r.outcome];
  const seat = [r.tier, r.seat].filter(Boolean).join(' · ');
  const spoken = [r.title, r.name, seat, r.message].filter(Boolean).join('. ');
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);
  useEffect(() => {
    if (r.outcome !== 'valid') return;
    const timer = setTimeout(onNext, YES_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per result
  }, [r]);
  return (
    <View className={`absolute inset-0 ${look.fill}`} testID={`door-result-${r.outcome}`}>
      <SafeAreaView className="flex-1">
        <View className="flex-1 items-center justify-center gap-3 px-5">
          <Ionicons
            name={look.icon}
            size={spacing[32]}
            color={colors.textInverse}
            accessible={false}
          />
          <Text
            accessibilityRole="header"
            variant="title"
            className="text-center text-text-inverse"
            testID="door-result-title">
            {r.title}
          </Text>
          {r.name ? (
            <Text
              variant="heading"
              className="text-center text-text-inverse"
              testID="door-result-name">
              {r.name}
            </Text>
          ) : null}
          {seat ? (
            <Text className="text-center text-body-lg text-text-inverse" testID="door-result-seat">
              {seat}
            </Text>
          ) : null}
          <Text className="text-center text-body text-text-inverse" testID="door-result-message">
            {r.message}
          </Text>
        </View>
        <View className="gap-3 px-5 pb-4">
          {r.offline ? (
            <Text
              className="text-center text-caption text-text-inverse"
              testID="door-result-offline">
              {words.offline}
            </Text>
          ) : null}
          {/* The button's own fill is see-through: this keeps its words readable on any colour. */}
          <View className="rounded-full bg-surface">
            <Button
              label={words.next}
              variant="ghost"
              fullWidth
              onPress={onNext}
              testID="door-result-next"
            />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
