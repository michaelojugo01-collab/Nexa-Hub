import type { Tip } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { usePathname } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Keyboard,
  Platform,
  Pressable,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Reanimated from 'react-native-reanimated';

import { Text } from '@/components';
import { track } from '@/lib/analytics';
import { useMotion } from '@/lib/motion/use-motion';
import { config } from '@/lib/config';
import { useGuidanceDebug } from '@/lib/guidance/debug';
import {
  fillTipText,
  GUIDANCE_LIMITS,
  isBlockedPath,
  isFloating,
  pickTip,
  whyNot,
  type GuidanceContext,
} from '@/lib/guidance/rules';
import { useGuidance, type Rect } from '@/lib/guidance/store';
import { useToastStore } from '@/stores/toast-store';

import { guidanceCopy as copy } from './copy';
import { dismissTip, useTipsData } from './guide';
import { measureTarget, targetView } from './GuideTarget';

const GAP = spacing[2];
const EDGE = spacing[5];
const MAX_WIDTH = spacing[40] * 2;
/** Half the arrow (a 12-point square turned 45°). */
const ARROW = spacing[1.5];

/** Keyboard up: floating tips wait. */
function useKeyboardUp() {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setUp(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return up;
}

/**
 * The guidance engine and its overlay (onboarding Phase 4). Screens say which tips' triggers
 * are met; this picks at most one by the rules (lib/guidance/rules.ts), shows floating ones
 * (tooltip, spotlight) over the app, and lets inline ones render in their page. A tooltip
 * goes on any tap; a spotlight on its button or a tap on the element it shows.
 */
export function GuidanceHost({ children }: { children: ReactNode }) {
  const { tips, onboarding, dismissed, who, flagOn } = useTipsData();
  const g = useGuidance();
  const toastUp = useToastStore((s) => !!s.current);
  const keyboardUp = useKeyboardUp();
  const pathname = usePathname();
  const [rect, setRect] = useState<Rect | null>(null);

  const covered = Object.keys(g.blockers).length > 0 || toastUp || keyboardUp;
  const blockedFlow = isBlockedPath(pathname ?? '');
  const triggered = Object.keys(g.triggered);
  const triggeredKey = triggered.join(',');
  const active = g.active ? tips?.find((t) => t.id === g.active!.tipId) : undefined;

  // A blocked flow or a cover ends a floating tip at once.
  useEffect(() => {
    if (active && isFloating(active) && (covered || blockedFlow)) g.clearActive();
  }, [active, covered, blockedFlow, g]);

  // Pick: now, and again as the screen settles and the cooldown passes.
  const dismissedKey = [...dismissed].join(',');
  useEffect(() => {
    if (g.disabled || !tips || !onboarding || !g.visit || g.active || !triggered.length) return;
    let stopped = false;
    const tick = async () => {
      const s = useGuidance.getState();
      if (stopped || !s.visit || s.active) return true;
      const now = Date.now();
      const ctxFor = (tip: Tip): GuidanceContext => ({
        now,
        dismissed,
        who,
        flagOn: (f) => flagOn(f),
        sessionShown: s.sessionShown,
        lastShownAt: s.lastShownAt,
        shownThisVisit: s.visit!.shown,
        visitStartedAt: s.visit!.startedAt,
        covered,
        blockedFlow,
        targetReady: !!s.targets[tip.target],
      });
      const tip = pickTip({ tips, triggered: Object.keys(s.triggered), ctxFor });
      if (!tip) return false;
      const visitId = s.visit.id;
      if (isFloating(tip)) {
        const r = await measureTarget(tip.target);
        if (stopped || !r || useGuidance.getState().visit?.id !== visitId) return false;
        setRect(r);
      }
      useGuidance.getState().show(tip.id, visitId, now, true);
      track('tip_shown', { tipId: tip.id, kind: tip.kind });
      return true;
    };
    let timer: ReturnType<typeof setInterval> | null = null;
    void tick().then((done) => {
      if (done || stopped) return;
      timer = setInterval(() => {
        void tick().then((ok) => ok && timer && clearInterval(timer));
      }, 300);
    });
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
    // The inputs that can change the answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    g.disabled,
    tips,
    onboarding,
    g.visit,
    g.active,
    triggeredKey,
    dismissedKey,
    covered,
    blockedFlow,
  ]);

  // Dev settings → Onboarding (mock mode only): why each triggered tip shows or waits.
  useEffect(() => {
    if (!config.useMocks || !tips || !g.visit) return;
    const write = () => {
      const s = useGuidance.getState();
      if (!s.visit) return;
      const now = Date.now();
      useGuidanceDebug.getState().set({
        screen: s.visit.screen,
        at: now,
        blockedFlow,
        covered,
        tips: tips
          .filter((t) => s.triggered[t.id])
          .map((t) => ({
            id: t.id,
            kind: t.kind,
            why:
              s.active?.tipId === t.id
                ? 'showing'
                : whyNot(t, {
                    now,
                    dismissed,
                    who,
                    flagOn: (f) => flagOn(f),
                    sessionShown: s.sessionShown,
                    lastShownAt: s.lastShownAt,
                    shownThisVisit: s.visit!.shown,
                    visitStartedAt: s.visit!.startedAt,
                    covered,
                    blockedFlow,
                    targetReady: !!s.targets[t.target],
                  }),
          })),
      });
    };
    write();
    const later = setTimeout(write, GUIDANCE_LIMITS.settleMs + 100);
    return () => clearTimeout(later);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tips, g.visit, g.active, g.sessionShown, triggeredKey, dismissedKey, covered, blockedFlow]);

  const floating = active && isFloating(active) && rect ? active : null;
  const vars = active ? g.triggered[active.id]?.vars : undefined;

  const onAnyTouch = () => {
    if (floating?.kind === 'tooltip') dismissTip(floating.id);
  };

  return (
    <View className="flex-1" onTouchStart={onAnyTouch}>
      {children}
      {floating && rect ? (
        <FloatingTip
          key={floating.id}
          tip={floating}
          text={fillTipText(floating.text, vars)}
          rect={rect}
          onDone={() => dismissTip(floating.id)}
        />
      ) : null}
    </View>
  );
}

function FloatingTip({
  tip,
  text,
  rect,
  onDone,
}: {
  tip: Tip;
  text: string;
  rect: Rect;
  onDone: () => void;
}) {
  const m = useMotion();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const bubble = useRef<ComponentRef<typeof View>>(null);
  const spotlight = tip.kind === 'spotlight';

  // Screen readers: announce it, move focus to it, and back to the element when it goes.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(text);
    const t = setTimeout(() => {
      focusOn(bubble.current);
    }, 100);
    return () => {
      clearTimeout(t);
      focusOn(targetView(tip.target));
    };
  }, [text, tip.target]);

  const width = Math.min(MAX_WIDTH, screenW - EDGE * 2);
  const centre = rect.x + rect.width / 2;
  const left = Math.max(EDGE, Math.min(centre - width / 2, screenW - EDGE - width));
  const below = rect.y + rect.height / 2 < screenH / 2;
  const place = below
    ? { top: rect.y + rect.height + GAP + (spotlight ? GAP : 0) }
    : { bottom: screenH - rect.y + GAP + (spotlight ? GAP : 0) };
  // The arrow points at the element's centre, kept inside the bubble's rounded corners.
  const arrowLeft = Math.max(
    spacing[4],
    Math.min(centre - left - ARROW, width - spacing[4] - ARROW * 2),
  );
  const stop = (e: GestureResponderEvent) => e.stopPropagation();

  const hole = {
    x: rect.x - GAP,
    y: rect.y - GAP,
    w: rect.width + GAP * 2,
    h: rect.height + GAP * 2,
  };

  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-0"
      testID={`guidance-${tip.id}`}
      accessibilityViewIsModal={spotlight}>
      {spotlight ? (
        <>
          {/* Four dim panels around the element; the element itself stays tappable. */}
          <Dim style={{ left: 0, top: 0, right: 0, height: Math.max(0, hole.y) }} onTouch={stop} />
          <Dim style={{ left: 0, top: hole.y + hole.h, right: 0, bottom: 0 }} onTouch={stop} />
          <Dim
            style={{ left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h }}
            onTouch={stop}
          />
          <Dim
            style={{ left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h }}
            onTouch={stop}
          />
          <View
            pointerEvents="none"
            className="absolute rounded-lg border-2 border-surface"
            style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }}
          />
        </>
      ) : null}
      <Reanimated.View
        entering={m.entering(m.reduced ? 'fade' : below ? 'fadeDown' : 'fadeUp')}
        style={[{ position: 'absolute', left, width }, place]}
        onTouchStart={spotlight ? stop : undefined}>
        <View
          className="absolute h-3 w-3 rotate-45 bg-primary"
          style={below ? { top: -ARROW, left: arrowLeft } : { bottom: -ARROW, left: arrowLeft }}
        />
        <View
          ref={bubble}
          accessible
          accessibilityRole="alert"
          accessibilityLabel={text}
          className="gap-1 rounded-lg bg-primary px-4 pt-3"
          testID={`guidance-${tip.id}-bubble`}>
          <Text className="text-sm text-text-inverse">{text}</Text>
          <Pressable
            onPress={onDone}
            accessibilityRole="button"
            accessibilityLabel={copy.gotIt}
            className="min-h-12 items-end justify-center"
            testID={`guidance-${tip.id}-done`}>
            <Text className="font-display text-label uppercase text-text-inverse">
              {copy.gotIt}
            </Text>
          </Pressable>
        </View>
      </Reanimated.View>
    </View>
  );
}

function Dim({ style, onTouch }: { style: object; onTouch: (e: GestureResponderEvent) => void }) {
  return (
    <View
      className="absolute bg-overlay"
      style={style}
      onTouchStart={onTouch}
      onStartShouldSetResponder={() => true}
    />
  );
}

/** Moves screen-reader focus to a view (iOS and Android; the web build has no such focus). */
function focusOn(view: Parameters<typeof findNodeHandle>[0] | null) {
  if (!view || Platform.OS === 'web') return;
  const node = findNodeHandle(view);
  if (node) AccessibilityInfo.setAccessibilityFocus(node);
}
