import type { LinkTag, LinkTagSource } from './client';

/**
 * R6 link tags (proposed, docs/decisions.md 2026-12-21 R6): one reader and one writer for the
 * app, the web and the mock server, so a shared link always carries the same tag.
 *
 *   ?utm_source=whatsapp&utm_medium=share&utm_campaign=product[&nxl=K7Q2M9]
 *
 * `ref` is NOT a source tag: it stays the referral code (D3, R8). Tags never carry personal
 * data (no user, buyer or seller ids, phone numbers or names); the store and product slugs
 * are already public in the path.
 */

export const LINK_TAG_SOURCES: readonly LinkTagSource[] = [
  'whatsapp',
  'instagram',
  'tiktok',
  'x',
  'qr',
  'copy_link',
  'bio',
  'other',
  'link',
];
const MEDIUMS: readonly LinkTag['medium'][] = ['share', 'qr', 'tracking_link'];
const CAMPAIGNS: readonly LinkTag['campaign'][] = ['store', 'product'];
const LINK_CODE = /^[A-Z0-9]{6}$/;

/** The query keys a tag uses (and nothing else is added to a link). */
export const LINK_TAG_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'nxl'] as const;

function params(query: string) {
  const out = new Map<string, string>();
  const q = query.includes('?') ? query.slice(query.indexOf('?') + 1) : query;
  for (const part of q.split('#')[0]!.split('&')) {
    if (!part) continue;
    const [k, ...rest] = part.split('=');
    try {
      out.set(decodeURIComponent(k!), decodeURIComponent(rest.join('=').replace(/\+/g, ' ')));
    } catch {
      // a broken escape is ignored, like a missing key
    }
  }
  return out;
}

/** The tag in a query string or URL, or null if it has none (or a value we don't know). */
export function parseLinkTag(queryOrUrl: string): LinkTag | null {
  const p = params(queryOrUrl);
  const code = p.get('nxl')?.toUpperCase() ?? null;
  const linkCode = code && LINK_CODE.test(code) ? code : null;
  const rawSource = p.get('utm_source')?.toLowerCase();
  const source = linkCode ? 'link' : (LINK_TAG_SOURCES.find((s) => s === rawSource) ?? null);
  if (!source) return null;
  const rawMedium = p.get('utm_medium')?.toLowerCase();
  const medium =
    MEDIUMS.find((m) => m === rawMedium) ??
    (linkCode ? 'tracking_link' : source === 'qr' ? 'qr' : 'share');
  const rawCampaign = p.get('utm_campaign')?.toLowerCase();
  const campaign = CAMPAIGNS.find((c) => c === rawCampaign) ?? 'store';
  return { source, medium, campaign, linkCode };
}

/** Adds the tag to a link (replacing any tag already there; other parameters stay). */
export function tagLink(url: string, tag: LinkTag): string {
  const [base, ...rest] = url.split('?');
  const keep = rest
    .join('?')
    .split('&')
    .filter((part) => part && !LINK_TAG_KEYS.some((k) => part.startsWith(`${k}=`)));
  const add = [
    `utm_source=${tag.source}`,
    `utm_medium=${tag.medium}`,
    `utm_campaign=${tag.campaign}`,
    ...(tag.linkCode ? [`nxl=${tag.linkCode}`] : []),
  ];
  return `${base}?${[...keep, ...add].join('&')}`;
}

/** The tag the share sheet uses for a target (R6: tagged links are the default). */
export function shareTag(source: Exclude<LinkTagSource, 'link'>, campaign: LinkTag['campaign']) {
  return {
    source,
    medium: source === 'qr' ? 'qr' : 'share',
    campaign,
    linkCode: null,
  } satisfies LinkTag;
}

/** Words for a source, the same in every front end (the server sends its own labels too). */
export const LINK_SOURCE_LABELS: Record<LinkTagSource, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  x: 'X',
  qr: 'QR code',
  copy_link: 'Copied link',
  bio: 'Bio link',
  other: 'Other apps',
  link: 'Tracking link',
};
