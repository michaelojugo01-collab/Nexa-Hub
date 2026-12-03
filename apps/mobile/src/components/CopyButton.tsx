import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable } from 'react-native';

import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { Button } from './Button';
import { Animated } from './internal/animated';
import { Text } from './Text';

const COPIED_MS = 2000;

type CopyButtonProps = {
  /** What goes on the clipboard */
  value: string;
  /** button: a secondary button ("Copy link" → "Copied"). inline: the value itself with a copy icon. */
  variant?: 'button' | 'inline';
  /** Button text (button variant) */
  label?: string;
  /** For the screen reader, e.g. "Copy reference NXH-123" */
  accessibilityLabel?: string;
  /** After copying (e.g. a toast) */
  onCopied?: () => void;
  className?: string;
  testID?: string;
};

/** Copies on tap; the icon turns into a check with "Copied" for two seconds. */
export function CopyButton({
  value,
  variant = 'button',
  label = 'Copy',
  accessibilityLabel,
  onCopied,
  className,
  testID,
}: CopyButtonProps) {
  const { colors } = useTheme();
  const m = useMotion();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    await Clipboard.setStringAsync(value);
    haptics.selection();
    setCopied(true);
    AccessibilityInfo.announceForAccessibility('Copied');
    onCopied?.();
  }

  const icon = (
    <Animated.View key={copied ? 'done' : 'copy'} entering={m.entering(copied ? 'pop' : 'fade')}>
      <Ionicons
        name={copied ? 'checkmark' : 'copy-outline'}
        size={16}
        color={variant === 'inline' ? colors.textMuted : colors.text}
        accessible={false}
      />
    </Animated.View>
  );

  if (variant === 'inline') {
    return (
      <Pressable
        onPress={copy}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? `Copy ${value}`}
        className={cn('min-h-12 flex-row items-center gap-2', className)}
        testID={testID}>
        <Text className="font-display text-label text-text">{value}</Text>
        {icon}
        {copied ? <Text className="text-caption text-text-muted">Copied</Text> : null}
      </Pressable>
    );
  }

  return (
    <Button
      label={copied ? 'Copied' : label}
      variant="secondary"
      icon={icon}
      onPress={copy}
      accessibilityLabel={accessibilityLabel ?? label}
      className={className}
      testID={testID}
    />
  );
}
