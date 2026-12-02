import { describe, expect, it, vi } from 'vitest';

import { setAnalyticsSender, track } from '../analytics';

describe('analytics', () => {
  it('logs events to the console in mock mode', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    track('get_app_click', { platform: 'android', path: '/adaezeprints', ref: 'ADA25' });
    expect(info).toHaveBeenCalledWith('[analytics]', 'get_app_click', {
      platform: 'android',
      path: '/adaezeprints',
      ref: 'ADA25',
    });
  });

  it('never throws, even if the sender fails', () => {
    setAnalyticsSender(() => {
      throw new Error('down');
    });
    expect(() => track('ref_code_copied', { ref: 'X1', path: '/' })).not.toThrow();
  });
});

describe('web behaviour events (F11)', () => {
  const browser = (search: string, referrer = '') => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      location: { search },
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    });
    vi.stubGlobal('document', { referrer });
  };

  it('turns a product page view into a product_view from a web link, with no personal data', async () => {
    const { pendingWebEvents, track: t } = await import('../analytics');
    browser('?utm_source=whatsapp');
    t('page_view', {
      type: 'product',
      path: '/adaezeprints/adire',
      ref: null,
      storeId: 'str_adaeze',
      productId: 'prd_001',
    });
    const e = pendingWebEvents().at(-1)!;
    expect(e).toMatchObject({
      type: 'product_view',
      productId: 'prd_001',
      storeId: 'str_adaeze',
      source: 'web_link',
      webPlatform: 'whatsapp',
      platform: 'web',
    });
    expect(e.anonymousId).toMatch(/^anon_/);
    expect(JSON.stringify(e)).not.toMatch(/@|\+234/);
  });

  it('counts a link with a referral code as the referral source', async () => {
    const { pendingWebEvents, track: t } = await import('../analytics');
    browser('?ref=ADA25');
    t('page_view', { type: 'store', path: '/adaezeprints', ref: 'ADA25', storeId: 'str_adaeze' });
    expect(pendingWebEvents().at(-1)).toMatchObject({
      type: 'store_view',
      source: 'ref_code',
      refCode: 'ADA25',
    });
  });
});
