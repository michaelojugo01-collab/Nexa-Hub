import type { ImageVariants } from '@nexa/api-contract';

const PICSUM = /^(https:\/\/picsum\.photos\/seed\/[^/]+)\/\d+\/\d+$/;

/**
 * Pretend CDN resizing (F10): picsum covers get real small/medium/large sizes (4:3); any other
 * URL (a seller's own uploaded file in mock mode) is used for every size.
 */
export function coverVariants(url: string | null): ImageVariants | null {
  if (!url) return null;
  const match = PICSUM.exec(url);
  if (!match) return { small: url, medium: url, large: url };
  const base = match[1]!;
  return { small: `${base}/400/300`, medium: `${base}/800/600`, large: `${base}/1200/900` };
}
