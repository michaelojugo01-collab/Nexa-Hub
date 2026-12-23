import type {
  Channel,
  ChannelMessage,
  OwnBroadcast,
  OwnPost,
  Post,
  PostAccess,
  PostAttachment,
  PostAttachmentAccess,
  PostAttachmentKind,
  PostAttachmentTicket,
  PostVisibility,
  Report,
  BroadcastAudience,
} from '@nexa/api-contract';
import { isAllowedImageType } from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import { MOCK_UPLOAD_ORIGIN, type MockStoreServer } from '../stores/server';
import {
  postFixtures,
  type AttachmentRecord,
  type BroadcastRecord,
  type ContentReport,
  type PostRecord,
  type PostsDb,
} from './posts-fixtures';
import { DAY_MS, shortDay } from './rules';
import type { MockMembershipServer } from './server';
import { featureOff } from '../feature-off';

/**
 * R3 Part B (all proposed), acting like the real server:
 * - Posts: drafts and published, visibility public / followers (followers and members, R3-12)
 *   / tier and above (by the tiers' current prices). Drip: unlock = the member's latest start
 *   + N days, worked out here at read time; the app only shows `access` and `unlocksAt`.
 * - Every read asks again: a lapsed member gets SUBSCRIPTION_LAPSED the moment grace ends.
 *   Locked posts are teasers: no body, no attachments.
 * - Attachments are view only (R3-6): short-lived signed URLs, checked again when opened.
 * - Broadcast (flag `broadcast`, needs `memberships`): one-way channels; recipients are
 *   members with access, including those in grace (R3-13). No replies anywhere.
 * - Reports on posts and broadcast messages go to the admin reports queue.
 */

export const MOCK_POST_FILES_ORIGIN = 'https://files.mock.nexahub.app';
/** Signed attachment URLs live this long (like library access). */
export const POST_URL_TTL_MS = 5 * 60_000;
export const POST_BODY_MAX = 10_000;
export const POST_TITLE_MAX = 120;
export const POST_ATTACHMENTS_MAX = 10;
export const BROADCAST_MAX = 2_000;
/** Image attachments: 10 MB; files, audio and video: 200 MB (default, not final). */
export const ATTACHMENT_MAX_BYTES: Record<PostAttachmentKind, number> = {
  image: 10 * 1024 * 1024,
  file: 200 * 1024 * 1024,
  audio: 200 * 1024 * 1024,
  video: 200 * 1024 * 1024,
};
export const REMOVED_NOTE = 'We removed this because it goes against our community rules.';

const SAMPLE_FILE: Record<PostAttachmentKind, string> = {
  image: 'page-1.jpg',
  file: 'sample.pdf',
  audio: 'sample.m4a',
  video: 'sample.mp4',
};
const CONTENT_TYPES: Record<Exclude<PostAttachmentKind, 'image'>, RegExp> = {
  file: /^application\/(pdf|zip|epub\+zip)$/,
  audio: /^audio\//,
  video: /^video\//,
};

type Notify = (e: {
  event: 'drop' | 'broadcast';
  userId: string;
  target: { type: 'post' | 'channel'; id: string };
  productTitle: string;
  preview?: string;
}) => Promise<void>;

export type MockMemberContentServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  memberships: MockMembershipServer;
  persistence: MockPersistence;
  flagOn?: (flag: string) => boolean;
};

const err = (
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): MockResult<never> => ({
  status,
  body: details ? { code, message, details } : { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const iso = (ms: number) => new Date(ms).toISOString();

function sign(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
const SECRET = 'mock-post-signing-key';

type Viewer = { id: string; name: string } | null;
type Lock = { access: PostAccess; error: MockResult<never> | null };

export class MockMemberContentServer {
  private db: PostsDb;
  private loaded: Promise<void> | null = null;
  private flagSource: (flag: string) => boolean;
  private notify: Notify = async () => {};

  constructor(private readonly options: MockMemberContentServerOptions) {
    this.db = postFixtures(this.now());
    this.flagSource = (flag) => options.flagOn?.(flag) ?? false;
    options.auth.onReset(() => this.reset());
  }

  setNotifier(notify: Notify) {
    this.notify = notify;
  }

  setFlagSource(flagOn: (flag: string) => boolean) {
    this.flagSource = flagOn;
  }

  private on() {
    return this.flagSource('memberships');
  }

  private broadcastOn() {
    return this.on() && this.flagSource('broadcast');
  }

  now() {
    return this.options.memberships.now();
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json)
          this.db = { ...postFixtures(this.now()), ...(JSON.parse(json) as Partial<PostsDb>) };
      })
      .catch(() => {
        this.db = postFixtures(this.now());
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock member posts could not be saved'));
  }

  async reset() {
    this.db = postFixtures(this.now());
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  private unavailable() {
    return featureOff('Memberships aren’t available yet.');
  }

  private async viewer(authorization: string | undefined): Promise<Viewer> {
    if (!authorization) return null;
    const { user } = await this.options.auth.resolveUser(authorization);
    return user ? { id: user.id, name: user.displayName ?? user.username ?? 'Member' } : null;
  }

  private async store(slug: string) {
    const s = await this.options.stores.findStoreRecord(slug);
    return s && s.visibility === 'public' ? s : null;
  }

  private async storeRef(slug: string) {
    const s = await this.options.stores.findStoreRecord(slug);
    return { slug, name: s?.name ?? slug, avatarUrl: s?.avatar?.small ?? null };
  }

  private async seller(authorization: string | undefined) {
    await this.ensureLoaded();
    return this.options.memberships.sellerOf(authorization);
  }

  // ── Audience words and ranks ──────────────────────────────────────────────

  private tierPrice(tierId: string | null) {
    return tierId ? (this.options.memberships.tierRecord(tierId)?.priceKobo ?? 0) : 0;
  }

  private tierName(tierId: string | null) {
    return tierId ? (this.options.memberships.tierRecord(tierId)?.name ?? 'Members') : 'Members';
  }

  /** "Standard and above · unlocks 7 days after joining". */
  private audienceLabel(
    p: Pick<PostRecord, 'storeSlug' | 'visibility' | 'minTierId' | 'dripDays'>,
  ) {
    let words: string;
    if (p.visibility === 'public') words = 'Everyone';
    else if (p.visibility === 'followers') words = 'Followers and members';
    else {
      const live = this.options.memberships.liveTierViews(p.storeSlug);
      const lowest = live.length ? Math.min(...live.map((t) => t.price.amountKobo)) : 0;
      words =
        this.tierPrice(p.minTierId) <= lowest
          ? 'All members'
          : `${this.tierName(p.minTierId)} and above`;
    }
    if (p.visibility === 'tier' && p.dripDays) {
      words += ` · unlocks ${p.dripDays} ${p.dripDays === 1 ? 'day' : 'days'} after joining`;
    }
    return words;
  }

  private requiredTier(p: PostRecord) {
    const t = p.minTierId ? this.options.memberships.tierRecord(p.minTierId) : undefined;
    return t ? this.options.memberships.tierViewOf(t) : null;
  }

  /** Who may see what (R3-12, drip at read time, grace keeps access). */
  private async lockOf(p: PostRecord, viewer: Viewer): Promise<Lock> {
    const store = await this.options.stores.findStoreRecord(p.storeSlug);
    const storeName = store?.name ?? p.storeSlug;
    const open = (message: string | null = null, action: PostAccess['action'] = null): Lock => ({
      access: { state: 'unlocked', message, action, requiredTier: null, unlocksAt: null },
      error: null,
    });
    if (viewer && store?.ownerId === viewer.id) return open();
    if (p.visibility === 'public') return open();

    const sub = viewer ? await this.options.memberships.accessOf(viewer.id, p.storeSlug) : null;
    const graceLine =
      sub?.canAccess && sub.status === 'past_due' && sub.graceEndsAt
        ? `Payment needed by ${shortDay(sub.graceEndsAt)} to keep seeing this.`
        : null;
    const details = { storeSlug: p.storeSlug };

    if (p.visibility === 'followers') {
      if (!viewer) {
        const message = `Sign in and follow ${storeName} to see this.`;
        return {
          access: {
            state: 'locked_sign_in',
            message,
            action: 'sign_in',
            requiredTier: null,
            unlocksAt: null,
          },
          error: err(403, 'NOT_A_MEMBER', message, { ...details, action: 'sign_in' }),
        };
      }
      const follows = store
        ? (await this.options.stores.followedStoreIds(viewer.id)).includes(store.id)
        : false;
      if (follows || sub?.canAccess) return open(graceLine, graceLine ? 'pay_now' : null);
      const message = `Follow ${storeName} to see this.`;
      return {
        access: {
          state: 'locked_followers',
          message,
          action: 'follow',
          requiredTier: null,
          unlocksAt: null,
        },
        error: err(403, 'NOT_A_MEMBER', message, { ...details, action: 'follow' }),
      };
    }

    // Members of minTier and above.
    const required = this.requiredTier(p);
    if (sub && !sub.canAccess && (sub.status === 'lapsed' || sub.status === 'ended')) {
      const message = 'Your membership ended. Re-join to see this again.';
      return {
        access: {
          state: 'locked_lapsed',
          message,
          action: 'rejoin',
          requiredTier: required,
          unlocksAt: null,
        },
        error: err(403, 'SUBSCRIPTION_LAPSED', message, {
          ...details,
          action: 'rejoin',
          subscriptionId: sub.subscriptionId,
        }),
      };
    }
    if (!sub?.canAccess) {
      const message = `Join ${required?.name ?? 'a tier'} to see this.`;
      return {
        access: {
          state: 'locked_tier',
          message,
          action: 'join',
          requiredTier: required,
          unlocksAt: null,
        },
        error: err(403, 'NOT_A_MEMBER', message, {
          ...details,
          action: 'join',
          requiredTier: required ? { id: required.id, name: required.name } : null,
        }),
      };
    }
    if (this.tierPrice(sub.tierId) < this.tierPrice(p.minTierId)) {
      const message = `Upgrade to ${required?.name ?? 'a higher tier'} to see this.`;
      return {
        access: {
          state: 'locked_tier',
          message,
          action: 'join',
          requiredTier: required,
          unlocksAt: null,
        },
        error: err(403, 'TIER_TOO_LOW', message, {
          ...details,
          action: 'join',
          requiredTier: required ? { id: required.id, name: required.name } : null,
        }),
      };
    }
    if (p.dripDays && sub.startedAt !== null) {
      const unlocksAt = sub.startedAt + p.dripDays * DAY_MS;
      if (unlocksAt > this.now()) {
        const days = Math.ceil((unlocksAt - this.now()) / DAY_MS);
        const message = `Unlocks on ${shortDay(unlocksAt)} (in ${days} ${days === 1 ? 'day' : 'days'}).`;
        return {
          access: {
            state: 'locked_drip',
            message,
            action: null,
            requiredTier: null,
            unlocksAt: iso(unlocksAt),
          },
          error: err(403, 'CONTENT_LOCKED_UNTIL', message, {
            ...details,
            unlocksAt: iso(unlocksAt),
          }),
        };
      }
    }
    return open(graceLine, graceLine ? 'pay_now' : null);
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  private attachmentView(a: AttachmentRecord): PostAttachment {
    return {
      id: a.id,
      kind: a.kind,
      fileName: a.fileName,
      sizeBytes: a.sizeBytes,
      pageCount: a.pageCount,
      durationSec: a.durationSec,
      status: a.status,
    };
  }

  private attachmentsOf(p: PostRecord) {
    return p.attachmentIds
      .map((id) => this.db.attachments[id])
      .filter((a): a is AttachmentRecord => !!a)
      .map((a) => this.attachmentView(a));
  }

  private tierRef(tierId: string | null) {
    const t = tierId ? this.options.memberships.tierRecord(tierId) : undefined;
    return t ? { id: t.id, name: t.name } : null;
  }

  private ownView(p: PostRecord): OwnPost {
    return {
      id: p.id,
      state: p.state,
      title: p.title,
      body: p.body,
      attachments: this.attachmentsOf(p),
      visibility: p.visibility,
      minTier: this.tierRef(p.minTierId),
      dripDays: p.dripDays,
      publishedAt: p.publishedAt === null ? null : iso(p.publishedAt),
      updatedAt: iso(p.updatedAt),
      version: p.version,
      audienceLabel: this.audienceLabel(p),
      removedNote: p.removedNote,
    };
  }

  private async view(p: PostRecord, access: PostAccess): Promise<Post> {
    const unlocked = access.state === 'unlocked';
    return {
      id: p.id,
      store: await this.storeRef(p.storeSlug),
      title: p.title,
      body: unlocked ? p.body : null,
      attachments: unlocked ? this.attachmentsOf(p) : [],
      visibility: p.visibility,
      minTier: this.tierRef(p.minTierId),
      dripDays: p.dripDays,
      publishedAt: iso(p.publishedAt ?? p.updatedAt),
      access,
      audienceLabel: this.audienceLabel(p),
    };
  }

  private visible(p: PostRecord) {
    return p.state === 'published' && !p.removedNote;
  }

  private newest(a: PostRecord, b: PostRecord) {
    return (
      (b.publishedAt ?? b.updatedAt) - (a.publishedAt ?? a.updatedAt) || b.id.localeCompare(a.id)
    );
  }

  // ── Fan: posts ────────────────────────────────────────────────────────────

  /** GET /v1/stores/{slug}/posts: newest first, as this viewer sees them. */
  async storePosts(authorization: string | undefined, slug: string): Promise<MockResult<Post[]>> {
    await this.ensureLoaded();
    if (!this.on()) return this.unavailable();
    const store = await this.store(slug);
    if (!store) return err(404, 'NOT_FOUND', 'We couldn’t find that store.');
    const viewer = await this.viewer(authorization);
    const rows = Object.values(this.db.posts)
      .filter((p) => p.storeSlug === store.slug && this.visible(p))
      .sort((a, b) => this.newest(a, b));
    const out: Post[] = [];
    for (const p of rows) out.push(await this.view(p, (await this.lockOf(p, viewer)).access));
    return ok(out);
  }

  /** GET /v1/posts/{id}: asked on every open; locked → 403 with the server's reason. */
  async getPost(authorization: string | undefined, id: string): Promise<MockResult<Post>> {
    await this.ensureLoaded();
    if (!this.on()) return this.unavailable();
    const p = this.db.posts[id];
    if (!p || !this.visible(p) || !(await this.store(p.storeSlug))) {
      return err(404, 'NOT_FOUND', 'This post isn’t available.');
    }
    const lock = await this.lockOf(p, await this.viewer(authorization));
    if (lock.error) return lock.error;
    return ok(await this.view(p, lock.access));
  }

  /** GET /v1/posts/{id}/attachments/{attachmentId}/access (R3-6: view only). */
  async attachmentAccess(
    authorization: string | undefined,
    postId: string,
    attachmentId: string,
  ): Promise<MockResult<PostAttachmentAccess>> {
    await this.ensureLoaded();
    if (!this.on()) return this.unavailable();
    const viewer = await this.viewer(authorization);
    if (!viewer) return err(401, 'UNAUTHENTICATED', 'Sign in to open this.');
    const p = this.db.posts[postId];
    const a = this.db.attachments[attachmentId];
    if (!p || !this.visible(p) || !a || !p.attachmentIds.includes(a.id)) {
      return err(404, 'NOT_FOUND', 'This file isn’t available.');
    }
    const lock = await this.lockOf(p, viewer);
    if (lock.error) return lock.error;
    if (a.status !== 'ready') return err(409, 'NOT_READY', 'This file is still being prepared.');
    const expiresAt = this.now() + POST_URL_TTL_MS;
    const date = shortDay(this.now());
    return ok({
      url: this.signedUrl(a, viewer.id, expiresAt),
      expiresAt: iso(expiresAt),
      watermark: a.kind === 'file' ? `${viewer.name} · ${date}` : null,
    });
  }

  private signedUrl(a: AttachmentRecord, userId: string, expiresAt: number) {
    const base = `${MOCK_POST_FILES_ORIGIN}/p/${a.id}/${SAMPLE_FILE[a.kind]}`;
    const query = `exp=${expiresAt}&uid=${encodeURIComponent(userId)}`;
    return `${base}?${query}&sig=${sign(`${base}?${query}${SECRET}`)}`;
  }

  /**
   * The mock file gateway for post attachments: checks the signature, the expiry and that
   * the viewer may STILL see the post (a lapsed member's old link stops working).
   */
  async verifySignedUrl(url: string) {
    await this.ensureLoaded();
    const m =
      /^https:\/\/files\.mock\.nexahub\.app\/p\/([^/]+)\/([^?]+)\?exp=(\d+)&uid=([^&]+)&sig=(\w+)$/.exec(
        url,
      );
    const no = (status: number, code: string, message: string) => ({
      ok: false as const,
      status,
      code,
      message,
    });
    if (!m)
      return no(403, 'SIGNED_URL_INVALID', 'This link doesn’t work here. Open the post again.');
    const [, attId, file, exp, uid, sig] = m;
    if (sign(`${url.slice(0, url.indexOf('&sig='))}${SECRET}`) !== sig) {
      return no(403, 'SIGNED_URL_INVALID', 'This link doesn’t work here. Open the post again.');
    }
    if (Number(exp) <= this.now()) {
      return no(403, 'SIGNED_URL_EXPIRED', 'This link has expired. Open the post again.');
    }
    const a = this.db.attachments[attId!];
    const p = a ? this.db.posts[a.postId] : undefined;
    if (!a || !p || !this.visible(p)) return no(404, 'NOT_FOUND', 'This file isn’t available.');
    const user = await this.options.auth.findUserById(decodeURIComponent(uid!));
    const lock = await this.lockOf(
      p,
      user ? { id: user.id, name: user.displayName ?? 'Member' } : null,
    );
    if (lock.error) {
      const body = lock.error.body as { code: string; message: string };
      return no(lock.error.status, body.code, body.message);
    }
    return { ok: true as const, file: file!, contentType: a.contentType };
  }

  // ── Creator: posts ────────────────────────────────────────────────────────

  private validate(
    storeSlug: string,
    body: Record<string, unknown>,
    current: PostRecord | null,
  ): MockResult<never> | Partial<PostRecord> {
    const patch: Partial<PostRecord> = {};
    if ('title' in body) {
      const title = typeof body.title === 'string' ? body.title.trim() : null;
      if (title && title.length > POST_TITLE_MAX) {
        return err(400, 'VALIDATION_ERROR', `Titles can be up to ${POST_TITLE_MAX} characters.`);
      }
      patch.title = title || null;
    }
    if ('body' in body) {
      const text = typeof body.body === 'string' ? body.body.trim() : null;
      if (text && text.length > POST_BODY_MAX) {
        return err(400, 'VALIDATION_ERROR', `Posts can be up to ${POST_BODY_MAX} characters.`);
      }
      patch.body = text || null;
    }
    if ('visibility' in body) {
      if (!['public', 'followers', 'tier'].includes(String(body.visibility))) {
        return err(400, 'VALIDATION_ERROR', 'Choose who can see this post.');
      }
      patch.visibility = body.visibility as PostVisibility;
    }
    if ('minTierId' in body) patch.minTierId = (body.minTierId as string | null) ?? null;
    if ('dripDays' in body) {
      const d = body.dripDays;
      if (d !== null && (!Number.isInteger(d) || (d as number) < 1 || (d as number) > 365)) {
        return err(400, 'VALIDATION_ERROR', 'Unlock after 1 to 365 days.');
      }
      patch.dripDays = (d as number | null) ?? null;
    }
    if ('attachmentIds' in body) {
      const ids = Array.isArray(body.attachmentIds) ? (body.attachmentIds as unknown[]) : [];
      if (ids.length > POST_ATTACHMENTS_MAX) {
        return err(400, 'VALIDATION_ERROR', `Up to ${POST_ATTACHMENTS_MAX} attachments.`);
      }
      for (const id of ids) {
        const a = typeof id === 'string' ? this.db.attachments[id] : undefined;
        if (!a || a.storeSlug !== storeSlug || (current && a.postId !== current.id)) {
          return err(400, 'VALIDATION_ERROR', 'One of the attachments isn’t yours.');
        }
      }
      patch.attachmentIds = ids as string[];
    }
    const visibility = patch.visibility ?? current?.visibility ?? 'public';
    if (visibility !== 'tier') {
      patch.minTierId = null;
      if ((patch.dripDays ?? current?.dripDays) !== null && 'dripDays' in body && body.dripDays) {
        return err(400, 'VALIDATION_ERROR', 'Unlock dates are for members-only posts.');
      }
      patch.dripDays = null;
    } else {
      const tierId = patch.minTierId !== undefined ? patch.minTierId : (current?.minTierId ?? null);
      const tier = tierId ? this.options.memberships.tierRecord(tierId) : undefined;
      const live = this.options.memberships.liveTierViews(storeSlug);
      if (!live.length) {
        return err(400, 'TIER_ARCHIVED', 'Add a membership tier first, then post for members.');
      }
      if (!tier || tier.storeSlug !== storeSlug || tier.state !== 'live') {
        if (tierId && tier?.state === 'archived') {
          return err(400, 'TIER_ARCHIVED', 'That tier is archived. Choose a live tier.');
        }
        // Members-only without a tier: the lowest live tier ("All members").
        const lowest = [...live].sort((a, b) => a.price.amountKobo - b.price.amountKobo)[0]!;
        patch.minTierId = lowest.id;
      } else patch.minTierId = tier.id;
    }
    return patch;
  }

  /** GET /v1/me/store/posts */
  async myPosts(authorization: string | undefined, state: string | undefined) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (state && state !== 'draft' && state !== 'published') {
      return err(400, 'VALIDATION_ERROR', 'state is draft or published.');
    }
    return ok(
      Object.values(this.db.posts)
        .filter((p) => p.storeSlug === ctx.store.slug && (!state || p.state === state))
        .sort((a, b) => (a.state !== b.state ? (a.state === 'draft' ? -1 : 1) : this.newest(a, b)))
        .map((p) => this.ownView(p)),
    );
  }

  /** POST /v1/me/store/posts (a draft) */
  async createPost(authorization: string | undefined, body: Record<string, unknown> | undefined) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const patch = this.validate(ctx.store.slug, body ?? {}, null);
    if ('status' in patch) return patch as MockResult<never>;
    const now = this.now();
    const p: PostRecord = {
      id: this.id('post'),
      storeSlug: ctx.store.slug,
      state: 'draft',
      title: null,
      body: null,
      attachmentIds: [],
      visibility: 'public',
      minTierId: null,
      dripDays: null,
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
      version: 1,
      removedNote: null,
      ...patch,
    };
    this.db.posts[p.id] = p;
    await this.persist();
    return ok(this.ownView(p), 201);
  }

  private async own(authorization: string | undefined, id: string) {
    const ctx = await this.seller(authorization);
    if (ctx.error) return { error: ctx.error };
    const p = this.db.posts[id];
    if (!p || p.storeSlug !== ctx.store.slug) {
      return { error: err(404, 'NOT_FOUND', 'We couldn’t find that post.') };
    }
    return { ...ctx, post: p };
  }

  /** GET /v1/me/store/posts/{id} */
  async myPost(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    return ok(this.ownView(ctx.post));
  }

  /** PATCH /v1/me/store/posts/{id} */
  async updatePost(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown> | undefined,
  ) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const p = ctx.post;
    if (p.removedNote)
      return err(409, 'POST_REMOVED', 'This post was removed and can’t be edited.');
    if (body?.expectedVersion !== undefined && body.expectedVersion !== p.version) {
      return err(
        409,
        'VERSION_CONFLICT',
        'This post changed somewhere else. Reload and try again.',
      );
    }
    const patch = this.validate(p.storeSlug, body ?? {}, p);
    if ('status' in patch) return patch as MockResult<never>;
    if (p.state === 'published' && !(patch.title ?? p.title) && !(patch.body ?? p.body)) {
      return err(400, 'VALIDATION_ERROR', 'Add a title or some text.');
    }
    Object.assign(p, patch, { updatedAt: this.now(), version: p.version + 1 });
    await this.persist();
    return ok(this.ownView(p));
  }

  /** DELETE /v1/me/store/posts/{id} */
  async deletePost(authorization: string | undefined, id: string): Promise<MockResult<null>> {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    for (const a of ctx.post.attachmentIds) delete this.db.attachments[a];
    delete this.db.posts[id];
    await this.persist();
    return { status: 204, body: null };
  }

  /** Who a published post reaches: everyone it is unlocked for among followers and members. */
  private async audienceOf(p: PostRecord) {
    const store = await this.options.stores.findStoreRecord(p.storeSlug);
    const members = await this.options.memberships.membersWithAccess(p.storeSlug);
    const followers =
      p.visibility === 'tier' || !store ? [] : await this.options.stores.followerIdsOf(store.id);
    const ids = new Set<string>([...followers, ...members.map((m) => m.userId)]);
    const out: string[] = [];
    for (const id of ids) {
      if (id === store?.ownerId) continue;
      const lock = await this.lockOf(p, { id, name: '' });
      // Drip-locked members hear about it when it unlocks (not in the mock).
      if (lock.access.state === 'unlocked') out.push(id);
    }
    return out;
  }

  /** POST /v1/me/store/posts/{id}/publish (R3-7: now, never scheduled) */
  async publishPost(authorization: string | undefined, id: string) {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const p = ctx.post;
    if (p.removedNote) return err(409, 'POST_REMOVED', 'This post was removed.');
    if (p.state === 'published') return ok(this.ownView(p));
    if (!p.title && !p.body && !p.attachmentIds.length) {
      return err(400, 'VALIDATION_ERROR', 'Add a title, some text or a file first.');
    }
    if (p.attachmentIds.some((a) => this.db.attachments[a]?.status !== 'ready')) {
      return err(400, 'ATTACHMENTS_NOT_READY', 'Wait for your files to finish uploading.');
    }
    if (p.visibility === 'tier') {
      const tier = this.options.memberships.tierRecord(p.minTierId ?? '');
      if (!tier || tier.state !== 'live') {
        return err(400, 'TIER_ARCHIVED', 'That tier is archived. Choose a live tier.');
      }
    }
    p.state = 'published';
    p.publishedAt = this.now();
    p.updatedAt = this.now();
    p.version += 1;
    await this.persist();
    const name = ctx.store.name;
    for (const userId of await this.audienceOf(p)) {
      await this.notify({
        event: 'drop',
        userId,
        target: { type: 'post', id: p.id },
        productTitle: name,
        preview: p.title ?? undefined,
      });
    }
    return ok(this.ownView(p));
  }

  /** GET /v1/me/store/posts/{id}/preview?as=&memberDay= */
  async previewPost(
    authorization: string | undefined,
    id: string,
    as: string | undefined,
    memberDay: string | undefined,
  ): Promise<MockResult<Post>> {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const p = ctx.post;
    const m = /^(public|follower|tier:([A-Za-z0-9_]+))$/.exec(as ?? '');
    if (!m) return err(400, 'VALIDATION_ERROR', 'as is public, follower or tier:<id>.');
    const day = memberDay === undefined ? 0 : Number(memberDay);
    if (!Number.isInteger(day) || day < 0) {
      return err(400, 'VALIDATION_ERROR', 'memberDay is a whole number of days.');
    }
    const asTier = m[2] ? this.options.memberships.tierRecord(m[2]) : undefined;
    if (m[2] && (!asTier || asTier.storeSlug !== p.storeSlug)) {
      return err(400, 'VALIDATION_ERROR', 'That tier isn’t yours.');
    }
    const name = ctx.store.name;
    const unlocked = (): PostAccess => ({
      state: 'unlocked',
      message: null,
      action: null,
      requiredTier: null,
      unlocksAt: null,
    });
    const required = this.requiredTier(p);
    let access: PostAccess = unlocked();
    if (p.visibility === 'followers' && m[1] === 'public') {
      access = {
        state: 'locked_followers',
        message: `Follow ${name} to see this.`,
        action: 'follow',
        requiredTier: null,
        unlocksAt: null,
      };
    } else if (p.visibility === 'tier') {
      if (!asTier) {
        access = {
          state: 'locked_tier',
          message: `Join ${required?.name ?? 'a tier'} to see this.`,
          action: 'join',
          requiredTier: required,
          unlocksAt: null,
        };
      } else if (asTier.priceKobo < this.tierPrice(p.minTierId)) {
        access = {
          state: 'locked_tier',
          message: `Upgrade to ${required?.name ?? 'a higher tier'} to see this.`,
          action: 'join',
          requiredTier: required,
          unlocksAt: null,
        };
      } else if (p.dripDays && day < p.dripDays) {
        // A pretend member who joined `day` days ago.
        const unlocksAt = this.now() + (p.dripDays - day) * DAY_MS;
        const days = p.dripDays - day;
        access = {
          state: 'locked_drip',
          message: `Unlocks on ${shortDay(unlocksAt)} (in ${days} ${days === 1 ? 'day' : 'days'}).`,
          action: null,
          requiredTier: null,
          unlocksAt: iso(unlocksAt),
        };
      }
    }
    return ok(await this.view(p, access));
  }

  /** POST /v1/me/store/posts/{id}/attachments: one pre-signed PUT, like chat photos. */
  async startAttachment(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown> | undefined,
  ): Promise<MockResult<PostAttachmentTicket>> {
    const ctx = await this.own(authorization, id);
    if (ctx.error) return ctx.error;
    const p = ctx.post;
    const kind = String(body?.kind ?? '') as PostAttachmentKind;
    const fileName = typeof body?.fileName === 'string' ? body.fileName.slice(0, 200) : '';
    const contentType = typeof body?.contentType === 'string' ? body.contentType : '';
    const sizeBytes = typeof body?.sizeBytes === 'number' ? body.sizeBytes : NaN;
    if (!['image', 'file', 'audio', 'video'].includes(kind) || !fileName) {
      return err(
        400,
        'VALIDATION_ERROR',
        'kind, fileName, contentType and sizeBytes are required.',
      );
    }
    const typeOk =
      kind === 'image' ? isAllowedImageType(contentType) : CONTENT_TYPES[kind].test(contentType);
    if (!typeOk) {
      return err(
        400,
        'ATTACHMENT_TYPE_NOT_ALLOWED',
        kind === 'image'
          ? 'Add a photo (JPEG, PNG or WebP).'
          : kind === 'file'
            ? 'Add a PDF, EPUB or ZIP file.'
            : `That isn’t an ${kind === 'audio' ? 'audio' : 'video'} file we can play.`,
      );
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes < 1) {
      return err(400, 'VALIDATION_ERROR', 'Send the file size.');
    }
    if (sizeBytes > ATTACHMENT_MAX_BYTES[kind]) {
      return err(
        400,
        'FILE_TOO_LARGE',
        kind === 'image' ? 'Each photo can be up to 10 MB.' : 'Each file can be up to 200 MB.',
      );
    }
    if (p.attachmentIds.length >= POST_ATTACHMENTS_MAX) {
      return err(400, 'VALIDATION_ERROR', `Up to ${POST_ATTACHMENTS_MAX} attachments.`);
    }
    const a: AttachmentRecord = {
      id: this.id('att'),
      storeSlug: p.storeSlug,
      postId: p.id,
      kind,
      fileName,
      contentType,
      sizeBytes,
      pageCount: null,
      durationSec: null,
      status: 'uploading',
      createdAt: this.now(),
    };
    this.db.attachments[a.id] = a;
    p.attachmentIds.push(a.id);
    p.updatedAt = this.now();
    p.version += 1;
    await this.persist();
    return ok(
      {
        attachment: this.attachmentView(a),
        upload: {
          uploadId: a.id,
          uploadUrl: `${MOCK_UPLOAD_ORIGIN}/post-files/${a.id}?signature=mock`,
          method: 'PUT' as const,
          headers: { 'Content-Type': contentType },
          expiresAt: iso(this.now() + 60 * 60_000),
          maxBytes: ATTACHMENT_MAX_BYTES[kind],
        },
      },
      201,
    );
  }

  /** The mock storage received the PUT: the file is ready (real facts for the samples). */
  async receiveAttachment(id: string) {
    await this.ensureLoaded();
    const a = this.db.attachments[id];
    if (!a) return false;
    a.status = 'ready';
    if (a.kind === 'file' && a.contentType === 'application/pdf') a.pageCount = 12;
    if (a.kind === 'audio') a.durationSec = 20;
    if (a.kind === 'video') a.durationSec = 10;
    await this.persist();
    return true;
  }

  // ── Home (F10): "From creators you support" ───────────────────────────────

  /** The newest posts from creators this fan has access to, as the fan sees them. */
  async supportedPosts(userId: string, limit = 10): Promise<Post[]> {
    await this.ensureLoaded();
    if (!this.on()) return [];
    const slugs = new Set(await this.options.memberships.storesWithAccess(userId));
    if (!slugs.size) return [];
    const viewer = { id: userId, name: '' };
    const rows = Object.values(this.db.posts)
      .filter((p) => slugs.has(p.storeSlug) && this.visible(p))
      .sort((a, b) => this.newest(a, b));
    const out: Post[] = [];
    for (const p of rows) {
      const lock = await this.lockOf(p, viewer);
      // Teasers for drip; posts above the fan's tier stay off Home.
      if (lock.access.state === 'unlocked' || lock.access.state === 'locked_drip') {
        out.push(await this.view(p, lock.access));
      }
      if (out.length >= limit) break;
    }
    return out;
  }

  // ── Broadcast ─────────────────────────────────────────────────────────────

  private broadcastOff() {
    return featureOff('Broadcasts aren’t available yet.');
  }

  private async recipientsOf(storeSlug: string, minTierId: string | null) {
    const members = await this.options.memberships.membersWithAccess(storeSlug);
    const floor = this.tierPrice(minTierId);
    return members.filter((m) => this.tierPrice(m.tierId) >= floor).map((m) => m.userId);
  }

  /** Fixtures carry no recipients: worked out once from the members with access. */
  private async filledRecipients(b: BroadcastRecord) {
    if (!b.recipientIds) {
      b.recipientIds = await this.recipientsOf(b.storeSlug, b.minTierId);
      await this.persist();
    }
    return b.recipientIds;
  }

  private audienceWords(storeSlug: string, minTierId: string | null, count: number) {
    const live = this.options.memberships.liveTierViews(storeSlug);
    const lowest = live.length ? Math.min(...live.map((t) => t.price.amountKobo)) : 0;
    const who = count === 1 ? 'member' : 'members';
    return !minTierId || this.tierPrice(minTierId) <= lowest
      ? `All ${count} ${who}`
      : `${count} ${who} on ${this.tierName(minTierId)} and above`;
  }

  /** GET /v1/me/store/broadcasts/audience */
  async audience(
    authorization: string | undefined,
    minTierId: string | undefined,
  ): Promise<MockResult<BroadcastAudience>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (!this.broadcastOn()) return this.broadcastOff();
    const tier = minTierId ? this.options.memberships.tierRecord(minTierId) : undefined;
    if (minTierId && (!tier || tier.storeSlug !== ctx.store.slug)) {
      return err(400, 'VALIDATION_ERROR', 'That tier isn’t yours.');
    }
    const count = (await this.recipientsOf(ctx.store.slug, minTierId ?? null)).length;
    return ok({
      recipients: count,
      label: this.audienceWords(ctx.store.slug, minTierId ?? null, count),
    });
  }

  private async ownBroadcast(b: BroadcastRecord): Promise<OwnBroadcast> {
    const recipients = await this.filledRecipients(b);
    const reads = recipients.filter((u) => this.hasRead(u, b)).length;
    return {
      id: b.id,
      audienceLabel: b.audienceLabel,
      body: b.body,
      imageUrl: null,
      link: b.link,
      sentAt: iso(b.sentAt),
      recipients: recipients.length,
      reads,
      removedNote: b.removedNote,
    };
  }

  /** GET /v1/me/store/broadcasts: newest first, with read counts. */
  async myBroadcasts(authorization: string | undefined): Promise<MockResult<OwnBroadcast[]>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (!this.broadcastOn()) return this.broadcastOff();
    const rows = this.broadcastsOf(ctx.store.slug).reverse();
    const out: OwnBroadcast[] = [];
    for (const b of rows) out.push(await this.ownBroadcast(b));
    return ok(out);
  }

  /** POST /v1/me/store/broadcasts (Idempotency-Key, expectedRecipients) */
  async sendBroadcast(
    authorization: string | undefined,
    body: Record<string, unknown> | undefined,
    idempotencyKey: string | undefined,
  ): Promise<MockResult<OwnBroadcast>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (!this.broadcastOn()) return this.broadcastOff();
    if (!idempotencyKey) return err(400, 'VALIDATION_ERROR', 'Idempotency-Key is required.');
    const seen = this.db.keys[`${ctx.store.slug}:${idempotencyKey}`];
    if (seen && this.db.broadcasts[seen])
      return ok(await this.ownBroadcast(this.db.broadcasts[seen]), 201);
    const text = typeof body?.body === 'string' ? body.body.trim() : '';
    if (!text) return err(400, 'VALIDATION_ERROR', 'Write a message first.');
    if (text.length > BROADCAST_MAX) {
      return err(400, 'VALIDATION_ERROR', `Messages can be up to ${BROADCAST_MAX} characters.`);
    }
    const link = typeof body?.link === 'string' && body.link.trim() ? body.link.trim() : null;
    if (link && !/^https:\/\/[^\s]+\.[^\s]+$/.test(link)) {
      return err(400, 'VALIDATION_ERROR', 'Links start with https://');
    }
    const audience = (body?.audience ?? {}) as { minTierId?: unknown };
    const minTierId = typeof audience.minTierId === 'string' ? audience.minTierId : null;
    const tier = minTierId ? this.options.memberships.tierRecord(minTierId) : undefined;
    if (minTierId && (!tier || tier.storeSlug !== ctx.store.slug)) {
      return err(400, 'VALIDATION_ERROR', 'That tier isn’t yours.');
    }
    const recipients = await this.recipientsOf(ctx.store.slug, minTierId);
    if (!recipients.length) {
      return err(400, 'NOT_A_MEMBER', 'Nobody to send to yet: no members have access right now.');
    }
    if (body?.expectedRecipients !== recipients.length) {
      return err(
        409,
        'RECIPIENTS_CHANGED',
        'The number of members changed. Check and send again.',
        {
          recipients: recipients.length,
        },
      );
    }
    const b: BroadcastRecord = {
      id: this.id('bc'),
      storeSlug: ctx.store.slug,
      minTierId,
      audienceLabel: this.audienceWords(ctx.store.slug, minTierId, recipients.length),
      body: text,
      link,
      sentAt: this.now(),
      recipientIds: recipients,
      removedNote: null,
    };
    this.db.broadcasts[b.id] = b;
    this.db.keys[`${ctx.store.slug}:${idempotencyKey}`] = b.id;
    await this.persist();
    for (const userId of recipients) {
      await this.notify({
        event: 'broadcast',
        userId,
        target: { type: 'channel', id: ctx.store.slug },
        productTitle: ctx.store.name,
        preview: text.slice(0, 120),
      });
    }
    return ok(await this.ownBroadcast(b), 201);
  }

  private broadcastsOf(storeSlug: string) {
    return Object.values(this.db.broadcasts)
      .filter((b) => b.storeSlug === storeSlug)
      .sort((a, b) => a.sentAt - b.sentAt || a.id.localeCompare(b.id));
  }

  private hasRead(userId: string, b: BroadcastRecord) {
    const last = this.db.broadcasts[this.db.reads[`${userId}:${b.storeSlug}`] ?? ''];
    return !!last && (last.sentAt > b.sentAt || last.id === b.id);
  }

  /** The messages a fan was sent (and not removed), oldest first. */
  private async messagesFor(userId: string, storeSlug: string) {
    const out: BroadcastRecord[] = [];
    for (const b of this.broadcastsOf(storeSlug)) {
      if (b.removedNote) continue;
      if ((await this.filledRecipients(b)).includes(userId)) out.push(b);
    }
    return out;
  }

  private async channelView(userId: string, storeSlug: string): Promise<Channel> {
    const store = await this.storeRef(storeSlug);
    const msgs = await this.messagesFor(userId, storeSlug);
    const last = msgs[msgs.length - 1];
    return {
      store,
      lastMessage: last ? { preview: last.body.slice(0, 120), sentAt: iso(last.sentAt) } : null,
      unread: msgs.filter((b) => !this.hasRead(userId, b)).length,
      readOnlyLine: `Only ${store.name} can post here.`,
    };
  }

  /** GET /v1/me/channels: one per creator the fan has access to, newest message first. */
  async channels(authorization: string | undefined): Promise<MockResult<Channel[]>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (!this.broadcastOn()) return this.broadcastOff();
    const slugs = await this.options.memberships.storesWithAccess(user.id);
    const out: Channel[] = [];
    for (const slug of slugs) out.push(await this.channelView(user.id, slug));
    return ok(
      out.sort((a, b) => (b.lastMessage?.sentAt ?? '').localeCompare(a.lastMessage?.sentAt ?? '')),
    );
  }

  private async channelAccess(userId: string, slug: string) {
    const store = await this.store(slug);
    if (!store) return err(404, 'NOT_FOUND', 'We couldn’t find that channel.');
    const sub = await this.options.memberships.accessOf(userId, store.slug);
    if (!sub) return err(403, 'NOT_A_MEMBER', `Join ${store.name} to see their updates.`);
    if (!sub.canAccess) {
      return err(
        403,
        'SUBSCRIPTION_LAPSED',
        'Your membership ended. Re-join to see updates again.',
        {
          storeSlug: store.slug,
          action: 'rejoin',
          subscriptionId: sub.subscriptionId,
        },
      );
    }
    return null;
  }

  /** GET /v1/channels/{slug}/messages: oldest first, read only. */
  async channelMessages(
    authorization: string | undefined,
    slug: string,
  ): Promise<MockResult<{ data: ChannelMessage[]; readOnlyLine: string }>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (!this.broadcastOn()) return this.broadcastOff();
    const denied = await this.channelAccess(user.id, slug);
    if (denied) return denied;
    const store = await this.storeRef(slug);
    const msgs = await this.messagesFor(user.id, slug);
    return ok({
      data: msgs.map((b) => ({
        id: b.id,
        body: b.body,
        imageUrl: null,
        link: b.link,
        sentAt: iso(b.sentAt),
      })),
      readOnlyLine: `Only ${store.name} can post here.`,
    });
  }

  /** POST /v1/channels/{slug}/read (channel_reads): never moves backwards. */
  async markRead(
    authorization: string | undefined,
    slug: string,
    body: Record<string, unknown> | undefined,
  ): Promise<MockResult<Channel>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (!this.broadcastOn()) return this.broadcastOff();
    const denied = await this.channelAccess(user.id, slug);
    if (denied) return denied;
    const id = typeof body?.lastReadMessageId === 'string' ? body.lastReadMessageId : '';
    const b = this.db.broadcasts[id];
    if (!b || b.storeSlug !== slug) return err(404, 'NOT_FOUND', 'We couldn’t find that message.');
    if (!this.hasRead(user.id, b)) {
      this.db.reads[`${user.id}:${slug}`] = b.id;
      await this.persist();
    }
    return ok(await this.channelView(user.id, slug));
  }

  /** Unread broadcast messages across channels (the Messages tab badge). */
  async unreadCount(userId: string) {
    await this.ensureLoaded();
    if (!this.broadcastOn()) return 0;
    let n = 0;
    for (const slug of await this.options.memberships.storesWithAccess(userId)) {
      n += (await this.channelView(userId, slug)).unread;
    }
    return n;
  }

  // ── Reports (to the admin queue) ──────────────────────────────────────────

  /** POST /v1/reports with target post or broadcast. */
  async report(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<Report>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    const target = (body.target ?? {}) as { type?: unknown; id?: unknown };
    const reason = typeof body.reason === 'string' ? body.reason : '';
    const type = target.type === 'post' || target.type === 'broadcast' ? target.type : null;
    const id = typeof target.id === 'string' ? target.id : '';
    if (!type || !['spam', 'scam', 'harassment', 'inappropriate', 'other'].includes(reason)) {
      return err(400, 'VALIDATION_ERROR', 'Choose what to report and why.');
    }
    const exists = type === 'post' ? this.db.posts[id] : this.db.broadcasts[id];
    if (!exists) return err(404, 'NOT_FOUND', 'We couldn’t find that.');
    const r: ContentReport = {
      id: this.id('rpt'),
      reporterId: user.id,
      target: { type, id },
      reason,
      detail: typeof body.detail === 'string' ? body.detail.slice(0, 500) : null,
      createdAt: this.now(),
    };
    this.db.reports.push(r);
    await this.persist();
    return ok(
      {
        id: r.id,
        productId: null,
        reason: reason as Report['reason'],
        status: 'received' as const,
        createdAt: iso(r.createdAt),
      },
      201,
    );
  }

  // ── Admin (F12) ───────────────────────────────────────────────────────────

  async allReports() {
    await this.ensureLoaded();
    return [...this.db.reports];
  }

  /** What the panel shows for a reported post or message (its own words, the creator). */
  async contentForAdmin(target: { type: 'post' | 'broadcast'; id: string }) {
    await this.ensureLoaded();
    const rec = target.type === 'post' ? this.db.posts[target.id] : this.db.broadcasts[target.id];
    if (!rec) return null;
    const store = await this.options.stores.findStoreRecord(rec.storeSlug);
    const text =
      target.type === 'post'
        ? [(rec as PostRecord).title, (rec as PostRecord).body].filter(Boolean).join('\n\n')
        : (rec as BroadcastRecord).body;
    const at =
      target.type === 'post'
        ? ((rec as PostRecord).publishedAt ?? (rec as PostRecord).updatedAt)
        : (rec as BroadcastRecord).sentAt;
    return {
      id: rec.id,
      text: text || '(no text)',
      sentAt: iso(at),
      creatorUserId: store?.ownerId ?? null,
      storeName: store?.name ?? rec.storeSlug,
      removed: !!rec.removedNote,
    };
  }

  /** Admin removes a reported post or message: fans stop seeing it at once. */
  async adminRemove(target: { type: 'post' | 'broadcast'; id: string }) {
    await this.ensureLoaded();
    const rec = target.type === 'post' ? this.db.posts[target.id] : this.db.broadcasts[target.id];
    if (!rec || rec.removedNote) return false;
    rec.removedNote = REMOVED_NOTE;
    if (target.type === 'post') (rec as PostRecord).version += 1;
    await this.persist();
    return true;
  }
}
