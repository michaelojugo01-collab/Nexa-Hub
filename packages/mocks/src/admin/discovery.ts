import type {
  AdminCollection,
  FeedWeights,
  FeedWeightValues,
  DiscoveryExclusion,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import {
  FEED_FEATURED_POSITIONS,
  FEED_MAX_PER_SELLER,
  FEED_PAGE_SIZE,
  RECENCY_HALF_LIFE_DAYS,
} from '../discovery/config';
import type { CollectionRecord, ExclusionRecord, MockDiscoveryServer } from '../discovery/server';
import type { Account, MockAdminServer } from './server';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

const DAY = 86_400_000;
const COLLECTION_MAX_ITEMS = 48;
const COLLECTION_MIN_ITEMS = 4;
const COLLECTION_MAX_DAYS = 60;
const WEIGHT_KEYS = ['recency', 'velocity', 'rating', 'trust', 'match'] as const;

const slugify = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'collection';

/**
 * R10 (proposed) on the mock admin server: featured collections, the feed's score weights
 * (super-admin), "Preview feed as user" with the score breakdown, and leaderboard exclusions.
 * The core server checks the role, reason and version; every change is audited. The data
 * lives in the discovery mock (the feed reads it from there).
 */
export class AdminDiscovery {
  private discovery: MockDiscoveryServer | null = null;

  constructor(private readonly core: MockAdminServer) {}

  setDiscovery(discovery: MockDiscoveryServer) {
    this.discovery = discovery;
  }

  private get d() {
    if (!this.discovery) throw new Error('Discovery mock not wired');
    return this.discovery;
  }

  // ── Collections ───────────────────────────────────────────────────────────

  private async view(c: CollectionRecord, account: Account): Promise<AdminCollection> {
    const status = this.d.collectionStatus(c);
    const edit = this.core.can(account.role, 'collections.edit');
    return {
      id: c.id,
      slug: c.slug,
      title: c.title,
      description: c.description,
      coverUrl: c.coverUrl,
      curatorNote: c.curatorNote,
      items: await this.d.adminCollectionItems(c),
      startsAt: c.startsAt === null ? null : this.core.iso(c.startsAt),
      endsAt: c.endsAt === null ? null : this.core.iso(c.endsAt),
      status,
      createdBy: c.createdBy,
      updatedAt: this.core.iso(c.updatedAt),
      version: c.version,
      can: {
        edit: edit && status !== 'ended',
        publish: edit && (status === 'draft' || status === 'unpublished'),
        unpublish: edit && (status === 'live' || status === 'scheduled'),
      },
    };
  }

  async listCollections(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'featured.view');
    if ('error' in auth) return auth.error;
    const order = { live: 0, scheduled: 1, draft: 2, unpublished: 3, ended: 4 };
    const rows = [...(await this.d.collections())].sort(
      (a, b) =>
        order[this.d.collectionStatus(a)] - order[this.d.collectionStatus(b)] ||
        b.updatedAt - a.updatedAt,
    );
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok({
      ...page,
      data: await Promise.all(page.data.map((c) => this.view(c, auth.account))),
    });
  }

  async getCollection(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'featured.view');
    if ('error' in auth) return auth.error;
    const c = (await this.d.collections()).find((x) => x.id === id);
    if (!c) return err(404, 'NOT_FOUND', 'We couldn’t find that collection.');
    return ok(await this.view(c, auth.account));
  }

  async createCollection(authorization: string | undefined, body: Record<string, unknown>) {
    const auth = this.core.guard(authorization, 'collections.edit');
    if ('error' in auth) return auth.error;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (title.length < 3 || title.length > 60) {
      return err(400, 'VALIDATION_ERROR', 'Give the collection a title of 3–60 characters.');
    }
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (description.length > 140) {
      return err(400, 'VALIDATION_ERROR', 'Keep the description to 140 characters.');
    }
    const reason = this.core.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const all = await this.d.collections();
    let slug = slugify(title);
    for (let n = 2; all.some((c) => c.slug === slug); n++) slug = `${slugify(title)}-${n}`;
    const now = this.d.now();
    const c = await this.d.addCollection({
      slug,
      title,
      description,
      coverUrl: null,
      curatorNote: null,
      productIds: [],
      seed: null,
      startsAt: null,
      endsAt: null,
      published: false,
      unpublishedAt: null,
      createdBy: this.core.actor(auth.account),
      createdAt: now,
      updatedAt: now,
      version: 1,
    });
    this.core.audit(
      auth.account,
      'collections.create',
      { type: 'collection', id: c.id, label: c.title },
      null,
      { title, slug },
      reason.reason,
    );
    return ok(await this.view(c, auth.account), 201);
  }

  private snapshot(c: CollectionRecord) {
    return {
      title: c.title,
      description: c.description,
      coverUrl: c.coverUrl,
      curatorNote: c.curatorNote,
      productIds: [...c.productIds],
      startsAt: c.startsAt === null ? null : this.core.iso(c.startsAt),
      endsAt: c.endsAt === null ? null : this.core.iso(c.endsAt),
    };
  }

  async updateCollection(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ) {
    const auth = this.core.guard(authorization, 'collections.edit');
    if ('error' in auth) return auth.error;
    const c = (await this.d.collections()).find((x) => x.id === id);
    if (!c) return err(404, 'NOT_FOUND', 'We couldn’t find that collection.');
    const reason = this.core.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body.expectedVersion, c.version);
    if (stale) return stale;
    if (this.d.collectionStatus(c) === 'ended') {
      return err(409, 'INVALID_STATE', 'This collection has ended. Make a new one instead.');
    }
    const next = { ...c };
    if (body.title !== undefined) {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (title.length < 3 || title.length > 60) {
        return err(400, 'VALIDATION_ERROR', 'Give the collection a title of 3–60 characters.');
      }
      next.title = title;
    }
    if (body.description !== undefined) {
      const text = typeof body.description === 'string' ? body.description.trim() : '';
      if (text.length > 140) {
        return err(400, 'VALIDATION_ERROR', 'Keep the description to 140 characters.');
      }
      next.description = text;
    }
    if (body.coverUrl !== undefined) {
      if (body.coverUrl !== null && !/^https:\/\//.test(String(body.coverUrl))) {
        return err(400, 'VALIDATION_ERROR', 'Use an https:// image link for the cover.');
      }
      next.coverUrl = body.coverUrl as string | null;
    }
    if (body.curatorNote !== undefined) {
      const note = typeof body.curatorNote === 'string' ? body.curatorNote.trim() : '';
      if (note.length > 500) {
        return err(400, 'VALIDATION_ERROR', 'Keep the curator note to 500 characters.');
      }
      next.curatorNote = note || null;
    }
    if (body.productIds !== undefined) {
      if (
        !Array.isArray(body.productIds) ||
        body.productIds.some((x) => typeof x !== 'string') ||
        new Set(body.productIds).size !== body.productIds.length
      ) {
        return err(400, 'VALIDATION_ERROR', 'Send the items as a list of product ids, once each.');
      }
      if (body.productIds.length > COLLECTION_MAX_ITEMS) {
        return err(
          400,
          'VALIDATION_ERROR',
          `A collection holds up to ${COLLECTION_MAX_ITEMS} items.`,
        );
      }
      const added = (body.productIds as string[]).filter((p) => !c.productIds.includes(p));
      for (const p of added) {
        if (!(await this.d.isLiveProduct(p))) {
          return err(
            400,
            'VALIDATION_ERROR',
            'Only public, live products from active sellers can be added.',
          );
        }
      }
      next.productIds = body.productIds as string[];
      next.seed = null;
    }
    for (const key of ['startsAt', 'endsAt'] as const) {
      if (body[key] === undefined) continue;
      if (body[key] === null) {
        next[key] = null;
        continue;
      }
      const ms = typeof body[key] === 'string' ? Date.parse(body[key] as string) : NaN;
      if (Number.isNaN(ms)) return err(400, 'VALIDATION_ERROR', 'Choose a start and an end.');
      next[key] = ms;
    }
    const scheduleError = this.checkSchedule(next, c);
    if (scheduleError) return scheduleError;
    const before = this.snapshot(c);
    Object.assign(c, next, { updatedAt: this.d.now(), version: c.version + 1 });
    await this.d.saveCollections();
    this.core.audit(
      auth.account,
      'collections.update',
      { type: 'collection', id: c.id, label: c.title },
      before,
      this.snapshot(c),
      reason.reason,
    );
    return ok(await this.view(c, auth.account));
  }

  private checkSchedule(next: CollectionRecord, current: CollectionRecord) {
    if (next.startsAt === null || next.endsAt === null) return null;
    if (next.endsAt <= next.startsAt) {
      return err(400, 'VALIDATION_ERROR', 'The end must be after the start.');
    }
    if (next.endsAt - next.startsAt > COLLECTION_MAX_DAYS * DAY) {
      return err(
        400,
        'VALIDATION_ERROR',
        `A collection can run for at most ${COLLECTION_MAX_DAYS} days.`,
      );
    }
    const startChanged = next.startsAt !== current.startsAt;
    if (startChanged && next.startsAt < this.d.now() - 5 * 60_000 && current.published) {
      return err(400, 'VALIDATION_ERROR', 'The start can’t be moved into the past.');
    }
    if (next.endsAt <= this.d.now()) {
      return err(400, 'VALIDATION_ERROR', 'The end must be in the future.');
    }
    return null;
  }

  async collectionAction(
    authorization: string | undefined,
    id: string,
    action: string,
    body: Record<string, unknown>,
  ) {
    const auth = this.core.guard(authorization, 'collections.edit');
    if ('error' in auth) return auth.error;
    if (action !== 'publish' && action !== 'unpublish') {
      return err(404, 'NOT_FOUND', 'Unknown action.');
    }
    const c = (await this.d.collections()).find((x) => x.id === id);
    if (!c) return err(404, 'NOT_FOUND', 'We couldn’t find that collection.');
    const reason = this.core.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body.expectedVersion, c.version);
    if (stale) return stale;
    const status = this.d.collectionStatus(c);
    if (action === 'publish') {
      if (status !== 'draft' && status !== 'unpublished') {
        return err(409, 'INVALID_STATE', 'This collection is already published.');
      }
      const missing: string[] = [];
      if (!c.coverUrl) missing.push('a cover');
      if (c.productIds.length < COLLECTION_MIN_ITEMS) {
        missing.push(`at least ${COLLECTION_MIN_ITEMS} items`);
      }
      if (c.startsAt === null || c.endsAt === null) missing.push('a start and an end');
      else if (c.endsAt <= this.d.now()) missing.push('an end in the future');
      if (missing.length) {
        return err(409, 'INVALID_STATE', `Before publishing, add ${missing.join(', ')}.`);
      }
      c.published = true;
      c.unpublishedAt = null;
    } else {
      if (status !== 'live' && status !== 'scheduled') {
        return err(409, 'INVALID_STATE', 'This collection isn’t published.');
      }
      c.published = false;
      c.unpublishedAt = this.d.now();
    }
    c.updatedAt = this.d.now();
    c.version += 1;
    await this.d.saveCollections();
    this.core.audit(
      auth.account,
      `collections.${action}`,
      { type: 'collection', id: c.id, label: c.title },
      { status },
      { status: this.d.collectionStatus(c) },
      reason.reason,
    );
    return ok(await this.view(c, auth.account));
  }

  // ── Feed weights and preview ──────────────────────────────────────────────

  private async weightsView(account: Account): Promise<FeedWeights> {
    const w = await this.d.weights();
    return {
      weights: { ...w.values },
      halfLifeDays: RECENCY_HALF_LIFE_DAYS,
      featuredPositions: [...FEED_FEATURED_POSITIONS],
      pageSize: FEED_PAGE_SIZE,
      maxPerSeller: FEED_MAX_PER_SELLER,
      version: w.version,
      updatedBy: w.updatedBy,
      updatedAt: w.updatedAt === null ? null : this.core.iso(w.updatedAt),
      can: { edit: this.core.can(account.role, 'feed.weights') },
    };
  }

  async getWeights(authorization: string | undefined) {
    const auth = this.core.guard(authorization, 'feed.view');
    if ('error' in auth) return auth.error;
    return ok(await this.weightsView(auth.account));
  }

  async updateWeights(authorization: string | undefined, body: Record<string, unknown>) {
    const auth = this.core.guard(authorization, 'feed.weights');
    if ('error' in auth) return auth.error;
    const input = (body.weights ?? {}) as Record<string, unknown>;
    const values = {} as FeedWeightValues;
    for (const key of WEIGHT_KEYS) {
      const v = input[key];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) {
        return err(400, 'VALIDATION_ERROR', 'Each weight must be a number from 0 to 1.');
      }
      values[key] = Math.round(v * 100) / 100;
    }
    const total = WEIGHT_KEYS.reduce((sum, k) => sum + values[k], 0);
    if (Math.abs(total - 1) > 0.001) {
      return err(400, 'VALIDATION_ERROR', 'The weights must add up to exactly 1.');
    }
    const reason = this.core.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const current = await this.d.weights();
    const stale = this.core.checkVersion(body.expectedVersion, current.version);
    if (stale) return stale;
    const before = { ...current.values };
    await this.d.setWeights(values, this.core.actor(auth.account));
    this.core.audit(
      auth.account,
      'feed.weights',
      { type: 'feed_weights', id: 'feed_weights', label: 'Feed weights' },
      before,
      { ...values },
      reason.reason,
    );
    return ok(await this.weightsView(auth.account));
  }

  async preview(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'feed.view');
    if ('error' in auth) return auth.error;
    const userId = query.get('userId') || null;
    const p = query.get('personalised');
    const personalised = p === 'false' ? false : null;
    const result = await this.d.preview(userId, personalised);
    if (!result) return err(404, 'NOT_FOUND', 'We couldn’t find that user.');
    let userLabel = 'Guest';
    if (userId) {
      const user = await this.core.options.auth.findUserById(userId);
      const first = (user?.displayName ?? '').split(' ')[0] || 'User';
      userLabel = `${first} · ••••${userId.slice(-4)}`;
    }
    this.core.audit(
      auth.account,
      'feed.preview',
      { type: 'feed_weights', id: userId ?? 'guest', label: `Feed preview: ${userLabel}` },
      null,
      null,
      null,
    );
    return ok({ userLabel, personalised: result.personalised, items: result.items });
  }

  // ── Leaderboard exclusions ────────────────────────────────────────────────

  private async exclusionView(e: ExclusionRecord, account: Account): Promise<DiscoveryExclusion> {
    const store = await this.d.storeBySlug(e.storeSlug);
    return {
      id: e.id,
      store: { id: store?.id ?? e.storeSlug, slug: e.storeSlug, name: store?.name ?? e.storeSlug },
      reason: e.reason,
      createdBy: e.createdBy,
      createdAt: this.core.iso(e.createdAt),
      removedAt: e.removedAt === null ? null : this.core.iso(e.removedAt),
      version: e.version,
      can: { remove: !e.removedAt && this.core.can(account.role, 'leaderboards.exclude') },
    };
  }

  async listExclusions(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'featured.view');
    if ('error' in auth) return auth.error;
    const rows = [...(await this.d.exclusions())].sort(
      (a, b) => Number(!!a.removedAt) - Number(!!b.removedAt) || b.createdAt - a.createdAt,
    );
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok({
      ...page,
      data: await Promise.all(page.data.map((e) => this.exclusionView(e, auth.account))),
    });
  }

  async createExclusion(authorization: string | undefined, body: Record<string, unknown>) {
    const auth = this.core.guard(authorization, 'leaderboards.exclude');
    if ('error' in auth) return auth.error;
    const slug = typeof body.storeSlug === 'string' ? body.storeSlug.trim() : '';
    const store = slug ? await this.d.storeBySlug(slug) : null;
    if (!store) return err(400, 'VALIDATION_ERROR', 'We couldn’t find a store with that link.');
    const reason = this.core.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    if ((await this.d.exclusions()).some((e) => e.storeSlug === slug && !e.removedAt)) {
      return err(409, 'INVALID_STATE', 'This store is already kept off leaderboards.');
    }
    const e = await this.d.addExclusion(slug, reason.reason, this.core.actor(auth.account));
    this.core.audit(
      auth.account,
      'leaderboards.exclude',
      { type: 'leaderboard_exclusion', id: e.id, label: store.name },
      null,
      { storeSlug: slug },
      reason.reason,
    );
    return ok(await this.exclusionView(e, auth.account), 201);
  }

  async removeExclusion(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ) {
    const auth = this.core.guard(authorization, 'leaderboards.exclude');
    if ('error' in auth) return auth.error;
    const e = (await this.d.exclusions()).find((x) => x.id === id);
    if (!e) return err(404, 'NOT_FOUND', 'We couldn’t find that exclusion.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body?.expectedVersion, e.version);
    if (stale) return stale;
    if (e.removedAt) return err(409, 'INVALID_STATE', 'This exclusion was already removed.');
    e.removedAt = this.d.now();
    e.removedBy = this.core.actor(auth.account);
    e.version += 1;
    await this.d.saveExclusions();
    this.core.audit(
      auth.account,
      'leaderboards.include',
      { type: 'leaderboard_exclusion', id: e.id, label: e.storeSlug },
      { excluded: true },
      { excluded: false },
      reason.reason,
    );
    return ok(await this.exclusionView(e, auth.account));
  }
}
