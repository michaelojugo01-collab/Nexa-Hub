import {
  LINK_SOURCE_LABELS,
  LINK_TAG_SOURCES,
  tagLink,
  type AttributedSource,
  type AttributionEntry,
  type AttributionInput,
  type LinkClickResult,
  type LinkTag,
  type OrderAttribution,
  type TrackingLink,
  type TrackingLinkStats,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { featureOff } from '../feature-off';

/**
 * Fake attribution backend (R6, proposed; docs/decisions.md 2026-12-21 R6).
 *
 * - Clicks: a tagged link opened (web page or app) → POST /v1/links/clicks → a clickId with the
 *   server's time. Repeats of the same link from the same install within 30 minutes are one
 *   click. Clicks are ESTIMATED (bots and repeats filtered on a real server).
 * - The rule (`decide`): the last tagged click within 7 days before the order wins, if it was a
 *   link to this store; otherwise Direct / in-app, split by the screen the buyer came from.
 *   The result is stored on the order by the orders mock and never changes.
 * - Tracking links: named links for the store or one product (create, list, archive); stats
 *   come from the analytics server (orders are exact, clicks estimated).
 * No personal data in clicks or links.
 */

export const ATTRIBUTION_WINDOW_MS = 7 * 86_400_000;
export const CLICK_REPEAT_MS = 30 * 60_000;
export const TRACKING_LINKS_MAX = 50;
/** The public site (same placeholder as packages/config/site.ts). */
export const SITE_ORIGIN = 'https://nexahub.app';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

const ENTRIES: AttributionEntry[] = [
  'search',
  'home',
  'discover',
  'store_page',
  'product_page',
  'other',
];

export const ATTRIBUTED_LABELS: Record<AttributedSource, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  x: 'X',
  qr: 'QR code',
  copy_link: 'Copied link',
  bio: 'Bio link',
  other: 'Other apps',
  link: 'Tracking links',
  direct_search: 'Search in the app',
  direct_home: 'Home in the app',
  direct_discover: 'Discover in the app',
  direct_store_page: 'Your store page',
  direct_product_page: 'Product page',
  direct_other: 'Other in the app',
  untracked: 'Not tracked',
};

export type ClickRecord = {
  id: string;
  at: number;
  storeSlug: string;
  productSlug: string | null;
  tag: LinkTag;
  platform: 'ios' | 'android' | 'web';
  anonymousId: string | null;
  /** The tracking link the code belongs to (null for share tags). */
  linkId: string | null;
};

export type TrackingLinkRecord = {
  id: string;
  storeSlug: string;
  name: string;
  code: string;
  productId: string | null;
  createdAt: number;
  archivedAt: number | null;
};

type Db = {
  clicks: ClickRecord[];
  links: TrackingLinkRecord[];
  seq: number;
  /** History links the seller archived (history itself is never saved). */
  archivedHistory?: Record<string, number>;
};
const freshDb = (): Db => ({ clicks: [], links: [], seq: 1, archivedHistory: {} });
const MAX_CLICKS = 5000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type MockAttributionServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  persistence: MockPersistence;
  now: () => number;
  flagOn?: (flag: string) => boolean;
};

/** What the analytics server works out for links (orders exact, from stored attribution). */
export type LinkStatsProvider = (
  storeSlug: string,
  window: { start: number; end: number } | null,
) => Promise<Map<string, Omit<TrackingLinkStats, 'clicks'>>>;

export class MockAttributionServer {
  private db: Db = freshDb();
  private loaded: Promise<void> | null = null;
  /** R6 generated history (never saved): clicks and links of the demo vendor. */
  private history: () => { clicks: ClickRecord[]; links: TrackingLinkRecord[] } = () => ({
    clicks: [],
    links: [],
  });

  private get historyClicks() {
    return this.history().clicks;
  }

  private get historyLinks() {
    const archived = this.db.archivedHistory ?? {};
    return this.history().links.map((l) =>
      archived[l.id] === undefined ? l : { ...l, archivedAt: archived[l.id]! },
    );
  }

  constructor(private readonly options: MockAttributionServerOptions) {
    options.auth.onReset(() => this.reset());
  }

  private flagOn() {
    return this.options.flagOn?.('vendorAnalytics') ?? false;
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...freshDb(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => undefined);
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock attribution could not be saved'));
  }

  async reset() {
    this.db = freshDb();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  /** R6 demo history (generated from a seed; kept in memory only). */
  /** R6: generated history (fixtures/kemi.ts), read on each call so it follows the clock. */
  setHistory(history: () => { clicks: ClickRecord[]; links: TrackingLinkRecord[] }) {
    this.history = history;
  }

  private allLinks() {
    return [...this.historyLinks, ...this.db.links];
  }

  async clicksOf(storeSlug: string) {
    await this.ensureLoaded();
    return [...this.historyClicks, ...this.db.clicks].filter((c) => c.storeSlug === storeSlug);
  }

  async linksOf(storeSlug: string) {
    await this.ensureLoaded();
    return this.allLinks().filter((l) => l.storeSlug === storeSlug);
  }

  // ── Clicks ────────────────────────────────────────────────────────────────

  /** POST /v1/links/clicks (public). */
  async recordClick(body: Record<string, unknown>): Promise<MockResult<LinkClickResult>> {
    await this.ensureLoaded();
    const path = typeof body.path === 'string' ? body.path : '';
    const tag = validTag(body.tag);
    const platform = body.platform;
    if (!tag || !['ios', 'android', 'web'].includes(platform as string)) {
      return err(400, 'VALIDATION_ERROR', 'Send the link’s path, tag and platform.');
    }
    const segments = path.split('?')[0]!.split('/').filter(Boolean);
    const storeSlug = segments[0]?.toLowerCase() ?? '';
    const store = storeSlug ? await this.options.stores.findStoreRecord(storeSlug) : undefined;
    if (!store || segments.length > 2 || path.length > 200) {
      return err(400, 'VALIDATION_ERROR', 'That isn’t a store or product link.');
    }
    const anonymousId = typeof body.anonymousId === 'string' ? body.anonymousId.slice(0, 64) : null;
    const now = this.options.now();
    const link = tag.linkCode
      ? this.allLinks().find((l) => l.code === tag.linkCode && l.storeSlug === store.slug)
      : undefined;
    const productSlug = segments[1]?.toLowerCase() ?? null;
    const repeat = anonymousId
      ? this.db.clicks.find(
          (c) =>
            c.anonymousId === anonymousId &&
            c.storeSlug === store.slug &&
            c.productSlug === productSlug &&
            c.tag.source === tag.source &&
            c.tag.linkCode === tag.linkCode &&
            now - c.at < CLICK_REPEAT_MS,
        )
      : undefined;
    if (repeat) {
      return ok({ clickId: repeat.id, expiresAt: iso(repeat.at + ATTRIBUTION_WINDOW_MS) }, 201);
    }
    const click: ClickRecord = {
      id: `clk_${(this.db.seq++).toString(36).padStart(5, '0')}`,
      at: now,
      storeSlug: store.slug,
      productSlug,
      // A code that isn't one of this store's links counts as an untagged share.
      tag: tag.linkCode && !link ? { ...tag, source: 'other', linkCode: null } : tag,
      platform: platform as ClickRecord['platform'],
      anonymousId,
      linkId: link?.id ?? null,
    };
    this.db.clicks.push(click);
    if (this.db.clicks.length > MAX_CLICKS)
      this.db.clicks.splice(0, this.db.clicks.length - MAX_CLICKS);
    await this.persist();
    return ok({ clickId: click.id, expiresAt: iso(click.at + ATTRIBUTION_WINDOW_MS) }, 201);
  }

  // ── The rule ──────────────────────────────────────────────────────────────

  /**
   * Where an order came from, at `at` (checkout time). The app only sends what it kept; this
   * decides. Pure apart from reading clicks and links.
   */
  async decide(input: unknown, storeSlug: string, at: number): Promise<OrderAttribution> {
    await this.ensureLoaded();
    const a = (input && typeof input === 'object' ? input : {}) as Partial<AttributionInput>;
    const entry = ENTRIES.includes(a.entry as AttributionEntry)
      ? (a.entry as AttributionEntry)
      : 'other';
    let tagged: { tag: LinkTag; at: number; linkId: string | null } | null = null;
    const click =
      typeof a.clickId === 'string'
        ? [...this.db.clicks, ...this.historyClicks].find((c) => c.id === a.clickId)
        : undefined;
    if (click) {
      if (click.storeSlug === storeSlug)
        tagged = { tag: click.tag, at: click.at, linkId: click.linkId };
    } else {
      // No click on the server (it couldn't be posted): the tag and time the app kept, if sane.
      const tag = validTag(a.tag);
      const t = typeof a.taggedAt === 'string' ? Date.parse(a.taggedAt) : NaN;
      if (tag && Number.isFinite(t) && t <= at) {
        const link = tag.linkCode
          ? this.allLinks().find((l) => l.code === tag.linkCode)
          : undefined;
        // A tracking link code must be this store's; a share tag carries no store, so it counts.
        if (!tag.linkCode || link?.storeSlug === storeSlug) {
          tagged = { tag, at: t, linkId: link?.id ?? null };
        }
      }
    }
    if (tagged && at - tagged.at <= ATTRIBUTION_WINDOW_MS && tagged.at <= at) {
      const link = tagged.linkId ? this.allLinks().find((l) => l.id === tagged!.linkId) : null;
      const source: AttributedSource = link ? 'link' : tagged.tag.source;
      return {
        source,
        label: link ? `Tracking link: ${link.name}` : ATTRIBUTED_LABELS[source],
        kind: 'tagged',
        trackingLinkId: link?.id ?? null,
        trackingLinkName: link?.name ?? null,
      };
    }
    const source = `direct_${entry}` as AttributedSource;
    return {
      source,
      label: ATTRIBUTED_LABELS[source],
      kind: 'direct',
      trackingLinkId: null,
      trackingLinkName: null,
    };
  }

  // ── Tracking links ────────────────────────────────────────────────────────

  private async seller(authorization: string | undefined) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!this.flagOn()) {
      return {
        error: featureOff('Tracking links aren’t available yet.'),
      };
    }
    const store = user.roles.includes('seller')
      ? await this.options.stores.findStoreRecordByOwner(user.id)
      : undefined;
    if (!store) return { error: err(403, 'NOT_SELLER', 'Set up your store to make links.') };
    return { user, store };
  }

  /** The link as the seller sees it (stats filled in by the analytics server). */
  async view(l: TrackingLinkRecord, stats: TrackingLinkStats): Promise<TrackingLink> {
    const product = l.productId ? await this.options.products.record(l.productId) : undefined;
    const path = product ? `/${l.storeSlug}/${product.slug}` : `/${l.storeSlug}`;
    const campaign = product ? 'product' : 'store';
    const tag = { source: 'link', campaign, linkCode: l.code } as const;
    const store = await this.options.stores.findStoreRecord(l.storeSlug);
    return {
      id: l.id,
      name: l.name,
      code: l.code,
      target: {
        kind: campaign,
        productId: l.productId,
        title: product?.title ?? store?.name ?? l.storeSlug,
      },
      url: tagLink(`${SITE_ORIGIN}${path}`, { ...tag, medium: 'tracking_link' }),
      qrUrl: tagLink(`${SITE_ORIGIN}${path}`, { ...tag, medium: 'qr' }),
      createdAt: iso(l.createdAt),
      archivedAt: l.archivedAt === null ? null : iso(l.archivedAt),
      stats,
    };
  }

  /** Clicks per link in a window (estimated). */
  async clickCounts(storeSlug: string, window: { start: number; end: number } | null) {
    const counts = new Map<string, number>();
    for (const c of await this.clicksOf(storeSlug)) {
      if (!c.linkId) continue;
      if (window && (c.at < window.start || c.at >= window.end)) continue;
      counts.set(c.linkId, (counts.get(c.linkId) ?? 0) + 1);
    }
    return counts;
  }

  /** For the analytics server: the seller's links (after the flag and seller checks). */
  async sellerLinks(authorization: string | undefined) {
    const who = await this.seller(authorization);
    if (who.error) return { error: who.error };
    return {
      store: who.store,
      links: this.allLinks().filter((l) => l.storeSlug === who.store.slug),
    };
  }

  async create(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<TrackingLinkRecord>> {
    const who = await this.seller(authorization);
    if (who.error) return who.error;
    const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
    if (name.length < 2 || name.length > 40) {
      return err(400, 'VALIDATION_ERROR', 'Give the link a name of 2 to 40 characters.');
    }
    const productId = typeof body.productId === 'string' ? body.productId : null;
    if (productId) {
      const p = await this.options.products.record(productId);
      if (!p || p.storeSlug !== who.store.slug || p.state !== 'live') {
        return err(404, 'NOT_FOUND', 'Choose one of your live products.');
      }
    }
    const active = this.allLinks().filter(
      (l) => l.storeSlug === who.store.slug && l.archivedAt === null,
    );
    if (active.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      return err(409, 'TRACKING_LINK_NAME_TAKEN', 'You already have a link with that name.');
    }
    if (active.length >= TRACKING_LINKS_MAX) {
      return err(
        409,
        'TRACKING_LINK_LIMIT',
        `You can have ${TRACKING_LINKS_MAX} links. Archive one you no longer use.`,
      );
    }
    const link: TrackingLinkRecord = {
      id: `tl_${(this.db.seq++).toString(36).padStart(5, '0')}`,
      storeSlug: who.store.slug,
      name,
      code: this.newCode(),
      productId,
      createdAt: this.options.now(),
      archivedAt: null,
    };
    this.db.links.push(link);
    await this.persist();
    return ok(link, 201);
  }

  /** R14: one link to the owner's store per campaign, when it goes live. Null while R6 is off. */
  async campaignLink(storeSlug: string, title: string): Promise<string | null> {
    await this.ensureLoaded();
    if (!this.flagOn()) return null;
    const active = this.allLinks().filter(
      (l) => l.storeSlug === storeSlug && l.archivedAt === null,
    );
    if (active.length >= TRACKING_LINKS_MAX) return null;
    const base = `Campaign: ${title}`.slice(0, 36);
    const taken = (n: string) => active.some((l) => l.name.toLowerCase() === n.toLowerCase());
    let name = base;
    for (let i = 2; taken(name); i++) name = `${base} ${i}`;
    const link: TrackingLinkRecord = {
      id: `tl_${(this.db.seq++).toString(36).padStart(5, '0')}`,
      storeSlug,
      name,
      code: this.newCode(),
      productId: null,
      createdAt: this.options.now(),
      archivedAt: null,
    };
    this.db.links.push(link);
    await this.persist();
    const tag = { source: 'link', campaign: 'store', linkCode: link.code } as const;
    return tagLink(`${SITE_ORIGIN}/${storeSlug}`, { ...tag, medium: 'tracking_link' });
  }

  /** R14 (D17): what a campaign's link brought, for the owner. Null when the link is gone. */
  async campaignResults(storeSlug: string, url: string) {
    await this.ensureLoaded();
    const code = new URL(url).searchParams;
    const link = this.allLinks().find(
      (l) => l.storeSlug === storeSlug && [...code.values()].includes(l.code),
    );
    if (!link) return null;
    return { linkId: link.id, clicks: (await this.clickCounts(storeSlug, null)).get(link.id) ?? 0 };
  }

  async archive(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<TrackingLinkRecord>> {
    const who = await this.seller(authorization);
    if (who.error) return who.error;
    const link = this.allLinks().find((l) => l.id === id && l.storeSlug === who.store.slug);
    if (!link) return err(404, 'NOT_FOUND', 'We couldn’t find that link.');
    if (link.archivedAt === null) {
      const at = this.options.now();
      const own = this.db.links.find((l) => l.id === id);
      if (own) own.archivedAt = at;
      else this.db.archivedHistory = { ...this.db.archivedHistory, [id]: at };
      await this.persist();
      return ok({ ...link, archivedAt: at });
    }
    return ok(link);
  }

  private newCode() {
    const used = new Set(this.allLinks().map((l) => l.code));
    let n = this.db.seq * 7919 + used.size * 104_729;
    for (;;) {
      let code = '';
      let x = n;
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[x % CODE_CHARS.length];
        x = Math.floor(x / CODE_CHARS.length) + (i + 1) * 31;
      }
      if (!used.has(code)) return code;
      n += 1;
    }
  }
}

function iso(ms: number) {
  return new Date(ms).toISOString();
}

/** A tag object from a request, checked field by field (unknown values → null). */
export function validTag(value: unknown): LinkTag | null {
  if (!value || typeof value !== 'object') return null;
  const t = value as Record<string, unknown>;
  const linkCode =
    typeof t.linkCode === 'string' && /^[A-Z0-9]{6}$/.test(t.linkCode) ? t.linkCode : null;
  const source = LINK_TAG_SOURCES.find((s) => s === t.source);
  if (!source) return null;
  const medium = ['share', 'qr', 'tracking_link'].includes(t.medium as string)
    ? (t.medium as LinkTag['medium'])
    : 'share';
  const campaign = t.campaign === 'product' ? 'product' : 'store';
  return { source: linkCode ? 'link' : source, medium, campaign, linkCode };
}

export { LINK_SOURCE_LABELS };
