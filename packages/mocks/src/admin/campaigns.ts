import type {
  AdminBrand,
  AdminCampaign,
  AdminCampaignEscrow,
  AdminCampaignPost,
  AdminPermission,
  AdminSocialAccount,
  AuditTargetType,
  SubmissionState,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import { categories } from '../fixtures';
import { err, iso, money, naira, ok } from '../earner/shared';
import { CAMPAIGN_RULES, PLATFORMS, profileUrl, SUBMISSION_STATE_LABEL } from '../campaigns/rules';
import type {
  BrandRecord,
  CampaignRecord,
  MockCampaignServer,
  SocialRecord,
  SubmissionRecord,
} from '../campaigns/server';
import type { Account, MockAdminServer } from './server';

type Auth = string | undefined;
type Query = Map<string, string>;
type Body = Record<string, unknown>;

const notFound = (what: string) => err(404, 'NOT_FOUND', `We couldn’t find that ${what}.`);
const wrongState = (message = 'That isn’t possible any more. Refresh to see what changed.') =>
  err(409, 'INVALID_STATE', message);
const words = (v: unknown, max = 300) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

type CampaignAction = 'approve' | 'changes' | 'reject' | 'pause' | 'resume' | 'end';
type PostAction = 'approve' | 'reject' | 'check' | 'void';

/**
 * Admin: campaigns (R14 Part B, proposed). This part checks the role, the reason and the version
 * and writes the audit log; the campaigns mock holds every rule and moves the money. Nexa's own
 * campaigns need two different people, like airdrops.
 */
export class AdminCampaigns {
  private campaigns: MockCampaignServer | null = null;

  constructor(private readonly core: MockAdminServer) {}

  attach(campaigns: MockCampaignServer) {
    this.campaigns = campaigns;
  }
  private get server() {
    if (!this.campaigns) throw new Error('No mock campaigns');
    return this.campaigns;
  }

  private change(auth: Auth, permission: AdminPermission, body: Body, version: number | null) {
    const who = this.core.guard(auth, permission);
    if ('error' in who) return who;
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason;
    const stale = version === null ? null : this.core.checkVersion(body?.expectedVersion, version);
    return stale ? { error: stale } : { account: who.account, reason: reason.reason };
  }
  private log(
    account: Account,
    action: string,
    type: AuditTargetType,
    target: { id: string; label: string },
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
    reason: string,
  ) {
    this.core.audit(account, `campaigns.${action}`, { type, ...target }, before, after, reason);
  }
  private async paged<T, V>(rows: T[], query: Query, view: (row: T) => Promise<V>) {
    const page = this.core.page(rows, query);
    if ('error' in page) return page;
    return { data: await Promise.all(page.data.map(view)), nextCursor: page.nextCursor };
  }
  private async nameOf(userId: string) {
    const person = await this.core.options.auth.publicPerson(userId);
    return person?.name ?? (await this.core.partC.sellerRef(userId)).name;
  }

  // ── Campaigns ─────────────────────────────────────────────────────────────

  private async campaignView(c: CampaignRecord, account: Account): Promise<AdminCampaign> {
    const { view, owner, quote, pay, canEnd } = await this.server.adminCampaign(c);
    const can = (p: AdminPermission) => this.core.can(account.role, p);
    const nexa = c.ownerKind === 'nexa';
    const waiting = c.state === 'in_review';
    const decide = nexa
      ? can('campaigns.fund') && c.proposedBy?.id !== account.id
      : can('campaigns.review');
    return {
      id: c.id,
      title: c.input.title || 'Untitled',
      description: c.input.description,
      state: c.state,
      stateLabel: view.stateLabel,
      typeLabel: view.typeLabel,
      owner: { kind: c.ownerKind, name: owner.name, userId: nexa ? null : c.ownerId },
      brief: c.input.brief,
      examples: c.input.examples,
      assets: view.assets,
      platforms: c.input.platforms,
      whoCanJoin: this.server.whoCanJoin(c),
      payLabel: pay.label,
      capLabel: `Up to ${naira(pay.maxPerSubmission.amountKobo)} a post, ${naira(pay.maxPerCreator.amountKobo)} a creator`,
      categoryName: categories.find((x) => x.slug === c.input.categorySlug)?.name ?? '',
      quote,
      money: view.money,
      refund: view.refund,
      counts: view.counts,
      startsAt: c.input.startsAt,
      endsAt: c.input.endsAt,
      ownerNote: c.reviewNote,
      proposedBy: c.proposedBy ?? null,
      createdAt: iso(c.createdAt),
      can: {
        approve: waiting && decide,
        changes: waiting && !nexa && decide,
        reject: waiting && decide,
        pause: (c.state === 'live' || c.state === 'budget_exhausted') && can('campaigns.review'),
        resume: c.state === 'paused' && can('campaigns.review'),
        end: canEnd && can('campaigns.money'),
      },
      version: c.version,
    };
  }

  async list(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'campaigns.view');
    if ('error' in who) return who.error;
    const db = await this.server.nexaData();
    const state = query.get('state');
    const owner = query.get('owner');
    const q = query.get('q')?.trim().toLowerCase();
    // Someone's draft isn't Nexa's business until they send it.
    const all = Object.values(db.campaigns).filter((c) => c.state !== 'draft');
    const rows = all
      .filter((c) => (!state || c.state === state) && (!owner || c.ownerKind === owner))
      .filter((c) => !q || c.input.title.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          Number(b.state === 'in_review') - Number(a.state === 'in_review') ||
          b.createdAt - a.createdAt ||
          b.id.localeCompare(a.id),
      );
    const page = await this.paged(rows, query, (c) => this.campaignView(c, who.account));
    if ('error' in page) return page.error;
    const posts = Object.values(db.submissions);
    const count = (list: unknown[]) => list.length;
    return ok({
      ...page,
      queues: {
        campaigns: count(all.filter((c) => c.state === 'in_review')),
        accounts: count(Object.values(db.accounts).filter((a) => a.status === 'checking')),
        decide: count(posts.filter((s) => this.server.nexaDecides(s))),
        views: count(posts.filter((s) => s.state === 'views_locked')),
        brands: count(Object.values(db.brands).filter((b) => b.state === 'pending')),
      },
      escrow: await this.escrow(),
    });
  }

  private async escrow(): Promise<AdminCampaignEscrow> {
    const db = await this.server.nexaData();
    const total = (pick: (c: CampaignRecord) => number) =>
      money(Object.values(db.campaigns).reduce((t, c) => t + pick(c), 0));
    const ledger = await this.core.options.earnings?.ledger();
    return {
      held: money(ledger?.balance('campaign_escrow') ?? 0),
      kept: money(Object.values(db.submissions).reduce((t, s) => t + s.reservedKobo, 0)),
      spent: total((c) => c.spentKobo),
      refunded: total((c) => (c.refundBudgetKobo ?? 0) + (c.refundFeeKobo ?? 0)),
      marketingLeft: money(this.server.marketingLeft()),
      marketingLimit: money(db.nexaLimit.kobo),
      marketingLimitVersion: db.nexaLimit.version,
    };
  }

  /** The monthly limit for Nexa's own campaigns: super-admin only, audited. */
  async setLimit(auth: Auth, body: Body): Promise<MockResult<unknown>> {
    const allowed = this.core.guard(auth, 'campaigns.limit');
    if ('error' in allowed) return allowed.error;
    const { kobo, version } = (await this.server.nexaData()).nexaLimit;
    const who = this.change(auth, 'campaigns.limit', body, version);
    if ('error' in who) return who.error;
    const next = body.limitKobo;
    if (typeof next !== 'number' || !Number.isSafeInteger(next) || next < 0 || next % 100)
      return err(400, 'VALIDATION_ERROR', 'Enter the limit in whole naira.');
    if (next > CAMPAIGN_RULES.nexaMonthlyMaximumKobo)
      return err(
        400,
        'VALIDATION_ERROR',
        `The limit can be up to ${naira(CAMPAIGN_RULES.nexaMonthlyMaximumKobo)} a month.`,
      );
    if (next === kobo) return err(400, 'VALIDATION_ERROR', 'That is already the limit.');
    await this.server.setNexaLimit(next);
    this.log(
      who.account,
      'limit',
      'campaign_limit',
      { id: 'campaign_limit', label: 'Monthly limit for Nexa’s campaigns' },
      { limitKobo: kobo },
      { limitKobo: next },
      who.reason,
    );
    return ok(await this.escrow());
  }

  async get(auth: Auth, id: string): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'campaigns.view');
    if ('error' in who) return who.error;
    const c = (await this.server.nexaData()).campaigns[id];
    return c && c.state !== 'draft'
      ? ok(await this.campaignView(c, who.account))
      : notFound('campaign');
  }

  async propose(auth: Auth, body: Body): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'campaigns.propose');
    if ('error' in who) return who.error;
    if (!this.server.on()) return wrongState('Turn on the Campaigns flag first.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const before = (await this.server.nexaData()).campaigns;
    const known = new Set(Object.keys(before));
    const made = await this.server.nexaPropose(body, this.core.actor(who.account));
    if ('error' in made) return made.error;
    const view = await this.campaignView(made.campaign, who.account);
    if (!known.has(view.id))
      this.log(
        who.account,
        'propose',
        'campaign',
        { id: view.id, label: view.title },
        null,
        { budgetKobo: view.quote.budget.amountKobo },
        reason.reason,
      );
    return ok(view, 201);
  }

  async act(auth: Auth, id: string, action: string, body: Body): Promise<MockResult<unknown>> {
    const c = (await this.server.nexaData()).campaigns[id];
    const review = ['approve', 'changes', 'reject'].includes(action);
    const nexa = c?.ownerKind === 'nexa';
    const permission: AdminPermission =
      action === 'end' ? 'campaigns.money' : review && nexa ? 'campaigns.fund' : 'campaigns.review';
    const allowed = this.core.guard(auth, permission);
    if ('error' in allowed) return allowed.error;
    if (!c || c.state === 'draft' || !(review || ['pause', 'resume', 'end'].includes(action)))
      return notFound('campaign');
    if (review && nexa && c.proposedBy?.id === allowed.account.id)
      return err(
        403,
        'SELF_APPROVAL_NOT_ALLOWED',
        'Someone other than the person who proposed it has to decide this.',
      );
    const who = this.change(auth, permission, body, c.version);
    if ('error' in who) return who.error;
    const note = words(body.ownerNote);
    if ((action === 'changes' || (action === 'reject' && !nexa)) && (note?.length ?? 0) < 10)
      return err(
        400,
        'VALIDATION_ERROR',
        'Write what the owner will read (10 characters or more).',
      );
    if (
      action === 'approve' &&
      nexa &&
      (c.input.budget?.amountKobo ?? 0) > this.server.marketingLeft()
    )
      return err(
        409,
        'INSUFFICIENT_BALANCE',
        `Nexa’s campaigns may use ${naira(this.server.marketingLeft())} more this month.`,
      );
    const before = { state: c.state };
    const a = action as CampaignAction;
    const done =
      a === 'approve' || a === 'changes' || a === 'reject'
        ? await this.server.nexaReview(id, a, note)
        : a === 'end'
          ? await this.server.nexaEnd(id)
          : await this.server.nexaPause(id, a === 'pause');
    if (!done) return wrongState();
    this.log(
      who.account,
      action,
      'campaign',
      { id, label: c.input.title },
      before,
      { state: c.state, ...(note ? { ownerNote: note } : {}) },
      who.reason,
    );
    return ok(await this.campaignView(c, who.account));
  }

  // ── Social accounts ───────────────────────────────────────────────────────

  private async accountView(a: SocialRecord): Promise<AdminSocialAccount> {
    return {
      id: a.id,
      person: await this.nameOf(a.userId),
      platformLabel: PLATFORMS[a.platform].label,
      handle: a.handle,
      profileUrl: profileUrl(a.platform, a.handle),
      code: a.code,
      status: a.status,
      followers: a.followers,
      createdAt: iso(a.createdAt),
      version: a.version ?? 1,
    };
  }

  async listAccounts(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'campaigns.view');
    if ('error' in who) return who.error;
    const rows = Object.values((await this.server.nexaData()).accounts)
      .filter((a) => a.status === 'checking')
      .sort((a, b) => a.createdAt - b.createdAt);
    const page = await this.paged(rows, query, (a) => this.accountView(a));
    return 'error' in page ? page.error : ok(page);
  }

  async decideAccount(
    auth: Auth,
    id: string,
    decision: string,
    body: Body,
  ): Promise<MockResult<unknown>> {
    const allowed = this.core.guard(auth, 'campaigns.review');
    if ('error' in allowed) return allowed.error;
    const a = (await this.server.nexaData()).accounts[id];
    if (!a || (decision !== 'verify' && decision !== 'fail')) return notFound('account');
    const who = this.change(auth, 'campaigns.review', body, a.version ?? 1);
    if ('error' in who) return who.error;
    const followers = body.followers;
    if (
      decision === 'verify' &&
      (typeof followers !== 'number' || !Number.isSafeInteger(followers) || followers < 0)
    )
      return err(400, 'VALIDATION_ERROR', 'Type how many followers the profile shows.');
    const done = await this.server.nexaCheckAccount(
      id,
      decision === 'verify',
      decision === 'verify' ? (followers as number) : null,
    );
    if (!done) return wrongState();
    this.log(
      who.account,
      `account_${decision}`,
      'social_account',
      { id, label: `@${a.handle} · ${PLATFORMS[a.platform].label}` },
      { status: 'checking' },
      { status: a.status, followers: a.followers },
      who.reason,
    );
    return ok(await this.accountView(a));
  }

  // ── Posts ─────────────────────────────────────────────────────────────────

  private async postView(s: SubmissionRecord, account: Account): Promise<AdminCampaignPost> {
    const db = await this.server.nexaData();
    const c = db.campaigns[s.campaignId]!;
    const x = this.server.adminPost(s);
    const can = (p: AdminPermission) => this.core.can(account.role, p);
    const decide = this.server.nexaDecides(s) && can('campaigns.review');
    const owner = (await this.server.adminCampaign(c)).owner;
    return {
      id: s.id,
      campaign: {
        id: c.id,
        title: c.input.title,
        payLabel: x.payLabel,
        ownerName: owner.name,
      },
      person: {
        userId: s.userId,
        name: await this.nameOf(s.userId),
        blocked: !!db.blocked[s.userId],
      },
      account: x.account,
      url: s.url,
      caption: s.caption,
      state: s.state,
      stateLabel: SUBMISSION_STATE_LABEL[s.state],
      postedAt: iso(s.postedAt),
      submittedAt: iso(s.submittedAt),
      locksAt: s.locksAt === null ? null : iso(s.locksAt),
      heldUntil: s.heldUntil ? iso(s.heldUntil) : null,
      checks: x.checks,
      signals: await this.server.signalsOf(s),
      disputeMessage: s.disputeMessage ?? null,
      rejection: x.rejection,
      views: x.views,
      insightsUrl: s.insights?.url ?? null,
      insightsNote: x.insightsNote,
      needsViews: x.needsViews,
      reserve: money(x.reserve),
      earnings: typeof s.payKobo === 'number' ? money(s.payKobo) : null,
      events: s.events.map((e) => ({ at: iso(e.at), label: e.label, detail: e.detail })),
      can: {
        approve: decide,
        reject: decide,
        check: s.state === 'views_locked' && can('campaigns.verify'),
        void: this.server.canVoid(s) && can('campaigns.money'),
      },
      version: s.version,
    };
  }

  async listPosts(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'campaigns.view');
    if ('error' in who) return who.error;
    const now = this.server.now();
    const queue = query.get('queue');
    const inQueue = (s: SubmissionRecord) => {
      if (queue === 'decide') return this.server.nexaDecides(s);
      if (queue === 'views') return s.state === 'views_locked';
      if (queue === 'hold') return s.state === 'earnings_pending' && (s.heldUntil ?? 0) > now;
      return true;
    };
    const at = (s: SubmissionRecord) => (queue === 'views' ? (s.locksAt ?? 0) : s.submittedAt);
    const hidden: SubmissionState[] = ['withdrawn'];
    const rows = Object.values((await this.server.nexaData()).submissions)
      .filter((s) => !hidden.includes(s.state) && inQueue(s))
      .filter((s) => !query.get('campaignId') || s.campaignId === query.get('campaignId'))
      // Queues: oldest first. Everything: newest first.
      .sort((a, b) => (queue ? at(a) - at(b) : at(b) - at(a)));
    const page = await this.paged(rows, query, (s) => this.postView(s, who.account));
    return 'error' in page ? page.error : ok(page);
  }

  async getPost(auth: Auth, id: string): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'campaigns.view');
    if ('error' in who) return who.error;
    const s = (await this.server.nexaData()).submissions[id];
    return s ? ok(await this.postView(s, who.account)) : notFound('post');
  }

  async actOnPost(
    auth: Auth,
    id: string,
    action: string,
    body: Body,
  ): Promise<MockResult<unknown>> {
    const permissions: Record<PostAction, AdminPermission> = {
      approve: 'campaigns.review',
      reject: 'campaigns.review',
      check: 'campaigns.verify',
      void: 'campaigns.money',
    };
    if (!(action in permissions)) return notFound('action');
    const permission = permissions[action as PostAction];
    const allowed = this.core.guard(auth, permission);
    if ('error' in allowed) return allowed.error;
    const s = (await this.server.nexaData()).submissions[id];
    if (!s) return notFound('post');
    const who = this.change(auth, permission, body, s.version);
    if ('error' in who) return who.error;
    const message = words(body.message);
    if ((action === 'reject' || action === 'void') && (message?.length ?? 0) < 10)
      return err(
        400,
        'VALIDATION_ERROR',
        'Write what the clipper will read (10 characters or more).',
      );
    if (action === 'check' && typeof body.stillUp !== 'boolean')
      return err(400, 'VALIDATION_ERROR', 'Say whether the post is still up.');
    const before = { state: s.state };
    const no =
      action === 'check'
        ? await this.server.checkPost(id, {
            stillUp: body.stillUp as boolean,
            views: typeof body.views === 'number' ? body.views : null,
            message,
          })
        : action === 'void'
          ? await this.server.voidPost(id, message!)
          : await this.server.decidePost(id, action === 'approve', message);
    if (no) return no;
    this.log(
      who.account,
      `post_${action}`,
      'campaign_post',
      { id, label: `@${s.handle}` },
      before,
      {
        state: s.state,
        ...(typeof s.finalViews === 'number' ? { views: s.finalViews } : {}),
        ...(typeof s.payKobo === 'number' ? { payKobo: s.payKobo } : {}),
      },
      who.reason,
    );
    return ok(await this.postView(s, who.account));
  }

  async block(auth: Auth, userId: string, action: string, body: Body) {
    const allowed = this.core.guard(auth, 'campaigns.money');
    if ('error' in allowed) return allowed.error;
    const db = await this.server.nexaData();
    const known = Object.values(db.accounts).some((a) => a.userId === userId);
    if (!known || (action !== 'block' && action !== 'unblock')) return notFound('person');
    const who = this.change(auth, 'campaigns.money', body, null);
    if ('error' in who) return who.error;
    if (!(await this.server.nexaBlock(userId, action === 'block'))) return wrongState();
    const name = await this.nameOf(userId);
    const blocked = action === 'block';
    this.log(
      who.account,
      `person_${action}`,
      'user',
      { id: userId, label: name },
      { blocked: !blocked },
      { blocked },
      who.reason,
    );
    return ok({ userId, name, blocked });
  }

  // ── Brands ────────────────────────────────────────────────────────────────

  private async brandView(b: BrandRecord): Promise<AdminBrand> {
    const tier = (await this.core.options.compliance?.tierOf(b.userId)) ?? 0;
    return {
      id: b.userId,
      userId: b.userId,
      state: b.state,
      name: b.name,
      website: b.website,
      about: b.about,
      contactName: b.contactName,
      contactRole: b.contactRole,
      cacNumber: b.cacNumber,
      identityVerified: tier >= 1,
      note: b.note,
      appliedAt: iso(b.appliedAt),
      version: b.version,
    };
  }

  async listBrands(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'campaigns.view');
    if ('error' in who) return who.error;
    const state = query.get('state');
    const rows = Object.values((await this.server.nexaData()).brands)
      .filter((b) => !state || b.state === state)
      .sort(
        (a, b) =>
          Number(b.state === 'pending') - Number(a.state === 'pending') ||
          b.appliedAt - a.appliedAt,
      );
    const page = await this.paged(rows, query, (b) => this.brandView(b));
    return 'error' in page ? page.error : ok(page);
  }

  async decideBrand(auth: Auth, id: string, decision: string, body: Body) {
    const allowed = this.core.guard(auth, 'campaigns.review');
    if ('error' in allowed) return allowed.error;
    const b = (await this.server.nexaData()).brands[id];
    if (!b || (decision !== 'approve' && decision !== 'reject')) return notFound('brand');
    const who = this.change(auth, 'campaigns.review', body, b.version);
    if ('error' in who) return who.error;
    const note = words(body.ownerNote);
    if (decision === 'reject' && (note?.length ?? 0) < 10)
      return err(
        400,
        'VALIDATION_ERROR',
        'Write what the brand will read (10 characters or more).',
      );
    if (decision === 'approve' && !(await this.server.brandProven(id)))
      return err(
        409,
        'INVALID_STATE',
        'This brand needs a CAC number, or a contact who has verified their identity.',
      );
    if (!(await this.server.nexaBrand(id, decision === 'approve', note))) return wrongState();
    this.log(
      who.account,
      `brand_${decision}`,
      'brand',
      { id, label: b.name },
      { state: 'pending' },
      { state: b.state },
      who.reason,
    );
    return ok(await this.brandView(b));
  }
}
