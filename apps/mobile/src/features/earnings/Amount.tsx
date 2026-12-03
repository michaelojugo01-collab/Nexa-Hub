import type { Money } from '@nexa/api-contract';
import { formatKobo, speakKobo } from '@nexa/ui';
import { Text } from 'react-native';

import { AnimatedAmount } from '@/components';
import { cn } from '@/lib/cn';

import { copy } from './copy';
import { useHideAmounts } from './hide-amounts';

const sizes = { sm: 'text-sm', base: 'text-base', lg: 'text-lg', xl: 'text-3xl' } as const;

/**
 * Every figure on the earnings screens goes through here: the server's kobo, formatted, or
 * masked when "Hide amounts" is on. Negative amounts (refunds, reversals) use the error colour.
 * No maths: the sign comes with the server's value.
 */
export function Amount({
  value,
  size = 'base',
  tone = 'auto',
  className,
  testID,
  animated = false,
}: {
  value: Money;
  size?: keyof typeof sizes;
  /** auto: red when negative. */
  tone?: 'auto' | 'muted' | 'plain';
  className?: string;
  testID?: string;
  /** The figure rolls into place when it changes (hero figures only, not lists) */
  animated?: boolean;
}) {
  const hidden = useHideAmounts((s) => s.hidden);
  const negative = value.amountKobo < 0;
  const color =
    tone === 'muted' ? 'text-text-muted' : tone === 'auto' && negative ? 'text-error' : 'text-text';
  if (animated) {
    return (
      <AnimatedAmount
        amountKobo={value.amountKobo}
        hiddenText={hidden ? copy.earnings.hidden : undefined}
        textClassName={cn('font-display', sizes[size], color)}
        className={className}
        testID={testID}
      />
    );
  }
  return (
    <Text
      className={cn('font-display', sizes[size], color, className)}
      accessibilityLabel={hidden ? 'Amount hidden' : speakKobo(value.amountKobo)}
      testID={testID}>
      {hidden ? copy.earnings.hidden : formatKobo(value.amountKobo)}
    </Text>
  );
}
