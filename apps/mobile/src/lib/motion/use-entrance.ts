import { useEffect, useState } from 'react';

import { motion as motionTokens } from '@nexa/ui';

/**
 * The staggered fade-up plays only when a list first appears. Cells that mount later (a
 * recycled cell while scrolling back to the top, a new page) just show: nothing animates while
 * scrolling. Pass `ready` = the list has data (the window starts then). Returns the index to pass to `Appear`, or null for "no entrance".
 */
export function useEntrance(ready = true, windowMs = 600) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setOpen(false), windowMs);
    return () => clearTimeout(t);
  }, [ready, windowMs]);
  return (index: number) => (open && index < motionTokens.staggerMaxItems ? index : null);
}
