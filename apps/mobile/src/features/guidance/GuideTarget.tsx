import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { View } from 'react-native';

import { useGuidance, type Rect } from '@/lib/guidance/store';

type ViewRef = ComponentRef<typeof View>;

const refs = new Map<string, ViewRef>();

/** Measures a target again (it may have scrolled) just before a tip points at it. */
export function measureTarget(name: string): Promise<Rect | null> {
  const view = refs.get(name);
  if (!view?.measureInWindow) return Promise.resolve(useGuidance.getState().targets[name] ?? null);
  return new Promise((resolve) => {
    let done = false;
    view.measureInWindow((x: number, y: number, width: number, height: number) => {
      done = true;
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null);
    });
    // Some test renderers never call back: fall back to the last known place.
    setTimeout(() => !done && resolve(useGuidance.getState().targets[name] ?? null), 50);
  });
}

/** The view a target is, for moving screen-reader focus back after a tip. */
export function targetView(name: string) {
  return refs.get(name) ?? null;
}

/**
 * Marks an element a tip can point at (the server's `target` name). Measured in window
 * coordinates on layout; forgotten when it leaves the screen.
 */
export function GuideTarget({
  name,
  children,
  className,
}: {
  name: string;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<ViewRef>(null);
  useEffect(() => {
    const view = ref.current;
    if (view) refs.set(name, view);
    return () => {
      if (refs.get(name) === view) refs.delete(name);
      useGuidance.getState().setTarget(name, null);
    };
  }, [name]);
  return (
    <View
      ref={ref}
      collapsable={false}
      className={className}
      onLayout={() => {
        void measureTarget(name).then((rect) => useGuidance.getState().setTarget(name, rect));
      }}>
      {children}
    </View>
  );
}
