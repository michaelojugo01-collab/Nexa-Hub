import { describe, expect, it, vi } from 'vitest';

import { openInAppHref } from '../app-links';
import { pageTag, recordWebClick, withTag } from '../link-clicks';

const tag = pageTag('?utm_source=whatsapp&utm_medium=share&utm_campaign=product')!;

describe('R6 tagged links on the web', () => {
  it('reads the tag from the address (and ignores unknown values)', () => {
    expect(tag).toEqual({
      source: 'whatsapp',
      medium: 'share',
      campaign: 'product',
      linkCode: null,
    });
    expect(pageTag('?utm_source=evil')).toBeNull();
    expect(pageTag('?nxl=ABC123')?.source).toBe('link');
  });

  it('adds the tag and the web click id to the app link', () => {
    expect(withTag('/kemithreads/ankara-wrap-dress', tag, 'clk_00a1')).toBe(
      '/kemithreads/ankara-wrap-dress?utm_source=whatsapp&utm_medium=share&utm_campaign=product&nxc=clk_00a1',
    );
    expect(withTag('/kemithreads', null, null)).toBe('/kemithreads');
  });

  it('Open in app carries the tag next to the ref code on iOS and Android', () => {
    const tagging = { tag, clickId: 'clk_00a1' };
    expect(openInAppHref('ios', '/kemithreads', 'ADA25', tagging)).toBe(
      'nexahub://kemithreads?ref=ADA25&utm_source=whatsapp&utm_medium=share&utm_campaign=product&nxc=clk_00a1',
    );
    const android = openInAppHref('android', '/kemithreads', null, tagging);
    expect(android.startsWith('intent://nexahub.app/kemithreads?utm_source=whatsapp&')).toBe(true);
    expect(android).toContain('nxc=clk_00a1#Intent;');
    // Untagged pages are unchanged.
    expect(openInAppHref('ios', '/kemithreads', null)).toBe('nexahub://kemithreads');
  });

  it('mock mode only logs the click (no network), and never sends personal data', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    await expect(recordWebClick('/kemithreads', tag)).resolves.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith('[link-click]', '/kemithreads', tag);
    info.mockRestore();
    fetchSpy.mockRestore();
  });
});
