import { useEffect, useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput } from 'react-native';
import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Text } from '@/components';
import { Animated } from '@/components/internal/animated';
import { ChromeGradient } from '@/components/internal/ChromeGradient';
import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';
import { useMotion } from '@/lib/motion/use-motion';

export const OTP_LENGTH = 6;

type OtpInputProps = {
  value: string;
  /** Number of digits (default 6; the app-lock PIN uses 4) */
  length?: number;
  /** Show dots instead of digits (PIN entry) */
  secure?: boolean;
  onChange: (code: string) => void;
  disabled?: boolean;
  error?: boolean;
  /** The code was accepted: the boxes flash chrome once before the screen moves on */
  success?: boolean;
  autoFocus?: boolean;
  testID?: string;
};

/**
 * Six visual boxes backed by one real TextInput, so paste and OS one-time-code autofill
 * (iOS `oneTimeCode`, Android `sms-otp`) fill every box at once.
 */
export function OtpInput({
  value,
  length = OTP_LENGTH,
  secure = false,
  onChange,
  disabled,
  error,
  success = false,
  autoFocus = true,
  testID,
}: OtpInputProps) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const digits = value.split('');
  const active = Math.min(value.length, length - 1);
  const m = useMotion();

  // Wrong code: one shake of the row (not with Reduce Motion) and one error buzz.
  const shakeX = useSharedValue(0);
  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.get() }] }));
  useEffect(() => {
    if (!error) return;
    haptics.error();
    if (!m.shake) return;
    const d = m.shake;
    shakeX.set(
      withSequence(
        withTiming(-d, { duration: 50 }),
        withTiming(d, { duration: 50 }),
        withTiming(-d / 2, { duration: 50 }),
        withTiming(0, { duration: 50 }),
      ),
    );
  }, [error, m.shake, shakeX]);

  return (
    <Pressable
      onPress={() => input.current?.focus()}
      disabled={disabled}
      accessible={false}
      className="relative">
      <Animated.View
        style={rowStyle}
        className="flex-row justify-between gap-2"
        importantForAccessibility="no-hide-descendants">
        {Array.from({ length }, (_, i) => (
          <OtpBox
            key={i}
            digit={digits[i] ? (secure ? '•' : digits[i]) : ''}
            state={
              error
                ? 'error'
                : success
                  ? 'success'
                  : !disabled && i === active
                    ? 'active'
                    : digits[i]
                      ? 'filled'
                      : 'empty'
            }
            disabled={disabled}
          />
        ))}
      </Animated.View>
      <TextInput
        ref={input}
        testID={testID}
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, length))}
        editable={!disabled}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        textContentType={secure ? 'none' : 'oneTimeCode'}
        autoComplete={secure ? 'off' : 'sms-otp'}
        secureTextEntry={secure}
        maxLength={length}
        caretHidden
        accessibilityLabel={secure ? `${length}-digit PIN` : `${length}-digit code`}
        accessibilityHint={value ? `${value.length} of ${length} digits entered` : undefined}
        accessibilityState={{ disabled }}
        className="absolute inset-0 text-transparent opacity-0"
      />
    </Pressable>
  );
}

type BoxState = 'empty' | 'filled' | 'active' | 'error' | 'success';

const border: Record<BoxState, string> = {
  empty: 'border-border',
  filled: 'border-border-strong',
  active: 'border-text',
  error: 'border-error',
  success: 'border-accent',
};

/** One box: pops gently when its digit arrives, flashes chrome on success. */
function OtpBox({
  digit,
  state,
  disabled,
}: {
  digit: string;
  state: BoxState;
  disabled?: boolean;
}) {
  const m = useMotion();
  const scale = useSharedValue(1);
  const flash = useSharedValue(0);
  const boxStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.get() }));

  useEffect(() => {
    if (!digit || m.reduced) return;
    scale.set(withSequence(withTiming(1.08, m.timing('micro')), withSpring(1, m.spring('snappy'))));
  }, [digit, m, scale]);

  useEffect(() => {
    if (state !== 'success') return;
    // Reduce Motion: a plain crossfade of the chrome (no sweep), which is still allowed.
    flash.set(withSequence(withTiming(1, m.timing('short')), withTiming(0, m.timing('medium'))));
  }, [state, m, flash]);

  return (
    <Animated.View
      style={boxStyle}
      className={cn(
        'h-14 flex-1 items-center justify-center overflow-hidden rounded-md border bg-surface',
        border[state],
        disabled && 'bg-surface-muted opacity-60',
      )}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, flashStyle]}>
        <ChromeGradient kind="chrome" style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Text className="font-display text-title text-text">{digit}</Text>
    </Animated.View>
  );
}
