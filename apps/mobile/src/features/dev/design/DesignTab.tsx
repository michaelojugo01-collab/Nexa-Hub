import Ionicons from '@expo/vector-icons/Ionicons';
import {
  easing,
  fontFamily,
  layout,
  motion,
  motionDuration,
  radius,
  spacing,
  spring,
  typeScale,
  type ThemeColors,
  type TypeVariant,
} from '@nexa/ui';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { AccentText, Button, PriceText, Text } from '@/components';
import { ChromeGradient } from '@/components/internal/ChromeGradient';
import { useElevation } from '@/theme/use-elevation';
import { useTheme } from '@/theme/ThemeProvider';

/* The Design tab of the dev-only Components screen: every token, both fonts, the glyph check
   and motion demos, previewed in dark and light. */

const GLYPHS = '₦ 0123456789 , . @ # % + − × " \' “ ” ‘ ’ – — …';
const NAMES = ['Adébáyọ̀ Olúwaṣẹ́un', 'Chínọ̀nsọ́ · Ìfẹ́ · Ṅnọ̀rọ̀', 'Ọ̀ṣun · Ẹ̀kọ́ · Àìná · Ńdùbúísí'];
const LONG_TITLE = 'Lagos Street Food Photography Pack (40 RAW photos, commercial licence)';

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View className="gap-4 border-b border-border py-8">
      <View className="gap-1">
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        {note ? (
          <Text variant="bodySm" tone="muted">
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Caption({ children }: { children: string }) {
  return (
    <Text variant="overline" tone="subtle">
      {children}
    </Text>
  );
}

function Fonts() {
  const bogleSizes = [12, 14, 16, 20, 24, 28, 36, 48];
  const bodySizes = [12, 14, 16, 17];
  return (
    <Section
      title="Fonts"
      note="Nexa Bogle (capitals only, one weight) for interface text and numbers. The phone's own font for long and user-written text. Black Ops One: the single accent, 24 and up.">
      <Caption>Nexa Bogle</Caption>
      {bogleSizes.map((size) => (
        <Text
          key={size}
          className="font-display text-text"
          style={{ fontSize: size, lineHeight: Math.round(size * 1.2) }}>
          {`${size} · Sell what you know ₦4,500`}
        </Text>
      ))}
      <Caption>System font (body)</Caption>
      {bodySizes.map((size) => (
        <Text key={size} style={{ fontSize: size, lineHeight: Math.round(size * 1.5) }}>
          {`${size} · A practical guide to pricing your first digital product.`}
        </Text>
      ))}
      <Caption>Black Ops One (AccentText only)</Caption>
      <AccentText place="design-preview" size="accentXl">
        NEXA HUB
      </AccentText>
      <AccentText place="design-preview" size="accent">
        Payment received!
      </AccentText>
      <AccentText place="design-preview" size="accentSm">
        Your first sale
      </AccentText>
      <Text variant="caption" tone="subtle">
        {`Interface family: ${fontFamily.display}. Accent: AccentText only. Body: system.`}
      </Text>
    </Section>
  );
}

function GlyphCheck() {
  return (
    <Section
      title="Glyph check"
      note="Every character below must render in the same font as its row, on Android and iOS. Anything Nexa Bogle lacks (emoji, Hausa hooked letters) falls back to the phone's font.">
      {(['display', 'body'] as const).map((family) => (
        <View key={family} className="gap-2">
          <Caption>{family === 'display' ? 'Nexa Bogle' : 'System font'}</Caption>
          <Text variant={family === 'display' ? 'heading' : 'bodyLg'}>{GLYPHS}</Text>
          {NAMES.map((n) => (
            <Text key={n} variant={family === 'display' ? 'heading' : 'bodyLg'}>
              {n}
            </Text>
          ))}
        </View>
      ))}
    </Section>
  );
}

function Legibility() {
  return (
    <Section
      title="Legibility 12 · 14 · 16"
      note="Check on a low-end Android phone (Tecno, Infinix, Samsung A): labels, helper text, prices, long titles, form values.">
      {[12, 14, 16].map((size) => (
        <View key={size} className="gap-2 rounded-lg border border-border p-4">
          <Caption>{`${size} px`}</Caption>
          <Text className="font-display text-text" style={{ fontSize: size, letterSpacing: 1 }}>
            ORDER STATUS · PAYOUT FRIDAY · 3 SALES
          </Text>
          <Text className="font-display text-text" style={{ fontSize: size }}>
            {`${LONG_TITLE} · ₦12,500.50`}
          </Text>
          <Text style={{ fontSize: size, lineHeight: size * 1.45 }} tone="muted">
            {`Helper: use 6 to 30 letters. ${LONG_TITLE}`}
          </Text>
          <Text style={{ fontSize: size }} tone="error">
            That code has expired. Ask for a new one.
          </Text>
        </View>
      ))}
    </Section>
  );
}

function Digits() {
  const amounts = [450000, 1200000, 111111, 25000000, 999999950];
  return (
    <Section
      title="Money alignment"
      note="Nexa Bogle's digits are all the same width, so right-aligned amounts line up.">
      {amounts.map((a) => (
        <View key={a} className="flex-row items-center justify-between">
          <Text variant="label" tone="muted">
            Total
          </Text>
          <PriceText amountKobo={a} size="lg" />
        </View>
      ))}
    </Section>
  );
}

const ROLE_GROUPS: { title: string; roles: (keyof ThemeColors)[] }[] = [
  {
    title: 'Base',
    roles: [
      'bg',
      'surface',
      'surfaceRaised',
      'surfaceMuted',
      'border',
      'borderStrong',
      'switchKnob',
    ],
  },
  { title: 'Text', roles: ['text', 'textMuted', 'textSubtle', 'textInverse'] },
  {
    title: 'Action and chrome',
    roles: ['primary', 'primaryPressed', 'accent', 'accentMuted', 'accentText'],
  },
  {
    title: 'Status (status only)',
    roles: ['success', 'successBg', 'warning', 'warningBg', 'error', 'errorBg', 'info', 'infoBg'],
  },
];

function Colours() {
  const { colors } = useTheme();
  return (
    <Section
      title="Colour roles"
      note="Black, white and chrome. Status colours only for status, always with an icon and text.">
      {ROLE_GROUPS.map((group) => (
        <View key={group.title} className="gap-2">
          <Caption>{group.title}</Caption>
          <View className="flex-row flex-wrap gap-3">
            {group.roles.map((role) => (
              <View key={role} className="w-24 gap-1">
                <View
                  className="h-12 rounded-md border border-border"
                  style={{ backgroundColor: colors[role] }}
                />
                <Text variant="caption">{role}</Text>
                <Text variant="caption" tone="subtle">
                  {colors[role]}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ))}
      <Caption>Status in use</Caption>
      {(
        [
          ['success', 'checkmark-circle', 'Payment confirmed'],
          ['warning', 'time', 'Payout is on hold'],
          ['error', 'alert-circle', 'Card was declined'],
          ['info', 'information-circle', 'Payouts go out on Fridays'],
        ] as const
      ).map(([status, icon, text]) => (
        <View
          key={status}
          className="flex-row items-center gap-3 rounded-md px-4 py-3"
          style={{ backgroundColor: colors[`${status}Bg`] }}>
          <Ionicons name={icon} size={20} color={colors[status]} />
          <Text variant="bodySm" tone={status}>
            {text}
          </Text>
        </View>
      ))}
    </Section>
  );
}

function Gradients() {
  return (
    <Section
      title="Chrome gradients"
      note="Two or three per screen at most, never in long lists. Flat fallback: the accent colour.">
      <Caption>Chrome</Caption>
      <ChromeGradient className="h-16 items-center justify-center rounded-lg">
        <AccentText place="design-preview" size="accentSm" tone="onChrome">
          NEXA HUB
        </AccentText>
      </ChromeGradient>
      <Caption>Sheen (over the primary button)</Caption>
      <View className="h-12 overflow-hidden rounded-full bg-primary">
        <ChromeGradient kind="sheen" className="absolute inset-0" />
        <View className="flex-1 items-center justify-center">
          <Text variant="label" tone="inverse">
            Pay ₦4,500
          </Text>
        </View>
      </View>
      <Caption>Premium surface</Caption>
      <ChromeGradient kind="premium" className="gap-1 rounded-lg border border-border p-5">
        <Text variant="overline" tone="muted">
          Available to pay out
        </Text>
        <Text variant="display" tone="accent">
          ₦128,450
        </Text>
      </ChromeGradient>
    </Section>
  );
}

const TYPE_ORDER: Exclude<TypeVariant, 'accentXl' | 'accent' | 'accentSm'>[] = [
  'hero',
  'display',
  'title',
  'heading',
  'subheading',
  'label',
  'overline',
  'bodyLg',
  'body',
  'bodySm',
  'caption',
];

function TypeScale() {
  return (
    <Section
      title="Type scale"
      note="Hierarchy from size, capitals, letter spacing and colour. Never weight.">
      {TYPE_ORDER.map((v) => {
        const t = typeScale[v];
        return (
          <View key={v} className="gap-1">
            <Text variant={v}>
              {typeScale[v].family === 'display'
                ? 'Your earnings ₦4,500'
                : 'Your earnings this week'}
            </Text>
            <Text variant="caption" tone="subtle">
              {`${v} · ${t.size}/${t.lineHeight} · +${t.letterSpacing} · max ×${t.maxScale}`}
            </Text>
          </View>
        );
      })}
    </Section>
  );
}

function SpacingRadius() {
  const steps = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16] as const;
  return (
    <Section
      title="Spacing and radius"
      note={`Screen padding ${layout.screenPadding}, between sections ${layout.sectionGap}, related items ${layout.itemGap}–${layout.groupGap}. Tap targets ≥ ${layout.minTapTarget}.`}>
      {steps.map((s) => (
        <View key={s} className="flex-row items-center gap-3">
          <Text variant="caption" tone="subtle" className="w-12">
            {`${spacing[s]}`}
          </Text>
          <View className="h-3 rounded-sm bg-accent" style={{ width: spacing[s] }} />
        </View>
      ))}
      <View className="flex-row flex-wrap gap-4">
        {(['sm', 'md', 'lg', 'xl', 'full'] as const).map((r) => (
          <View key={r} className="items-center gap-1">
            <View
              className="h-16 w-16 border border-border-strong bg-surface-muted"
              style={{ borderRadius: radius[r] }}
            />
            <Text variant="caption" tone="subtle">
              {r === 'full' ? 'full' : `${r} ${radius[r]}`}
            </Text>
          </View>
        ))}
      </View>
    </Section>
  );
}

function ElevationCard({ level }: { level: 0 | 1 | 2 | 3 }) {
  const style = useElevation(level);
  return (
    <View className="h-20 flex-1 justify-end rounded-lg p-3" style={style}>
      <Text variant="overline" tone="muted">
        {`Level ${level}`}
      </Text>
    </View>
  );
}

function Elevation() {
  return (
    <Section
      title="Elevation"
      note="Light: soft shadows. Dark: surface steps, a hairline and a faint top highlight.">
      <View className="flex-row gap-3">
        <ElevationCard level={0} />
        <ElevationCard level={1} />
      </View>
      <View className="flex-row gap-3">
        <ElevationCard level={2} />
        <ElevationCard level={3} />
      </View>
    </Section>
  );
}

function TimingDemo({ name, ms, curve }: { name: string; ms: number; curve: keyof typeof easing }) {
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const bezier = easing[curve];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play ${name}`}
      onPress={() => {
        x.set(
          withSequence(
            withTiming(160, {
              duration: ms,
              easing: Easing.bezier(bezier[0], bezier[1], bezier[2], bezier[3]),
            }),
            withTiming(0, {
              duration: ms,
              easing: Easing.bezier(easing.in[0], easing.in[1], easing.in[2], easing.in[3]),
            }),
          ),
        );
      }}
      className="min-h-12 justify-center gap-1">
      <Text variant="caption" tone="muted">{`${name} · ${ms} ms · ease-${curve}`}</Text>
      <Animated.View className="h-4 w-10 rounded-full bg-accent" style={style} />
    </Pressable>
  );
}

function SpringDemo({ name }: { name: keyof typeof spring }) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Press to feel the ${name} spring`}
      onPressIn={() => {
        scale.set(withSpring(motion.pressScale, spring[name]));
      }}
      onPressOut={() => {
        scale.set(withSpring(1, spring[name]));
      }}
      className="flex-1">
      <Animated.View
        className="h-14 items-center justify-center rounded-full bg-primary"
        style={style}>
        <Text variant="label" tone="inverse">
          {`Press · ${name}`}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

function Motion() {
  return (
    <Section
      title="Motion"
      note="Tap a row to play it. Transform and opacity only; nothing over 400 ms. Reduce Motion handling comes in Phase 2.">
      <TimingDemo name="micro (press, toggle)" ms={motionDuration.micro} curve="out" />
      <TimingDemo name="short (fades, small moves)" ms={motionDuration.short} curve="out" />
      <TimingDemo name="medium (sheets, cards)" ms={motionDuration.medium} curve="inOut" />
      <TimingDemo name="long (page-level, rare)" ms={motionDuration.long} curve="inOut" />
      <Caption>Springs</Caption>
      <View className="flex-row gap-3">
        <SpringDemo name="snappy" />
        <SpringDemo name="gentle" />
      </View>
      <Button label="Primary action" onPress={() => undefined} testID="design-primary" />
    </Section>
  );
}

/** Every design token in one place. Rendered inside a ThemeProvider set to the preview theme. */
export function DesignTab() {
  return (
    <View testID="design-tab">
      <Fonts />
      <GlyphCheck />
      <Legibility />
      <Digits />
      <Colours />
      <Gradients />
      <TypeScale />
      <SpacingRadius />
      <Elevation />
      <Motion />
    </View>
  );
}
