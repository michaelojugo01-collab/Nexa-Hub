import { Modal, type ModalProps } from 'react-native';

import { useLockStore } from '@/stores/lock-store';

/**
 * React Native's Modal for this app: use it (or `Sheet`) instead of `Modal`. A modal is its own
 * window above every screen, so the app lock can't cover it: while the app is locked it closes,
 * and it comes back after unlocking (its owner still says `visible`).
 */
export function AppModal({ visible = true, animationType, ...rest }: ModalProps) {
  const locked = useLockStore((s) => s.locked);
  return (
    <Modal
      {...rest}
      visible={visible && !locked}
      // Nothing private stays on screen while a closing animation plays.
      animationType={locked ? 'none' : animationType}
    />
  );
}
