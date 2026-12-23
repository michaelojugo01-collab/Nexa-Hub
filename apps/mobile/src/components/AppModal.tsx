import { Modal, type ModalProps } from 'react-native';

import { isClosed, useAppStatus } from '@/stores/app-status-store';
import { useLockStore } from '@/stores/lock-store';

/**
 * React Native's Modal for this app: use it (or `Sheet`) instead of `Modal`. A modal is its own
 * window above every screen, so the app lock and the maintenance page can't cover it: while
 * either shows it closes, and it comes back afterwards (its owner still says `visible`).
 */
export function AppModal({ visible = true, animationType, ...rest }: ModalProps) {
  const locked = useLockStore((s) => s.locked);
  const closed = useAppStatus(isClosed);
  const covered = locked || closed;
  return (
    <Modal
      {...rest}
      visible={visible && !covered}
      // Nothing private stays on screen while a closing animation plays.
      animationType={covered ? 'none' : animationType}
    />
  );
}
