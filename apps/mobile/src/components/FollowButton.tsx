import { LayoutAnimationConfig } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { Button } from './Button';
import { Animated } from './internal/animated';

type FollowButtonProps = {
  following: boolean;
  /** The store's name, for the screen reader ("Unfollow Ada's Bakes") */
  name: string;
  onPress?: () => void;
  loading?: boolean;
  className?: string;
  testID?: string;
};

/**
 * Follow ↔ Following. Following is the quieter outline style with a check that pops in
 * when you tap (not when the screen first shows it). Reduce Motion: the check fades in.
 */
export function FollowButton({
  following,
  name,
  onPress,
  loading,
  className,
  testID,
}: FollowButtonProps) {
  const { colors } = useTheme();
  const m = useMotion();
  return (
    <LayoutAnimationConfig skipEntering>
      <Button
        label={following ? 'Following' : 'Follow'}
        variant={following ? 'secondary' : 'primary'}
        size="sm"
        loading={loading}
        onPress={onPress}
        icon={
          following ? (
            <Animated.View key="check" entering={m.entering('pop')}>
              {/* SVG, not an icon font: no stray glyph in the button's text */}
              <Svg width={14} height={14} viewBox="0 0 24 24" accessible={false}>
                <Path
                  d="M5 12.5l4.5 4.5L19 7.5"
                  stroke={colors.text}
                  strokeWidth={2.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
            </Animated.View>
          ) : undefined
        }
        accessibilityLabel={following ? `Unfollow ${name}` : `Follow ${name}`}
        className={className}
        testID={testID}
      />
    </LayoutAnimationConfig>
  );
}
