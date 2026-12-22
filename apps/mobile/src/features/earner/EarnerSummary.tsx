import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Card, LevelBadge, Text } from '@/components';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { EarnerProgress } from './EarnerProgress';
import { useEarner, useEarnerOn } from './use-earner';

/**
 * The Earner level on Profile and seller Home (R12): badge, progress and how far the next
 * level is. Opens the Earner screen. Nothing at all while the flag is off; while loading or
 * offline with nothing saved it stays out of the way (the Earner screen shows errors).
 */
export function EarnerSummary({ className, testID }: { className?: string; testID: string }) {
  const { colors } = useTheme();
  const on = useEarnerOn();
  const earner = useEarner().data;
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  if (!on || !earner) return null;
  return (
    <Card
      onPress={() => router.push('/seller/earner')}
      accessibilityLabel={earner.level ? `${copy.open}, ${earner.level.name}` : copy.open}
      className={cn('gap-3', className)}
      testID={testID}>
      <View className="flex-row items-center gap-2">
        <Text variant="label" className="text-text">
          {copy.section}
        </Text>
        <View className="flex-1 flex-row">
          {earner.level ? (
            <LevelBadge level={earner.level} testID={`${testID}-level`} />
          ) : (
            <Text className="text-body-sm text-text-muted">{copy.noLevel}</Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
      <EarnerProgress earner={earner} testID={testID} />
    </Card>
  );
}
