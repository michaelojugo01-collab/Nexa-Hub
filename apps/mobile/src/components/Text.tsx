import { typeScale, type TypeVariant } from '@nexa/ui';
import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { cn } from '@/lib/cn';

type InterfaceVariant = Exclude<TypeVariant, 'accentXl' | 'accent' | 'accentSm'>;

export type TextTone =
  'default' | 'muted' | 'subtle' | 'inverse' | 'accent' | 'success' | 'warning' | 'error' | 'info';

const toneClass: Record<TextTone, string> = {
  default: 'text-text',
  muted: 'text-text-muted',
  subtle: 'text-text-subtle',
  inverse: 'text-text-inverse',
  accent: 'text-accent-text',
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-error',
  info: 'text-info',
};

/** Style without fontWeight: Nexa Bogle has one weight (see packages/ui/fonts/README.md). */
type SafeTextStyle = Omit<TextStyle, 'fontWeight' | 'fontFamily'>;

export type TextProps = Omit<RNTextProps, 'style'> & {
  /**
   * hero, display, title, heading, subheading, label, overline: Nexa Bogle capitals
   * (interface text, numbers). bodyLg, body, bodySm, caption: the phone's font (long and
   * user-written text). Default: body.
   */
  variant?: InterfaceVariant;
  tone?: TextTone;
  className?: string;
  style?: SafeTextStyle | SafeTextStyle[];
};

/** Variant → classes (size, line height, letter spacing, family). Written out in full so
 * Tailwind finds them when it scans the source. */
const variantClass: Record<InterfaceVariant, string> = {
  hero: 'font-display text-hero',
  display: 'font-display text-display',
  title: 'font-display text-title',
  heading: 'font-display text-heading',
  subheading: 'font-display text-subheading',
  label: 'font-display text-label',
  overline: 'font-display text-overline',
  bodyLg: 'text-body-lg',
  body: 'text-body',
  bodySm: 'text-body-sm',
  caption: 'text-caption',
};

export function textClass(variant: InterfaceVariant) {
  return variantClass[variant];
}

/** Size classes → the type style they belong to (for the text-size cap). */
const SIZE_SCALE: Record<string, InterfaceVariant> = {
  'text-hero': 'hero',
  'text-display': 'display',
  'text-title': 'title',
  'text-heading': 'heading',
  'text-subheading': 'subheading',
  'text-label': 'label',
  'text-overline': 'overline',
  'text-body-lg': 'bodyLg',
  'text-body': 'body',
  'text-body-sm': 'bodySm',
  'text-caption': 'caption',
  // Older size classes, by size: small ones read like body text, large ones like headings.
  'text-xs': 'caption',
  'text-sm': 'bodySm',
  'text-base': 'body',
  'text-lg': 'subheading',
  'text-xl': 'heading',
  'text-2xl': 'title',
  'text-3xl': 'display',
};
const BODY_LARGE: Partial<Record<string, InterfaceVariant>> = {
  'text-lg': 'bodyLg',
  'text-xl': 'bodyLg',
};
/** The type style a className asks for (by its size class), or undefined. */
export function variantFromClass(className: string | undefined): InterfaceVariant | undefined {
  if (!className) return undefined;
  const classes = className.split(/\s+/);
  const size = classes.find((c) => c in SIZE_SCALE);
  if (!size) return undefined;
  if (!classes.includes('font-display') && BODY_LARGE[size]) return BODY_LARGE[size];
  return SIZE_SCALE[size];
}

/**
 * The app's text. Size, line height and letter spacing come from the type scale; the phone's
 * text-size setting is honoured up to a cap per style, so big type doesn't break layouts.
 * With a `variant`, its classes are added. Without one, nothing is added: the classes in
 * `className` decide the look, and the cap follows their size class (body's cap if none).
 */
export function Text({ variant, tone, className, maxFontSizeMultiplier, ...rest }: TextProps) {
  const style = variant ?? variantFromClass(className) ?? 'body';
  return (
    <RNText
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? typeScale[style].maxScale}
      className={cn(
        variant ? textClass(variant) : '',
        variant || tone ? toneClass[tone ?? 'default'] : '',
        className,
      )}
      {...rest}
    />
  );
}
