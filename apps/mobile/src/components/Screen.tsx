import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';

import { cn } from '@/lib/cn';

type ScreenProps = {
  children: ReactNode;
  /** Wrap content in a ScrollView. Leave false for screens that render their own list. */
  scroll?: boolean;
  /** Safe-area edges to pad. Tab screens skip 'bottom' because the tab bar handles it. */
  edges?: Edge[];
  /** Adds the standard horizontal page padding (20). */
  padded?: boolean;
  /**
   * The screen's main action(s), pinned to the bottom in the thumb zone, above the keyboard.
   * One primary; anything else quieter.
   */
  footer?: ReactNode;
  className?: string;
  testID?: string;
  accessibilityLabel?: string;
};

/** Safe-area page wrapper. Every screen starts with this. Content never touches the edges. */
export function Screen({
  children,
  scroll = false,
  edges = ['top'],
  padded = true,
  footer,
  className,
  testID,
  accessibilityLabel,
}: ScreenProps) {
  const inner = cn('flex-1', padded && 'px-5', className);

  const body = scroll ? (
    <ScrollView
      className="flex-1"
      contentContainerClassName={cn(padded && 'px-5', 'pb-8', className)}
      accessibilityLabel={accessibilityLabel}
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View className={inner} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );

  return (
    <SafeAreaView edges={edges} className="flex-1 bg-bg" testID={testID}>
      {footer ? (
        <KeyboardAvoidingView
          className="flex-1"
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {body}
          <BottomBar>{footer}</BottomBar>
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

/**
 * The thumb-zone action area: a hairline, then the actions, full width, 20 from the edges.
 * Use through `Screen footer`, or on its own under a list.
 */
export function BottomBar({
  children,
  safeBottom = false,
  className,
  testID,
}: {
  children: ReactNode;
  /** Pad for the home indicator (screens whose SafeAreaView doesn't already) */
  safeBottom?: boolean;
  className?: string;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      testID={testID}
      style={safeBottom ? { paddingBottom: Math.max(insets.bottom, 16) } : undefined}
      className={cn(
        'gap-3 border-t border-border bg-bg px-5 pt-3',
        !safeBottom && 'pb-4',
        className,
      )}>
      {children}
    </View>
  );
}
