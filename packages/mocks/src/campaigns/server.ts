import {
  EARNER_LEVELS,
  type Campaign,
  type CampaignAsset,
  type CampaignAssetCreated,
  type CampaignAssetList,
  type CampaignBlock,
  type CampaignFieldProblem,
  type CampaignInput,
  type CampaignOptions,
  type CampaignOwner,
  type CampaignPlatform,
  type CampaignState,
  type CampaignSubmission,
  type CampaignSummary,
  type CampaignType,
  type EarnerLevelKey,
  type LegalDocumentId,
  type LegalDocumentSummary,
  type MyCampaign,
  type Order,
  type OwnerSubmission,
  type SocialAccount,
  type SocialAccountList,
  type SocialAccountStatus,
  type SubmissionCheck,
  type SubmissionRejectReason,
  type SubmissionState,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockComplianceServer } from '../compliance/server';
import { CAMPAIGN_DOCUMENTS } from '../compliance/legal-documents';
import { err, iso, money, naira, ok } from '../earner/shared';
import type { MockEarnerServer } from '../earner/server';
import type { MockEarningsServer } from '../earnings/server';
import { categories } from '../fixtures';
import type { PublishedEvent } from '../notifications/server';
import type { MockOrderServer } from '../orders/server';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import { MOCK_UPLOAD_ORIGIN, type MockStoreServer } from '../stores/server';
import { campaignFixtures } from './fixtures';
import {
  blockedTopicIn,
  BLOCKED_TOPICS,
  CAMPAIGN_RULES as RULES,
  CAMPAIGN_STATE_LABEL,
  cleanHandle,
  DAY,
  estimateInput,
  HOUR,
  IMPERSONATION_TOPIC,
  moneyProblems,
  newCode,
  payOf,
  PLATFORMS,
  pretendViews,
  profileUrl,
  PUBLIC_STATES,
  quoteOf,
  readPostUrl,
  REJECT_REASONS,
  RESERVING,
  SUBMISSION_STATE_LABEL,
  TYPES,
  WAITING,
  when,
} from './rules';

/**
 * R14 Part A (all PROPOSED): campaigns from draft to live, social accounts, posts and the
 * owner's decisions. State diagrams, timers and rules: docs/r14-spec.md.
 *
 * Money rules kept here and nowhere else:
 * - a campaign goes live only from a payment the orders mock VERIFIED (never the redirect);
 * - the budget goes to the campaign escrow, the fee (on top) to Nexa;
 * - approving a post reserves the most it can earn, and never more than is left, so a campaign
 *   can't promise more than it holds; a post is only taken while there is room for it.
 * Nothing is paid out in Part A. Nexa's side (`nexa*` methods) is Dev settings until Part B's
 * admin panel. The server reads links' shape only: it never opens or scrapes a platform.
 */

export type AssetRecord = {
  id: string;
  kind: 'video' | 'link';
  title: string;
  /** A link, or the uploaded file's place. Null until the upload arrives. */
  url: string | null;
  sizeBytes: number | null;
};

export type CampaignRecord = {
  id: string;
  ownerKind: CampaignOwner['kind'];
  ownerId: string;
  /** Brands and Nexa have no store. */
  ownerName: string | null;
  state: CampaignState;
  input: CampaignInput;
  assets: AssetRecord[];
  version: number;
  createdAt: number;
  reviewNote: string | null;
  fundBy: number | null;
  /** The open or paid funding order, and which attempt it is. */
  orderId: string | null;
  fundRound: number;
  /** Set once the money is in escrow. */
  budgetKobo: number;
  feeKobo: number;
  spentKobo: number;
  fundedAt: number | null;
  liveAt: number | null;
  pausedBy: 'owner' | 'nexa' | null;
  lowTold: boolean;
  exhaustedTold: boolean;
  trackingUrl: string | null;
};

export type SubmissionRecord = {
  id: string;
  campaignId: string;
  userId: string;
  accountId: string;
  platform: CampaignPlatform;
  handle: string;
  followers: number | null;
  url: string;
  urlKey: string;
  urlHandle: string | null;
  caption: string | null;
  postedAt: number;
  submittedAt: number;
  decideBy: number;
  reminded: boolean;
  state: SubmissionState;
  /** Budget kept for this post (0 until approved). */
  reservedKobo: number;
  locksAt: number | null;
  rejection: {
    reason: SubmissionRejectReason | null;
    message: string | null;
    by: 'owner' | 'nexa';
  } | null;
  events: { at: number; label: string; detail: string | null }[];
  key: string | null;
  version: number;
};

export type SocialRecord = {
  id: string;
  userId: string;
  platform: CampaignPlatform;
  handle: string;
  status: SocialAccountStatus;
  code: string | null;
  codeExpiresAt: number | null;
  note: string | null;
  followers: number | null;
  verifiedAt: number | null;
  createdAt: number;
};

export type CampaignDb = {
  campaigns: Record<string, CampaignRecord>;
  submissions: Record<string, SubmissionRecord>;
  accounts: Record<string, SocialRecord>;
  /** campaignId → userId → joined at. */
  joined: Record<string, Record<string, number>>;
  seeded: boolean;
  seq: number;
};

/**
 * How a claimed account is checked (and, in Part B, views). `manual` sends it to a person at
 * Nexa. API providers come later behind `campaignApiVerification`. Never a scraper.
 */
export interface ViewVerifier {
  readonly provider: 'manual';
  /** What happens when someone says the code is in their bio. */
  checkAccount(account: { platform: CampaignPlatform; handle: string; code: string }): 'checking';
}
export const manualVerifier: ViewVerifier = {
  provider: 'manual',
  checkAccount: () => 'checking',
};

type Options = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  orders: MockOrderServer;
  earnings: MockEarningsServer;
  earner: MockEarnerServer;
  compliance: MockComplianceServer;
  persistence: MockPersistence;
  flagOn: (flag: string) => boolean;
  /** F12's prohibited category list. */
  prohibitedCategory: (slug: string) => string | null;
  /** R6: a tracking link to the owner's store, or null when R6 is off. */
  trackingLink: (storeSlug: string, name: string) => Promise<string | null>;
  verifier?: ViewVerifier;
};

const off = () => err(404, 'NOT_FOUND', 'Campaigns aren’t available yet.');
const missing = () => err(404, 'NOT_FOUND', 'We couldn’t find that campaign.');
const noPost = () => err(404, 'NOT_FOUND', 'We couldn’t find that post.');
const invalid = (message = 'That isn’t possible any more. Refresh to see what changed.') =>
  err(409, 'INVALID_STATE', message);
const stale = () =>
  err(409, 'STALE_VERSION', 'This changed since you opened it. Refresh and try again.');
const bad = (message: string) => err(400, 'VALIDATION_ERROR', message);
const refusal = (status: number, block: CampaignBlock) => err(status, block.code, block.message);
const withDetails = (status: number, code: string, message: string, details: unknown) =>
  ({ status, body: { code, message, details } }) as unknown as MockResult<never>;
const block = (code: string, message: string): CampaignBlock => ({ code, message });
const text = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const lines = (v: unknown) =>
  Array.isArray(v)
    ? v
        .map((x) => text(x, 200))
        .filter((x): x is string => !!x)
        .slice(0, 10)
    : [];
const httpsUrl = (v: unknown) => {
  const s = text(v, 500);
  return s && /^https:\/\/[^\s/]+\.[^\s]+$/i.test(s) ? s : null;
};
const kobo = (v: unknown) => {
  const n = (v as { amountKobo?: unknown } | null | undefined)?.amountKobo;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? money(n) : null;
};
const count = (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 1_000_000_000 ? v : null;

export const emptyInput = (type: CampaignType): CampaignInput => ({
  type,
  title: '',
  description: '',
  categorySlug: '',
  brief: { dos: [], donts: [], caption: null, hashtag: null, mention: null },
  examples: [],
  platforms: [],
  ratePerThousand: null,
  fixedFee: null,
  budget: null,
  minimumViews: TYPES[type].pay === 'per_view' ? RULES.defaultMinimumViews : null,
  maxPerSubmission: null,
  maxPerCreator: null,
  startsAt: null,
  endsAt: null,
  eligibility: { minimumLevel: null, minimumFollowers: null },
  useTrackingLink: false,
});

export class MockCampaignServer {
  private db: CampaignDb = this.fresh();
  private loaded: Promise<void> | null = null;
  private notify: (e: PublishedEvent) => Promise<void> = async () => undefined;
  private readonly verifier: ViewVerifier;

  constructor(private readonly options: Options) {
    this.verifier = options.verifier ?? manualVerifier;
    options.auth.onReset(async () => {
      this.db = this.fresh();
      this.loaded = Promise.resolve();
      await options.persistence.clear();
    });
    options.compliance.setCampaignsOn(() => this.on());
    options.orders.setCampaignPolicy({
      stillPayable: async (campaignId, orderId) => {
        await this.tick();
        const c = this.db.campaigns[campaignId];
        return c?.state === 'awaiting_funding' && c.orderId === orderId
          ? null
          : err(410, 'PRODUCT_UNAVAILABLE', 'This campaign can’t be paid for any more.');
      },
    });
    options.orders.onFulfilled(async (o) => {
      if (o.type === 'campaign' && o.campaign) await this.onPaid(o.campaign.campaignId, o.id);
    });
  }

  private fresh(): CampaignDb {
    return { campaigns: {}, submissions: {}, accounts: {}, joined: {}, seeded: false, seq: 1 };
  }

  setNotifier(notify: (e: PublishedEvent) => Promise<void>) {
    this.notify = notify;
  }

  on() {
    return this.options.flagOn('campaigns');
  }
  now() {
    return this.options.earnings.now();
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...this.fresh(), ...(JSON.parse(json) as Partial<CampaignDb>) };
      })
      .catch(() => {
        this.db = this.fresh();
      });
    return this.loaded;
  }
  private async persist() {
    await this.options.persistence.save(JSON.stringify(this.db)).catch(() => undefined);
  }
  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36).padStart(4, '0')}`;
  }

  /** The optional checklist item "Run your first campaign". */
  async hasFunded(userId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.campaigns).some(
      (c) => c.ownerId === userId && c.fundedAt !== null,
    );
  }

  // ── Budget ────────────────────────────────────────────────────────────────

  private postsOf(campaignId: string) {
    return Object.values(this.db.submissions).filter((s) => s.campaignId === campaignId);
  }
  private committed(c: CampaignRecord) {
    return this.postsOf(c.id)
      .filter((s) => RESERVING.includes(s.state))
      .reduce((t, s) => t + s.reservedKobo, 0);
  }
  private remaining(c: CampaignRecord) {
    return c.budgetKobo - c.spentKobo - this.committed(c);
  }
  /** What this creator has reserved here, and what their waiting posts could add. */
  private creatorTotals(c: CampaignRecord, userId: string) {
    const mine = this.postsOf(c.id).filter((s) => s.userId === userId);
    const reserved = mine
      .filter((s) => RESERVING.includes(s.state))
      .reduce((t, s) => t + s.reservedKobo, 0);
    return { reserved, waiting: mine.filter((s) => WAITING.includes(s.state)).length };
  }
  /** The most one post by this creator can cost now (their own cap can make it smaller). */
  private reserveFor(c: CampaignRecord, userId: string) {
    const p = payOf(c.input);
    return Math.max(0, Math.min(p.perPost, p.perCreator - this.creatorTotals(c, userId).reserved));
  }
  /** Room for one more post if every waiting post is approved at the full payout. */
  private hasRoom(c: CampaignRecord) {
    const { perPost } = payOf(c.input);
    const waiting = this.postsOf(c.id).filter((s) => WAITING.includes(s.state)).length;
    return this.remaining(c) - waiting * perPost >= perPost;
  }

  /** live ↔ budget_exhausted, and the low-budget message. Call after the budget changes. */
  private async settleBudget(c: CampaignRecord) {
    const left = this.remaining(c);
    const target = { type: 'my_campaign' as const, id: c.id };
    if (c.state === 'live' && left < payOf(c.input).perPost) {
      c.state = 'budget_exhausted';
      c.version += 1;
      if (!c.exhaustedTold) {
        c.exhaustedTold = true;
        await this.tellOwner(c, { event: 'campaign_budget_exhausted', target });
      }
    } else if (c.state === 'budget_exhausted' && left >= payOf(c.input).perPost) {
      c.state = 'live';
      c.exhaustedTold = false;
      c.version += 1;
    }
    if (c.state === 'live' && !c.lowTold && left * 100 < c.budgetKobo * RULES.lowBudgetPercent) {
      c.lowTold = true;
      await this.tellOwner(c, { event: 'campaign_budget_low', target });
    }
  }

  private async tellOwner(c: CampaignRecord, e: Omit<PublishedEvent, 'userId'>) {
    if (c.ownerKind !== 'seller') return;
    await this.notify({ productTitle: c.input.title, ...e, userId: c.ownerId });
  }
  private async tellClipper(s: SubmissionRecord, detail: string) {
    await this.notify({
      event: 'submission_decided',
      userId: s.userId,
      target: { type: 'submission', id: s.id },
      productTitle: this.db.campaigns[s.campaignId]!.input.title,
      detail,
    });
  }

  // ── Time ──────────────────────────────────────────────────────────────────

  private ticking: Promise<void> | null = null;

  /** Moves every timer on. Runs before each request; one at a time. */
  tick(): Promise<void> {
    if (!this.on()) return Promise.resolve();
    this.ticking ??= this.advance().finally(() => {
      this.ticking = null;
    });
    return this.ticking;
  }

  private async advance() {
    await this.ensureLoaded();
    if (!this.db.seeded) await this.seed();
    const now = this.now();
    let changed = false;
    for (const c of Object.values(this.db.campaigns)) {
      const before = c.version;
      if (c.state === 'awaiting_funding') await this.expireFunding(c, now);
      if (c.state === 'scheduled' && this.startOf(c) <= now) {
        c.state = 'live';
        c.liveAt = this.startOf(c);
        c.version += 1;
        await this.tellOwner(c, {
          event: 'campaign_live',
          target: { type: 'my_campaign', id: c.id },
        });
      }
      const running = ['live', 'paused', 'budget_exhausted'].includes(c.state);
      if (running && this.endOf(c) <= now) {
        c.state = 'ended';
        c.version += 1;
        await this.tellOwner(c, {
          event: 'campaign_ended',
          target: { type: 'my_campaign', id: c.id },
          detail: 'No new posts. Posts already sent are still decided and tracked.',
        });
      }
      changed ||= c.version !== before;
    }
    for (const s of Object.values(this.db.submissions)) {
      if (s.state !== 'pending_owner') continue;
      const c = this.db.campaigns[s.campaignId]!;
      if (now >= s.decideBy) {
        s.state = 'escalated';
        s.version += 1;
        s.events.push({
          at: s.decideBy,
          label: 'Sent to Nexa',
          detail: 'The owner didn’t decide in time, so Nexa will.',
        });
        changed = true;
        await this.tellClipper(s, 'The owner didn’t decide in time, so Nexa will.');
      } else if (!s.reminded && now >= s.submittedAt + RULES.reminderHours * HOUR) {
        s.reminded = true;
        changed = true;
        await this.tellOwner(c, {
          event: 'campaign_deadline',
          target: { type: 'campaign_queue', id: c.id },
          detail: `Decide on @${s.handle}’s post by ${when(s.decideBy)}, or Nexa will.`,
        });
      }
    }
    for (const a of Object.values(this.db.accounts)) {
      if (a.status === 'code_pending' && a.codeExpiresAt !== null && a.codeExpiresAt <= now) {
        a.status = 'expired';
        a.code = null;
        changed = true;
      }
    }
    if (changed) await this.persist();
  }

  private startOf(c: CampaignRecord) {
    return c.input.startsAt ? Date.parse(c.input.startsAt) : (c.fundedAt ?? c.createdAt);
  }
  private endOf(c: CampaignRecord) {
    return c.input.endsAt ? Date.parse(c.input.endsAt) : Number.POSITIVE_INFINITY;
  }

  /** Back to draft when nobody paid in time. Never while a payment is on its way. */
  private async expireFunding(c: CampaignRecord, now: number) {
    const late = c.fundBy !== null && now >= c.fundBy;
    const past = this.endOf(c) <= now;
    if (!late && !past) return;
    if (c.orderId && (await this.options.orders.paymentInFlight(c.orderId))) return;
    // The wait above may have confirmed the payment.
    if (c.state !== 'awaiting_funding') return;
    c.state = 'draft';
    c.orderId = null;
    c.fundBy = null;
    c.version += 1;
    c.reviewNote = late
      ? `It wasn’t paid within ${RULES.fundWithinDays} days. Check it and send it for review again.`
      : 'The end date passed before it was paid. Choose new dates and send it again.';
  }

  /** The orders mock verified the payment: money to escrow, then live (or scheduled). Once. */
  private async onPaid(campaignId: string, orderId: string) {
    await this.ensureLoaded();
    const c = this.db.campaigns[campaignId];
    if (!c || c.fundedAt !== null || c.orderId !== orderId) {
      logger.warn(
        `[campaigns] paid order ${orderId} doesn't match campaign ${campaignId} (refund due)`,
      );
      return;
    }
    c.fundedAt = this.now();
    const q = quoteOf(c.input);
    c.budgetKobo = q.budget.amountKobo;
    c.feeKobo = q.fee.amountKobo;
    c.fundBy = null;
    c.reviewNote = null;
    c.version += 1;
    const start = this.startOf(c);
    c.state = start > this.now() ? 'scheduled' : 'live';
    if (c.state === 'live') c.liveAt = this.now();
    await this.options.earnings.recordCampaignFunding({
      campaignId: c.id,
      ownerId: c.ownerId,
      orderId,
      title: c.input.title,
      budgetKobo: c.budgetKobo,
      feeKobo: c.feeKobo,
    });
    if (c.input.useTrackingLink && c.ownerKind === 'seller') {
      const store = await this.options.stores.findStoreRecordByOwner(c.ownerId);
      if (store) c.trackingUrl = await this.options.trackingLink(store.slug, c.input.title);
    }
    await this.persist();
    if (c.state === 'live')
      await this.tellOwner(c, {
        event: 'campaign_live',
        target: { type: 'my_campaign', id: c.id },
      });
  }

  // ── People ────────────────────────────────────────────────────────────────

  private async user(authorization: string | undefined) {
    if (!this.on()) return { error: off() };
    await this.tick();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    return error ? { error } : { user };
  }
  /** Signed in or not (public pages). */
  private async viewer(authorization: string | undefined) {
    if (!this.on()) return { error: off() };
    await this.tick();
    if (!authorization) return { user: null };
    const { user, error } = await this.options.auth.resolveUser(authorization);
    return error ? { error } : { user };
  }

  private async ownerOf(c: CampaignRecord): Promise<CampaignOwner> {
    const store =
      c.ownerKind === 'seller'
        ? await this.options.stores.findStoreRecordByOwner(c.ownerId)
        : undefined;
    return {
      kind: c.ownerKind,
      name: store?.name ?? c.ownerName ?? 'Nexa Hub',
      avatarUrl: store?.avatarUrl ?? null,
      storeSlug: store?.slug ?? null,
    };
  }
  private async coverOf(c: CampaignRecord) {
    if (c.ownerKind !== 'seller') return null;
    return (await this.options.stores.findStoreRecordByOwner(c.ownerId))?.banner?.medium ?? null;
  }

  /** The owner's own accounts can't earn here. The answer never says what matched. */
  private async isOwnSide(c: CampaignRecord, userId: string) {
    if (c.ownerId === userId) return true;
    if (c.ownerKind !== 'seller') return false;
    return (await this.options.earner.links.signals(c.ownerId, userId)).length > 0;
  }

  // ── Social accounts ───────────────────────────────────────────────────────

  private accountsOf(userId: string) {
    return Object.values(this.db.accounts)
      .filter((a) => a.userId === userId)
      .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  }
  private accountBusy(id: string) {
    return Object.values(this.db.submissions).some(
      (s) => s.accountId === id && (WAITING.includes(s.state) || RESERVING.includes(s.state)),
    );
  }

  private accountView(a: SocialRecord): SocialAccount {
    const label = {
      code_pending: 'Add the code to your bio',
      checking: 'Checking',
      verified: 'Verified',
      failed: 'Not verified',
      expired: 'Code expired',
    }[a.status];
    const line = {
      code_pending: `Put the code in your ${PLATFORMS[a.platform].label} bio, then tap “It’s in my bio”. It works until ${when(a.codeExpiresAt ?? 0)}.`,
      checking: 'Someone at Nexa is looking for the code. Keep it in your bio until we tell you.',
      verified: 'You can submit posts from this account.',
      failed: a.note ?? 'We couldn’t find the code in your bio.',
      expired: 'Get a new code and try again.',
    }[a.status];
    return {
      id: a.id,
      platform: a.platform,
      platformLabel: PLATFORMS[a.platform].label,
      handle: a.handle,
      profileUrl: profileUrl(a.platform, a.handle),
      status: a.status,
      statusLabel: label,
      statusLine: line,
      code: a.code,
      codeExpiresAt: a.codeExpiresAt === null ? null : iso(a.codeExpiresAt),
      followers: a.followers,
      verifiedAt: a.verifiedAt === null ? null : iso(a.verifiedAt),
      can: {
        check: a.status === 'code_pending',
        newCode: a.status === 'failed' || a.status === 'expired',
        remove: !this.accountBusy(a.id),
      },
    };
  }

  async listAccounts(authorization: string | undefined): Promise<MockResult<SocialAccountList>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    return ok({ data: this.accountsOf(user.id).map((a) => this.accountView(a)) });
  }

  private giveCode(a: SocialRecord) {
    a.status = 'code_pending';
    a.code = newCode(this.db.seq++);
    a.codeExpiresAt = this.now() + RULES.codeMinutes * 60_000;
    a.note = null;
  }

  async addAccount(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<SocialAccount>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const platform = body.platform as CampaignPlatform;
    if (!(platform in PLATFORMS)) return bad('Choose a platform.');
    const handle = typeof body.handle === 'string' ? cleanHandle(body.handle) : null;
    if (!handle) return bad('Type your handle, like @yourname.');
    const same = Object.values(this.db.accounts).filter(
      (a) => a.platform === platform && a.handle === handle,
    );
    // Only a verified claim blocks someone else: anyone can type a handle.
    if (same.some((a) => a.userId !== user.id && a.status === 'verified')) {
      return err(
        409,
        'ACCOUNT_TAKEN',
        'This account is already connected to another Nexa account.',
      );
    }
    const mine = same.find((a) => a.userId === user.id);
    if (mine) {
      if (mine.status === 'failed' || mine.status === 'expired') {
        this.giveCode(mine);
        await this.persist();
      }
      return ok(this.accountView(mine));
    }
    const a: SocialRecord = {
      id: this.id('soc'),
      userId: user.id,
      platform,
      handle,
      status: 'code_pending',
      code: null,
      codeExpiresAt: null,
      note: null,
      followers: null,
      verifiedAt: null,
      createdAt: this.now(),
    };
    this.giveCode(a);
    this.db.accounts[a.id] = a;
    await this.persist();
    return ok(this.accountView(a), 201);
  }

  private async myAccount(authorization: string | undefined, id: string) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    const a = this.db.accounts[id];
    if (!a || a.userId !== user.id)
      return { error: err(404, 'NOT_FOUND', 'We couldn’t find that account.') };
    return { a, user };
  }

  async checkAccount(authorization: string | undefined, id: string) {
    const { a, error } = await this.myAccount(authorization, id);
    if (error) return error;
    if (a.status === 'expired')
      return err(409, 'CODE_EXPIRED', 'That code has expired. Get a new one.');
    if (a.status !== 'code_pending' || !a.code) return invalid();
    a.status = this.verifier.checkAccount({ ...a, code: a.code });
    await this.persist();
    return ok(this.accountView(a));
  }

  async renewCode(authorization: string | undefined, id: string) {
    const { a, error } = await this.myAccount(authorization, id);
    if (error) return error;
    if (a.status !== 'failed' && a.status !== 'expired') return invalid();
    this.giveCode(a);
    await this.persist();
    return ok(this.accountView(a));
  }

  async removeAccount(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<SocialAccountList>> {
    const { a, user, error } = await this.myAccount(authorization, id);
    if (error) return error;
    if (this.accountBusy(a.id))
      return invalid('A post from this account is still being decided or counted.');
    delete this.db.accounts[a.id];
    await this.persist();
    return ok({ data: this.accountsOf(user.id).map((x) => this.accountView(x)) });
  }

  // ── Browsing ──────────────────────────────────────────────────────────────

  async optionsView(authorization: string | undefined): Promise<MockResult<CampaignOptions>> {
    const { user, error } = await this.viewer(authorization);
    if (error) return error;
    const canCreate = !!user && (await this.canOwn(user.id, user.roles));
    return ok({
      types: (Object.keys(TYPES) as CampaignType[]).map((type) => ({
        type,
        label: TYPES[type].label,
        description: TYPES[type].description,
        pay: TYPES[type].pay,
      })),
      platforms: (Object.keys(PLATFORMS) as CampaignPlatform[]).map((platform) => ({
        platform,
        ...PLATFORMS[platform],
      })),
      categories: categories
        .filter((c) => !this.options.prohibitedCategory(c.slug))
        .map((c) => ({ slug: c.slug, name: c.name })),
      levels: this.options.flagOn('earnerLevels')
        ? EARNER_LEVELS.map((l) => ({ level: l.key, label: `${l.name} or higher` }))
        : [],
      minimumBudget: money(RULES.minimumBudgetKobo),
      minimumRate: money(RULES.minimumRateKobo),
      maximumRate: money(RULES.maximumRateKobo),
      minimumFixedFee: money(RULES.minimumFixedFeeKobo),
      maximumDays: RULES.maximumDays,
      approvalHours: RULES.approvalHours,
      viewWindowDays: RULES.viewWindowDays,
      feeLabel: `${RULES.feePercent}% of the budget`,
      blockedTopics: [...BLOCKED_TOPICS.map((t) => t.label), IMPERSONATION_TOPIC],
      rejectReasons: (Object.keys(REJECT_REASONS) as SubmissionRejectReason[]).map((code) => ({
        code,
        label: REJECT_REASONS[code],
      })),
      canCreate,
      createBlock: canCreate ? null : block('NOT_ALLOWED', 'Create a store to run a campaign.'),
    });
  }

  private payView(i: CampaignInput): CampaignSummary['pay'] {
    const p = payOf(i);
    return {
      kind: p.fixed ? 'fixed' : 'per_view',
      rate: money(p.rate),
      label: p.fixed ? `${naira(p.rate)} per approved video` : `${naira(p.rate)} per 1,000 views`,
      minimumViews: p.fixed ? null : i.minimumViews,
      minimumLabel:
        !p.fixed && i.minimumViews
          ? `At least ${i.minimumViews.toLocaleString('en-NG')} views to earn`
          : null,
      maxPerSubmission: money(p.perPost),
      maxPerCreator: money(p.perCreator),
    };
  }

  /** The eligibility rows for this person. `met` null = signed out, or checked later. */
  private eligibility(c: CampaignRecord, userId: string | null) {
    const rows: Campaign['eligibility'] = [];
    const { minimumLevel, minimumFollowers } = c.input.eligibility;
    if (minimumLevel) {
      const need = EARNER_LEVELS.find((l) => l.key === minimumLevel)!;
      const has = userId ? this.options.earner.currentLevel(userId) : null;
      const rank = EARNER_LEVELS.find((l) => l.key === has)?.rank ?? 0;
      rows.push({
        key: 'level',
        label: `Earner level ${need.name} or higher`,
        met: userId ? rank >= need.rank : null,
      });
    }
    if (minimumFollowers) {
      const verified = userId
        ? this.accountsOf(userId).filter(
            (a) => a.status === 'verified' && c.input.platforms.includes(a.platform),
          )
        : [];
      rows.push({
        key: 'followers',
        label: `At least ${minimumFollowers.toLocaleString('en-NG')} followers on the account you post from`,
        met: verified.length ? verified.some((a) => (a.followers ?? 0) >= minimumFollowers) : null,
      });
    }
    return rows;
  }

  private async summary(c: CampaignRecord, userId: string | null): Promise<CampaignSummary> {
    const left = this.remaining(c);
    const category = categories.find((x) => x.slug === c.input.categorySlug);
    return {
      id: c.id,
      type: c.input.type,
      typeLabel: TYPES[c.input.type].label,
      title: c.input.title,
      owner: await this.ownerOf(c),
      coverUrl: await this.coverOf(c),
      platforms: c.input.platforms,
      category: { slug: c.input.categorySlug, name: category?.name ?? '' },
      pay: this.payView(c.input),
      budgetLeft: {
        budget: money(c.budgetKobo),
        remaining: money(left),
        remainingPercent: c.budgetKobo ? Math.floor((left * 100) / c.budgetKobo) : 0,
        label: `${naira(left)} of ${naira(c.budgetKobo)} left`,
      },
      state: c.state,
      startsAt: iso(this.startOf(c)),
      endsAt: iso(this.endOf(c)),
      eligible: this.eligibility(c, userId).every((r) => r.met !== false),
      joined: !!userId && !!this.db.joined[c.id]?.[userId],
    };
  }

  async list(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<MockResult<CampaignSummary[]>> {
    const { user, error } = await this.viewer(authorization);
    if (error) return error;
    const id = user?.id ?? null;
    const joinedOnly = query.get('joined') === 'true';
    const rows = await Promise.all(
      Object.values(this.db.campaigns)
        .filter((c) => (joinedOnly ? PUBLIC_STATES.includes(c.state) : c.state === 'live'))
        .sort((a, b) => (b.liveAt ?? 0) - (a.liveAt ?? 0))
        .map((c) => this.summary(c, id)),
    );
    const min = (key: string) => Number(query.get(key)) || 0;
    const is = (key: string, value: string) => !query.get(key) || query.get(key) === value;
    return ok(
      rows
        .filter(
          (c) =>
            is('type', c.type) &&
            is('category', c.category.slug) &&
            (!query.get('platform') ||
              c.platforms.includes(query.get('platform') as CampaignPlatform)) &&
            c.pay.rate.amountKobo >= min('minRateKobo') &&
            c.budgetLeft.remaining.amountKobo >= min('minBudgetLeftKobo') &&
            (query.get('eligible') !== 'true' || c.eligible) &&
            (!joinedOnly || c.joined),
        )
        .sort((a, b) => Number(b.eligible) - Number(a.eligible)),
    );
  }

  private notLive(c: CampaignRecord): CampaignBlock | null {
    switch (c.state) {
      case 'live':
        return null;
      case 'paused':
        return block('CAMPAIGN_NOT_LIVE', 'This campaign is paused. New posts aren’t taken now.');
      case 'budget_exhausted':
        return block('BUDGET_EXHAUSTED', 'The budget is fully committed, so new posts can’t earn.');
      default:
        return block('CAMPAIGN_NOT_LIVE', 'This campaign has ended.');
    }
  }

  private async joinBlock(c: CampaignRecord, userId: string | null) {
    const closed = this.notLive(c);
    if (closed) return closed;
    if (!userId) return null;
    if (await this.isOwnSide(c, userId))
      return block('SELF_CAMPAIGN_NOT_ALLOWED', 'You can’t earn from this campaign.');
    const unmet = this.eligibility(c, userId).find((r) => r.met === false);
    return unmet ? block('NOT_ELIGIBLE', `This campaign needs: ${unmet.label}.`) : null;
  }

  /** Before choosing an account or a link: could this person submit anything now? */
  private async submitBlock(c: CampaignRecord, userId: string | null, docs: number) {
    const first = await this.joinBlock(c, userId);
    if (first) return first;
    if (!userId || !this.db.joined[c.id]?.[userId])
      return block('NOT_JOINED', 'Join the campaign first.');
    if (docs > 0)
      return block('TERMS_REQUIRED', 'The campaign documents changed. Read and accept them first.');
    const { perPost, perCreator } = payOf(c.input);
    const mine = this.creatorTotals(c, userId);
    if (mine.reserved + mine.waiting * perPost >= perCreator)
      return block('PER_CREATOR_CAP', 'You’ve reached the most one creator can earn here.');
    if (!this.hasRoom(c))
      return block(
        'BUDGET_EXHAUSTED',
        'Posts waiting for a decision could use up the budget. Check back soon, before you post.',
      );
    return null;
  }

  private howItPays(c: CampaignRecord): Campaign['howItPays'] {
    const p = payOf(c.input);
    const minimum = c.input.minimumViews;
    return [
      {
        title: 'You post and submit',
        body: `Send the link within ${RULES.submitWithinHours} hours of posting. The owner has ${RULES.approvalHours} hours to decide. If they don’t, Nexa decides.`,
      },
      {
        title: `Views lock after ${RULES.viewWindowDays} days`,
        body: 'Keep the post up until then. A deleted post earns nothing.',
      },
      p.fixed
        ? {
            title: `You earn ${naira(p.rate)}`,
            body: 'For each approved video that is still up when views lock.',
          }
        : {
            title: `You earn ${naira(p.rate)} per 1,000 locked views`,
            body: `Up to ${naira(p.perPost)} a post.${minimum ? ` Below ${minimum.toLocaleString('en-NG')} views a post earns nothing.` : ''}`,
          },
      {
        title: 'Nexa checks, then you’re paid',
        body: `After a ${RULES.holdDays}-day hold it goes out with the next weekly payout. Nexa’s fee is paid by the owner, not by you.`,
      },
    ];
  }

  private requirements(c: CampaignRecord): Campaign['requirements'] {
    const b = c.input.brief;
    return [
      ...(b.caption ? [{ title: 'Put this in your caption', body: b.caption }] : []),
      ...(b.hashtag ? [{ title: 'Use this hashtag', body: b.hashtag }] : []),
      ...(b.mention ? [{ title: 'Mention', body: b.mention }] : []),
      ...(c.trackingUrl ? [{ title: 'Add the campaign’s link', body: c.trackingUrl }] : []),
    ];
  }

  private async docsFor(userId: string | null) {
    return this.options.compliance.missingOf(userId, CAMPAIGN_DOCUMENTS);
  }

  private async detail(c: CampaignRecord, userId: string | null): Promise<Campaign> {
    const documents = await this.docsFor(userId);
    const summary = await this.summary(c, userId);
    const joinBlock = await this.joinBlock(c, userId);
    const submitBlock = await this.submitBlock(c, userId, documents.length);
    return {
      ...summary,
      description: c.input.description,
      brief: c.input.brief,
      requirements: this.requirements({
        ...c,
        trackingUrl: summary.joined ? c.trackingUrl : null,
      }),
      trackingUrl: summary.joined ? c.trackingUrl : null,
      examples: c.input.examples,
      assetCount: c.assets.length,
      eligibility: this.eligibility(c, userId),
      howItPays: this.howItPays(c),
      viewWindowDays: RULES.viewWindowDays,
      submitWithinHours: RULES.submitWithinHours,
      documents,
      canJoin: !joinBlock && !summary.joined,
      joinBlock,
      canSubmit: !submitBlock,
      submitBlock,
      mySubmissionCount: this.postsOf(c.id).filter((s) => s.userId === userId).length,
    };
  }

  private publicCampaign(id: string) {
    const c = this.db.campaigns[id];
    return c && PUBLIC_STATES.includes(c.state) ? c : undefined;
  }

  async get(authorization: string | undefined, id: string): Promise<MockResult<Campaign>> {
    const { user, error } = await this.viewer(authorization);
    if (error) return error;
    const c = this.publicCampaign(id);
    return c ? ok(await this.detail(c, user?.id ?? null)) : missing();
  }

  /** Records what was sent; TERMS_REQUIRED (with the documents) when something is missing. */
  private async acceptTerms(
    authorization: string | undefined,
    userId: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<never> | null> {
    const { compliance, auth } = this.options;
    const needed = await this.docsFor(userId);
    if (!needed.length) return null;
    const ids = needed.map((d) => d.id) as LegalDocumentId[];
    const refused = await compliance.recordAcceptances(
      userId,
      body.acceptances,
      body.appVersion,
      auth.deviceOf(authorization),
      ids,
    );
    return refused ? this.termsRequired(needed) : null;
  }
  private termsRequired(documents: LegalDocumentSummary[]) {
    return withDetails(
      409,
      'TERMS_REQUIRED',
      'Read and accept the Campaign terms and the UGC content licence first.',
      { documents },
    );
  }

  async join(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<Campaign>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const c = this.publicCampaign(id);
    if (!c) return missing();
    if (!this.db.joined[id]?.[user.id]) {
      const no = await this.joinBlock(c, user.id);
      if (no) return refusal(409, no);
    }
    const terms = await this.acceptTerms(authorization, user.id, body);
    if (terms) return terms;
    (this.db.joined[id] ??= {})[user.id] ??= this.now();
    await this.persist();
    return ok(await this.detail(c, user.id));
  }

  private assetView(a: AssetRecord): CampaignAsset {
    const video = a.kind === 'video';
    return {
      id: a.id,
      kind: a.kind,
      title: a.title,
      url: a.url,
      sizeBytes: a.sizeBytes,
      expiresAt: video && a.url ? iso(this.now() + 5 * 60_000) : null,
    };
  }

  async assets(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<CampaignAssetList>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const c = this.publicCampaign(id);
    if (!c) return missing();
    if (!this.db.joined[id]?.[user.id])
      return err(403, 'NOT_JOINED', 'Join the campaign to get its files.');
    return ok({ data: c.assets.map((a) => this.assetView(a)) });
  }

  // ── Posts (the clipper) ───────────────────────────────────────────────────

  async submitPost(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
    key: string | undefined,
  ): Promise<MockResult<CampaignSubmission>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const c = this.publicCampaign(id);
    if (!c) return missing();
    if (!key || key.length < 16 || key.length > 64)
      return bad('Send an Idempotency-Key (16 to 64 characters).');
    const again = () =>
      Object.values(this.db.submissions).find((s) => s.userId === user.id && s.key === key);
    const before = again();
    if (before) return ok(await this.submissionView(before));

    const documents = await this.docsFor(user.id);
    if (documents.length) return this.termsRequired(documents);
    const no = await this.submitBlock(c, user.id, 0);
    if (no) return refusal(409, no);
    if (body.confirmed !== true)
      return bad('Tick that your post meets the brief and stays up until views lock.');

    const account = this.db.accounts[String(body.accountId ?? '')];
    if (!account || account.userId !== user.id) return bad('Choose the account you posted from.');
    const platform = PLATFORMS[account.platform].label;
    if (!c.input.platforms.includes(account.platform))
      return err(409, 'PLATFORM_NOT_ALLOWED', `This campaign doesn’t take posts from ${platform}.`);
    if (account.status !== 'verified')
      return err(409, 'ACCOUNT_NOT_VERIFIED', 'Verify this account before you submit.');
    const need = c.input.eligibility.minimumFollowers;
    if (need && (account.followers ?? 0) < need)
      return err(
        409,
        'NOT_ELIGIBLE',
        `This campaign needs an account with at least ${need.toLocaleString('en-NG')} followers.`,
      );

    const url = httpsUrl(body.url);
    const post = url ? readPostUrl(url) : null;
    if (!url || !post)
      return err(
        400,
        'POST_NOT_FOUND',
        `That link doesn’t look like a ${platform} post. Copy it from the post’s Share menu.`,
      );
    if (!c.input.platforms.includes(post.platform))
      return err(
        409,
        'PLATFORM_NOT_ALLOWED',
        `This campaign doesn’t take posts from ${PLATFORMS[post.platform].label}.`,
      );
    if (post.platform !== account.platform || (post.handle && post.handle !== account.handle))
      return err(400, 'POST_NOT_FOUND', `That post isn’t from @${account.handle} on ${platform}.`);

    const now = this.now();
    const postedAt = Date.parse(String(body.postedAt ?? ''));
    if (!Number.isFinite(postedAt)) return bad('Say when you posted it.');
    if (postedAt > now + 5 * 60_000) return bad('The posting time is in the future.');
    if (now - postedAt > RULES.submitWithinHours * HOUR)
      return err(
        400,
        'POSTED_OUTSIDE_WINDOW',
        `Submit within ${RULES.submitWithinHours} hours of posting. This post is too old.`,
      );
    if (postedAt < (c.liveAt ?? now))
      return err(400, 'POSTED_OUTSIDE_WINDOW', 'This was posted before the campaign started.');

    // From here to the write nothing waits, so two requests can't both pass these checks.
    const raced = again();
    if (raced) return ok(await this.submissionView(raced));
    const used = Object.values(this.db.submissions).some(
      (s) => s.urlKey === post.key && s.state !== 'withdrawn',
    );
    if (used) return err(409, 'DUPLICATE_SUBMISSION', 'This post was already submitted.');
    const { perPost, perCreator } = payOf(c.input);
    const mine = this.creatorTotals(c, user.id);
    if (c.state !== 'live' || !this.hasRoom(c))
      return err(409, 'BUDGET_EXHAUSTED', 'The last of the budget was just taken.');
    if (mine.reserved + mine.waiting * perPost >= perCreator)
      return err(409, 'PER_CREATOR_CAP', 'You’ve reached the most one creator can earn here.');
    const s: SubmissionRecord = {
      id: this.id('sub'),
      campaignId: c.id,
      userId: user.id,
      accountId: account.id,
      platform: account.platform,
      handle: account.handle,
      followers: account.followers,
      url,
      urlKey: post.key,
      urlHandle: post.handle,
      caption: text(body.caption, 2_200),
      postedAt,
      submittedAt: now,
      decideBy: now + RULES.approvalHours * HOUR,
      reminded: false,
      state: 'pending_owner',
      reservedKobo: 0,
      locksAt: null,
      rejection: null,
      events: [{ at: now, label: 'Submitted', detail: `From @${account.handle}` }],
      key,
      version: 1,
    };
    this.db.submissions[s.id] = s;
    await this.persist();
    await this.tellOwner(c, {
      event: 'campaign_submission',
      target: { type: 'campaign_queue', id: c.id },
      detail: `@${s.handle}`,
    });
    return ok(await this.submissionView(s), 201);
  }

  private viewsOf(s: SubmissionRecord): CampaignSubmission['views'] {
    if (!RESERVING.includes(s.state)) return null;
    const until = Math.min(this.now(), s.locksAt ?? Number.POSITIVE_INFINITY);
    const n = pretendViews(s.id, s.postedAt, until);
    return {
      count: n,
      label: `${n.toLocaleString('en-NG')} view${n === 1 ? '' : 's'}`,
      estimated: true,
      updatedAt: iso(until),
    };
  }
  private rejectionView(s: SubmissionRecord): CampaignSubmission['rejection'] {
    if (!s.rejection) return null;
    const { reason, message, by } = s.rejection;
    return { reason, label: reason ? REJECT_REASONS[reason] : 'Nexa’s decision', message, by };
  }
  private accountRef(s: SubmissionRecord): CampaignSubmission['account'] {
    return {
      id: s.accountId,
      platform: s.platform,
      platformLabel: PLATFORMS[s.platform].label,
      handle: s.handle,
      followers: s.followers,
    };
  }

  private stateLineOf(s: SubmissionRecord) {
    switch (s.state) {
      case 'pending_owner':
        return `The owner decides by ${when(s.decideBy)}. If they don’t, Nexa will.`;
      case 'approved_tracking':
        return this.now() < (s.locksAt ?? 0)
          ? `Views lock ${when(s.locksAt!)}. The count is an estimate until then.`
          : 'The counting time is over. Nexa checks the final count next.';
      case 'rejected':
        return s.rejection?.by === 'nexa'
          ? 'Nexa looked at it and agreed with the owner.'
          : 'The owner didn’t approve this post.';
      case 'escalated':
        return 'Someone at Nexa is deciding. We’ll tell you.';
      case 'withdrawn':
        return 'You took this post back.';
      default:
        return '';
    }
  }

  private async submissionView(s: SubmissionRecord): Promise<CampaignSubmission> {
    const c = this.db.campaigns[s.campaignId]!;
    const tracking = RESERVING.includes(s.state);
    return {
      id: s.id,
      campaign: {
        id: c.id,
        title: c.input.title,
        typeLabel: TYPES[c.input.type].label,
        ownerName: (await this.ownerOf(c)).name,
        coverUrl: await this.coverOf(c),
        payLabel: this.payView(c.input).label,
      },
      account: this.accountRef(s),
      url: s.url,
      caption: s.caption,
      state: s.state,
      stateLabel: SUBMISSION_STATE_LABEL[s.state],
      stateLine: this.stateLineOf(s),
      postedAt: iso(s.postedAt),
      submittedAt: iso(s.submittedAt),
      decideBy: s.state === 'pending_owner' ? iso(s.decideBy) : null,
      locksAt: s.locksAt === null ? null : iso(s.locksAt),
      views: this.viewsOf(s),
      earnings: null,
      maxEarnings: money(tracking ? s.reservedKobo : this.reserveFor(c, s.userId)),
      rejection: this.rejectionView(s),
      keepUpNote:
        tracking || WAITING.includes(s.state)
          ? 'Keep the post up until views lock. A deleted post earns nothing.'
          : null,
      events: s.events.map((e) => ({ at: iso(e.at), label: e.label, detail: e.detail })),
      // Disputes and the insights screenshot are Part B.
      can: { withdraw: s.state === 'pending_owner', dispute: false, addInsights: false },
    };
  }

  async mySubmissions(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<MockResult<CampaignSubmission[]>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const group = query.get('group');
    const active = (s: SubmissionRecord) =>
      WAITING.includes(s.state) || RESERVING.includes(s.state);
    const rows = Object.values(this.db.submissions)
      .filter((s) => s.userId === user.id)
      .filter((s) => !query.get('campaignId') || s.campaignId === query.get('campaignId'))
      .filter((s) => !group || (group === 'active') === active(s))
      .sort((a, b) => b.submittedAt - a.submittedAt);
    return ok(await Promise.all(rows.map((s) => this.submissionView(s))));
  }

  private async mySubmission(authorization: string | undefined, id: string) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    const s = this.db.submissions[id];
    return !s || s.userId !== user.id ? { error: noPost() } : { s };
  }

  async submission(authorization: string | undefined, id: string) {
    const { s, error } = await this.mySubmission(authorization, id);
    return error ?? ok(await this.submissionView(s));
  }

  async withdraw(authorization: string | undefined, id: string) {
    const { s, error } = await this.mySubmission(authorization, id);
    if (error) return error;
    if (s.state !== 'pending_owner') return invalid('There’s already a decision on this post.');
    s.state = 'withdrawn';
    s.version += 1;
    s.events.push({ at: this.now(), label: 'Withdrawn', detail: null });
    await this.persist();
    return ok(await this.submissionView(s));
  }

  // ── Campaigns (the owner) ─────────────────────────────────────────────────

  private async canOwn(userId: string, roles: string[]) {
    return roles.includes('seller') && !!(await this.options.stores.findStoreRecordByOwner(userId));
  }

  private async mine(authorization: string | undefined, id: string) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    const c = this.db.campaigns[id];
    if (!c || c.ownerKind !== 'seller' || c.ownerId !== user.id) return { error: missing() };
    return { c, user };
  }

  private stateLine(c: CampaignRecord) {
    switch (c.state) {
      case 'draft':
        return c.reviewNote ? 'Change it, then send it for review again.' : 'Not sent to Nexa yet.';
      case 'in_review':
        return 'Someone at Nexa is reading it. We’ll tell you when there’s a decision.';
      case 'rejected':
        return 'This campaign can’t run on Nexa.';
      case 'awaiting_funding':
        return `Approved. Pay by ${when(c.fundBy ?? 0)} to go live.`;
      case 'scheduled':
        return `Paid. It goes live ${when(this.startOf(c))}.`;
      case 'live':
        return `Taking posts until ${when(this.endOf(c))}.`;
      case 'paused':
        return c.pausedBy === 'nexa'
          ? 'Nexa paused it. New posts aren’t taken.'
          : 'New posts aren’t taken. Posts already sent are still decided and tracked.';
      case 'budget_exhausted':
        return 'What’s left can’t cover one more full payout, so new posts aren’t taken.';
      case 'ended':
        return 'No new posts. Posts already sent are still decided and tracked.';
      case 'settled':
        return 'Everything is paid and closed.';
    }
  }

  /** What must be filled in or fixed before review, in the order of the form. */
  private missingOf(c: CampaignRecord): CampaignFieldProblem[] {
    const i = c.input;
    const now = this.now();
    const out: CampaignFieldProblem[] = [];
    const add = (field: string, message: string) => out.push({ field, message });
    if (i.title.length < 5) add('title', 'Give it a title of at least 5 characters.');
    if (i.description.length < 20)
      add('description', 'Say what it’s about (20 characters or more).');
    const banned = i.categorySlug ? this.options.prohibitedCategory(i.categorySlug) : null;
    if (!i.categorySlug) add('categorySlug', 'Choose a category.');
    else if (banned) add('categorySlug', `Campaigns can’t promote ${banned.toLowerCase()}.`);
    if (!i.brief.dos.length) add('brief.dos', 'Add at least one thing clippers should do.');
    if (i.type === 'clipping' && !c.assets.length)
      add('assets', 'Add a video or a link for people to clip.');
    if (c.assets.some((a) => !a.url)) add('assets', 'A video hasn’t finished uploading.');
    if (!i.platforms.length) add('platforms', 'Choose at least one platform.');
    out.push(...moneyProblems(i));
    const start = i.startsAt ? Date.parse(i.startsAt) : now;
    const end = i.endsAt ? Date.parse(i.endsAt) : NaN;
    if (!Number.isFinite(end)) add('endsAt', 'Choose an end date.');
    else if (end < Math.max(start, now) + DAY) add('endsAt', 'It needs to run for at least a day.');
    else if (end > start + RULES.maximumDays * DAY)
      add('endsAt', `A campaign can run for up to ${RULES.maximumDays} days.`);
    return out;
  }

  private async view(c: CampaignRecord): Promise<MyCampaign> {
    const posts = this.postsOf(c.id);
    const n = (...states: SubmissionState[]) =>
      posts.filter((s) => states.includes(s.state)).length;
    const pending = posts.filter((s) => s.state === 'pending_owner');
    const committed = this.committed(c);
    const percent = (k: number) => (c.budgetKobo ? Math.floor((k * 100) / c.budgetKobo) : 0);
    const draft = c.state === 'draft';
    return {
      id: c.id,
      state: c.state,
      stateLabel: CAMPAIGN_STATE_LABEL[c.state],
      stateLine: this.stateLine(c),
      version: c.version,
      typeLabel: TYPES[c.input.type].label,
      coverUrl: await this.coverOf(c),
      input: c.input,
      assets: c.assets.map((a) => this.assetView(a)),
      quote: quoteOf(c.input),
      money:
        c.fundedAt === null
          ? null
          : {
              budget: money(c.budgetKobo),
              spent: money(c.spentKobo),
              committed: money(committed),
              remaining: money(this.remaining(c)),
              fee: money(c.feeKobo),
              total: money(c.budgetKobo + c.feeKobo),
              spentPercent: percent(c.spentKobo),
              committedPercent: percent(committed),
            },
      counts: {
        waiting: pending.length,
        approved: n(...RESERVING, 'paid', 'not_qualified'),
        rejected: n('rejected', 'voided'),
        withNexa: n('escalated'),
      },
      missing: draft ? this.missingOf(c) : [],
      documents: draft ? await this.docsFor(c.ownerId) : [],
      reviewNote: c.reviewNote,
      fundBy: c.fundBy === null ? null : iso(c.fundBy),
      orderId: c.orderId,
      trackingUrl: c.trackingUrl,
      nextDecisionBy: pending.length ? iso(Math.min(...pending.map((s) => s.decideBy))) : null,
      can: {
        edit: draft,
        submit: draft,
        fund: c.state === 'awaiting_funding',
        pause: c.state === 'live' || c.state === 'budget_exhausted',
        resume: c.state === 'paused' && c.pausedBy === 'owner',
        // Ending early comes with settlement and the refund (Part B).
        end: false,
        review: pending.length > 0,
        delete: draft,
      },
      createdAt: iso(c.createdAt),
    };
  }

  async listMine(authorization: string | undefined): Promise<MockResult<MyCampaign[]>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const rows = Object.values(this.db.campaigns)
      .filter((c) => c.ownerKind === 'seller' && c.ownerId === user.id)
      .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    return ok(await Promise.all(rows.map((c) => this.view(c))));
  }

  async getMine(authorization: string | undefined, id: string): Promise<MockResult<MyCampaign>> {
    const { c, error } = await this.mine(authorization, id);
    return error ?? ok(await this.view(c));
  }

  async create(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<MyCampaign>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (!(await this.canOwn(user.id, user.roles)))
      return err(403, 'NOT_ALLOWED', 'Create a store to run a campaign.');
    const type = body.type as CampaignType;
    if (!(type in TYPES)) return bad('Choose what kind of campaign it is.');
    const c = this.newRecord(this.id('cmp'), user.id, emptyInput(type));
    this.db.campaigns[c.id] = c;
    await this.persist();
    return ok(await this.view(c), 201);
  }

  private newRecord(id: string, ownerId: string, input: CampaignInput): CampaignRecord {
    return {
      id,
      ownerKind: 'seller',
      ownerId,
      ownerName: null,
      state: 'draft',
      input,
      assets: [],
      version: 1,
      createdAt: this.now(),
      reviewNote: null,
      fundBy: null,
      orderId: null,
      fundRound: 0,
      budgetKobo: 0,
      feeKobo: 0,
      spentKobo: 0,
      fundedAt: null,
      liveAt: null,
      pausedBy: null,
      lowTold: false,
      exhaustedTold: false,
      trackingUrl: null,
    };
  }

  async estimate(authorization: string | undefined, body: Record<string, unknown>) {
    const { error } = await this.user(authorization);
    if (error) return error;
    const type = (body.type as string) in TYPES ? (body.type as CampaignType) : 'clipping';
    return ok(
      quoteOf(
        estimateInput({
          type,
          budget: kobo(body.budget),
          ratePerThousand: kobo(body.ratePerThousand),
          fixedFee: kobo(body.fixedFee),
          maxPerSubmission: kobo(body.maxPerSubmission),
          maxPerCreator: kobo(body.maxPerCreator),
        }),
      ),
    );
  }

  /** Keeps what makes sense; `missing` tells the owner what is left. */
  private merge(old: CampaignInput, b: Record<string, unknown>): CampaignInput {
    const has = (k: string) => k in b;
    const date = (v: unknown) => {
      const t = typeof v === 'string' ? Date.parse(v) : NaN;
      return Number.isFinite(t) ? iso(t) : null;
    };
    const brief = (b.brief ?? {}) as Record<string, unknown>;
    const e = (b.eligibility ?? {}) as Record<string, unknown>;
    const tag = text(brief.hashtag, 60)?.replace(/^#*/, '#').replace(/\s+/g, '') ?? null;
    const at = text(brief.mention, 60)?.replace(/^@*/, '@').replace(/\s+/g, '') ?? null;
    const type = has('type') && (b.type as string) in TYPES ? (b.type as CampaignType) : old.type;
    const fixed = TYPES[type].pay === 'fixed';
    const next: CampaignInput = {
      type,
      title: has('title') ? (text(b.title, 80) ?? '') : old.title,
      description: has('description') ? (text(b.description, 1_000) ?? '') : old.description,
      categorySlug: has('categorySlug')
        ? (categories.find((c) => c.slug === b.categorySlug)?.slug ?? '')
        : old.categorySlug,
      brief: has('brief')
        ? {
            dos: lines(brief.dos),
            donts: lines(brief.donts),
            caption: text(brief.caption, 300),
            hashtag: tag && tag.length > 1 ? tag : null,
            mention: at && at.length > 1 ? at : null,
          }
        : old.brief,
      examples: has('examples')
        ? (Array.isArray(b.examples) ? (b.examples as Record<string, unknown>[]) : [])
            .map((x) => ({ title: text(x?.title, 80) ?? 'Example', url: httpsUrl(x?.url) }))
            .filter((x): x is { title: string; url: string } => !!x.url)
            .slice(0, 5)
        : old.examples,
      platforms: has('platforms')
        ? (Object.keys(PLATFORMS) as CampaignPlatform[]).filter(
            (p) => Array.isArray(b.platforms) && b.platforms.includes(p),
          )
        : old.platforms,
      ratePerThousand: has('ratePerThousand') ? kobo(b.ratePerThousand) : old.ratePerThousand,
      fixedFee: has('fixedFee') ? kobo(b.fixedFee) : old.fixedFee,
      budget: has('budget') ? kobo(b.budget) : old.budget,
      minimumViews: has('minimumViews') ? count(b.minimumViews) : old.minimumViews,
      maxPerSubmission: has('maxPerSubmission') ? kobo(b.maxPerSubmission) : old.maxPerSubmission,
      maxPerCreator: has('maxPerCreator') ? kobo(b.maxPerCreator) : old.maxPerCreator,
      startsAt: has('startsAt') ? date(b.startsAt) : old.startsAt,
      endsAt: has('endsAt') ? date(b.endsAt) : old.endsAt,
      eligibility: has('eligibility')
        ? {
            minimumLevel: EARNER_LEVELS.some((l) => l.key === e.minimumLevel)
              ? (e.minimumLevel as EarnerLevelKey)
              : null,
            minimumFollowers: count(e.minimumFollowers) || null,
          }
        : old.eligibility,
      useTrackingLink: has('useTrackingLink') ? b.useTrackingLink === true : old.useTrackingLink,
    };
    // Fields of the other way of paying never linger.
    return fixed
      ? { ...next, ratePerThousand: null, minimumViews: null, maxPerSubmission: null }
      : { ...next, fixedFee: null };
  }

  /** The draft, when it can be changed and nobody changed it since. */
  private async draft(authorization: string | undefined, id: string, version?: unknown) {
    const { c, user, error } = await this.mine(authorization, id);
    if (error) return { error };
    if (c.state !== 'draft') return { error: invalid('Only a draft can be changed.') };
    if (version !== undefined && version !== c.version) return { error: stale() };
    return { c, user };
  }

  async update(authorization: string | undefined, id: string, body: Record<string, unknown>) {
    const { c, error } = await this.draft(authorization, id, body.expectedVersion ?? null);
    if (error) return error;
    c.input = this.merge(c.input, body);
    c.version += 1;
    await this.persist();
    return ok(await this.view(c));
  }

  async remove(authorization: string | undefined, id: string): Promise<MockResult<null>> {
    const { c, error } = await this.draft(authorization, id);
    if (error) return error;
    delete this.db.campaigns[c.id];
    await this.persist();
    return { status: 204, body: null };
  }

  async addAsset(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<CampaignAssetCreated>> {
    const { c, error } = await this.draft(authorization, id);
    if (error) return error;
    if (c.assets.length >= RULES.maximumAssets)
      return bad(`Add up to ${RULES.maximumAssets} files and links.`);
    const title = text(body.title, 80);
    if (!title) return bad('Give it a name.');
    if (body.kind === 'link') {
      const url = httpsUrl(body.url);
      if (!url) return bad('Paste a full link that starts with https://');
      const asset: AssetRecord = { id: this.id('ast'), kind: 'link', title, url, sizeBytes: null };
      c.assets.push(asset);
      c.version += 1;
      await this.persist();
      return ok({ asset: this.assetView(asset), upload: null }, 201);
    }
    const contentType = String(body.contentType ?? '');
    const sizeBytes = count(body.sizeBytes);
    if (body.kind !== 'video' || !['video/mp4', 'video/quicktime'].includes(contentType))
      return bad('Add an MP4 or MOV video.');
    if (!sizeBytes || sizeBytes > RULES.maximumVideoBytes)
      return bad('Videos can be up to 200 MB. For a longer one, add a link.');
    const asset: AssetRecord = { id: this.id('ast'), kind: 'video', title, url: null, sizeBytes };
    c.assets.push(asset);
    c.version += 1;
    await this.persist();
    return ok(
      {
        asset: this.assetView(asset),
        upload: {
          uploadId: asset.id,
          uploadUrl: `${MOCK_UPLOAD_ORIGIN}/campaigns/${asset.id}?signature=mock`,
          method: 'PUT' as const,
          headers: { 'Content-Type': contentType },
          expiresAt: iso(this.now() + 15 * 60_000),
          maxBytes: RULES.maximumVideoBytes,
        },
      },
      201,
    );
  }

  /** The mock storage received the PUT (the app's simulated upload calls this). */
  async receiveAsset(assetId: string, uri: string) {
    await this.ensureLoaded();
    for (const c of Object.values(this.db.campaigns)) {
      const a = c.assets.find((x) => x.id === assetId && x.kind === 'video');
      if (!a) continue;
      a.url = uri;
      c.version += 1;
      await this.persist();
      return true;
    }
    return false;
  }

  async removeAsset(authorization: string | undefined, id: string, assetId: string) {
    const { c, error } = await this.draft(authorization, id);
    if (error) return error;
    c.assets = c.assets.filter((a) => a.id !== assetId);
    c.version += 1;
    await this.persist();
    return ok(await this.view(c));
  }

  async submit(authorization: string | undefined, id: string, body: Record<string, unknown>) {
    const { c, user, error } = await this.draft(authorization, id, body.expectedVersion ?? null);
    if (error) return error;
    const i = c.input;
    const topic = blockedTopicIn(
      [i.title, i.description, ...i.brief.dos, i.brief.caption, i.brief.hashtag].join(' '),
    );
    if (topic) return err(409, 'CAMPAIGN_TOPIC_BLOCKED', `Campaigns can’t promote ${topic}.`);
    const problems = this.missingOf(c);
    if (problems.length)
      return withDetails(400, 'VALIDATION_ERROR', problems[0]!.message, { fields: problems });
    const terms = await this.acceptTerms(authorization, user.id, body);
    if (terms) return terms;
    if (c.state !== 'draft') return invalid();
    c.state = 'in_review';
    c.reviewNote = null;
    c.version += 1;
    await this.persist();
    return ok(await this.view(c));
  }

  async fund(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
    key: string | undefined,
  ): Promise<MockResult<Order>> {
    const { c, user, error } = await this.mine(authorization, id);
    if (error) return error;
    if (!key || key.length < 16 || key.length > 64)
      return bad('Send an Idempotency-Key (16 to 64 characters).');
    if (c.state !== 'awaiting_funding') return invalid();
    const q = quoteOf(c.input);
    if (kobo(body.expectedTotal)?.amountKobo !== q.total.amountKobo)
      return withDetails(
        409,
        'TOTAL_CHANGED',
        `The total is now ${naira(q.total.amountKobo)}. Check it and try again.`,
        { total: q.total },
      );
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    // One order per approval, whatever key is sent: a budget is never paid twice.
    const isNew = !c.orderId;
    const order = await this.options.orders.createCampaignOrder({
      userId: user.id,
      storeSlug: store?.slug ?? '',
      campaign: {
        campaignId: c.id,
        title: c.input.title,
        budget: q.budget,
        fee: q.fee,
        feeLabel: q.feeLabel,
        paymentMethods: q.paymentMethods,
        paymentNote: q.paymentNote,
      },
      key: `campaign:${c.id}:${c.fundRound}`,
    });
    c.orderId = order.id;
    await this.persist();
    return ok(order, isNew ? 201 : 200);
  }

  async setPaused(
    authorization: string | undefined,
    id: string,
    pause: boolean,
    body: Record<string, unknown>,
  ) {
    const { c, error } = await this.mine(authorization, id);
    if (error) return error;
    if (body.expectedVersion !== c.version) return stale();
    if (pause ? !['live', 'budget_exhausted'].includes(c.state) : c.state !== 'paused')
      return invalid();
    if (!pause && c.pausedBy === 'nexa')
      return invalid('Nexa paused this campaign. Contact us to talk about it.');
    c.state = pause ? 'paused' : 'live';
    c.pausedBy = pause ? 'owner' : null;
    c.version += 1;
    if (!pause) await this.settleBudget(c);
    await this.persist();
    return ok(await this.view(c));
  }

  // ── Posts (the owner) ─────────────────────────────────────────────────────

  private checksOf(c: CampaignRecord, s: SubmissionRecord): SubmissionCheck[] {
    const b = c.input.brief;
    const wanted = (key: string, label: string, needle: string | null): SubmissionCheck[] => {
      if (!needle) return [];
      const found = s.caption?.toLowerCase().includes(needle.toLowerCase());
      return [
        {
          key,
          label,
          result: s.caption === null ? 'look' : found ? 'ok' : 'missing',
          detail: needle,
        },
      ];
    };
    return [
      {
        key: 'account',
        label: `Posted from @${s.handle}`,
        result: s.urlHandle === s.handle ? 'ok' : 'look',
        detail: s.urlHandle ? null : 'The link doesn’t show whose post it is.',
      },
      ...wanted('caption', 'Caption text', b.caption),
      ...wanted('hashtag', 'Hashtag', b.hashtag),
      ...wanted('mention', 'Mention', b.mention),
      ...wanted('link', 'Campaign link', c.trackingUrl),
      {
        key: 'time',
        label: 'Posted during the campaign',
        result: 'look',
        detail: `They say ${when(s.postedAt)}`,
      },
    ];
  }

  private ownerPost(c: CampaignRecord, s: SubmissionRecord): OwnerSubmission {
    const pending = s.state === 'pending_owner';
    const reserve = RESERVING.includes(s.state) ? s.reservedKobo : this.reserveFor(c, s.userId);
    const short = pending && (reserve === 0 || reserve > this.remaining(c));
    return {
      id: s.id,
      campaignId: c.id,
      account: this.accountRef(s),
      url: s.url,
      caption: s.caption,
      state: s.state,
      stateLabel: pending ? 'Waiting for you' : SUBMISSION_STATE_LABEL[s.state],
      postedAt: iso(s.postedAt),
      submittedAt: iso(s.submittedAt),
      decideBy: pending ? iso(s.decideBy) : null,
      deadlineNear: pending && s.decideBy - this.now() <= 12 * HOUR,
      checks: this.checksOf(c, s),
      reserve: money(reserve),
      approveBlock: short
        ? block('BUDGET_EXHAUSTED', 'What’s left in the budget can’t cover this post.')
        : null,
      views: this.viewsOf(s),
      rejection: this.rejectionView(s),
      version: s.version,
      can: { approve: pending && !short, reject: pending, escalate: pending },
    };
  }

  async campaignPosts(
    authorization: string | undefined,
    id: string,
    group: string | null,
  ): Promise<MockResult<OwnerSubmission[]>> {
    const { c, error } = await this.mine(authorization, id);
    if (error) return error;
    const groups: Record<string, SubmissionState[]> = {
      waiting: ['pending_owner'],
      approved: [...RESERVING, 'paid', 'not_qualified'],
      rejected: ['rejected', 'voided'],
      with_nexa: ['escalated'],
    };
    const states = group ? (groups[group] ?? []) : Object.values(groups).flat();
    return ok(
      this.postsOf(c.id)
        .filter((s) => states.includes(s.state))
        .sort((a, b) =>
          group === 'waiting' ? a.decideBy - b.decideBy : b.submittedAt - a.submittedAt,
        )
        .map((s) => this.ownerPost(c, s)),
    );
  }

  private async post(
    authorization: string | undefined,
    id: string,
    postId: string,
    body: Record<string, unknown>,
  ) {
    const { c, error } = await this.mine(authorization, id);
    if (error) return { error };
    const s = this.db.submissions[postId];
    if (!s || s.campaignId !== c.id || s.state === 'withdrawn') return { error: noPost() };
    if (s.state !== 'pending_owner')
      return { error: invalid('There’s already a decision on this post.') };
    if (body.expectedVersion !== s.version) return { error: stale() };
    return { c, s };
  }

  /** Reserves the most the post can earn. Checks and writes without waiting in between. */
  private reserve(c: CampaignRecord, s: SubmissionRecord): MockResult<never> | null {
    const amount = this.reserveFor(c, s.userId);
    if (amount <= 0)
      return err(409, 'PER_CREATOR_CAP', 'This creator already reached the most they can earn.');
    if (amount > this.remaining(c))
      return err(409, 'BUDGET_EXHAUSTED', 'What’s left in the budget can’t cover this post.');
    const now = this.now();
    s.reservedKobo = amount;
    s.state = 'approved_tracking';
    s.version += 1;
    s.rejection = null;
    s.locksAt = Math.max(now, s.postedAt + RULES.viewWindowDays * DAY);
    s.events.push({ at: now, label: 'Approved', detail: `Views lock ${when(s.locksAt)}` });
    return null;
  }

  async approve(
    authorization: string | undefined,
    id: string,
    postId: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<OwnerSubmission>> {
    const { c, s, error } = await this.post(authorization, id, postId, body);
    if (error) return error;
    const no = this.reserve(c, s);
    if (no) return no;
    await this.settleBudget(c);
    await this.persist();
    await this.tellClipper(s, 'Your post was approved. Keep it up until views lock.');
    return ok(this.ownerPost(c, s));
  }

  async reject(
    authorization: string | undefined,
    id: string,
    postId: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<OwnerSubmission>> {
    const reason = body.reason as SubmissionRejectReason;
    const message = text(body.message, 300);
    const { c, s, error } = await this.post(authorization, id, postId, body);
    if (error) return error;
    if (!(reason in REJECT_REASONS)) return bad('Choose a reason. The clipper sees it.');
    if (reason === 'other' && (message?.length ?? 0) < 10)
      return bad('Write a few words so the clipper knows why (10 characters or more).');
    await this.turnDown(s, { reason, message, by: 'owner' });
    return ok(this.ownerPost(c, s));
  }

  private async turnDown(s: SubmissionRecord, rejection: SubmissionRecord['rejection']) {
    s.state = 'rejected';
    s.version += 1;
    s.rejection = rejection;
    const view = this.rejectionView(s)!;
    s.events.push({
      at: this.now(),
      label: rejection?.by === 'nexa' ? 'Rejected by Nexa' : 'Rejected by the owner',
      detail: view.message ?? view.label,
    });
    await this.persist();
    await this.tellClipper(s, 'Your post wasn’t approved. Tap to see why.');
  }

  async escalate(
    authorization: string | undefined,
    id: string,
    postId: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<OwnerSubmission>> {
    const { c, s, error } = await this.post(authorization, id, postId, body);
    if (error) return error;
    const message = text(body.message, 300);
    if ((message?.length ?? 0) < 10)
      return bad('Say why Nexa should decide (10 characters or more).');
    s.state = 'escalated';
    s.version += 1;
    s.events.push({
      at: this.now(),
      label: 'Sent to Nexa',
      detail: 'The owner asked Nexa to decide.',
    });
    await this.persist();
    return ok(this.ownerPost(c, s));
  }

  // ── Nexa's side: Dev settings now, the admin panel in Part B ──────────────

  async nexaOverview() {
    await this.tick();
    return {
      reviews: Object.values(this.db.campaigns)
        .filter((c) => c.state === 'in_review')
        .map((c) => ({ id: c.id, title: c.input.title })),
      running: Object.values(this.db.campaigns)
        .filter((c) => ['live', 'paused', 'budget_exhausted'].includes(c.state))
        .map((c) => ({ id: c.id, title: c.input.title, state: c.state, pausedBy: c.pausedBy })),
      accounts: Object.values(this.db.accounts)
        .filter((a) => a.status === 'checking')
        .map((a) => ({
          id: a.id,
          label: `@${a.handle} · ${PLATFORMS[a.platform].label} · ${a.code}`,
        })),
      posts: Object.values(this.db.submissions)
        .filter((s) => s.state === 'escalated')
        .map((s) => ({
          id: s.id,
          label: `@${s.handle} · ${this.db.campaigns[s.campaignId]!.input.title}`,
        })),
    };
  }

  async nexaReview(id: string, outcome: 'approve' | 'changes' | 'reject', note: string | null) {
    await this.tick();
    const c = this.db.campaigns[id];
    if (!c || c.state !== 'in_review') return false;
    c.version += 1;
    c.reviewNote = outcome === 'approve' ? null : (note ?? 'Please make the brief clearer.');
    if (outcome === 'approve') {
      c.state = 'awaiting_funding';
      c.fundBy = this.now() + RULES.fundWithinDays * DAY;
      c.fundRound += 1;
      c.orderId = null;
    } else {
      c.state = outcome === 'changes' ? 'draft' : 'rejected';
    }
    await this.persist();
    await this.tellOwner(c, {
      event: 'campaign_reviewed',
      target: { type: 'my_campaign', id: c.id },
      detail:
        outcome === 'approve'
          ? 'Approved. Pay the budget to go live.'
          : outcome === 'changes'
            ? 'Nexa asked for changes. Tap to see them.'
            : 'It can’t run on Nexa. Tap to see why.',
    });
    return true;
  }

  async nexaCheckAccount(id: string, found: boolean, followers: number | null = null) {
    await this.tick();
    const a = this.db.accounts[id];
    if (!a || a.status !== 'checking') return false;
    const taken = Object.values(this.db.accounts).some(
      (x) =>
        x.id !== a.id &&
        x.platform === a.platform &&
        x.handle === a.handle &&
        x.status === 'verified',
    );
    const good = found && !taken;
    a.status = good ? 'verified' : 'failed';
    a.code = null;
    a.codeExpiresAt = null;
    a.followers = good ? followers : null;
    a.verifiedAt = good ? this.now() : null;
    a.note = good ? null : 'We couldn’t find the code in your bio. Get a new one and try again.';
    await this.persist();
    await this.notify({
      event: 'social_account_checked',
      userId: a.userId,
      target: { type: 'social_accounts', id: null },
      detail: good
        ? `@${a.handle} is verified. You can submit posts from it.`
        : `We couldn’t verify @${a.handle}. Tap to try again.`,
    });
    return true;
  }

  async nexaDecide(id: string, approve: boolean, message: string | null = null) {
    await this.tick();
    const s = this.db.submissions[id];
    if (!s || s.state !== 'escalated') return false;
    const c = this.db.campaigns[s.campaignId]!;
    if (!approve) {
      await this.turnDown(s, { reason: null, message, by: 'nexa' });
      return true;
    }
    if (this.reserve(c, s)) return false;
    await this.settleBudget(c);
    await this.persist();
    await this.tellClipper(s, 'Nexa approved your post. Keep it up until views lock.');
    return true;
  }

  async nexaPause(id: string, pause: boolean) {
    await this.tick();
    const c = this.db.campaigns[id];
    if (!c) return false;
    if (pause ? !['live', 'budget_exhausted'].includes(c.state) : c.state !== 'paused')
      return false;
    c.state = pause ? 'paused' : 'live';
    c.pausedBy = pause ? 'nexa' : null;
    c.version += 1;
    if (!pause) await this.settleBudget(c);
    await this.persist();
    return true;
  }

  // ── Fixtures ──────────────────────────────────────────────────────────────

  /** Once, the first time the flag is on, so the flag off leaves no trace (ledger included). */
  private async seed() {
    this.db.seeded = true;
    const seed = campaignFixtures(this.now(), (id, ownerId, input) =>
      this.newRecord(id, ownerId, input),
    );
    Object.assign(this.db.campaigns, seed.campaigns);
    Object.assign(this.db.accounts, seed.accounts);
    Object.assign(this.db.submissions, seed.submissions);
    Object.assign(this.db.joined, seed.joined);
    for (const c of Object.values(seed.campaigns)) {
      if (c.fundedAt === null) continue;
      await this.options.earnings.recordCampaignFunding({
        campaignId: c.id,
        ownerId: c.ownerId,
        orderId: null,
        title: c.input.title,
        budgetKobo: c.budgetKobo,
        feeKobo: c.feeKobo,
        at: c.fundedAt,
        fromMarketing: c.ownerKind === 'nexa',
      });
    }
    await this.persist();
  }
}
