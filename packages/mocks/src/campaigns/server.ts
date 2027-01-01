import {
  EARNER_LEVELS,
  type AdminActor,
  type BrandAccount,
  type BrandState,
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
  type CampaignRefund,
  type CampaignState,
  type CampaignStatement,
  type CampaignSubmission,
  type CampaignSummary,
  type CampaignTracking,
  type CampaignType,
  type ClipperBoard,
  type ClipperEntry,
  type ClipperRank,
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
  type SubmissionInsightsCreated,
  type SubmissionRejectReason,
  type SubmissionState,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockCampusServer } from '../campus/server';
import type { MockComplianceServer } from '../compliance/server';
import { CAMPAIGN_DOCUMENTS } from '../compliance/legal-documents';
import { err, iso, money, naira, ok } from '../earner/shared';
import type { MockEarnerServer } from '../earner/server';
import { CAMPAIGN_UNDER_18_NOTE, type MockEarningsServer } from '../earnings/server';
import { categories } from '../fixtures';
import type { PublishedEvent } from '../notifications/server';
import type { MockOrderServer } from '../orders/server';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import { MOCK_UPLOAD_ORIGIN, type MockStoreServer } from '../stores/server';
import { monthKey, monthView, recentMonths } from '../earner/months';
import { campaignFixtures } from './fixtures';
import {
  blockedTopicIn,
  BLOCKED_TOPICS,
  CAMPAIGN_RULES as RULES,
  CAMPAIGN_STATE_LABEL,
  cleanHandle,
  DAY,
  estimateInput,
  feeShareKobo,
  HOUR,
  IMPERSONATION_TOPIC,
  moneyProblems,
  newCode,
  payForViews,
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
import { featureOff } from '../feature-off';

/**
 * R14 (all PROPOSED): campaigns from draft to settled, social accounts, posts, the owner's
 * decisions, checked views, pay, disputes, refunds and brand accounts. State diagrams, timers and rules: docs/r14-spec.md.
 *
 * Money rules kept here and nowhere else:
 * - a campaign goes live only from a payment the orders mock VERIFIED (never the redirect);
 * - the budget goes to the campaign escrow, the fee (on top) to Nexa;
 * - approving a post reserves the most it can earn, and never more than is left, so a campaign
 *   can't promise more than it holds; a post is only taken while there is room for it.
 * - a post is paid once, for the views a person at Nexa checked, never above its reservation;
 * - a campaign settles once, when no post can change any more: what is left goes back.
 * Nexa's side (`nexa*` methods) is called by the admin panel (`admin/campaigns.ts`, which checks
 * the role and audits) and by Dev settings. The server reads links' shape only: it never opens or scrapes a platform.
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
  // Part B (optional: records saved before it).
  endedBy?: 'owner' | 'nexa' | null;
  settledAt?: number | null;
  /** What went back when it settled. */
  refundBudgetKobo?: number;
  refundFeeKobo?: number;
  /** Nexa's own campaigns: who proposed it (someone else approves), and the request's key. */
  proposedBy?: AdminActor | null;
  proposalKey?: string | null;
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
  // Part B (optional: records saved before it).
  /** The count a person at Nexa checked. */
  finalViews?: number | null;
  payKobo?: number;
  checkedAt?: number | null;
  heldUntil?: number | null;
  entryId?: string | null;
  payNote?: string | null;
  insights?: { id: string; url: string | null; at: number | null } | null;
  /** The owner's rejection can be disputed until then. */
  disputeBy?: number | null;
  disputeMessage?: string | null;
};

export type BrandRecord = {
  userId: string;
  state: Exclude<BrandState, 'none'>;
  name: string;
  website: string | null;
  about: string;
  contactName: string;
  contactRole: string;
  cacNumber: string | null;
  note: string | null;
  appliedAt: number;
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
  version?: number;
};

export type CampaignDb = {
  campaigns: Record<string, CampaignRecord>;
  submissions: Record<string, SubmissionRecord>;
  accounts: Record<string, SocialRecord>;
  /** campaignId → userId → joined at. */
  joined: Record<string, Record<string, number>>;
  /** By user id. */
  brands: Record<string, BrandRecord>;
  /** Clippers Nexa stopped from joining. */
  blocked: Record<string, { at: number }>;
  /** Clippers who left the Top clippers board. */
  hidden: string[];
  /** The monthly limit for Nexa's own campaigns. */
  nexaLimit: { kobo: number; version: number };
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
  /** R6: visits, orders and sales of that link (D17: the campaign's total only). */
  trackingResults: (
    storeSlug: string,
    url: string,
  ) => Promise<{ visits: number; orders: number; salesKobo: number } | null>;
  /** R7: campuses and verified students (campus eligibility, D14). */
  campus: MockCampusServer;
  verifier?: ViewVerifier;
};

const off = () => featureOff('Campaigns aren’t available yet.');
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
  eligibility: { minimumLevel: null, minimumFollowers: null, campuses: [] },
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
    options.compliance.setBrandContactLookup((userId) => this.hasBrand(userId));
    options.earnings.setCampaignPayeeLookup(async (userId) => {
      if (!this.on()) return false;
      await this.tick();
      return Object.values(this.db.submissions).some(
        (s) => s.userId === userId && RESERVING.includes(s.state),
      );
    });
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
    return {
      campaigns: {},
      submissions: {},
      accounts: {},
      joined: {},
      brands: {},
      blocked: {},
      hidden: [],
      nexaLimit: { kobo: RULES.nexaMonthlyKobo, version: 1 },
      seeded: false,
      seq: 1,
    };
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

  /** R15: an approved brand can organise events. */
  async brandRecord(userId: string) {
    await this.ensureLoaded();
    return this.db.brands[userId] ?? null;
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
    return c.budgetKobo - c.spentKobo - this.committed(c) - (c.refundBudgetKobo ?? 0);
  }
  /** What this creator has reserved or earned here, and what their waiting posts could add. */
  private creatorTotals(c: CampaignRecord, userId: string) {
    const mine = this.postsOf(c.id).filter((s) => s.userId === userId);
    const reserved = mine
      .filter((s) => RESERVING.includes(s.state) || s.state === 'paid')
      .reduce((t, s) => t + s.reservedKobo + (s.payKobo ?? 0), 0);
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
    // A rejection Nexa could still overturn keeps its place too.
    const waiting = this.postsOf(c.id).filter(
      (s) => WAITING.includes(s.state) || this.canDispute(s),
    ).length;
    return this.remaining(c) - waiting * perPost >= perPost;
  }
  private canDispute(s: SubmissionRecord) {
    return (
      s.state === 'rejected' &&
      s.rejection?.by === 'owner' &&
      !s.disputeMessage &&
      (s.disputeBy ?? 0) > this.now()
    );
  }
  /** Nothing about this post's money can change any more. */
  private isFinal(s: SubmissionRecord) {
    if (s.state === 'earnings_pending') return (s.heldUntil ?? 0) <= this.now();
    return !WAITING.includes(s.state) && !RESERVING.includes(s.state) && !this.canDispute(s);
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
    if (c.ownerKind === 'nexa') return;
    await this.notify({ productTitle: c.input.title, ...e, userId: c.ownerId });
  }
  private async tellClipper(
    s: SubmissionRecord,
    detail: string,
    event: 'submission_decided' | 'submission_update' = 'submission_decided',
  ) {
    await this.notify({
      event,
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
      const c = this.db.campaigns[s.campaignId]!;
      if (s.state === 'approved_tracking' && s.locksAt !== null && now >= s.locksAt) {
        s.state = 'views_locked';
        s.version += 1;
        s.events.push({ at: s.locksAt, label: 'Views locked', detail: 'Nexa checks them next' });
        changed = true;
        await this.tellClipper(
          s,
          this.insightsBy(s)
            ? 'Views are locked. Add your insights screenshot to help Nexa check them.'
            : 'The counting time is over. Nexa checks your post next.',
          'submission_update',
        );
      }
      if (s.state === 'earnings_pending' && (s.heldUntil ?? 0) <= now) {
        const paidAt = (await this.options.earnings.campaignPayState(s.id))?.paidAt;
        if (paidAt) {
          s.state = 'paid';
          s.version += 1;
          s.events.push({ at: paidAt, label: 'Paid', detail: 'With your weekly payout' });
          changed = true;
        }
      }
      // Nexa's own posts wait for Nexa: there is nobody to pass them on to.
      if (s.state !== 'pending_owner' || c.ownerKind === 'nexa') continue;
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
    for (const c of Object.values(this.db.campaigns)) changed = (await this.settle(c)) || changed;
    if (changed) await this.persist();
  }

  /**
   * ended → settled, once, when every post is final. The unused budget goes back with the same
   * share of the fee, rounded down (D3), to where the money came from.
   */
  private async settle(c: CampaignRecord) {
    if (c.state !== 'ended' || !this.postsOf(c.id).every((s) => this.isFinal(s))) return false;
    const budget = this.remaining(c);
    const fee = feeShareKobo(c.feeKobo, budget, c.budgetKobo);
    // Written before any wait, so it can't run twice.
    c.state = 'settled';
    c.settledAt = this.now();
    c.refundBudgetKobo = budget;
    c.refundFeeKobo = fee;
    c.version += 1;
    if (budget + fee > 0)
      await this.options.earnings.recordCampaignRefund({
        campaignId: c.id,
        budgetKobo: budget,
        feeKobo: fee,
      });
    await this.tellOwner(c, {
      event: 'campaign_settled',
      target: { type: 'my_campaign', id: c.id },
      detail:
        budget + fee > 0
          ? 'Every post is finished. What was left is on its way back to you.'
          : 'Every post is finished and the whole budget was used.',
    });
    return true;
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
      name: store?.name ?? this.brandOf(c)?.name ?? c.ownerName ?? 'Nexa Hub',
      avatarUrl: store?.avatarUrl ?? null,
      storeSlug: store?.slug ?? null,
    };
  }
  private brandOf(c: CampaignRecord) {
    return c.ownerKind === 'brand' ? this.db.brands[c.ownerId] : undefined;
  }
  private async coverOf(c: CampaignRecord) {
    if (c.ownerKind !== 'seller') return null;
    return (await this.options.stores.findStoreRecordByOwner(c.ownerId))?.banner?.medium ?? null;
  }

  /** The owner's own accounts can't earn here. The answer never says what matched. */
  private async isOwnSide(c: CampaignRecord, userId: string) {
    if (c.ownerId === userId) return true;
    if (c.ownerKind === 'nexa') return false;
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
    a.version = (a.version ?? 1) + 1;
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
    a.version = (a.version ?? 1) + 1;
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
    const canCreate = !!user && (await this.canOwn(user.id));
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
      createBlock: canCreate
        ? null
        : block(
            'NOT_ALLOWED',
            this.brandsOn()
              ? 'Create a store, or set up a brand, to run a campaign.'
              : 'Create a store to run a campaign.',
          ),
      canApplyAsBrand: this.brandsOn() && !!user && !(await this.hasStore(user.id)),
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

  /** Campuses an owner chose, by id; the names are ours. Undefined while R7 is off or not sent. */
  private campusesOf(value: unknown) {
    if (!Array.isArray(value) || !this.options.flagOn('studentMarketplace')) return undefined;
    const ids = new Set(
      value.map((x) => (x as { id?: unknown })?.id).filter((x) => typeof x === 'string'),
    );
    return [...ids]
      .map((id) => this.options.campus.campus(id as string))
      .filter((x) => !!x)
      .slice(0, 5)
      .map((x) => ({ id: x.id, shortName: x.shortName }));
  }

  /** What a creator needs, in words (the admin's review). */
  whoCanJoin(c: CampaignRecord) {
    return this.eligibility(c, null).map((r) => r.label);
  }

  /** The eligibility rows for this person. `met` null = signed out, or checked later. */
  private eligibility(c: CampaignRecord, userId: string | null) {
    const rows: Campaign['eligibility'] = [];
    const { minimumLevel, minimumFollowers, campuses } = c.input.eligibility;
    if (campuses?.length) {
      const { campus } = this.options;
      const mine = userId && campus.isVerified(userId) ? campus.campusOfUser(userId) : null;
      rows.push({
        key: 'campus',
        label: `Verified student at ${campuses.map((x) => x.shortName).join(' or ')}`,
        met: userId ? campuses.some((x) => x.id === mine) : null,
      });
    }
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
            (!query.get('campus') ||
              !!this.db.campaigns[c.id]!.input.eligibility.campuses?.some(
                (x) => x.id === query.get('campus'),
              )) &&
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
    // Neutral words: never why.
    if (this.db.blocked[userId])
      return block(
        'NOT_ALLOWED',
        'You can’t join campaigns right now. Contact us to talk about it.',
      );
    const unmet = this.eligibility(c, userId).find((r) => r.met === false);
    return unmet ? block('NOT_ELIGIBLE', `This campaign needs: ${unmet.label}.`) : null;
  }

  /** Before choosing an account or a link: could this person submit anything now? */
  private async submitBlock(c: CampaignRecord, userId: string | null, docs: number) {
    const first = await this.joinBlock(c, userId);
    if (first) return first;
    if (!userId || !this.db.joined[c.id]?.[userId])
      return block('NOT_JOINED', 'Join the campaign first.');
    if (docs > 0) return block('TERMS_REQUIRED', 'Read and accept the campaign documents first.');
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
      // R7: an under-18 can join and earn; the pay waits (owner's brief: "payouts follow R7").
      payNote:
        userId && (await this.options.earnings.isMinor(userId)) ? CAMPAIGN_UNDER_18_NOTE : null,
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
    const hoursAgo = count(body.postedHoursAgo);
    if (hoursAgo === null) return bad('Say when you posted it.');
    const postedAt = now - hoursAgo * HOUR;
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
    if (!RESERVING.includes(s.state) && typeof s.finalViews !== 'number') return null;
    const until = Math.min(this.now(), s.locksAt ?? Number.POSITIVE_INFINITY);
    if (typeof s.finalViews === 'number') return this.checkedViews(s.finalViews, s.checkedAt!);
    const n = pretendViews(s.id, s.postedAt, until);
    return {
      count: n,
      label: `${n.toLocaleString('en-NG')} view${n === 1 ? '' : 's'}`,
      estimated: true,
      updatedAt: iso(until),
    };
  }
  private checkedViews(n: number, at: number) {
    return {
      count: n,
      label: `${n.toLocaleString('en-NG')} checked view${n === 1 ? '' : 's'}`,
      estimated: false,
      updatedAt: iso(at),
    };
  }
  /** Until when a per-view post can get an insights screenshot; null when it needs none. */
  private insightsBy(s: SubmissionRecord) {
    if (s.locksAt === null || payOf(this.db.campaigns[s.campaignId]!.input).fixed) return null;
    return s.locksAt + RULES.insightsHours * HOUR;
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
    const nexaOwned = this.db.campaigns[s.campaignId]!.ownerKind === 'nexa';
    const by = this.insightsBy(s);
    switch (s.state) {
      case 'pending_owner':
        return nexaOwned
          ? `Nexa decides by ${when(s.decideBy)}.`
          : `The owner decides by ${when(s.decideBy)}. If they don’t, Nexa will.`;
      case 'approved_tracking':
        return `Views lock ${when(s.locksAt!)}. The count is an estimate until then.`;
      case 'views_locked':
        if (by === null) return 'Someone at Nexa is checking that the post is still up.';
        if (s.insights?.at) return 'Someone at Nexa is checking your views and your screenshot.';
        return this.now() < by
          ? `Add a screenshot of the post’s insights by ${when(by)}. It helps Nexa check your views.`
          : 'Someone at Nexa is checking your views.';
      case 'earnings_pending':
        return (s.heldUntil ?? 0) > this.now()
          ? `Checked. On hold until ${when(s.heldUntil!)}, then it’s ready for your next payout.`
          : 'Ready. It goes out with your next weekly payout.';
      case 'paid':
        return 'Paid to your bank account.';
      case 'not_qualified':
        return s.payNote ?? 'This post didn’t reach the minimum, so it earns nothing.';
      case 'voided':
        return 'Nexa cancelled this post, so it earns nothing.';
      case 'rejected':
        if (s.rejection?.by === 'nexa')
          return nexaOwned
            ? 'Nexa didn’t approve this post.'
            : 'Nexa looked at it and didn’t approve it. That’s final.';
        if (this.canDispute(s))
          return `The owner didn’t approve this post. You can ask Nexa to look by ${when(s.disputeBy!)}.`;
        return 'The owner didn’t approve this post.';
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
    const counting = s.state === 'approved_tracking' || s.state === 'views_locked';
    const checked = typeof s.payKobo === 'number' && s.state !== 'voided';
    const by = this.insightsBy(s);
    const canAdd = s.state === 'views_locked' && by !== null && this.now() < by && !s.insights?.at;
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
      stateLabel:
        s.state === 'earnings_pending' && (s.heldUntil ?? 0) <= this.now()
          ? 'Ready for payout'
          : SUBMISSION_STATE_LABEL[s.state],
      stateLine: this.stateLineOf(s),
      postedAt: iso(s.postedAt),
      submittedAt: iso(s.submittedAt),
      decideBy: s.state === 'pending_owner' ? iso(s.decideBy) : null,
      locksAt: s.locksAt === null ? null : iso(s.locksAt),
      views: this.viewsOf(s),
      earnings: checked ? money(s.payKobo!) : null,
      maxEarnings: money(
        counting ? s.reservedKobo : checked ? s.payKobo! : this.reserveFor(c, s.userId),
      ),
      rejection: this.rejectionView(s),
      disputeBy: this.canDispute(s) ? iso(s.disputeBy!) : null,
      insightsBy: canAdd ? iso(by) : null,
      insightsSentAt: s.insights?.at ? iso(s.insights.at) : null,
      heldUntil:
        s.state === 'earnings_pending' && (s.heldUntil ?? 0) > this.now()
          ? iso(s.heldUntil!)
          : null,
      transactionId: s.entryId ?? null,
      payNote: s.payNote ?? null,
      keepUpNote:
        counting || WAITING.includes(s.state)
          ? 'Keep the post up until Nexa has checked it. A deleted post earns nothing.'
          : null,
      events: s.events.map((e) => ({ at: iso(e.at), label: e.label, detail: e.detail })),
      can: {
        withdraw: s.state === 'pending_owner',
        dispute: this.canDispute(s),
        addInsights: canAdd,
      },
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

  /** The insights screenshot: a signed upload, once, while the 72 hours run. */
  async addInsights(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<SubmissionInsightsCreated>> {
    const { s, error } = await this.mySubmission(authorization, id);
    if (error) return error;
    const by = this.insightsBy(s);
    if (s.state !== 'views_locked' || by === null || this.now() >= by || s.insights?.at)
      return invalid('A screenshot can’t be added to this post now.');
    const contentType = String(body.contentType ?? '');
    const sizeBytes = count(body.sizeBytes);
    if (!['image/jpeg', 'image/png'].includes(contentType)) return bad('Add a JPG or PNG picture.');
    if (!sizeBytes || sizeBytes > RULES.maximumImageBytes)
      return bad('The picture can be up to 10 MB.');
    s.insights = { id: this.id('ins'), url: null, at: null };
    await this.persist();
    return ok(
      {
        submission: await this.submissionView(s),
        upload: {
          uploadId: s.insights.id,
          uploadUrl: `${MOCK_UPLOAD_ORIGIN}/campaigns/${s.insights.id}?signature=mock`,
          method: 'PUT' as const,
          headers: { 'Content-Type': contentType },
          expiresAt: iso(this.now() + 15 * 60_000),
          maxBytes: RULES.maximumImageBytes,
        },
      },
      201,
    );
  }

  /** One look by Nexa at the owner's rejection. What Nexa decides is final. */
  async dispute(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ): Promise<MockResult<CampaignSubmission>> {
    const { s, error } = await this.mySubmission(authorization, id);
    if (error) return error;
    if (!this.canDispute(s)) return invalid('This decision can’t be looked at again.');
    const message = text(body.message, 500);
    if ((message?.length ?? 0) < 10)
      return bad('Say why it meets the brief (10 characters or more).');
    s.disputeMessage = message;
    s.state = 'escalated';
    s.version += 1;
    s.events.push({
      at: this.now(),
      label: 'Sent to Nexa',
      detail: 'You asked Nexa to look at the owner’s decision.',
    });
    await this.persist();
    return ok(await this.submissionView(s));
  }

  // ── Brand accounts (D15) ──────────────────────────────────────────────────

  private brandsOn() {
    return this.on() && this.options.flagOn('brandAccounts');
  }
  /** One rule everywhere: a seller with a store runs campaigns as that store. */
  private async hasStore(userId: string) {
    const roles = (await this.options.auth.findUserById(userId))?.roles;
    return (
      !!roles?.includes('seller') && !!(await this.options.stores.findStoreRecordByOwner(userId))
    );
  }

  private async brandView(userId: string): Promise<BrandAccount> {
    const b = this.db.brands[userId];
    const store = await this.hasStore(userId);
    const state = b?.state ?? 'none';
    const identityVerified = (await this.options.compliance.tierOf(userId)) >= 1;
    const needsIdentity = state === 'pending' && !b?.cacNumber && !identityVerified;
    const label = {
      none: 'Not set up',
      pending: 'Checking',
      approved: 'Approved',
      rejected: 'Not approved',
    }[state];
    const line = {
      none: store
        ? 'Your store can already run campaigns.'
        : 'For companies that want clips and videos but don’t sell on Nexa.',
      pending: needsIdentity
        ? 'Verify your identity so Nexa can check your brand. You can write a campaign meanwhile.'
        : 'Someone at Nexa is checking your details. You can write a campaign meanwhile.',
      approved: 'You can run campaigns.',
      rejected: 'Change your details and send them again.',
    }[state];
    return {
      state,
      stateLabel: label,
      stateLine: line,
      name: b?.name ?? '',
      website: b?.website ?? null,
      about: b?.about ?? '',
      contactName: b?.contactName ?? '',
      contactRole: b?.contactRole ?? '',
      cacNumber: b?.cacNumber ?? null,
      identityVerified,
      note: b?.note ?? null,
      can: {
        apply: !store && (state === 'none' || state === 'rejected'),
        verifyIdentity: needsIdentity,
        createCampaigns: !store && (state === 'pending' || state === 'approved'),
      },
    };
  }

  async getBrand(authorization: string | undefined): Promise<MockResult<BrandAccount>> {
    if (!this.brandsOn()) return off();
    const { user, error } = await this.user(authorization);
    if (error) return error;
    return ok(await this.brandView(user.id));
  }

  async applyBrand(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<BrandAccount>> {
    if (!this.brandsOn()) return off();
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (!(await this.brandView(user.id)).can.apply)
      return invalid('Your details can’t be changed now. Contact us if something is wrong.');
    const name = text(body.name, 80);
    const about = text(body.about, 300);
    const contactName = text(body.contactName, 80);
    const contactRole = text(body.contactRole, 60);
    const cac = text(body.cacNumber, 20)?.toUpperCase().replace(/[\s-]/g, '') ?? null;
    if (!name || name.length < 2) return bad('Type your brand’s name.');
    if (!about || about.length < 20) return bad('Say what the brand does (20 characters or more).');
    if (!contactName || contactName.length < 3) return bad('Type the contact’s full name.');
    if (!contactRole || contactRole.length < 2) return bad('Say what the contact does there.');
    if (body.website && !httpsUrl(body.website))
      return bad('Paste the full website address, starting with https://');
    if (cac && !/^(RC|BN|IT)?\d{5,8}$/.test(cac))
      return bad('A CAC number looks like RC1234567 or BN1234567.');
    this.db.brands[user.id] = {
      userId: user.id,
      state: 'pending',
      name,
      website: httpsUrl(body.website),
      about,
      contactName,
      contactRole,
      cacNumber: cac,
      note: null,
      appliedAt: this.now(),
      version: (this.db.brands[user.id]?.version ?? 0) + 1,
    };
    await this.persist();
    return ok(await this.brandView(user.id));
  }

  // ── Top clippers (D18) ────────────────────────────────────────────────────

  private clipperBoardOn() {
    return this.on() && this.options.flagOn('earnerLeaderboards');
  }

  private async clipperRows(month: string) {
    const totals = new Map<string, number>();
    for (const s of Object.values(this.db.submissions)) {
      if (!s.finalViews || !s.checkedAt || monthKey(s.checkedAt) !== month) continue;
      if (s.state !== 'earnings_pending' && s.state !== 'paid') continue;
      if (this.db.blocked[s.userId]) continue;
      totals.set(s.userId, (totals.get(s.userId) ?? 0) + s.finalViews);
    }
    return [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  /** Ranked by checked views. No amount is sent, and a hidden person leaves no gap. */
  async topClippers(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<
    MockResult<{ head: Omit<ClipperBoard, 'data' | 'nextCursor'>; entries: ClipperEntry[] }>
  > {
    if (!this.clipperBoardOn()) return off();
    const { user, error } = await this.viewer(authorization);
    if (error) return error;
    const now = this.now();
    const month = query.get('month') ?? monthKey(now);
    if (!recentMonths(now, 4).includes(month)) return bad('Choose a month from the list.');
    const rows = await this.clipperRows(month);
    const entries: ClipperEntry[] = [];
    for (const [userId, views] of rows) {
      if (this.db.hidden.includes(userId)) continue;
      const who = await this.options.auth.publicPerson(userId);
      if (!who) continue;
      entries.push({
        rank: entries.length + 1,
        ...who,
        viewsLabel: `${views.toLocaleString('en-NG')} views`,
        isMe: userId === user?.id,
      });
    }
    const view = monthView(month, now);
    return ok({
      head: {
        month: view,
        final: !view.current,
        note: 'Ranked by the views Nexa checked. Earnings are never shown.',
        me: user ? this.clipperRank(user.id, entries, rows) : null,
      },
      entries,
    });
  }

  private clipperRank(
    userId: string,
    entries: ClipperEntry[],
    rows: [string, number][],
  ): ClipperRank {
    const views = rows.find(([id]) => id === userId)?.[1];
    const viewsLabel = views ? `${views.toLocaleString('en-NG')} views` : null;
    if (this.db.hidden.includes(userId))
      return {
        state: 'hidden',
        rank: null,
        label: 'You’re hidden from Top clippers',
        viewsLabel,
        hidden: true,
      };
    const mine = entries.find((e) => e.isMe);
    return mine
      ? {
          state: 'ranked',
          rank: mine.rank,
          label: `You’re number ${mine.rank}`,
          viewsLabel,
          hidden: false,
        }
      : {
          state: 'unranked',
          rank: null,
          label: 'No checked views in this month yet',
          viewsLabel: null,
          hidden: false,
        };
  }

  async setClipperPrivacy(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<ClipperRank>> {
    if (!this.clipperBoardOn()) return off();
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (typeof body.hidden !== 'boolean') return bad('hidden must be on or off.');
    this.db.hidden = this.db.hidden.filter((id) => id !== user.id);
    if (body.hidden) this.db.hidden.push(user.id);
    await this.persist();
    const board = await this.topClippers(authorization, new Map());
    return ok((board.body as { head: { me: ClipperRank } }).head.me);
  }

  // ── Campaigns (the owner) ─────────────────────────────────────────────────

  private async canOwn(userId: string) {
    if (await this.hasStore(userId)) return true;
    return this.canOwnAsBrand(userId);
  }
  /** A brand may write a campaign while it is being checked; sending it needs the approval. */
  private canOwnAsBrand(userId: string) {
    const b = this.db.brands[userId];
    return this.brandsOn() && !!b && b.state !== 'rejected';
  }

  private async mine(authorization: string | undefined, id: string) {
    const { user, error } = await this.user(authorization);
    if (error) return { error };
    const c = this.db.campaigns[id];
    if (!c || c.ownerKind === 'nexa' || c.ownerId !== user.id) return { error: missing() };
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
        return 'No new posts. It closes when every post already sent is finished.';
      case 'settled':
        return (c.refundBudgetKobo ?? 0) > 0
          ? 'Every post is finished. What was left went back to you.'
          : 'Every post is finished and the whole budget was used.';
    }
  }

  /** What must be filled in or fixed before review, in the order of the form. */
  private missingOf(c: CampaignRecord): CampaignFieldProblem[] {
    const i = c.input;
    const now = this.now();
    const out: CampaignFieldProblem[] = [];
    const add = (field: string, message: string) => out.push({ field, message });
    if (c.ownerKind === 'brand' && this.db.brands[c.ownerId]?.state !== 'approved')
      add('brand', 'Nexa needs to approve your brand account first.');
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

  /** What went back, or what would go back as things stand. */
  private async refundOf(c: CampaignRecord): Promise<CampaignRefund | null> {
    if (c.fundedAt === null) return null;
    const settled = c.state === 'settled';
    const budget = settled ? (c.refundBudgetKobo ?? 0) : this.remaining(c);
    const fee = settled ? (c.refundFeeKobo ?? 0) : feeShareKobo(c.feeKobo, budget, c.budgetKobo);
    const methodLabel =
      (c.orderId ? await this.options.orders.paidMethodLabel(c.orderId) : null) ??
      'the way you paid';
    return {
      budget: money(budget),
      fee: money(fee),
      total: money(budget + fee),
      methodLabel,
      note: settled
        ? `Sent back to ${methodLabel}. Banks can take a few days.`
        : 'An estimate. Posts already sent can still use some of it.',
      sentAt: settled && c.settledAt ? iso(c.settledAt) : null,
    };
  }

  private async trackingOf(c: CampaignRecord): Promise<CampaignTracking | null> {
    const store = c.trackingUrl
      ? await this.options.stores.findStoreRecordByOwner(c.ownerId)
      : undefined;
    const r = store ? await this.options.trackingResults(store.slug, c.trackingUrl!) : null;
    return (
      r && {
        visits: r.visits,
        orders: r.orders,
        sales: money(r.salesKobo),
        note: 'From the campaign’s link, for every clipper together. Visits are an estimate.',
      }
    );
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
      tracking: await this.trackingOf(c),
      refund: await this.refundOf(c),
      nextDecisionBy: pending.length ? iso(Math.min(...pending.map((s) => s.decideBy))) : null,
      can: {
        edit: draft,
        submit: draft,
        fund: c.state === 'awaiting_funding',
        pause: c.state === 'live' || c.state === 'budget_exhausted',
        resume: c.state === 'paused' && c.pausedBy === 'owner',
        end: this.canEnd(c),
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
      .filter((c) => c.ownerKind !== 'nexa' && c.ownerId === user.id)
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
    if (!(await this.canOwn(user.id)))
      return err(403, 'NOT_ALLOWED', 'Create a store to run a campaign.');
    const type = body.type as CampaignType;
    if (!(type in TYPES)) return bad('Choose what kind of campaign it is.');
    const c = this.newRecord(this.id('cmp'), user.id, emptyInput(type));
    if (!(await this.hasStore(user.id))) {
      c.ownerKind = 'brand';
      c.ownerName = this.db.brands[user.id]!.name;
    }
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
            campuses: this.campusesOf(e.campuses) ?? old.eligibility.campuses ?? [],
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
    const s = Object.values(this.db.submissions).find((x) => x.insights?.id === assetId);
    if (s?.state === 'views_locked' && !s.insights!.at) {
      s.insights = { id: assetId, url: uri, at: this.now() };
      s.version += 1;
      s.events.push({ at: this.now(), label: 'Insights added', detail: null });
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

  private canEnd(c: CampaignRecord) {
    return ['scheduled', 'live', 'paused', 'budget_exhausted'].includes(c.state);
  }
  private async endNow(c: CampaignRecord, by: 'owner' | 'nexa') {
    c.state = 'ended';
    c.endedBy = by;
    c.pausedBy = null;
    c.version += 1;
    await this.settle(c);
    await this.persist();
  }

  /** The owner ends it early. It settles at once when no post is still open. */
  async end(authorization: string | undefined, id: string, body: Record<string, unknown>) {
    const { c, error } = await this.mine(authorization, id);
    if (error) return error;
    if (body.expectedVersion !== c.version) return stale();
    if (!this.canEnd(c)) return invalid();
    await this.endNow(c, 'owner');
    return ok(await this.view(c));
  }

  /** Every line from the earnings records (and so the ledger): money in, out, and still held. */
  async statement(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<CampaignStatement>> {
    const { c, error } = await this.mine(authorization, id);
    if (error) return error;
    const m = await this.options.earnings.campaignMoney(c.id);
    if (!m.funding) return err(404, 'NOT_FOUND', 'The statement starts when the campaign is paid.');
    const f = m.funding;
    const back = m.refund;
    const refunded = (back?.budgetKobo ?? 0) + (back?.feeKobo ?? 0);
    const lines: CampaignStatement['lines'] = [
      {
        id: 'funded',
        kind: 'funded',
        label: 'You paid',
        detail: null,
        amount: money(f.budgetKobo + f.feeKobo),
        direction: 'in',
        at: iso(f.at),
      },
      {
        id: 'fee',
        kind: 'fee',
        label: 'Nexa’s fee',
        detail: `${RULES.feePercent}% of the budget`,
        amount: money(f.feeKobo),
        direction: 'out',
        at: iso(f.at),
      },
      ...m.pay.map((p) => {
        const s = this.db.submissions[p.submissionId];
        const cancelled = p.amountKobo < 0;
        return {
          id: p.id,
          kind: 'post' as const,
          label: s ? `@${s.handle}` : 'A creator',
          detail: cancelled
            ? 'Post cancelled, money back in the budget'
            : typeof s?.finalViews === 'number'
              ? `${s.finalViews.toLocaleString('en-NG')} checked views`
              : 'Approved video',
          amount: money(Math.abs(p.amountKobo)),
          direction: cancelled ? ('in' as const) : ('out' as const),
          at: iso(p.at),
        };
      }),
    ];
    if (back?.feeKobo)
      lines.push({
        id: 'fee_refund',
        kind: 'fee_refund',
        label: 'Part of Nexa’s fee, returned',
        detail: 'The share for the budget you didn’t use',
        amount: money(back.feeKobo),
        direction: 'in',
        at: iso(back.at),
      });
    if (refunded)
      lines.push({
        id: 'refund',
        kind: 'refund',
        label: 'Sent back to you',
        detail: null,
        amount: money(refunded),
        direction: 'out',
        at: iso(back!.at),
      });
    const settled = c.state === 'settled';
    return ok({
      campaignId: c.id,
      title: c.input.title,
      stateLabel: CAMPAIGN_STATE_LABEL[c.state],
      final: settled,
      note: settled
        ? 'Final. Every post is finished.'
        : 'So far. It’s final when every post is finished.',
      paidIn: money(f.budgetKobo + f.feeKobo),
      paidToCreators: money(m.paidKobo),
      nexaFee: money(f.feeKobo - (back?.feeKobo ?? 0)),
      refunded: money(refunded),
      held: money(f.budgetKobo - m.paidKobo - (back?.budgetKobo ?? 0)),
      lines,
    });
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
    const reserve =
      typeof s.payKobo === 'number'
        ? s.payKobo
        : RESERVING.includes(s.state)
          ? s.reservedKobo
          : this.reserveFor(c, s.userId);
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
    // Two decisions at the same moment: only the first one counts.
    if (!WAITING.includes(s.state)) return invalid('There’s already a decision on this post.');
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
    if (s.state !== 'pending_owner') return invalid('There’s already a decision on this post.');
    await this.turnDown(s, { reason, message, by: 'owner' });
    return ok(this.ownerPost(c, s));
  }

  private async turnDown(s: SubmissionRecord, rejection: SubmissionRecord['rejection']) {
    s.state = 'rejected';
    s.version += 1;
    s.rejection = rejection;
    s.disputeBy = rejection?.by === 'owner' ? this.now() + RULES.disputeDays * DAY : null;
    const view = this.rejectionView(s)!;
    s.events.push({
      at: this.now(),
      label: rejection?.by === 'nexa' ? 'Rejected by Nexa' : 'Rejected by the owner',
      detail: view.message ?? view.label,
    });
    await this.persist();
    await this.tellClipper(
      s,
      rejection?.by === 'owner'
        ? 'Your post wasn’t approved. Tap to see why, or ask Nexa to look at it.'
        : 'Nexa didn’t approve your post. Tap to see why.',
    );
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
    if (s.state !== 'pending_owner') return invalid('There’s already a decision on this post.');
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

  // ── Nexa's side: the admin panel (role, reason, audit there) and Dev settings ──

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
      checks: Object.values(this.db.submissions)
        .filter((s) => s.state === 'views_locked')
        .map((s) => ({
          id: s.id,
          label: `@${s.handle} · ${this.db.campaigns[s.campaignId]!.input.title}`,
        })),
      brands: Object.values(this.db.brands)
        .filter((b) => b.state === 'pending')
        .map((b) => ({ id: b.userId, label: b.name })),
    };
  }

  /** Campaign ids, records and people as they are (server side only). */
  async nexaData() {
    await this.tick();
    return this.db;
  }

  async nexaReview(id: string, outcome: 'approve' | 'changes' | 'reject', note: string | null) {
    await this.tick();
    const c = this.db.campaigns[id];
    if (!c || c.state !== 'in_review') return false;
    if (c.ownerKind === 'nexa') return this.reviewNexaCampaign(c, outcome, note);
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
    a.version = (a.version ?? 1) + 1;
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

  /** Nexa's own campaign, approved by a second admin: paid from the marketing budget, no fee. */
  private async reviewNexaCampaign(
    c: CampaignRecord,
    outcome: 'approve' | 'changes' | 'reject',
    note: string | null,
  ) {
    if (outcome === 'changes') return false;
    if (outcome === 'reject') {
      c.state = 'rejected';
      c.reviewNote = note;
      c.version += 1;
      await this.persist();
      return true;
    }
    const budget = payOf(c.input).budget;
    if (budget > this.marketingLeft()) return false;
    const now = this.now();
    c.budgetKobo = budget;
    c.feeKobo = 0;
    c.fundedAt = now;
    c.liveAt = now;
    c.state = 'live';
    c.version += 1;
    await this.options.earnings.recordCampaignFunding({
      campaignId: c.id,
      ownerId: c.ownerId,
      orderId: null,
      title: c.input.title,
      budgetKobo: budget,
      feeKobo: 0,
      fromMarketing: true,
    });
    await this.persist();
    return true;
  }

  /** What Nexa's own campaigns may still use this month. */
  marketingLeft() {
    const month = monthKey(this.now());
    const used = Object.values(this.db.campaigns)
      .filter(
        (c) => c.ownerKind === 'nexa' && c.fundedAt !== null && monthKey(c.fundedAt) === month,
      )
      .reduce((t, c) => t + c.budgetKobo - (c.refundBudgetKobo ?? 0), 0);
    return Math.max(0, this.db.nexaLimit.kobo - used);
  }

  /** Applies from now: campaigns already funded keep their money. */
  async setNexaLimit(kobo: number) {
    this.db.nexaLimit = { kobo, version: this.db.nexaLimit.version + 1 };
    await this.persist();
  }

  /** One admin writes it; another approves it (`nexaReview`). Same key = same proposal. */
  async nexaPropose(
    body: Record<string, unknown>,
    by: AdminActor,
  ): Promise<{ error: MockResult<never> } | { campaign: CampaignRecord }> {
    await this.tick();
    const key = text(body.idempotencyKey, 100);
    if (!key) return { error: bad('Send an idempotencyKey.') };
    const before = Object.values(this.db.campaigns).find((c) => c.proposalKey === key);
    if (before) return { campaign: before };
    const type = body.type as CampaignType;
    if (!(type in TYPES)) return { error: bad('Choose what kind of campaign it is.') };
    const amount = (v: unknown) => (typeof v === 'number' ? { amountKobo: v } : null);
    const days = count(body.days);
    if (!days || days > RULES.maximumDays)
      return { error: bad(`It can run for 1 to ${RULES.maximumDays} days.`) };
    const fixed = TYPES[type].pay === 'fixed';
    const input = this.merge(emptyInput(type), {
      title: body.title,
      description: body.description,
      categorySlug: body.categorySlug,
      brief: { dos: body.dos, hashtag: body.hashtag },
      platforms: body.platforms,
      budget: amount(body.budgetKobo),
      ...(fixed
        ? { fixedFee: amount(body.rateKobo) }
        : {
            ratePerThousand: amount(body.rateKobo),
            maxPerSubmission: amount(body.maxPerSubmissionKobo),
          }),
      endsAt: iso(this.now() + days * DAY),
    });
    const c: CampaignRecord = {
      ...this.newRecord(this.id('cmp'), 'nexa', input),
      ownerKind: 'nexa',
      ownerName: 'Nexa Hub',
      state: 'in_review',
      proposedBy: by,
      proposalKey: key,
    };
    const link = httpsUrl(body.assetUrl);
    if (link)
      c.assets.push({
        id: this.id('ast'),
        kind: 'link',
        title: 'Video to clip',
        url: link,
        sizeBytes: null,
      });
    const topic = blockedTopicIn([input.title, input.description, ...input.brief.dos].join(' '));
    if (topic)
      return { error: err(409, 'CAMPAIGN_TOPIC_BLOCKED', `Campaigns can’t promote ${topic}.`) };
    const problems = this.missingOf(c);
    if (problems.length)
      return {
        error: withDetails(400, 'VALIDATION_ERROR', problems[0]!.message, { fields: problems }),
      };
    this.db.campaigns[c.id] = c;
    await this.persist();
    return { campaign: c };
  }

  async nexaDecide(id: string, approve: boolean, message: string | null = null) {
    return !(await this.decidePost(id, approve, message));
  }

  /** Posts sent to Nexa, and posts on Nexa's own campaigns. Null = done. */
  async decidePost(
    id: string,
    approve: boolean,
    message: string | null = null,
  ): Promise<MockResult<never> | null> {
    await this.tick();
    const s = this.db.submissions[id];
    if (!s) return noPost();
    const c = this.db.campaigns[s.campaignId]!;
    if (!this.nexaDecides(s)) return invalid('There’s already a decision on this post.');
    if (!approve) {
      await this.turnDown(s, { reason: null, message, by: 'nexa' });
      return null;
    }
    const no = this.reserve(c, s);
    if (no) return no;
    await this.settleBudget(c);
    await this.persist();
    await this.tellClipper(s, 'Nexa approved your post. Keep it up until it’s checked.');
    return null;
  }

  nexaDecides(s: SubmissionRecord) {
    const nexaOwned = this.db.campaigns[s.campaignId]!.ownerKind === 'nexa';
    return s.state === 'escalated' || (nexaOwned && s.state === 'pending_owner');
  }

  /**
   * The one place a post becomes money. A person at Nexa enters the final views (or that the
   * video is still up); the pay is worked out here, never above what was reserved, and what the
   * post didn't use goes back to the budget. Null = done.
   */
  async checkPost(
    id: string,
    b: { stillUp: boolean; views: number | null; message: string | null },
  ): Promise<MockResult<never> | null> {
    await this.tick();
    const s = this.db.submissions[id];
    if (!s) return noPost();
    if (s.state !== 'views_locked') return invalid('This post isn’t waiting for a check.');
    if (!b.stillUp)
      return this.voidPost(id, b.message ?? 'The post was taken down before Nexa checked it.');
    const c = this.db.campaigns[s.campaignId]!;
    const p = payOf(c.input);
    const views = p.fixed ? null : count(b.views);
    if (!p.fixed && views === null) return bad('Type the final number of views.');
    const now = this.now();
    const result = payForViews(c.input, views, s.reservedKobo);
    s.finalViews = views;
    s.checkedAt = now;
    s.payKobo = result.payKobo;
    s.payNote = result.note;
    s.reservedKobo = 0;
    s.version += 1;
    if (result.payKobo === 0) {
      s.state = 'not_qualified';
      s.events.push({ at: now, label: 'Views checked', detail: result.note });
    } else {
      s.state = 'earnings_pending';
      s.heldUntil = now + RULES.holdDays * DAY;
      c.spentKobo += result.payKobo;
      s.events.push({
        at: now,
        label: p.fixed ? 'Post checked' : 'Views checked',
        detail: `You earned ${naira(result.payKobo)}`,
      });
      s.entryId = await this.options.earnings.addCampaignPay({
        userId: s.userId,
        campaignId: c.id,
        submissionId: s.id,
        ownerId: c.ownerId,
        amountKobo: result.payKobo,
        title: c.input.title,
        availableAt: s.heldUntil,
      });
    }
    await this.settleBudget(c);
    await this.settle(c);
    await this.persist();
    await this.tellClipper(
      s,
      result.payKobo
        ? 'Nexa checked your post. Your pay is on a short hold, then ready for payout.'
        : 'Nexa checked your post. It didn’t reach the minimum to earn.',
      'submission_update',
    );
    return null;
  }

  canVoid(s: SubmissionRecord) {
    return (
      s.state === 'approved_tracking' ||
      s.state === 'views_locked' ||
      (s.state === 'earnings_pending' && (s.heldUntil ?? 0) > this.now())
    );
  }

  /** Fraud or a deleted post: nothing is paid and the money is back in the budget. Null = done. */
  async voidPost(id: string, message: string): Promise<MockResult<never> | null> {
    await this.tick();
    const s = this.db.submissions[id];
    if (!s) return noPost();
    if (!this.canVoid(s))
      return invalid('Its hold is over. Use a ledger adjustment to correct the money.');
    const c = this.db.campaigns[s.campaignId]!;
    if (s.state === 'earnings_pending') {
      if (!(await this.options.earnings.voidCampaignPay(s.id))) return invalid();
      c.spentKobo -= s.payKobo ?? 0;
      s.payKobo = 0;
      s.payNote = null;
    }
    s.state = 'voided';
    s.reservedKobo = 0;
    s.heldUntil = null;
    s.rejection = { reason: null, message, by: 'nexa' };
    s.version += 1;
    s.events.push({ at: this.now(), label: 'Cancelled by Nexa', detail: message });
    await this.settleBudget(c);
    await this.settle(c);
    await this.persist();
    await this.tellClipper(s, 'Nexa cancelled your post. Tap to see why.', 'submission_update');
    return null;
  }

  async nexaEnd(id: string) {
    await this.tick();
    const c = this.db.campaigns[id];
    if (!c || !this.canEnd(c)) return false;
    await this.endNow(c, 'nexa');
    await this.tellOwner(c, {
      event: 'campaign_ended',
      target: { type: 'my_campaign', id: c.id },
      detail: 'Nexa ended it. What isn’t used goes back to you.',
    });
    return true;
  }

  async nexaBlock(userId: string, on: boolean) {
    await this.tick();
    if (!!this.db.blocked[userId] === on) return false;
    if (on) this.db.blocked[userId] = { at: this.now() };
    else delete this.db.blocked[userId];
    await this.persist();
    return true;
  }

  /** D15: a CAC number, or a contact whose identity Nexa checked. */
  async brandProven(userId: string) {
    return (
      !!this.db.brands[userId]?.cacNumber || (await this.options.compliance.tierOf(userId)) >= 1
    );
  }
  /** F13: someone setting up a brand may verify their identity without a store. */
  async hasBrand(userId: string) {
    await this.ensureLoaded();
    return this.brandsOn() && !!this.db.brands[userId];
  }

  async nexaBrand(userId: string, approve: boolean, note: string | null) {
    await this.tick();
    const b = this.db.brands[userId];
    if (!b || b.state !== 'pending') return false;
    if (approve && !(await this.brandProven(userId))) return false;
    b.state = approve ? 'approved' : 'rejected';
    b.note = approve ? null : (note ?? 'We couldn’t confirm these details.');
    b.version += 1;
    await this.persist();
    await this.notify({
      event: 'brand_reviewed',
      userId,
      target: { type: 'brand', id: null },
      productTitle: b.name,
      detail: approve
        ? 'Approved. You can send campaigns for review.'
        : 'Not approved yet. Tap to see why.',
    });
    return true;
  }

  /**
   * Plain-words hints for the person at Nexa. None of them decides anything, and neither the
   * clipper nor the owner ever sees them.
   */
  async signalsOf(s: SubmissionRecord): Promise<string[]> {
    const c = this.db.campaigns[s.campaignId]!;
    const out: string[] = [];
    if (c.ownerKind !== 'nexa' && (await this.isOwnSide(c, s.userId)))
      out.push('Shares a device or bank account with the campaign’s owner.');
    const others = [...new Set(this.postsOf(c.id).map((x) => x.userId))].filter(
      (id) => id !== s.userId,
    );
    for (const other of others) {
      if ((await this.options.earner.links.signals(s.userId, other)).length) {
        out.push('Shares a device or bank account with another clipper on this campaign.');
        break;
      }
    }
    const voided = Object.values(this.db.submissions).filter(
      (x) => x.userId === s.userId && x.state === 'voided' && x.id !== s.id,
    ).length;
    if (voided)
      out.push(`${voided} earlier ${voided === 1 ? 'post was' : 'posts were'} cancelled.`);
    if (/^https:\/\/(vm|vt)\./i.test(s.url))
      out.push('A short link: check that the full link wasn’t submitted before.');
    const account = this.db.accounts[s.accountId];
    if (account?.verifiedAt && s.submittedAt - account.verifiedAt < DAY)
      out.push('The account was verified less than a day before this post.');
    return out;
  }
  /** What the admin panel shows of a post, from the same places the app reads. */
  adminPost(s: SubmissionRecord) {
    const c = this.db.campaigns[s.campaignId]!;
    const by = this.insightsBy(s);
    return {
      checks: this.checksOf(c, s),
      views: this.viewsOf(s),
      rejection: this.rejectionView(s),
      account: this.accountRef(s),
      reserve: RESERVING.includes(s.state) ? s.reservedKobo : this.reserveFor(c, s.userId),
      needsViews: !payOf(c.input).fixed,
      payLabel: this.payView(c.input).label,
      insightsNote:
        s.state !== 'views_locked' || by === null
          ? null
          : s.insights?.at
            ? `Added ${when(s.insights.at)}.`
            : this.now() < by
              ? `Not added yet. They have until ${when(by)}.`
              : 'Not added in time.',
    };
  }
  /** Same for a campaign (any owner). */
  async adminCampaign(c: CampaignRecord) {
    const view = await this.view(c);
    return {
      view,
      owner: await this.ownerOf(c),
      quote: quoteOf(c.input, c.ownerKind === 'nexa'),
      pay: this.payView(c.input),
      canEnd: this.canEnd(c),
    };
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
    Object.assign(this.db.brands, seed.brands);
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
    for (const s of Object.values(seed.submissions)) {
      if (!s.payKobo || s.state !== 'earnings_pending') continue;
      const c = this.db.campaigns[s.campaignId]!;
      s.entryId = await this.options.earnings.addCampaignPay({
        userId: s.userId,
        campaignId: c.id,
        submissionId: s.id,
        ownerId: c.ownerId,
        amountKobo: s.payKobo,
        title: c.input.title,
        availableAt: s.heldUntil!,
        at: s.checkedAt!,
      });
    }
    for (const c of Object.values(seed.campaigns)) {
      if (c.state !== 'settled') continue;
      await this.options.earnings.recordCampaignRefund({
        campaignId: c.id,
        budgetKobo: c.refundBudgetKobo!,
        feeKobo: c.refundFeeKobo!,
        at: c.settledAt!,
      });
    }
    await this.persist();
  }
}
