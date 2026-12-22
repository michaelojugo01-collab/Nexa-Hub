import type { EarnerLevel } from '@nexa/api-contract';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { ChromeGradient } from './internal/ChromeGradient';
import { chevronPaths } from './internal/chevrons';
import { Text } from './Text';

/** The rank chevrons (R12): one for Bronze up to four for Platinum. Decorative. */
export function LevelChevrons({
  rank,
  size,
  color,
}: {
  rank: number;
  size: number;
  color: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {chevronPaths(rank).map((d) => (
        <Path
          key={d}
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}

/**
 * An Earner level (R12): chevrons and the level's name, black and white (chrome stays for
 * Verified and Featured, and there are no metal colours). Only ever the level, never the
 * volume behind it.
 */
export function LevelBadge({
  level,
  className,
  testID,
}: {
  level: EarnerLevel;
  className?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${level.name} Earner`}
      testID={testID}
      className={cn(
        'flex-row items-center gap-1 rounded-full border border-border-strong bg-surface px-2 py-0.5',
        className,
      )}>
      <LevelChevrons rank={level.rank} size={12} color={colors.text} />
      <Text className="font-display text-overline uppercase text-text">{level.name}</Text>
    </View>
  );
}

/** The big round version: the Earner screen and the level-up moment. Decorative. */
export function LevelEmblem({
  rank,
  size,
  testID,
}: {
  rank: number;
  size: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="overflow-hidden rounded-full">
      <ChromeGradient className="p-1">
        <View
          className="items-center justify-center rounded-full bg-primary"
          style={{ width: size, height: size }}>
          <LevelChevrons rank={rank} size={size / 2} color={colors.textInverse} />
        </View>
      </ChromeGradient>
    </View>
  );
}
