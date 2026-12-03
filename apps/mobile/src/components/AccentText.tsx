import { fontFamily, typeScale } from '@nexa/ui';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { cn } from '@/lib/cn';

/**
 * The ONLY places Black Ops One may appear (owner's approval, 2026-12-03). Adding a place
 * needs the owner's yes: keep it under about five.
 * 'design-preview' is the Design tab on the dev-only Components screen.
 */
export type AccentPlace =
  'wordmark' | 'welcome' | 'purchase-success' | 'first-sale' | 'design-preview';

export type AccentTextProps = Omit<RNTextProps, 'style' | 'children'> & {
  place: AccentPlace;
  /** accentXl 40, accent 28, accentSm 24: never smaller (stencil faces break up) */
  size?: 'accentXl' | 'accent' | 'accentSm';
  tone?: 'default' | 'inverse' | 'onChrome';
  /** Plain text only: no nested styled text */
  children: string;
  className?: string;
};

const toneClass = {
  default: 'text-text',
  inverse: 'text-text-inverse',
  onChrome: 'text-on-chrome',
} as const;

/** Black Ops One, the single accent face. Not for body text, buttons, labels or prices. */
export function AccentText({
  place,
  size = 'accent',
  tone = 'default',
  className,
  children,
  ...rest
}: AccentTextProps) {
  const t = typeScale[size];
  return (
    <RNText
      accessibilityRole={place === 'wordmark' ? 'image' : 'header'}
      maxFontSizeMultiplier={t.maxScale}
      className={cn(toneClass[tone], className)}
      style={{
        fontFamily: fontFamily.accent,
        fontSize: t.size,
        lineHeight: t.lineHeight,
        letterSpacing: t.letterSpacing,
      }}
      {...rest}>
      {children}
    </RNText>
  );
}
