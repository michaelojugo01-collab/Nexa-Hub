/** Space between stacked chevrons, in a 24 box. */
const GAP = 4.8;

/** SVG paths of `rank` stacked chevrons, centred in a 24 × 24 box (1 to 4). */
export function chevronPaths(rank: number): string[] {
  const n = Math.min(4, Math.max(1, rank));
  const top = 12 - ((n - 1) * GAP + 6) / 2;
  return Array.from({ length: n }, (_, i) => {
    const y = +(top + i * GAP).toFixed(2);
    return `M4 ${+(y + 6).toFixed(2)}L12 ${y}L20 ${+(y + 6).toFixed(2)}`;
  });
}
