import { useEffect, useState } from 'react';

import { Text } from '@/components';
import { mockEarnings } from '@/lib/api/client';

import { copy } from './copy';

const words = copy.order;
const MINUTE = 60_000;

/** "2d 4h", "5h 12m" or "8m" until the server's time. A label only: the server decides. */
export function timeLeft(ms: number) {
  const minutes = Math.floor(ms / MINUTE);
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d > 0) return `${d}${words.left.days} ${h}${words.left.hours}`;
  if (h > 0) return `${h}${words.left.hours} ${m}${words.left.minutes}`;
  return `${m}${words.left.minutes}`;
}

/** Mock mode has its own clock (Dev settings → Advance time moves it). */
const clock = () => mockEarnings?.now() ?? Date.now();

/** "Auto-approves in 2d 4h": counts down to the server's release time. */
export function Countdown({
  until,
  onEnd,
  testID,
}: {
  until: string;
  /** The time has come: ask the server what happened. */
  onEnd: () => void;
  testID: string;
}) {
  const [now, setNow] = useState(clock);
  const left = Date.parse(until) - now;
  const over = left <= 0;
  useEffect(() => {
    const timer = setInterval(() => setNow(clock()), MINUTE / 2);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (over) onEnd();
    // Once, when it runs out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  return (
    <Text className="font-display text-label text-text" testID={testID}>
      {left < MINUTE ? words.countdownSoon : words.countdown(timeLeft(left))}
    </Text>
  );
}
