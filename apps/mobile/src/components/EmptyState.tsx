import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { cn } from '@/lib/cn';

import { Button } from './Button';
import { Illustration, illustrationFor, type IllustrationKind } from './internal/Illustration';
import { Text } from './Text';

type EmptyStateProps = {
  title: string;
  description?: string;
  /** Shown on the illustration's card when there is no drawing for it */
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** A specific drawing; by default one is picked from `icon` */
  illustration?: IllustrationKind;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
  testID?: string;
};

export function EmptyState({
  title,
  description,
  icon,
  illustration,
  actionLabel,
  onAction,
  className,
  testID,
}: EmptyStateProps) {
  return (
    <View testID={testID} className={cn('items-center justify-center gap-3 px-6 py-10', className)}>
      <Illustration kind={illustration ?? illustrationFor(icon)} icon={icon} />
      <Text accessibilityRole="header" className="text-center font-display text-heading text-text">
        {title}
      </Text>
      {description ? (
        <Text className="text-center text-body-sm text-text-muted">{description}</Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant="secondary"
          className="mt-2"
          testID={testID ? `${testID}-action` : undefined}
        />
      ) : null}
    </View>
  );
}
