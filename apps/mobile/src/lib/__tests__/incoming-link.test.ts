import { mapIncomingLink } from '../incoming-link';

describe('mapIncomingLink', () => {
  it.each([
    // Public web links (universal links / App Links)
    ['https://nexahub.app/adaezeprints', '/store/adaezeprints?src=web_link'],
    ['https://www.nexahub.app/adaezeprints', '/store/adaezeprints?src=web_link'],
    ['https://nexahub.app/AdaezePrints', '/store/adaezeprints?src=web_link'],
    ['https://nexahub.app/adaezeprints/', '/store/adaezeprints?src=web_link'],
    [
      'https://nexahub.app/adaezeprints/ankara-print-pattern-pack-40-designs',
      '/product/adaezeprints/ankara-print-pattern-pack-40-designs?src=web_link',
    ],
    ['https://nexahub.app/@adaeze', '/user/adaeze'],
    ['https://nexahub.app/%40adaeze', '/user/adaeze'],
    ['https://nexahub.app/adaezeprints?ref=ADA25', '/store/adaezeprints?ref=ADA25&src=ref_code'],
    ['https://nexahub.app/', '/'],
    ['https://nexahub.app', '/'],
    // Same paths with the app scheme
    ['nexahub://adaezeprints', '/store/adaezeprints?src=web_link'],
    [
      'nexahub://adaezeprints/adire-textile-mockups',
      '/product/adaezeprints/adire-textile-mockups?src=web_link',
    ],
    ['nexahub://@chidi', '/user/chidi'],
    // App routes pass through
    ['nexahub://store/jollofacademy', '/store/jollofacademy'],
    ['nexahub://seller/setup', '/seller/setup'],
    ['/store/kolacreates', '/store/kolacreates'],
    // R1: the web's bundle page has the app route's path
    [
      'https://nexahub.app/bundle/adaezeprints/fashion-business-kit',
      '/bundle/adaezeprints/fashion-business-kit',
    ],
    // R10: a collection's web link (shared with src=collection, kept)
    [
      'https://nexahub.app/c/back-to-school?src=collection',
      '/collections/back-to-school?src=collection',
    ],
    ['https://nexahub.app/c/back-to-school', '/collections/back-to-school?src=web_link'],
    ['https://nexahub.app/c/x', '/'],
    // Plain paths (already inside the app)
    ['/kolacreates', '/store/kolacreates'],
    ['/', '/'],
  ])('%s → %s', (url, route) => {
    expect(mapIncomingLink(url)).toBe(route);
  });

  it.each([
    'https://nexahub.app/a',
    'https://nexahub.app/sitemap.xml',
    'https://nexahub.app/.well-known/apple-app-site-association',
    'https://nexahub.app/ada--eze',
    'https://nexahub.app/adaezeprints/x',
    'https://nexahub.app/adaezeprints/a/b',
    'https://nexahub.app/@a',
    'https://nexahub.app/@bad-name!',
    'nexahub://%E0%A4%A',
  ])('opens Home for unknown links: %s', (url) => {
    expect(mapIncomingLink(url)).toBe('/');
  });

  it.each([
    'exp+nexahub://expo-development-client/?url=http%3A%2F%2F192.168.1.10%3A8081',
    'exp://192.168.1.10:8081/--/store/adaezeprints',
    'https://example.com/adaezeprints',
    'https://evil-nexahub.app/adaezeprints',
  ])('leaves other URLs alone: %s', (url) => {
    expect(mapIncomingLink(url)).toBe(url);
  });
});
