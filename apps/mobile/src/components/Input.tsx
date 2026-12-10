import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { Animated } from './internal/animated';
import { Text } from './Text';

/** Keyboard, autofill and capitalisation presets. Props passed directly still win. */
export type InputKind =
  'text' | 'name' | 'email' | 'phone' | 'password' | 'amount' | 'url' | 'number';

const kinds: Record<InputKind, Partial<TextInputProps>> = {
  text: {},
  name: { autoComplete: 'name', textContentType: 'name', autoCapitalize: 'words' },
  email: {
    autoComplete: 'email',
    textContentType: 'emailAddress',
    keyboardType: 'email-address',
    autoCapitalize: 'none',
    autoCorrect: false,
  },
  phone: { autoComplete: 'tel', textContentType: 'telephoneNumber', keyboardType: 'phone-pad' },
  password: {
    autoComplete: 'password',
    textContentType: 'password',
    secureTextEntry: true,
    autoCapitalize: 'none',
    autoCorrect: false,
  },
  amount: { keyboardType: 'decimal-pad' },
  url: { keyboardType: 'url', textContentType: 'URL', autoCapitalize: 'none', autoCorrect: false },
  number: { keyboardType: 'number-pad' },
};

type InputProps = Omit<TextInputProps, 'className' | 'editable'> & {
  label: string;
  /** Error message. When set, the field is shown in the error state. */
  error?: string;
  /** Helper text shown under the field when there is no error */
  helper?: string;
  /** Fixed text before the field, e.g. "+234" */
  prefix?: string;
  /** Keyboard and autofill preset */
  kind?: InputKind;
  /** Shows a clear (×) button while focused and not empty. Needs `onChangeText`. */
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
  testID?: string;
};

/**
 * Text field. Focus: the border turns chrome over 150 ms. Helper and error lines fade in; a new
 * error shakes the field slightly (not with Reduce Motion) and gives an error buzz.
 * Password fields get a show/hide button.
 */
export function Input({
  label,
  error,
  helper,
  prefix,
  kind = 'text',
  clearable = false,
  disabled = false,
  className,
  testID,
  onFocus,
  onBlur,
  ...inputProps
}: InputProps) {
  const { colors } = useTheme();
  const m = useMotion();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const message = error ?? helper;
  const preset = kinds[kind];
  const secure = (inputProps.secureTextEntry ?? preset.secureTextEntry) === true;
  const showClear =
    clearable && focused && !disabled && !!inputProps.value && !inputProps.multiline;

  const ring = useSharedValue(0);
  const shakeX = useSharedValue(0);
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.get() }));
  const boxStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.get() }] }));

  useEffect(() => {
    ring.set(withTiming(focused && !error ? 1 : 0, m.timing('focus')));
  }, [focused, error, ring, m]);

  // A new error (none → some) shakes once and buzzes once; changing text doesn't repeat it.
  const hadError = useRef(!!error);
  useEffect(() => {
    if (error && !hadError.current) {
      haptics.error();
      if (m.shake) {
        const d = m.shake;
        shakeX.set(
          withSequence(
            withTiming(-d, { duration: 50 }),
            withTiming(d, { duration: 50 }),
            withTiming(-d / 2, { duration: 50 }),
            withTiming(0, { duration: 50 }),
          ),
        );
      }
    }
    hadError.current = !!error;
  }, [error, m.shake, shakeX]);

  return (
    <View className={cn('gap-2', className)} testID={testID}>
      <Text className="font-display text-label uppercase text-text-muted">{label}</Text>
      <Animated.View
        style={boxStyle}
        className={cn(
          'min-h-12 flex-row rounded-md border bg-surface',
          inputProps.multiline ? 'items-start' : 'items-center',
          error ? 'border-error' : 'border-border-strong',
          disabled && 'bg-surface-muted opacity-60',
        )}>
        {/* Focus ring: fades in over the border (opacity only, on the UI thread) */}
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { margin: -1 }, ringStyle]}
          className="rounded-md border-2 border-accent"
        />
        {prefix ? (
          <View className="flex-row items-center self-stretch pl-3">
            <Text
              testID={testID ? `${testID}-prefix` : undefined}
              className="text-body text-text-muted">
              {prefix}
            </Text>
            <View className="ml-2 h-6 w-px bg-border" />
          </View>
        ) : null}
        <TextInput
          testID={testID ? `${testID}-field` : undefined}
          accessibilityLabel={label}
          accessibilityHint={error ? `Error: ${error}` : helper}
          accessibilityState={{ disabled }}
          editable={!disabled}
          placeholderTextColor={colors.textSubtle}
          selectionColor={colors.accent}
          cursorColor={colors.text}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          className={cn(
            'min-h-12 flex-1 px-3 text-body text-text',
            // Room for a few lines, so people see it takes more than one.
            inputProps.multiline && 'min-h-24 py-3',
            prefix && 'pl-2',
          )}
          {...preset}
          {...inputProps}
          secureTextEntry={secure && !revealed}
        />
        {showClear ? (
          <Pressable
            onPress={() => inputProps.onChangeText?.('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Clear ${label}`}
            testID={testID ? `${testID}-clear` : undefined}
            className="h-12 w-10 items-center justify-center">
            <Ionicons name="close-circle" size={18} color={colors.textSubtle} />
          </Pressable>
        ) : null}
        {secure ? (
          <Pressable
            onPress={() => setRevealed((r) => !r)}
            accessibilityRole="button"
            accessibilityLabel={revealed ? `Hide ${label}` : `Show ${label}`}
            testID={testID ? `${testID}-reveal` : undefined}
            className="h-12 w-12 items-center justify-center">
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={colors.textMuted}
            />
          </Pressable>
        ) : null}
      </Animated.View>
      {message ? (
        <Animated.Text
          key={`${error ? 'e' : 'h'}:${message}`}
          entering={m.entering('fade')}
          testID={testID ? `${testID}-${error ? 'error' : 'helper'}` : undefined}
          accessibilityLiveRegion={error ? 'polite' : 'none'}
          className={cn('text-body-sm', error ? 'text-error' : 'text-text-muted')}>
          {message}
        </Animated.Text>
      ) : null}
    </View>
  );
}
