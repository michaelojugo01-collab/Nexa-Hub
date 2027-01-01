import { useEffect, useState } from 'react';

const SECOND = 1000;

/**
 * Seconds left on a reservation: the server's number, less the time since it arrived. The phone's
 * own clock is never compared with the server's, because many phones show the wrong time.
 */
export function useHoldClock(secondsLeft: number, arrivedAt: number, onEnd: () => void) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), SECOND);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, secondsLeft - Math.floor(Math.max(0, now - arrivedAt) / SECOND));
  const over = left === 0;
  useEffect(() => {
    if (over) onEnd();
    // Once, when it runs out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}
