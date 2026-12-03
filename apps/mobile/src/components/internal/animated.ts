import { cssInterop } from 'nativewind';
import { Pressable } from 'react-native';
import Animated from 'react-native-reanimated';

/**
 * Reanimated's components don't get NativeWind's className handling on their own. Registered
 * here (not in theme/interop.ts) so every importer, tests included, gets it. Import Animated
 * from this module in components that put className on animated views.
 */
export const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

cssInterop(AnimatedPressable, { className: 'style' });
cssInterop(Animated.View, { className: 'style' });
cssInterop(Animated.Text, { className: 'style' });

export { Animated };
