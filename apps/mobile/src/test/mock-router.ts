/** Use with: jest.mock('expo-router', () => require('@/test/mock-router')); */
export const router = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  navigate: jest.fn(),
  canGoBack: () => false,
};
export const Redirect = () => null;
export const Stack = { Screen: () => null };
export const useNavigation = () => ({ dispatch: jest.fn() });
export const useCanGoBack = () => false;
export const usePreventRemove = jest.fn();
export const useSegments = () => [] as string[];

/**
 * Focus effects run on mount (the screen is focused); `blurFocusedScreens()` runs their cleanups
 * as a blur would (another screen pushed on top, or going back).
 */
const mockFocusCleanups = new Set<() => void>();
export const useFocusEffect = (effect: () => void | (() => void)) => {
  const { useEffect } = jest.requireActual('react') as typeof import('react');
  useEffect(() => {
    const cleanup = effect();
    if (typeof cleanup !== 'function') return;
    mockFocusCleanups.add(cleanup);
    return () => {
      if (mockFocusCleanups.delete(cleanup)) cleanup();
    };
  }, [effect]);
};
export function blurFocusedScreens() {
  for (const cleanup of [...mockFocusCleanups]) {
    mockFocusCleanups.delete(cleanup);
    cleanup();
  }
}
