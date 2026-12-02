import type { WebPlatform } from '@nexa/api-contract';

/**
 * Which platform a web visitor came from (F11 traffic sources): the link's utm_source if
 * there is one, else the referrer's host. WhatsApp often sends no referrer, so a link shared
 * there should carry ?utm_source=whatsapp (the app's share sheet can add it later).
 */
export function webPlatformOf(search: string, referrer: string): WebPlatform {
  const utm = /[?&]utm_source=([^&#]+)/i.exec(search)?.[1]?.toLowerCase() ?? '';
  const host = (() => {
    try {
      return referrer ? new URL(referrer).hostname.toLowerCase() : '';
    } catch {
      return '';
    }
  })();
  const text = `${utm} ${host}`;
  if (/whatsapp|\bwa\b|wa\.me/.test(text)) return 'whatsapp';
  if (/instagram|\big\b/.test(text)) return 'instagram';
  if (/tiktok/.test(text)) return 'tiktok';
  if (/twitter|\bx\b|t\.co|x\.com/.test(text)) return 'x';
  if (/facebook|\bfb\b/.test(text)) return 'facebook';
  return 'other';
}
