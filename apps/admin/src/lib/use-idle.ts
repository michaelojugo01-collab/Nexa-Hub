import { useCallback, useEffect, useRef, useState } from 'react';

const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'focus'] as const;

/** Warn this long before the idle sign-out. */
export const IDLE_WARNING_SEC = 60;

/**
 * Signs out after `timeoutSec` without activity (F12 proposal: 15 minutes). Shows a warning
 * `IDLE_WARNING_SEC` before. The server ends the session on its own clock too.
 */
export function useIdleSignOut(timeoutSec: number, onTimeout: () => void) {
  const last = useRef(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const onTimeoutRef = useRef(onTimeout);
  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  const stillHere = useCallback(() => {
    last.current = Date.now();
    setSecondsLeft(null);
  }, []);

  useEffect(() => {
    last.current = Date.now();
    const touch = () => {
      // Once the warning shows, only "Stay signed in" keeps the session.
      if (Date.now() - last.current < (timeoutSec - IDLE_WARNING_SEC) * 1000) {
        last.current = Date.now();
      }
    };
    for (const e of EVENTS) window.addEventListener(e, touch, { passive: true });
    const timer = window.setInterval(() => {
      const idle = (Date.now() - last.current) / 1000;
      if (idle >= timeoutSec) {
        window.clearInterval(timer);
        onTimeoutRef.current();
      } else if (idle >= timeoutSec - IDLE_WARNING_SEC) {
        setSecondsLeft(Math.ceil(timeoutSec - idle));
      } else {
        setSecondsLeft(null);
      }
    }, 1000);
    return () => {
      for (const e of EVENTS) window.removeEventListener(e, touch);
      window.clearInterval(timer);
    };
  }, [timeoutSec]);

  return { secondsLeft, stillHere };
}
