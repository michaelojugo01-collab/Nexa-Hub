import { describe, expect, it } from 'vitest';

import { webPlatformOf } from '../web-source';

describe('webPlatformOf', () => {
  it.each([
    ['?utm_source=whatsapp', '', 'whatsapp'],
    ['', 'https://l.instagram.com/', 'instagram'],
    ['', 'https://t.co/abc', 'x'],
    ['?utm_source=tiktok', '', 'tiktok'],
    ['', 'https://m.facebook.com/', 'facebook'],
    ['', '', 'other'],
  ])('%s %s → %s', (search, referrer, platform) => {
    expect(webPlatformOf(search, referrer)).toBe(platform);
  });
});
