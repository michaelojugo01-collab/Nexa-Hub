import type Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { View } from 'react-native';

import { cn } from '@/lib/cn';

import { IconButton } from './IconButton';
import { Text } from './Text';

type ScreenHeaderProps = {
  title?: string;
  subtitle?: string | null;
  /** Actions on the right: `IconButton`s, or a small `Button`. */
  right?: ReactNode;
  icon?: ComponentProps<typeof Ionicons>['name'];
  backLabel?: string;
  /** Replaces going back (a form that asks first). */
  onBack?: () => void;
  /** Where Back goes when this is the first screen (opened from a link). */
  fallback?: Href;
  /** False: only a title (nothing to go back to). */
  back?: boolean;
  className?: string;
  testID?: string;
  backTestID?: string;
};

/**
 * The one header of every pushed screen: back, a title on one line, and actions. The stacks'
 * own header draws this too (theme/stack-options), so all screens look the same. Tabs use a
 * big title of their own; sign-up uses `AuthHeader`.
 */
export function ScreenHeader({
  title,
  subtitle,
  right,
  icon = 'arrow-back',
  backLabel = 'Back',
  onBack,
  fallback = '/',
  back = true,
  className,
  testID = 'screen-header',
  backTestID = `${testID}-back`,
}: ScreenHeaderProps) {
  return (
    <View
      className={cn(
        'min-h-14 flex-row items-center gap-2 px-5 py-1',
        title && 'border-b border-border',
        className,
      )}
      testID={testID}>
      {back ? (
        <IconButton
          icon={icon}
          onPress={
            onBack ?? (() => (router.canGoBack() ? router.back() : router.replace(fallback)))
          }
          accessibilityLabel={backLabel}
          className="-ml-3"
          testID={backTestID}
        />
      ) : null}
      <View className="flex-1">
        {title ? (
          <Text
            accessibilityRole="header"
            className="font-display text-subheading uppercase text-text"
            numberOfLines={1}>
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text className="text-caption text-text-muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}
