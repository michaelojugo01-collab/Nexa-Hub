import { View } from 'react-native';

import { cn } from '@/lib/cn';

import { Button } from './Button';
import { Illustration } from './internal/Illustration';
import { Text } from './Text';

type ErrorStateProps = {
  /** 'offline' shows the no-connection message */
  variant?: 'error' | 'offline';
  title?: string;
  message?: string;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
  testID?: string;
};

const copy = {
  error: {
    title: 'Something went wrong',
    message: 'We couldn’t load this. Please try again.',
  },
  offline: {
    title: 'You’re offline',
    message: 'Check your connection. We’ll reload when you’re back online.',
  },
} as const;

export function ErrorState({
  variant = 'error',
  title,
  message,
  onRetry,
  retrying = false,
  className,
  testID,
}: ErrorStateProps) {
  const c = copy[variant];
  return (
    <View
      testID={testID}
      accessibilityLiveRegion="polite"
      className={cn('items-center justify-center gap-3 px-6 py-10', className)}>
      <Illustration kind={variant === 'offline' ? 'offline' : 'error'} />
      <Text accessibilityRole="header" className="text-center font-display text-heading text-text">
        {title ?? c.title}
      </Text>
      <Text className="text-center text-body-sm text-text-muted">{message ?? c.message}</Text>
      {onRetry ? (
        <Button
          label="Try again"
          onPress={onRetry}
          loading={retrying}
          className="mt-2"
          testID={testID ? `${testID}-retry` : undefined}
        />
      ) : null}
    </View>
  );
}
