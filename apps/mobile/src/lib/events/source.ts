import type { EventSource } from '@nexa/api-contract';

const SOURCES: EventSource[] = [
  'search',
  'home',
  'discover',
  'store_page',
  'product_page',
  'library',
  'web_link',
  'qr',
  'notification',
  'ref_code',
  'other',
];

/**
 * Where a visit came from (F11 traffic sources): screens pass `src` in the route when they
 * open a product or store (`/product/a/b?src=search`). Unknown or missing → other.
 */
export function parseSource(src: string | string[] | undefined): EventSource {
  const value = Array.isArray(src) ? src[0] : src;
  return SOURCES.includes(value as EventSource) ? (value as EventSource) : 'other';
}
