import Ionicons from '@expo/vector-icons/Ionicons';
import type { PublicBadge } from '@nexa/api-contract';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Badge, Button, Sheet, Text } from '@/components';
import { cn } from '@/lib/cn';
import { useFeatureFlag } from '@/lib/flags';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';

/**
 * A store's badges (`sellerBadges`): the server sends at most two, Verified first. Each
 * opens the server's one-paragraph meaning. Nothing while the flag is off.
 */
export function StoreBadges({
  badges,
  interactive = true,
  className,
  testID = 'store-badges',
}: {
  badges: PublicBadge[] | null | undefined;
  /** Cards and rows show the badges only; the store page opens their meaning. */
  interactive?: boolean;
  className?: string;
  testID?: string;
}) {
  const on = useFeatureFlag('sellerBadges');
  const { colors } = useTheme();
  const [open, setOpen] = useState<PublicBadge | null>(null);
  if (!on || !badges?.length) return null;
  return (
    <View className={cn('flex-row flex-wrap gap-2', className)} testID={testID}>
      {badges.map((b) =>
        interactive ? (
          <Pressable
            key={b.code}
            onPress={() => setOpen(b)}
            accessibilityRole="button"
            accessibilityLabel={`${b.label}. What this means`}
            hitSlop={12}
            testID={`${testID}-${b.code}`}>
            <Badge
              label={b.label}
              variant={b.code === 'verified' ? 'chrome' : 'neutral'}
              icon={null}
            />
          </Pressable>
        ) : (
          <Badge
            key={b.code}
            label={b.label}
            variant={b.code === 'verified' ? 'chrome' : 'neutral'}
            icon={null}
            testID={`${testID}-${b.code}`}
          />
        ),
      )}
      {interactive ? (
        <Sheet
          visible={!!open}
          onClose={() => setOpen(null)}
          title={open?.label}
          testID={`${testID}-sheet`}>
          <View className="gap-4 pb-2">
            <View className="flex-row items-start gap-3">
              <Ionicons
                name={open?.code === 'verified' ? 'shield-checkmark-outline' : 'ribbon-outline'}
                size={24}
                color={colors.text}
              />
              <Text className="flex-1 text-body text-text">{open?.explainer}</Text>
            </View>
            <Button label={copy.badges.explainerClose} onPress={() => setOpen(null)} fullWidth />
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}
