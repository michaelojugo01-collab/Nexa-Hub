import { router } from 'expo-router';
import { View } from 'react-native';

import { errorCode, isOfflineError } from '@/lib/api/error-message';
import { cn } from '@/lib/cn';

import { Button } from './Button';
import { Illustration } from './internal/Illustration';
import { Text } from './Text';

type Variant = 'error' | 'offline' | 'notFound';

type ErrorStateProps = {
  /**
   * What failed. It picks the variant: no connection, "we can't find this" (with a way back,
   * because trying again can't help) or a plain error.
   */
  error?: unknown;
  /** Set it only when there is no `error` to go by. */
  variant?: Variant;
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
  notFound: {
    title: 'We can’t find this',
    message: 'It may have been removed, or the link is wrong.',
  },
} as const;

/** Codes for a thing that isn't there (NOT_FOUND, POST_NOT_FOUND) or a part that is closed. */
function variantOf(error: unknown): Variant {
  if (isOfflineError(error)) return 'offline';
  const code = errorCode(error);
  return code && (code.endsWith('NOT_FOUND') || code === 'FEATURE_OFF') ? 'notFound' : 'error';
}

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function ErrorState({
  error,
  variant = variantOf(error),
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
      {variant === 'notFound' ? (
        <Button
          label="Go back"
          variant="secondary"
          onPress={goBack}
          className="mt-2"
          testID={testID ? `${testID}-back` : undefined}
        />
      ) : onRetry ? (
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
