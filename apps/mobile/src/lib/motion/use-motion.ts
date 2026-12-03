import {
  easing as easingTokens,
  motion as motionTokens,
  motionDuration,
  spring as springTokens,
} from '@nexa/ui';
import { useMemo } from 'react';
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  FadeOutUp,
  ReduceMotion,
  SlideInDown,
  useReducedMotion,
  ZoomIn,
  type WithSpringConfig,
  type WithTimingConfig,
} from 'react-native-reanimated';

import { useMotionPreview } from './motion-preview';

export type DurationName = keyof typeof motionDuration;
export type EasingName = keyof typeof easingTokens;
export type SpringName = keyof typeof springTokens;

/** Ways a view can come in or go out. With Reduce Motion every one becomes a quick fade. */
export type EnterKind = 'fade' | 'fadeUp' | 'fadeDown' | 'slideUp' | 'pop';
export type ExitKind = 'fade' | 'fadeUp';

const bezier = (name: EasingName) => {
  const [x1, y1, x2, y2] = easingTokens[name];
  return Easing.bezier(x1, y1, x2, y2);
};

/**
 * Timing config from the motion tokens. `reduceMotion: Never` because WE decide what runs
 * under Reduce Motion (quick crossfades still play); Reanimated would otherwise skip them.
 */
export function timingConfig(d: DurationName = 'short', e: EasingName = 'out'): WithTimingConfig {
  return { duration: motionDuration[d], easing: bezier(e), reduceMotion: ReduceMotion.Never };
}

export function springConfig(name: SpringName = 'snappy'): WithSpringConfig {
  return { ...springTokens[name], reduceMotion: ReduceMotion.Never };
}

function enterBuilder(kind: EnterKind, reduced: boolean, delay = 0) {
  if (reduced || kind === 'fade') {
    return FadeIn.duration(motionDuration.short).delay(delay).reduceMotion(ReduceMotion.Never);
  }
  const ease = bezier('out');
  switch (kind) {
    case 'fadeUp':
      return FadeInDown.duration(motionDuration.medium)
        .easing(ease)
        .delay(delay)
        .reduceMotion(ReduceMotion.Never);
    case 'fadeDown':
      return FadeInUp.duration(motionDuration.medium)
        .easing(ease)
        .delay(delay)
        .reduceMotion(ReduceMotion.Never);
    case 'slideUp':
      return SlideInDown.springify()
        .stiffness(springTokens.gentle.stiffness)
        .damping(springTokens.gentle.damping)
        .delay(delay)
        .reduceMotion(ReduceMotion.Never);
    case 'pop':
      return ZoomIn.springify()
        .stiffness(springTokens.snappy.stiffness)
        .damping(springTokens.snappy.damping)
        .delay(delay)
        .reduceMotion(ReduceMotion.Never);
  }
}

function exitBuilder(kind: ExitKind, reduced: boolean) {
  if (reduced || kind === 'fade') {
    return FadeOut.duration(motionDuration.micro).reduceMotion(ReduceMotion.Never);
  }
  return FadeOutUp.duration(motionDuration.short)
    .easing(bezier('in'))
    .reduceMotion(ReduceMotion.Never);
}

/** True when the phone asks for less motion (or the Components screen previews it). */
export function useReducedMotionSetting(): boolean {
  const system = useReducedMotion();
  const preview = useMotionPreview((s) => s.preview);
  return preview === 'system' ? system : preview === 'reduce';
}

/**
 * The one way to animate. Every animation in the app goes through this, so Reduce Motion is
 * honoured everywhere: no scaling, spinning, sliding, sheen sweeps or confetti, only quick
 * crossfades. Animate transform and opacity only, on the UI thread.
 */
export function useMotion() {
  const reduced = useReducedMotionSetting();
  return useMemo(
    () => ({
      reduced,
      timing: timingConfig,
      spring: springConfig,
      /** Scale for pressed things: 1 (no scaling) with Reduce Motion */
      pressScale: reduced ? 1 : motionTokens.pressScale,
      /** Shake distance for errors: 0 with Reduce Motion */
      shake: reduced ? 0 : motionTokens.shakeDistance,
      /** Whether decorative sweeps and bursts (sheen, shimmer, confetti) may run */
      decorative: !reduced,
      entering: (kind: EnterKind = 'fade', delay = 0) => enterBuilder(kind, reduced, delay),
      exiting: (kind: ExitKind = 'fade') => exitBuilder(kind, reduced),
      /**
       * Light staggered fade-up for the first few items of a list (max 6, 30 ms apart).
       * Returns undefined for later items: nothing animates while scrolling long lists.
       */
      stagger: (index: number) =>
        index < motionTokens.staggerMaxItems
          ? enterBuilder('fadeUp', reduced, index * motionTokens.staggerStep)
          : undefined,
    }),
    [reduced],
  );
}

export type Motion = ReturnType<typeof useMotion>;
