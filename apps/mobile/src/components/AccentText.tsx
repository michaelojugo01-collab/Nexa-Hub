import { fontFamily, typeScale } from '@nexa/ui';
import { useEffect } from 'react';
import { Text as RNText, View, type TextProps as RNTextProps } from 'react-native';
import Reanimated, {
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  ClipPath,
  Defs,
  G,
  LinearGradient as SvgLinearGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * The ONLY places Black Ops One may appear (owner's approval, 2026-12-03; 'level-up' with
 * R12, 2026-12-22). Adding a place
 * needs the owner's yes: keep it under about five.
 * 'design-preview' is the Design tab on the dev-only Components screen.
 */
export type AccentPlace =
  'wordmark' | 'welcome' | 'purchase-success' | 'first-sale' | 'level-up' | 'design-preview';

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

/** The wordmark inside a picture we draw (R12 Earner card): place `wordmark`, flat colour. */
export function WordmarkSvgText({
  x,
  y,
  size,
  fill,
}: {
  x: number;
  y: number;
  size: number;
  fill: string;
}) {
  return (
    <SvgText x={x} y={y} fill={fill} fontFamily={fontFamily.accent} fontSize={size}>
      NEXA HUB
    </SvgText>
  );
}

const AnimatedRect = Reanimated.createAnimatedComponent(Rect);

/**
 * The NEXA HUB wordmark (place: wordmark): Black Ops One in chrome on dark (ink on light),
 * with ONE slow light sweep when it first appears (not looping). Reduce Motion: no sweep.
 */
export function AccentWordmark({
  size = 'accentXl',
  sweep = true,
  testID,
}: {
  size?: 'accentXl' | 'accent';
  sweep?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const m = useMotion();
  const t = typeScale[size];
  const height = Math.round(t.lineHeight);
  const width = useSharedValue(0);
  const x = useSharedValue(-1);
  const band = t.size * 2;
  const g = theme.gradients.chrome;
  const dark = theme.name === 'dark';

  useEffect(() => {
    if (!sweep || !m.decorative) return;
    x.set(-1);
    // A beat after the screen settles, then one pass (~1.2 s).
    x.set(withDelay(400, withTiming(1, { ...m.timing('long', 'inOut'), duration: 1200 })));
  }, [sweep, m, x]);

  const bandProps = useAnimatedProps(() => ({
    x: -band + ((x.get() + 1) / 2) * (width.get() + band),
  }));

  const text = (fill: string) => (
    <SvgText
      x={0}
      y={t.size}
      fill={fill}
      fontFamily={fontFamily.accent}
      fontSize={t.size}
      letterSpacing={t.letterSpacing}>
      NEXA HUB
    </SvgText>
  );

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Nexa Hub"
      onLayout={(e) => width.set(e.nativeEvent.layout.width)}
      style={{ height }}
      testID={testID}>
      <Svg width="100%" height={height}>
        <Defs>
          <SvgLinearGradient id="wm-chrome" x1="0" y1="0" x2="1" y2="1">
            {g.colors.map((c, i) => (
              <Stop key={i} offset={g.locations?.[i] ?? i / (g.colors.length - 1)} stopColor={c} />
            ))}
          </SvgLinearGradient>
          <SvgLinearGradient id="wm-sheen" x1="0" y1="0" x2="1" y2="0">
            <Stop offset={0} stopColor={theme.colors.surfaceRaised} stopOpacity={0} />
            <Stop
              offset={0.5}
              stopColor={dark ? theme.colors.text : theme.colors.accent}
              stopOpacity={0.9}
            />
            <Stop offset={1} stopColor={theme.colors.surfaceRaised} stopOpacity={0} />
          </SvgLinearGradient>
          <ClipPath id="wm-clip">{text(theme.colors.text)}</ClipPath>
        </Defs>
        {text(dark ? 'url(#wm-chrome)' : theme.colors.text)}
        {sweep && m.decorative ? (
          <G clipPath="url(#wm-clip)">
            <AnimatedRect
              animatedProps={bandProps}
              y={0}
              width={band}
              height={height}
              fill="url(#wm-sheen)"
            />
          </G>
        ) : null}
      </Svg>
    </View>
  );
}
