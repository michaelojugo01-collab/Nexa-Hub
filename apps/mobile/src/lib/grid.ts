/**
 * Two-column grids: the outer side of each column gets the screen padding (px-5) and the
 * inner sides 4 each, so cards line up with the screen edges and sit 8 apart. Grid headers
 * keep their own px-5.
 */
export function gridColumnPadding(index: number): string {
  return index % 2 === 0 ? 'pl-5 pr-1' : 'pl-1 pr-5';
}
