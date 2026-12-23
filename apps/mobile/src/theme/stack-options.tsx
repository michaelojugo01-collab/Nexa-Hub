import { fontFamily, typeScale, type Theme } from '@nexa/ui';

import type { ReactNode } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ScreenHeader';

import { useTheme } from './ThemeProvider';

/** The part of the stack's header props we draw. */
type HeaderProps = {
  options: { title?: string; headerRight?: (props: { canGoBack: boolean }) => ReactNode };
  back?: unknown;
};

/** A stack's own header, drawn with the same `ScreenHeader` as every other screen. */
function StackHeader({ options, back }: HeaderProps) {
  return (
    <SafeAreaView edges={['top']} className="bg-bg">
      <ScreenHeader
        title={options.title || undefined}
        right={options.headerRight?.({ canGoBack: !!back })}
        testID="stack-header"
      />
    </SafeAreaView>
  );
}

/**
 * Native stack options that follow the theme: header colours and type, and the screen
 * background (no white flash behind screens in dark mode). Nested stacks don't inherit their
 * parent's options, so every Stack layout spreads these.
 */
export function stackOptions(theme: Theme) {
  const { colors } = theme;
  return {
    header: StackHeader,
    headerStyle: { backgroundColor: colors.bg },
    headerTintColor: colors.text,
    headerShadowVisible: false,
    headerTitleStyle: {
      fontFamily: fontFamily.display,
      fontSize: typeScale.subheading.size,
      color: colors.text,
    },
    contentStyle: { backgroundColor: colors.bg },
  };
}

export function useStackOptions() {
  return stackOptions(useTheme());
}
