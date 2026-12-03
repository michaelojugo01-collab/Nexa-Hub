import { formatKobo, speakKobo } from '@nexa/ui';
import { View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/motion/use-motion';

import { Animated } from './internal/animated';

type AnimatedAmountProps = {
  /** The server's amount, as is. Never a figure worked out in the app. */
  amountKobo: number;
  /** "Hide amounts" is on: show this instead, no animation */
  hiddenText?: string;
  /** Roll the figure in when it first appears (e.g. the earnings hero); default: only on change */
  rollIn?: boolean;
  /** Text classes for the characters (size, family, colour) */
  textClassName?: string;
  className?: string;
  testID?: string;
};

/**
 * Money that changes on screen (earnings, totals): the characters that differ roll up into
 * place like an odometer, right to left. No maths on the amount: it is formatted once by
 * formatKobo and only the characters move, so every frame shows either the old or the new
 * server figure. Reduce Motion: a quick crossfade. Screen readers hear the final amount.
 */
export function AnimatedAmount({
  amountKobo,
  hiddenText,
  rollIn = false,
  textClassName,
  className,
  testID,
}: AnimatedAmountProps) {
  const m = useMotion();
  const text = hiddenText ?? formatKobo(amountKobo);
  const chars = text.split('');

  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={hiddenText ? 'Amount hidden' : speakKobo(amountKobo)}
      className={cn('flex-row overflow-hidden', className)}>
      <LayoutAnimationConfig skipEntering={!rollIn} skipExiting>
        {chars.map((ch, i) => {
          // Keyed by place from the right, so units stay units when the length changes.
          const place = chars.length - 1 - i;
          return (
            <Animated.Text
              key={`${place}:${ch}`}
              entering={hiddenText ? undefined : m.entering('fadeUp', place * 20)}
              className={textClassName}>
              {ch}
            </Animated.Text>
          );
        })}
      </LayoutAnimationConfig>
    </View>
  );
}
