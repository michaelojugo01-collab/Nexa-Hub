import type { LevelUp } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppModal, AccentText, Button, LevelEmblem, Text } from '@/components';
import { ChromeGradient } from '@/components/internal/ChromeGradient';
import { useRequiredLegal } from '@/features/legal/use-legal';
import { track } from '@/lib/analytics';
import { blockGuidance, useGuidance } from '@/lib/guidance/store';
import { haptics } from '@/lib/haptics';
import { jsonFile } from '@/lib/json-file';
import { useMotion } from '@/lib/motion/use-motion';
import { useLockStore } from '@/stores/lock-store';
import { useToastStore } from '@/stores/toast-store';
import { ThemeScope } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useEarner, useEarnerOn, useMarkLevelUpSeen } from './use-earner';

/**
 * Only calm screens. Everything else (checkout, payment, codes, identity checks, uploads,
 * editing) is left alone, and the moment waits.
 */
const CALM = new Set([
  '/',
  '/discover',
  '/messages',
  '/store',
  '/profile',
  '/notifications',
  '/seller/earner',
  '/seller/earnings',
]);
const SETTLE_MS = 600;
const EMBLEM = 128;

/** Shown on this phone: a lost "seen" call (offline) can't bring the moment back. */
const file = jsonFile<{ shown: string[] }>('earner-moments.json');
const wasShown = (id: string) => file.read()?.shown.includes(id) ?? false;
const noteShown = (id: string) =>
  file.write({ shown: [...(file.read()?.shown ?? []), id].slice(-20) });

/**
 * The level-up moment (R12), mounted once while signed in. The server says which level-up is
 * waiting (also one that happened while the app was closed); it shows once, on a calm screen
 * with nothing open over it, and is marked seen as it appears.
 */
export function LevelUpHost() {
  const on = useEarnerOn();
  const pending = useEarner().data?.pendingLevelUp ?? null;
  const { mutate: markSeen } = useMarkLevelUpSeen();
  const pathname = usePathname();
  const locked = useLockStore((s) => s.locked);
  const covered = useGuidance((s) => Object.keys(s.blockers).length > 0);
  const toastUp = useToastStore((s) => !!s.current);
  const legal = (useRequiredLegal(on).data?.data.length ?? 0) > 0;
  const [showing, setShowing] = useState<LevelUp | null>(null);

  const calm = on && CALM.has(pathname) && !locked && !covered && !legal && !toastUp && !showing;

  useEffect(() => {
    if (!pending || !calm) return;
    if (wasShown(pending.id)) {
      markSeen(pending.id);
      return;
    }
    const timer = setTimeout(() => {
      noteShown(pending.id);
      setShowing(pending);
      markSeen(pending.id);
      track('level_up_shown', { level: pending.level.key });
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [pending, calm, markSeen]);

  if (!showing) return null;
  return <LevelUpMoment levelUp={showing} onClose={() => setShowing(null)} />;
}

/** One band of chrome light across the whole screen. Reduce Motion: not drawn. */
function ScreenSweep() {
  const m = useMotion();
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const band = spacing[40];
  useEffect(() => {
    x.set(withDelay(250, withTiming(1, { ...m.timing('long', 'inOut'), duration: 1200 })));
  }, [m, x]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -band + x.get() * (width + band) }],
  }));
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute inset-0 overflow-hidden">
      <Reanimated.View style={[{ width: band, height: '100%' }, style]}>
        <ChromeGradient kind="sheen" className="h-full w-full" />
      </Reanimated.View>
    </View>
  );
}

export function LevelUpMoment({ levelUp, onClose }: { levelUp: LevelUp; onClose: () => void }) {
  const m = useMotion();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    haptics.success();
    blockGuidance('level-up', true);
    return () => blockGuidance('level-up', false);
  }, []);
  return (
    <AppModal
      visible
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <ThemeScope>
        <View
          className="flex-1 bg-bg px-5"
          style={{
            paddingTop: insets.top,
            paddingBottom: Math.max(insets.bottom, spacing[4]),
          }}
          accessibilityViewIsModal
          testID="level-up">
          <View className="flex-1 items-center justify-center gap-6">
            <Reanimated.View entering={m.entering('pop')}>
              <LevelEmblem rank={levelUp.level.rank} size={EMBLEM} testID="level-up-emblem" />
            </Reanimated.View>
            <Reanimated.View entering={m.entering('fadeUp', 250)} className="items-center gap-3">
              <AccentText
                place="level-up"
                size="accentXl"
                className="text-center"
                testID="level-up-headline">
                {levelUp.headline}
              </AccentText>
              <Text className="text-center text-body text-text-muted" testID="level-up-message">
                {levelUp.message}
              </Text>
            </Reanimated.View>
          </View>
          <View className="gap-3">
            <Button
              label={copy.levelUp.share}
              fullWidth
              onPress={() => {
                onClose();
                router.push('/seller/earner/card');
              }}
              testID="level-up-share"
            />
            <Button
              label={copy.levelUp.later}
              variant="ghost"
              fullWidth
              onPress={onClose}
              testID="level-up-close"
            />
          </View>
          {m.decorative ? <ScreenSweep /> : null}
        </View>
      </ThemeScope>
    </AppModal>
  );
}
