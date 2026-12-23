import type { EarnerLevel } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { FollowButton } from './FollowButton';
import { LevelBadge } from './LevelBadge';
import { ChromeGradient } from './internal/ChromeGradient';
import { Text } from './Text';

type StoreHeaderProps = {
  name: string;
  /** Shown as nexahub.app/{slug}-style handle */
  slug: string;
  location?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  followerCount: number;
  productCount: number;
  verified?: boolean;
  /** R7: the verified student badge (server-decided), last in the row. */
  studentBadge?: ReactNode;
  /** After the level (the Top referrer badge). */
  badge?: ReactNode;
  /** R12: the owner's Earner level (null: none, or the module is off). */
  level?: EarnerLevel | null;
  /** R11: the store's badges row, shown instead of the plain Verified badge. */
  badges?: ReactNode;
  /** Follow state comes from the server; this component only displays it. */
  following?: boolean;
  onFollowPress?: () => void;
  /** Wraps the Follow button (guidance marks it for the follow-store tip). */
  wrapFollow?: (button: ReactNode) => ReactNode;
  followLoading?: boolean;
  /** Replaces the Follow button, e.g. "Edit store" when the owner views their store. */
  action?: ReactNode;
  className?: string;
  testID?: string;
};

function compact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function StoreHeader({
  name,
  slug,
  location,
  bio,
  avatarUrl,
  coverUrl,
  followerCount,
  productCount,
  verified = false,
  studentBadge,
  badge,
  level,
  badges,
  following = false,
  onFollowPress,
  wrapFollow,
  followLoading = false,
  action,
  className,
  testID,
}: StoreHeaderProps) {
  const { colors } = useTheme();

  return (
    <View testID={testID} className={cn('bg-bg', className)}>
      {coverUrl ? (
        <Image
          source={{ uri: coverUrl }}
          contentFit="cover"
          accessible={false}
          className="h-32 w-full bg-surface-muted"
        />
      ) : (
        <ChromeGradient className="h-32 w-full" />
      )}

      <View className="-mt-10 gap-3 px-5">
        <View className="flex-row items-end justify-between">
          <Avatar name={name} uri={avatarUrl} size="xl" ring={verified} />
          {action ?? null}
          {!action && onFollowPress
            ? (wrapFollow ?? ((b: ReactNode) => b))(
                <FollowButton
                  following={following}
                  name={name}
                  loading={followLoading}
                  onPress={onFollowPress}
                  testID={testID ? `${testID}-follow` : undefined}
                />,
              )
            : null}
        </View>

        <View className="gap-1">
          <Text accessibilityRole="header" className="text-2xl font-display text-text">
            {name}
          </Text>
          <Text className="text-sm text-text-muted">@{slug}</Text>
          {/* Always in this order (audit D-02): the store's checks, level, Top referrer, student. */}
          <View className="flex-row flex-wrap items-center gap-2" testID="store-header-badges">
            {badges ?? (verified ? <Badge label="Verified" variant="chrome" /> : null)}
            {level ? <LevelBadge level={level} testID="store-level" /> : null}
            {badge}
            {studentBadge ?? null}
          </View>
        </View>

        {location ? (
          <View className="flex-row items-center gap-1">
            <Ionicons
              name="location-outline"
              size={14}
              color={colors.textMuted}
              accessible={false}
            />
            <Text className="text-sm text-text-muted">{location}</Text>
          </View>
        ) : null}

        {bio ? <Text className="text-sm text-text">{bio}</Text> : null}

        <View
          className="flex-row gap-4"
          accessible
          accessibilityLabel={`${followerCount} followers, ${productCount} products`}>
          <Text className="text-sm text-text-muted">
            <Text className="font-display text-text">{compact(followerCount)}</Text> followers
          </Text>
          <Text className="text-sm text-text-muted">
            <Text className="font-display text-text">{compact(productCount)}</Text> products
          </Text>
        </View>
      </View>
    </View>
  );
}
