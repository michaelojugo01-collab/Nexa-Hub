import { isValidSlug } from '@nexa/api-contract';
import { site } from '@nexa/config/site';

/**
 * Maps a link that opened the app to an app route. Public web links (F3) use the site's paths:
 *   https://nexahub.app/{store}            → /store/{store}
 *   https://nexahub.app/{store}/{product}  → /product/{store}/{product}
 *   https://nexahub.app/@{username}        → /user/{username}
 *   https://nexahub.app/c/{collection}     → /collections/{collection} (R10)
 * The same paths work with the app scheme (nexahub://adaezeprints). App routes such as
 * nexahub://store/{slug} pass through. Anything else opens Home. Development-client and
 * Expo Go URLs are left alone. The query string (e.g. ?ref=CODE) is kept.
 */

/** First path segments that are app routes, not store slugs (all are reserved slugs). */
const APP_ROUTES = new Set([
  'store',
  'product',
  'user',
  'seller',
  'account',
  'dev',
  'welcome',
  'phone',
  'verify',
  'email-sign-in',
  'intent',
  'username',
  'interests',
  'discover',
  'messages',
  'profile',
  'library',
  'checkout',
  'orders',
  'disputes',
  'notifications',
  'chat',
  // F10
  'search',
  'category',
  // R1: /bundle/{store}/{bundle} is the same path on the web and in the app
  'bundle',
  'supporters',
  // R10
  'collections',
  // R12
  'leaderboards',
  // R3
  'posts',
  'memberships',
  'channels',
  // R5, R7, R11, R14
  'cart',
  'student-marketplace',
  'reviews',
  'campaigns',
  // R15
  'events',
  'tickets',
  'ticket-transfers',
  // F13, and the sign-up steps
  'legal',
  'accept-terms',
  'student-campus',
]);

/** Routes that only open signed in (app/_layout.tsx keeps the same list; a test checks). */
const ACCOUNT_ROUTES = new Set([
  'account',
  'seller',
  'library',
  'checkout',
  'cart',
  'orders',
  'disputes',
  'notifications',
  'chat',
  'memberships',
  'channels',
  'tickets',
  // Tabs that ask a guest to sign in
  'messages',
  'profile',
]);

export function needsAccount(path: string) {
  return ACCOUNT_ROUTES.has(path.split(/[/?#]/)[1] ?? '');
}

const PRODUCT_SLUG = /^(?!.*--)[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;
const USERNAME = /^[a-z][a-z0-9_]{2,19}$/;
const HOME = '/';

function splitUrl(url: string): { scheme: string | null; host: string; rest: string } {
  const match = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)(.*)$/i.exec(url);
  if (!match) return { scheme: null, host: '', rest: url };
  return { scheme: match[1]!.toLowerCase(), host: match[2]!.toLowerCase(), rest: match[3] ?? '' };
}

/** Path (and query) inside our domain or scheme, or null for URLs that aren't ours. */
function ownPath(url: string): string | null {
  const { scheme, host, rest } = splitUrl(url);
  if (scheme === null) return url.startsWith('/') ? url : `/${url}`;
  if (scheme === 'https' || scheme === 'http') {
    return host === site.domain || host === `www.${site.domain}` ? rest || '/' : null;
  }
  // nexahub://adaezeprints/product: the "host" is the first path segment.
  if (scheme === site.scheme) return `/${host}${rest}`;
  return null;
}

/** Adds src=web_link (or ref_code when the link has ?ref=) unless the link already has a src. */
function withSource(query: string) {
  if (/[?&]src=/.test(query)) return query;
  const src = /[?&]ref=/.test(query) ? 'ref_code' : 'web_link';
  return query ? `${query}&src=${src}` : `?src=${src}`;
}

export function mapIncomingLink(url: string): string {
  const path = ownPath(url);
  if (path === null) return url; // dev client, Expo Go, other apps' links: not ours to change

  const [pathname = '/', ...queryParts] = path.split('?');
  const query = queryParts.length ? `?${queryParts.join('?')}` : '';
  const segments = pathname
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });

  if (segments.length === 0) return HOME;
  const [first, second] = segments as [string, string | undefined];

  // Developer screens are never opened from a link in a release build.
  if (first === 'dev' && !__DEV__) return HOME;
  if (APP_ROUTES.has(first)) return `${pathname}${query}`;

  // R10: a featured collection's web link (store slugs are 3+ characters, so "c" is free).
  if (first === 'c' && segments.length === 2 && second && PRODUCT_SLUG.test(second.toLowerCase())) {
    const tagged = splitUrl(url).scheme === null ? query : withSource(query);
    return `/collections/${second.toLowerCase()}${tagged}`;
  }

  if (first.startsWith('@') && segments.length === 1) {
    const username = first.slice(1).toLowerCase();
    return USERNAME.test(username) ? `/user/${username}${query}` : HOME;
  }

  const store = first.toLowerCase();
  if (!isValidSlug(store)) return HOME;
  // F11 traffic sources: a link from outside the app (web, WhatsApp, a QR code) says so.
  const tagged = splitUrl(url).scheme === null ? query : withSource(query);
  if (segments.length === 1) return `/store/${store}${tagged}`;
  if (segments.length === 2 && second && PRODUCT_SLUG.test(second.toLowerCase())) {
    return `/product/${store}/${second.toLowerCase()}${tagged}`;
  }
  return HOME;
}
