import {
  SELLER_NOTE_MAX,
  SELLER_NOTE_MIN,
  type AdminActor,
  type AdminDispute,
  type AdminDisputeNote,
  type AdminDisputeSummary,
  type AdminReport,
  type AdminReportStatus,
  type AdminSearchResult,
  type ModerationItem,
  type ModerationSource,
  type NameClaim,
  type ProhibitedCategory,
  type ReportAction,
  type ReservedName,
  type ScreeningKeyword,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import { DISPUTE_GROUPS } from '../disputes/server';
import {
  categories,
  findProductType,
  reservedSlugs,
  reservedUsernames,
  CAMPUS_FIXTURE_STORES,
  CAMPUS_MODERATION_FIXTURES,
  type ProductRecord,
} from '../fixtures';
import type { Account, Fail, MockAdminServer } from './server';
import { CAMPUS_BLOCK_KEYWORDS, CAMPUS_FLAG_KEYWORDS } from '../campus/data';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

/**
 * PLACEHOLDERS (F12 Part B): the owner has not approved these lists yet. The spec names
 * adult content, food and drugs "and the rest of the list you approve". "Food items" means
 * physical food, not the Food & cooking category (recipes and courses stay allowed).
 */
export const PLACEHOLDER_PROHIBITED_CATEGORIES = [
  { slug: 'adult-content', name: 'Adult content' },
  { slug: 'food-items', name: 'Food items (to eat)' },
  { slug: 'drugs', name: 'Drugs and medicines' },
  { slug: 'weapons', name: 'Weapons' },
  { slug: 'betting-tips', name: 'Betting tips' },
  { slug: 'counterfeit-goods', name: 'Counterfeit or pirated goods' },
  { slug: 'leaked-exams', name: 'Leaked exam papers and answers' },
  { slug: 'hacking-accounts', name: 'Hacked accounts and hacking tools' },
  { slug: 'money-doubling', name: '“Money doubling” and investment schemes' },
] as const;

/** PLACEHOLDER screening keywords (whole word or phrase, any case). Not owner-approved. */
export const PLACEHOLDER_KEYWORDS = [
  'leak',
  'leaked',
  'leaks',
  'expo',
  'cheat',
  'cheating',
  'answers to jamb',
  'answers to waec',
  'answers to neco',
  'jamb answers',
  'waec answers',
  'neco answers',
  'double your money',
] as const;

const SEED_AT = '2026-12-01T09:00:00.000Z';

type CategoryState = Omit<ProhibitedCategory, 'liveListings'>;

type ItemState = {
  id: string;
  productId: string;
  source: ModerationSource;
  matched: string[];
  status: ModerationItem['status'];
  decision: ModerationItem['decision'];
  createdAt: number;
  version: number;
};

type ReportState = {
  status: AdminReportStatus;
  resolution: AdminReport['resolution'];
  version: number;
};

type ClaimState = Omit<NameClaim, 'can'>;

type State = {
  categories: Map<string, CategoryState>;
  keywords: Map<string, ScreeningKeyword>;
  reserved: Map<string, ReservedName>;
  claims: Map<string, ClaimState>;
  items: Map<string, ItemState>;
  reports: Map<string, ReportState>;
  disputeNotes: Map<string, AdminDisputeNote[]>;
  seq: number;
};

/** One raw report from the library (products) or chat. */
type RawReport = {
  id: string;
  kind: 'product' | 'chat' | 'membership';
  reporterId: string;
  reason: AdminReport['reason'];
  detail: string | null;
  createdAt: string;
  productId: string | null;
  target: { type: 'message' | 'conversation' | 'user' | 'post' | 'broadcast'; id: string } | null;
};

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Phone numbers and emails never reach the panel in a reported message. */
export function maskContactDetails(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email hidden]')
    .replace(/\+?\d[\d\s-]{6,}\d/g, '[number hidden]');
}

/**
 * Part B of the fake admin backend: moderation queue, reports, lists (prohibited categories,
 * screening keywords, reserved names and claims) and the disputes console. Same rules as
 * Part A: the role is checked on every call, every change has a reason and a version, every
 * action is audited. Products, names and disputes are changed through their own servers.
 */
export class AdminPartB {
  private state: State = this.fresh();

  constructor(private readonly core: MockAdminServer) {
    const { products, auth, stores } = core.options;
    products?.setScreening(
      {
        prohibited: (slug) => this.prohibitedName(slug),
        prohibitedList: () =>
          [...this.state.categories.values()]
            .filter((c) => c.status === 'active')
            .map((c) => ({ slug: c.slug, name: c.name })),
        keywordHits: (text) => this.keywordHits(text),
        campusHits: (text) => ({
          block: this.keywordHits(text, 'campus', 'block'),
          flag: this.keywordHits(text, 'campus', 'flag'),
        }),
      },
      (productId, matched, source) => this.hold(productId, source, matched),
      (productId, matched) => this.hold(productId, 'academic_block', matched),
    );
    // R1: tip messages and thank-you notes use the same screening keywords.
    core.options.tips?.setScreening((text) => this.keywordHits(text));
    const reserved = (name: string, userId: string | null) => this.isReservedName(name, userId);
    auth.setReservedLookup(reserved);
    stores?.setReservedLookup(reserved);
  }

  /** Reserved names (the admin list): usernames, store links and (R8) referral codes. */
  isReservedName(name: string, userId: string | null) {
    const r = this.state.reserved.get(name.toLowerCase());
    return !!r && (!r.heldFor || r.heldFor.userId !== userId);
  }

  private fresh(): State {
    const categoriesSeed = new Map<string, CategoryState>();
    PLACEHOLDER_PROHIBITED_CATEGORIES.forEach((c, i) => {
      const id = `pcat_${i + 1}`;
      categoriesSeed.set(id, {
        id,
        slug: c.slug,
        name: c.name,
        status: 'active',
        needsOwnerApproval: true,
        addedBy: null,
        addedAt: SEED_AT,
        version: 1,
      });
    });
    const keywords = new Map<string, ScreeningKeyword>();
    PLACEHOLDER_KEYWORDS.forEach((term, i) => {
      const id = `kw_${i + 1}`;
      keywords.set(id, {
        id,
        term,
        status: 'active',
        needsOwnerApproval: true,
        addedBy: null,
        addedAt: SEED_AT,
        version: 1,
      });
    });
    // R7-4: the campus list (PLACEHOLDER until the owner confirms).
    const campusTerms = [
      ...CAMPUS_BLOCK_KEYWORDS.map((term) => ({ term, action: 'block' as const })),
      ...CAMPUS_FLAG_KEYWORDS.map((term) => ({ term, action: 'flag' as const })),
    ];
    campusTerms.forEach(({ term, action }, i) => {
      const id = `kwc_${i + 1}`;
      keywords.set(id, {
        id,
        term,
        list: 'campus',
        action,
        status: 'active',
        needsOwnerApproval: true,
        addedBy: null,
        addedAt: SEED_AT,
        version: 1,
      });
    });
    const items = new Map<string, ItemState>();
    CAMPUS_MODERATION_FIXTURES.forEach((f, i) => {
      const id = `modc_${i + 1}`;
      items.set(id, {
        id,
        productId: f.productId,
        source: f.source,
        matched: f.matched,
        status: 'pending',
        decision: null,
        createdAt: Date.parse(SEED_AT),
        version: 1,
      });
    });
    const reserved = new Map<string, ReservedName>();
    for (const name of [...new Set([...reservedSlugs, ...reservedUsernames])].sort()) {
      reserved.set(name, {
        name,
        kind: 'platform',
        heldFor: null,
        addedBy: null,
        addedAt: SEED_AT,
      });
    }
    return {
      categories: categoriesSeed,
      keywords,
      reserved,
      claims: new Map(),
      items,
      reports: new Map(),
      disputeNotes: new Map(),
      seq: 1,
    };
  }

  reset() {
    this.state = this.fresh();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.state.seq++).toString(36)}`;
  }

  // ── Screening (used by the products server) ───────────────────────────────

  /** R14: a campaign can't be in a prohibited category either. */
  prohibitedCategoryName(slug: string) {
    return this.prohibitedName(slug);
  }

  private prohibitedName(slug: string) {
    for (const c of this.state.categories.values()) {
      if (c.status === 'active' && c.slug === slug) return c.name;
    }
    return null;
  }

  /** R11: reviews and replies are screened with the same words. */
  keywordHitsOf(text: string) {
    return this.keywordHits(text);
  }

  /** General keywords by default; R7 campus keywords by list and action. */
  private keywordHits(
    text: string,
    list: 'general' | 'campus' = 'general',
    action: 'flag' | 'block' = 'flag',
  ) {
    const hits: string[] = [];
    for (const k of this.state.keywords.values()) {
      if (k.status !== 'active') continue;
      if ((k.list ?? 'general') !== list || (k.action ?? 'flag') !== action) continue;
      const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(k.term)}([^a-z0-9]|$)`, 'i');
      if (re.test(text)) hits.push(k.term);
    }
    return hits;
  }

  /** A listing goes into the queue (a pending item per product at most). */
  private hold(productId: string, source: ModerationSource, matched: string[]) {
    const existing = [...this.state.items.values()].find(
      (i) => i.productId === productId && i.status === 'pending',
    );
    if (existing) {
      existing.matched = [...new Set([...existing.matched, ...matched])];
      return existing;
    }
    const item: ItemState = {
      id: this.id('mod'),
      productId,
      source,
      matched,
      status: 'pending',
      decision: null,
      createdAt: this.core.now(),
      version: 1,
    };
    this.state.items.set(item.id, item);
    return item;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async nameOf(userId: string) {
    const row = await this.core.findRow(userId);
    return row?.displayName ?? row?.username ?? this.core.campus.studentName(userId) ?? userId;
  }

  private async storeOwners() {
    const stores = (await this.core.options.stores?.allStoreRecords()) ?? [];
    return new Map(stores.map((s) => [s.slug, { ownerId: s.ownerId, name: s.name }]));
  }

  private async products() {
    return (await this.core.options.products?.allRecords()) ?? [];
  }

  private reasonOr(body: { reason?: unknown }): Fail | { reason: string } {
    return this.core.checkReason(body.reason);
  }

  private decided(message = 'This was already decided by another admin.') {
    return err(409, 'ALREADY_DECIDED', message);
  }

  /** Keep the queue in step with the products (the seller may withdraw; Dev may approve). */
  private async syncQueue() {
    const products = await this.products();
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const p of products) {
      if (p.state !== 'pending_review') continue;
      const pending = [...this.state.items.values()].some(
        (i) => i.productId === p.id && i.status === 'pending',
      );
      if (!pending) this.hold(p.id, 'keyword', this.keywordHits(`${p.title} ${p.description}`));
    }
    for (const item of [...this.state.items.values()]) {
      if (item.status !== 'pending') continue;
      const p = byId.get(item.productId);
      const gone =
        !p ||
        (item.source === 'academic_block'
          ? !p.academicBlock
          : item.source === 'keyword' || item.source === 'academic_flag'
            ? p.state !== 'pending_review'
            : p.state !== 'live' && p.state !== 'pending_review');
      if (gone) this.state.items.delete(item.id);
    }
    // R7: campus listings stay out of the panel while the student marketplace is off.
    if (!this.core.options.products?.studentOn()) {
      for (const p of products) {
        if (p.contentMode === 'SERVICE' || p.storeSlug in CAMPUS_FIXTURE_STORES) byId.delete(p.id);
      }
    }
    return byId;
  }

  private openReportsOn(productId: string) {
    return this.rawCache.filter(
      (r) =>
        r.productId === productId && (this.state.reports.get(r.id)?.status ?? 'open') === 'open',
    ).length;
  }

  private async itemView(
    item: ItemState,
    product: ProductRecord,
    owners: Map<string, { ownerId: string; name: string }>,
    account: Account,
  ): Promise<ModerationItem> {
    const owner = owners.get(product.storeSlug);
    const prohibited = product.categorySlug ? this.prohibitedName(product.categorySlug) : null;
    const pending = item.status === 'pending';
    const may = this.core.can(account.role, 'moderation.decide');
    return {
      id: item.id,
      status: item.status,
      source: item.source,
      matched: item.matched,
      reportCount: this.openReportsOn(product.id),
      product: {
        id: product.id,
        title: product.title,
        description: product.description,
        typeName: findProductType(product.typeCode)?.name ?? product.typeCode,
        categorySlug: product.categorySlug,
        categoryName:
          prohibited ?? categories.find((c) => c.slug === product.categorySlug)?.name ?? null,
        coverUrl: product.coverUrl,
        price: product.price,
        state: product.state,
        prohibitedCategory: !!prohibited,
      },
      seller: {
        userId: owner?.ownerId ?? '',
        name: owner ? await this.nameOf(owner.ownerId) : '',
        storeName: owner?.name ?? product.storeSlug,
        storeSlug: product.storeSlug,
      },
      decision: item.decision,
      createdAt: new Date(item.createdAt).toISOString(),
      version: item.version,
      can: { approve: pending && may && !prohibited, reject: pending && may },
    };
  }

  // ── Moderation queue ──────────────────────────────────────────────────────

  private async moderationRows(account: Account, query: Map<string, string>) {
    const byId = await this.syncQueue();
    await this.loadReports();
    const owners = await this.storeOwners();
    const status = query.get('status') || 'pending';
    const source = query.get('source');
    const dir = query.get('sort') === '-created' ? -1 : 1;
    const items = [...this.state.items.values()]
      .filter((i) => i.status === status && (!source || i.source === source))
      .sort((a, b) => (a.createdAt - b.createdAt) * dir || (a.id < b.id ? -dir : dir));
    const views: ModerationItem[] = [];
    for (const i of items) {
      const p = byId.get(i.productId);
      if (p) views.push(await this.itemView(i, p, owners, account));
    }
    return views;
  }

  async listModeration(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'moderation.view');
    if ('error' in auth) return auth.error;
    const status = query.get('status');
    if (status && !['pending', 'approved', 'rejected'].includes(status)) {
      return err(400, 'VALIDATION_ERROR', 'status is pending, approved or rejected.');
    }
    const page = this.core.page(await this.moderationRows(auth.account, query), query);
    if ('error' in page) return page.error;
    return ok(page);
  }

  private async findItem(account: Account, id: string) {
    const byId = await this.syncQueue();
    await this.loadReports();
    const item = this.state.items.get(id);
    const product = item ? byId.get(item.productId) : undefined;
    if (!item || !product) return null;
    return {
      item,
      product,
      view: await this.itemView(item, product, await this.storeOwners(), account),
    };
  }

  async getModerationItem(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'moderation.view');
    if ('error' in auth) return auth.error;
    const found = await this.findItem(auth.account, id);
    if (!found) return err(404, 'NOT_FOUND', 'That listing isn’t in the queue any more.');
    return ok(found.view);
  }

  async decideListing(
    authorization: string | undefined,
    id: string,
    outcome: 'approve' | 'reject',
    body: { reason?: unknown; sellerNote?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'moderation.decide');
    if ('error' in auth) return auth.error;
    const { account } = auth;
    const found = await this.findItem(account, id);
    if (!found) return err(404, 'NOT_FOUND', 'That listing isn’t in the queue any more.');
    const { item, product } = found;
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    let sellerNote: string | null = null;
    if (outcome === 'reject') {
      sellerNote = typeof body.sellerNote === 'string' ? body.sellerNote.trim() : '';
      if (sellerNote.length < SELLER_NOTE_MIN || sellerNote.length > SELLER_NOTE_MAX) {
        return err(
          400,
          'VALIDATION_ERROR',
          `Write a note for the seller (${SELLER_NOTE_MIN}–${SELLER_NOTE_MAX} characters).`,
        );
      }
    }
    if (item.status !== 'pending') return this.decided();
    const stale = this.core.checkVersion(body.expectedVersion, item.version);
    if (stale) return stale;
    if (outcome === 'approve' && found.view.product.prohibitedCategory) {
      return err(
        409,
        'PROHIBITED_CATEGORY',
        `“${found.view.product.categoryName}” is prohibited: this listing can only be rejected.`,
      );
    }
    const before = product.state;
    const updated = await this.core.options.products!.moderate(product.id, outcome, sellerNote);
    item.status = outcome === 'approve' ? 'approved' : 'rejected';
    item.version += 1;
    item.decision = {
      by: this.core.actor(account),
      at: this.core.iso(),
      reason: reason.reason,
      sellerNote,
    };
    // Reports that sent it here are done: the reporters see "resolved".
    await this.loadReports();
    for (const raw of this.rawCache) {
      const r = this.reportState(raw.id);
      if (raw.productId === product.id && r.status === 'sent_to_moderation') {
        r.status = outcome === 'approve' ? 'dismissed' : 'actioned';
        r.version += 1;
        await this.core.options.library?.setReportStatus(raw.id, 'resolved');
      }
    }
    this.core.audit(
      account,
      `moderation.${outcome}`,
      { type: 'product', id: product.id, label: product.title },
      { state: before },
      { state: updated?.state ?? before },
      reason.reason,
    );
    const owners = await this.storeOwners();
    return ok(await this.itemView(item, updated ?? product, owners, account));
  }

  // ── R1: reported tip messages (proposed) ──────────────────────────────────

  async listTipMessages(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'moderation.view');
    if ('error' in auth) return auth.error;
    const status = query.get('status');
    if (status && !['open', 'hidden', 'kept'].includes(status)) {
      return err(400, 'VALIDATION_ERROR', 'status is open, hidden or kept.');
    }
    const rows = (await this.core.options.tips?.adminList(status ?? null)) ?? [];
    const canDecide = this.core.can(auth.account.role, 'moderation.decide');
    const page = this.core.page(
      rows.map((r) => ({ ...r, can: { decide: r.can.decide && canDecide } })),
      query,
    );
    if ('error' in page) return page.error;
    return ok(page);
  }

  async decideTipMessage(
    authorization: string | undefined,
    id: string,
    action: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'moderation.decide');
    if ('error' in auth) return auth.error;
    if (action !== 'hide' && action !== 'keep') return err(404, 'NOT_FOUND', 'Not found.');
    const tips = this.core.options.tips;
    const current = await tips?.adminVersion(id);
    if (!tips || !current)
      return err(404, 'NOT_FOUND', 'That message isn’t in the queue any more.');
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    if (current.status !== 'open') return this.decided();
    const stale = this.core.checkVersion(body.expectedVersion, current.version);
    if (stale) return stale;
    const updated = await tips.adminDecide(
      id,
      action,
      reason.reason,
      this.core.actor(auth.account).name,
    );
    this.core.audit(
      auth.account,
      `tip_message.${action}`,
      {
        type: 'tip_message',
        id,
        label: `Tip message on ${updated?.seller.storeName ?? 'a store'}`,
      },
      { status: 'open' },
      { status: updated?.status ?? action },
      reason.reason,
    );
    return ok(updated);
  }

  // ── Reports ───────────────────────────────────────────────────────────────

  private rawCache: RawReport[] = [];

  private async loadReports() {
    const product = (await this.core.options.library?.allReports()) ?? [];
    const chat = (await this.core.options.chat?.allReports()) ?? [];
    const content = (await this.memberContent()?.allReports()) ?? [];
    this.rawCache = [
      ...product.map((r): RawReport => ({
        id: r.id,
        kind: 'product',
        reporterId: r.reporterId,
        reason: r.reason,
        detail: r.detail,
        createdAt: r.createdAt,
        productId: r.productId,
        target: null,
      })),
      ...chat.map((r): RawReport => ({
        id: r.id,
        kind: 'chat',
        reporterId: r.reporterId,
        reason: r.reason as AdminReport['reason'],
        detail: r.detail,
        createdAt: new Date(r.createdAt).toISOString(),
        productId: null,
        target: r.target,
      })),
      ...content.map((r): RawReport => ({
        id: r.id,
        kind: 'membership',
        reporterId: r.reporterId,
        reason: r.reason as AdminReport['reason'],
        detail: r.detail,
        createdAt: new Date(r.createdAt).toISOString(),
        productId: null,
        target: r.target,
      })),
    ];
    return this.rawCache;
  }

  /** R3: posts and broadcast messages (the memberships mock's Part B). */
  private memberContent() {
    return this.core.options.memberships?.content ?? null;
  }

  private reportState(id: string) {
    let s = this.state.reports.get(id);
    if (!s) {
      s = { status: 'open', resolution: null, version: 1 };
      this.state.reports.set(id, s);
    }
    return s;
  }

  private async reportView(
    raw: RawReport,
    account: Account,
    products: Map<string, ProductRecord>,
    owners: Map<string, { ownerId: string; name: string }>,
  ): Promise<AdminReport> {
    const s = this.reportState(raw.id);
    const product = raw.productId ? products.get(raw.productId) : undefined;
    const open = s.status === 'open';
    let reportedUserId: string | null = null;
    let label = '';
    let message: AdminReport['message'] = null;
    let contentUp = false;
    if (raw.kind === 'membership' && raw.target) {
      const type = raw.target.type as 'post' | 'broadcast';
      const c = await this.memberContent()?.contentForAdmin({ type, id: raw.target.id });
      reportedUserId = c?.creatorUserId ?? null;
      label = `${type === 'post' ? 'Post' : 'Broadcast message'} from ${c?.storeName ?? 'a creator'}`;
      contentUp = !!c && !c.removed;
      if (c) {
        message = {
          id: c.id,
          body: maskContactDetails(c.text),
          sentAt: c.sentAt,
          senderName: c.storeName,
        };
      }
    } else if (raw.kind === 'product') {
      reportedUserId = product ? (owners.get(product.storeSlug)?.ownerId ?? null) : null;
      label = product?.title ?? raw.productId ?? '';
    } else if (raw.target) {
      reportedUserId =
        (await this.core.options.chat?.reportedUserId(
          raw.reporterId,
          raw.target as { type: 'message' | 'conversation' | 'user'; id: string },
        )) ?? null;
      const who = reportedUserId ? await this.nameOf(reportedUserId) : 'someone';
      label =
        raw.target.type === 'message'
          ? `Message from ${who}`
          : raw.target.type === 'conversation'
            ? `Conversation with ${who}`
            : who;
      if (raw.target.type === 'message') {
        const m = await this.core.options.chat?.messageForAdmin(raw.target.id);
        if (m) {
          message = {
            id: m.id,
            body: maskContactDetails(m.text ?? '(attachment)'),
            sentAt: new Date(m.createdAt).toISOString(),
            senderName: await this.nameOf(m.senderId),
          };
        }
      }
    }
    const targetKey = raw.productId ?? raw.target?.id;
    const otherOpen = this.rawCache.filter(
      (r) =>
        r.id !== raw.id &&
        (r.productId ?? r.target?.id) === targetKey &&
        this.reportState(r.id).status === 'open',
    ).length;
    const userStatus = reportedUserId ? this.core.statusOf(reportedUserId) : null;
    const triage = open && this.core.can(account.role, 'reports.triage');
    const act = open && this.core.can(account.role, 'reports.act');
    const productUp = !!product && (product.state === 'live' || product.state === 'pending_review');
    return {
      id: raw.id,
      kind: raw.kind,
      reason: raw.reason,
      detail: raw.detail ? maskContactDetails(raw.detail) : null,
      status: s.status,
      reporter: { userId: raw.reporterId, name: await this.nameOf(raw.reporterId) },
      target: {
        type: raw.kind === 'product' ? 'product' : raw.target!.type,
        id: targetKey ?? '',
        label,
      },
      product: product
        ? {
            id: product.id,
            title: product.title,
            state: product.state,
            storeName: owners.get(product.storeSlug)?.name ?? product.storeSlug,
            sellerUserId: owners.get(product.storeSlug)?.ownerId ?? '',
          }
        : null,
      message,
      reportedUser:
        reportedUserId && userStatus
          ? { userId: reportedUserId, name: await this.nameOf(reportedUserId), status: userStatus }
          : null,
      otherOpenReports: otherOpen,
      resolution: s.resolution,
      createdAt: raw.createdAt,
      version: s.version,
      can: {
        dismiss: triage,
        send_to_moderation: triage && productUp,
        unpublish_product: act && productUp,
        restrict_user: act && userStatus === 'active',
        remove_content: act && contentUp,
        // R4: counterfeit or copied photos: take the listing down and add a strike.
        remove_listing:
          act && productUp && (raw.reason === 'counterfeit' || raw.reason === 'copied_photos'),
      },
    };
  }

  private async reportRows(account: Account, query: Map<string, string>) {
    const raws = await this.loadReports();
    const products = new Map((await this.products()).map((p) => [p.id, p]));
    const owners = await this.storeOwners();
    const status = query.get('status') || 'open';
    const kind = query.get('kind');
    const reason = query.get('reason');
    const dir = query.get('sort') === '-created' ? -1 : 1;
    const rows = raws
      .filter(
        (r) =>
          this.reportState(r.id).status === status &&
          (!kind || r.kind === kind) &&
          (!reason || r.reason === reason),
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? -dir : a.createdAt > b.createdAt ? dir : 0));
    const views: AdminReport[] = [];
    for (const r of rows) views.push(await this.reportView(r, account, products, owners));
    return views;
  }

  async listReports(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'reports.view');
    if ('error' in auth) return auth.error;
    const page = this.core.page(await this.reportRows(auth.account, query), query);
    if ('error' in page) return page.error;
    return ok(page);
  }

  private async oneReport(account: Account, id: string) {
    const raws = await this.loadReports();
    const raw = raws.find((r) => r.id === id);
    if (!raw) return null;
    const products = new Map((await this.products()).map((p) => [p.id, p]));
    const owners = await this.storeOwners();
    return { raw, products, view: await this.reportView(raw, account, products, owners) };
  }

  async getReport(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'reports.view');
    if ('error' in auth) return auth.error;
    const found = await this.oneReport(auth.account, id);
    if (!found) return err(404, 'NOT_FOUND', 'We couldn’t find that report.');
    return ok(found.view);
  }

  async resolveReport(
    authorization: string | undefined,
    id: string,
    body: { action?: unknown; reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'reports.view');
    if ('error' in auth) return auth.error;
    const { account } = auth;
    const actions: ReportAction[] = [
      'dismiss',
      'send_to_moderation',
      'unpublish_product',
      'restrict_user',
      'remove_content',
      'remove_listing',
    ];
    const action = body.action as ReportAction;
    if (!actions.includes(action)) {
      return err(400, 'VALIDATION_ERROR', `action is one of ${actions.join(', ')}.`);
    }
    const needed =
      action === 'dismiss' || action === 'send_to_moderation' ? 'reports.triage' : 'reports.act';
    if (!this.core.can(account.role, needed)) return this.core.forbidden(account.role);
    const found = await this.oneReport(account, id);
    if (!found) return err(404, 'NOT_FOUND', 'We couldn’t find that report.');
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    const s = this.reportState(id);
    if (s.status !== 'open') return this.decided('Someone already handled this report.');
    const stale = this.core.checkVersion(body.expectedVersion, s.version);
    if (stale) return stale;
    if (!found.view.can[action as keyof typeof found.view.can]) {
      return err(409, 'INVALID_STATE', 'That action doesn’t apply to this report now.');
    }
    const { raw, view } = found;
    let userStatus: 'reviewing' | 'resolved' = 'resolved';
    if (action === 'send_to_moderation') {
      this.hold(raw.productId!, 'report', []);
      s.status = 'sent_to_moderation';
      userStatus = 'reviewing';
    } else if (action === 'unpublish_product') {
      const note =
        'Taken down after a report from a buyer. Fix the listing, then publish it again.';
      await this.core.options.products!.moderate(raw.productId!, 'reject', note);
      for (const item of this.state.items.values()) {
        if (item.productId === raw.productId && item.status === 'pending') {
          item.status = 'rejected';
          item.version += 1;
          item.decision = {
            by: this.core.actor(account),
            at: this.core.iso(),
            reason: reason.reason,
            sellerNote: note,
          };
        }
      }
      s.status = 'actioned';
    } else if (action === 'remove_listing') {
      const note =
        raw.reason === 'counterfeit'
          ? 'Removed because it looks counterfeit. A strike was added to your account.'
          : 'Removed because the photos look copied from someone else. A strike was added to your account.';
      await this.core.options.products!.moderate(raw.productId!, 'reject', note);
      this.core.addStrike(view.product!.sellerUserId);
      s.status = 'actioned';
    } else if (action === 'remove_content') {
      const type = raw.target!.type as 'post' | 'broadcast';
      await this.memberContent()?.adminRemove({ type, id: raw.target!.id });
      s.status = 'actioned';
    } else if (action === 'restrict_user') {
      const failed = await this.core.restrictBy(account, view.reportedUser!.userId, reason.reason);
      if (failed) return failed;
      s.status = 'actioned';
    } else {
      s.status = 'dismissed';
    }
    s.version += 1;
    s.resolution = {
      action,
      by: this.core.actor(account),
      at: this.core.iso(),
      reason: reason.reason,
    };
    if (raw.kind === 'product') await this.core.options.library?.setReportStatus(id, userStatus);
    this.core.audit(
      account,
      `reports.${action}`,
      { type: 'report', id, label: view.target.label },
      { status: 'open' },
      { status: s.status },
      reason.reason,
    );
    const again = await this.oneReport(account, id);
    return ok(again!.view);
  }

  // ── Lists ─────────────────────────────────────────────────────────────────

  private async categoryView(c: CategoryState): Promise<ProhibitedCategory> {
    const live = (await this.products()).filter(
      (p) => p.categorySlug === c.slug && p.state === 'live',
    ).length;
    return { ...c, liveListings: c.status === 'active' ? live : 0 };
  }

  /** Live listings in a newly prohibited category go to the queue (not taken down). */
  private async queueCategory(c: CategoryState) {
    for (const p of await this.products()) {
      if (p.categorySlug === c.slug && p.state === 'live') {
        this.hold(p.id, 'category_change', [c.name]);
      }
    }
  }

  async listProhibitedCategories(authorization: string | undefined) {
    const auth = this.core.guard(authorization, 'lists.view');
    if ('error' in auth) return auth.error;
    const all = [...this.state.categories.values()].sort((a, b) =>
      a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'active' ? -1 : 1,
    );
    return ok({ data: await Promise.all(all.map((c) => this.categoryView(c))) });
  }

  async addProhibitedCategory(
    authorization: string | undefined,
    body: { slug?: unknown; name?: unknown; reason?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'lists.edit');
    if ('error' in auth) return auth.error;
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 40 || !name || name.length > 60) {
      return err(400, 'VALIDATION_ERROR', 'Give a link-style slug (a-z, 0-9, -) and a name.');
    }
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    if ([...this.state.categories.values()].some((c) => c.slug === slug)) {
      return err(409, 'INVALID_STATE', 'That category is already on the list.');
    }
    const c: CategoryState = {
      id: this.id('pcat'),
      slug,
      name,
      status: 'active',
      needsOwnerApproval: false,
      addedBy: this.core.actor(auth.account),
      addedAt: this.core.iso(),
      version: 1,
    };
    this.state.categories.set(c.id, c);
    await this.queueCategory(c);
    this.core.audit(
      auth.account,
      'lists.prohibited_category.add',
      { type: 'prohibited_category', id: c.id, label: name },
      null,
      { slug, status: 'active' },
      reason.reason,
    );
    return ok(await this.categoryView(c), 201);
  }

  async updateProhibitedCategory(
    authorization: string | undefined,
    id: string,
    body: { status?: unknown; reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'lists.edit');
    if ('error' in auth) return auth.error;
    const c = this.state.categories.get(id);
    if (!c) return err(404, 'NOT_FOUND', 'That category isn’t on the list.');
    if (body.status !== 'active' && body.status !== 'retired') {
      return err(400, 'VALIDATION_ERROR', 'status is active or retired.');
    }
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body.expectedVersion, c.version);
    if (stale) return stale;
    if (c.status === body.status) return err(409, 'INVALID_STATE', `It is already ${c.status}.`);
    const before = c.status;
    c.status = body.status;
    c.version += 1;
    if (c.status === 'active') await this.queueCategory(c);
    this.core.audit(
      auth.account,
      'lists.prohibited_category.update',
      { type: 'prohibited_category', id: c.id, label: c.name },
      { status: before },
      { status: c.status },
      reason.reason,
    );
    return ok(await this.categoryView(c));
  }

  async listKeywords(authorization: string | undefined, query?: Map<string, string>) {
    const auth = this.core.guard(authorization, 'lists.view');
    if ('error' in auth) return auth.error;
    const list = query?.get('list');
    if (list && list !== 'general' && list !== 'campus') {
      return err(400, 'VALIDATION_ERROR', 'list is general or campus.');
    }
    const all = [...this.state.keywords.values()]
      .filter((k) => !list || (k.list ?? 'general') === list)
      // R7: campus words show only while the student marketplace is on.
      .filter((k) => k.list !== 'campus' || this.core.campus.on())
      .sort((a, b) =>
        a.status === b.status ? a.term.localeCompare(b.term) : a.status === 'active' ? -1 : 1,
      );
    return ok({ data: all });
  }

  async addKeyword(
    authorization: string | undefined,
    body: { term?: unknown; reason?: unknown; list?: unknown; action?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'lists.edit');
    if ('error' in auth) return auth.error;
    const term =
      typeof body.term === 'string' ? body.term.trim().toLowerCase().replace(/\s+/g, ' ') : '';
    if (term.length < 2 || term.length > 40) {
      return err(400, 'VALIDATION_ERROR', 'A keyword is 2–40 characters.');
    }
    const list = body.list ?? 'general';
    const action = body.action ?? 'flag';
    if ((list !== 'general' && list !== 'campus') || (action !== 'flag' && action !== 'block')) {
      return err(400, 'VALIDATION_ERROR', 'list is general or campus; action is flag or block.');
    }
    if (list === 'general' && action === 'block') {
      return err(400, 'VALIDATION_ERROR', 'Only campus keywords can block publishing.');
    }
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    if (
      [...this.state.keywords.values()].some(
        (k) => k.term === term && (k.list ?? 'general') === list,
      )
    ) {
      return err(409, 'INVALID_STATE', 'That keyword is already on the list.');
    }
    const k: ScreeningKeyword = {
      id: this.id('kw'),
      term,
      ...(list === 'campus' ? { list: 'campus' as const, action } : {}),
      status: 'active',
      needsOwnerApproval: false,
      addedBy: this.core.actor(auth.account),
      addedAt: this.core.iso(),
      version: 1,
    };
    this.state.keywords.set(k.id, k);
    this.core.audit(
      auth.account,
      'lists.keyword.add',
      { type: 'keyword', id: k.id, label: term },
      null,
      list === 'campus' ? { status: 'active', list, action } : { status: 'active' },
      reason.reason,
    );
    return ok(k, 201);
  }

  async updateKeyword(
    authorization: string | undefined,
    id: string,
    body: { status?: unknown; reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'lists.edit');
    if ('error' in auth) return auth.error;
    const k = this.state.keywords.get(id);
    if (!k) return err(404, 'NOT_FOUND', 'That keyword isn’t on the list.');
    if (body.status !== 'active' && body.status !== 'retired') {
      return err(400, 'VALIDATION_ERROR', 'status is active or retired.');
    }
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body.expectedVersion, k.version);
    if (stale) return stale;
    if (k.status === body.status) return err(409, 'INVALID_STATE', `It is already ${k.status}.`);
    const before = k.status;
    k.status = body.status;
    k.version += 1;
    this.core.audit(
      auth.account,
      'lists.keyword.update',
      { type: 'keyword', id: k.id, label: k.term },
      { status: before },
      { status: k.status },
      reason.reason,
    );
    return ok(k);
  }

  async listReservedNames(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'lists.view');
    if ('error' in auth) return auth.error;
    const q = (query.get('q') ?? '').trim().toLowerCase();
    const all = [...this.state.reserved.values()]
      .filter((r) => !q || r.name.includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    const page = this.core.page(all, query);
    if ('error' in page) return page.error;
    return ok(page);
  }

  async addReservedName(
    authorization: string | undefined,
    body: { name?: unknown; kind?: unknown; reason?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'lists.edit');
    if ('error' in auth) return auth.error;
    const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : '';
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 30) {
      return err(400, 'VALIDATION_ERROR', 'Names are a-z, 0-9 and -, up to 30 characters.');
    }
    if (body.kind !== 'platform' && body.kind !== 'brand' && body.kind !== 'creator') {
      return err(400, 'VALIDATION_ERROR', 'kind is platform, brand or creator.');
    }
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    if (this.state.reserved.has(name))
      return err(409, 'INVALID_STATE', 'That name is already reserved.');
    const r: ReservedName = {
      name,
      kind: body.kind,
      heldFor: null,
      addedBy: this.core.actor(auth.account),
      addedAt: this.core.iso(),
    };
    this.state.reserved.set(name, r);
    this.core.audit(
      auth.account,
      'lists.reserved_name.add',
      { type: 'reserved_name', id: name, label: name },
      null,
      { kind: r.kind },
      reason.reason,
    );
    return ok(r, 201);
  }

  async removeReservedName(
    authorization: string | undefined,
    name: string,
    body: { reason?: unknown },
  ): Promise<MockResult> {
    const auth = this.core.guard(authorization, 'lists.edit');
    if ('error' in auth) return auth.error;
    const r = this.state.reserved.get(name.toLowerCase());
    if (!r) return err(404, 'NOT_FOUND', 'That name isn’t reserved.');
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    this.state.reserved.delete(r.name);
    this.core.audit(
      auth.account,
      'lists.reserved_name.remove',
      { type: 'reserved_name', id: r.name, label: r.name },
      { kind: r.kind, heldFor: r.heldFor?.userId ?? null },
      null,
      reason.reason,
    );
    return { status: 204, body: null };
  }

  // ── Name claims ───────────────────────────────────────────────────────────

  private claimView(c: ClaimState, account: Account): NameClaim {
    return {
      ...c,
      can: {
        decide:
          c.status === 'pending' &&
          this.core.can(account.role, 'name_claims.decide') &&
          c.filedBy.id !== account.id,
      },
    };
  }

  async listNameClaims(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'lists.view');
    if ('error' in auth) return auth.error;
    const status = query.get('status');
    const all = [...this.state.claims.values()]
      .filter((c) => !status || c.status === status)
      .sort((a, b) => (a.filedAt < b.filedAt ? 1 : a.filedAt > b.filedAt ? -1 : 0))
      .map((c) => this.claimView(c, auth.account));
    const page = this.core.page(all, query);
    if ('error' in page) return page.error;
    return ok(page);
  }

  async fileNameClaim(
    authorization: string | undefined,
    body: { name?: unknown; userId?: unknown; evidence?: unknown; reason?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'name_claims.file');
    if ('error' in auth) return auth.error;
    const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : '';
    const evidence = typeof body.evidence === 'string' ? body.evidence.trim() : '';
    if (evidence.length < 10 || evidence.length > 1000) {
      return err(400, 'VALIDATION_ERROR', 'Describe the evidence (10–1,000 characters).');
    }
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    const reserved = this.state.reserved.get(name);
    if (!reserved)
      return err(404, 'NOT_FOUND', 'That name isn’t reserved, so there’s nothing to claim.');
    const row = typeof body.userId === 'string' ? await this.core.findRow(body.userId) : undefined;
    if (!row) return err(404, 'NOT_FOUND', 'We couldn’t find that user.');
    if (reserved.heldFor)
      return err(409, 'INVALID_STATE', 'That name is already held for someone.');
    if ([...this.state.claims.values()].some((c) => c.name === name && c.status === 'pending')) {
      return err(409, 'INVALID_STATE', 'There is already an open claim for that name.');
    }
    const c: ClaimState = {
      id: this.id('clm'),
      name,
      claimant: { userId: row.id, name: row.displayName ?? row.username ?? row.id },
      evidence,
      status: 'pending',
      filedBy: this.core.actor(auth.account),
      filedAt: this.core.iso(),
      decision: null,
      version: 1,
    };
    this.state.claims.set(c.id, c);
    this.core.audit(
      auth.account,
      'name_claims.file',
      { type: 'name_claim', id: c.id, label: name },
      null,
      { status: 'pending', claimant: row.id },
      reason.reason,
    );
    return ok(this.claimView(c, auth.account), 201);
  }

  async decideNameClaim(
    authorization: string | undefined,
    id: string,
    body: { outcome?: unknown; reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'name_claims.decide');
    if ('error' in auth) return auth.error;
    const c = this.state.claims.get(id);
    if (!c) return err(404, 'NOT_FOUND', 'We couldn’t find that claim.');
    if (body.outcome !== 'approve' && body.outcome !== 'reject') {
      return err(400, 'VALIDATION_ERROR', 'outcome is approve or reject.');
    }
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    if (c.filedBy.id === auth.account.id) {
      return err(
        403,
        'SELF_APPROVAL_NOT_ALLOWED',
        'Someone other than the person who filed it has to decide.',
      );
    }
    if (c.status !== 'pending') return this.decided();
    const stale = this.core.checkVersion(body.expectedVersion, c.version);
    if (stale) return stale;
    c.status = body.outcome === 'approve' ? 'approved' : 'rejected';
    c.version += 1;
    c.decision = { by: this.core.actor(auth.account), at: this.core.iso(), reason: reason.reason };
    if (c.status === 'approved') {
      const r = this.state.reserved.get(c.name);
      if (r) r.heldFor = { ...c.claimant };
    }
    this.core.audit(
      auth.account,
      `name_claims.${body.outcome}`,
      { type: 'name_claim', id: c.id, label: c.name },
      { status: 'pending' },
      { status: c.status },
      reason.reason,
    );
    return ok(this.claimView(c, auth.account));
  }

  // ── Disputes console ──────────────────────────────────────────────────────

  private async cases() {
    return (await this.core.options.disputes?.adminCases()) ?? [];
  }

  private summaryOf(c: Awaited<ReturnType<AdminPartB['cases']>>[number]): AdminDisputeSummary {
    const d = c.record;
    const notes = this.state.disputeNotes.get(d.id)?.length ?? 0;
    return {
      id: d.id,
      orderId: d.orderId,
      kind: d.kind,
      status: d.status,
      open: c.view.open,
      reason: d.reason,
      price: c.view.price,
      itemTitle: c.view.item.title,
      buyer: { userId: d.buyerId, firstName: d.buyerFirstName },
      seller: { userId: d.sellerId, storeName: c.storeName },
      respondBy: c.view.respondBy,
      sellerOverdue: c.sellerOverdue,
      createdAt: c.view.createdAt,
      lastEventAt: c.lastEventAt,
      version: c.version + notes,
    };
  }

  private async disputeView(
    c: Awaited<ReturnType<AdminPartB['cases']>>[number],
    account: Account,
  ): Promise<AdminDispute> {
    return {
      ...this.summaryOf(c),
      service: await this.core.services.detail(c.record.orderId, account.role),
      event: await this.core.events.forDispute(c.record.orderId),
      details: c.view.details,
      declineReason: c.view.declineReason,
      decisionNote: c.view.decisionNote,
      usage: c.view.usage?.summary ?? null,
      refund: c.view.refund,
      evidence: c.view.evidence,
      timeline: c.view.timeline,
      internalNotes: [...(this.state.disputeNotes.get(c.record.id) ?? [])],
      can: {
        note: this.core.can(account.role, 'disputes.note'),
        decide: this.core.can(account.role, 'disputes.decide') && c.decidable,
      },
    };
  }

  private async disputeRows(query: Map<string, string>) {
    const status = query.get('status');
    const kind = query.get('kind');
    const overdue = query.get('overdue') === 'true';
    const dir = query.get('sort') === '-created' ? -1 : 1;
    return (await this.cases())
      .filter(
        (c) =>
          (!status ||
            DISPUTE_GROUPS[status as keyof typeof DISPUTE_GROUPS]?.includes(c.record.status)) &&
          (!kind || c.record.kind === kind) &&
          (!overdue || c.sellerOverdue),
      )
      .sort((a, b) => (a.record.createdAt - b.record.createdAt) * dir)
      .map((c) => this.summaryOf(c));
  }

  async listDisputes(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'disputes.view');
    if ('error' in auth) return auth.error;
    const status = query.get('status');
    if (status && !(status in DISPUTE_GROUPS)) {
      return err(400, 'VALIDATION_ERROR', 'status is open, escalated or closed.');
    }
    const page = this.core.page(await this.disputeRows(query), query);
    if ('error' in page) return page.error;
    return ok(page);
  }

  private async oneCase(id: string) {
    return (await this.cases()).find((c) => c.record.id === id);
  }

  async getDispute(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'disputes.view');
    if ('error' in auth) return auth.error;
    const c = await this.oneCase(id);
    if (!c) return err(404, 'NOT_FOUND', 'We couldn’t find that dispute.');
    return ok(await this.disputeView(c, auth.account));
  }

  async addDisputeNote(
    authorization: string | undefined,
    id: string,
    body: { note?: unknown; visibility?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'disputes.note');
    if ('error' in auth) return auth.error;
    const c = await this.oneCase(id);
    if (!c) return err(404, 'NOT_FOUND', 'We couldn’t find that dispute.');
    if (body.visibility !== 'internal' && body.visibility !== 'timeline') {
      return err(400, 'VALIDATION_ERROR', 'visibility is internal or timeline.');
    }
    // The note is the reason in the audit log.
    const note = this.core.checkReason(body.note);
    if ('error' in note) return note.error;
    if (body.visibility === 'internal') {
      const list = this.state.disputeNotes.get(id) ?? [];
      list.push({
        id: this.id('dnote'),
        by: this.core.actor(auth.account),
        at: this.core.iso(),
        note: note.reason,
      });
      this.state.disputeNotes.set(id, list);
    } else {
      await this.core.options.disputes!.adminTimelineNote(id, note.reason);
    }
    this.core.audit(
      auth.account,
      'disputes.note',
      { type: 'dispute', id, label: c.view.item.title },
      null,
      { visibility: body.visibility },
      note.reason,
    );
    return ok(await this.disputeView((await this.oneCase(id))!, auth.account));
  }

  async decideDispute(
    authorization: string | undefined,
    id: string,
    body: { outcome?: unknown; note?: unknown; reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'disputes.decide');
    if ('error' in auth) return auth.error;
    const c = await this.oneCase(id);
    if (!c) return err(404, 'NOT_FOUND', 'We couldn’t find that dispute.');
    if (body.outcome !== 'refund' && body.outcome !== 'no_refund') {
      return err(400, 'VALIDATION_ERROR', 'outcome is refund or no_refund.');
    }
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length < 10 || note.length > 500) {
      return err(
        400,
        'VALIDATION_ERROR',
        'Write the decision note buyer and seller see (10–500 characters).',
      );
    }
    const reason = this.reasonOr(body);
    if ('error' in reason) return reason.error;
    if (!c.decidable) {
      return c.record.kind === 'request' &&
        [
          'decided_refund',
          'decided_no_refund',
          'refunding',
          'refunded',
          'refund_failed',
          'seller_approved',
        ].includes(c.record.status)
        ? this.decided('This dispute was already decided.')
        : err(409, 'INVALID_STATE', 'Nexa can’t decide this case now.');
    }
    const stale = this.core.checkVersion(body.expectedVersion, this.summaryOf(c).version);
    if (stale) return stale;
    const before = c.record.status;
    const done = await this.core.options.disputes!.adminDecide(id, body.outcome, note);
    if (!done) return err(409, 'INVALID_STATE', 'Nexa can’t decide this case now.');
    const after = (await this.oneCase(id))!;
    this.core.audit(
      auth.account,
      'disputes.decide',
      { type: 'dispute', id, label: c.view.item.title },
      { status: before },
      { status: after.record.status, outcome: body.outcome },
      reason.reason,
    );
    return ok(await this.disputeView(after, auth.account));
  }

  // ── Search and export (Part A's search and exports call these) ───────────

  async searchExtra(text: string): Promise<AdminSearchResult[]> {
    const out: AdminSearchResult[] = [];
    const byId = await this.syncQueue();
    const owners = await this.storeOwners();
    for (const p of byId.values()) {
      if (!(p.id === text || p.title.toLowerCase().includes(text))) continue;
      const pending = [...this.state.items.values()].find(
        (i) => i.productId === p.id && i.status === 'pending',
      );
      const owner = owners.get(p.storeSlug);
      out.push({
        kind: 'product',
        id: p.id,
        opens: pending
          ? { section: 'moderation', id: pending.id }
          : { section: 'users', id: owner?.ownerId ?? '' },
        label: p.title,
        detail: `Product · ${p.state.replace('_', ' ')} · ${owner?.name ?? p.storeSlug}`,
      });
      if (out.length >= 5) break;
    }
    const orders = (await this.core.options.orders?.allOrders()) ?? [];
    const cases = text.startsWith('ord') ? await this.cases() : [];
    for (const o of orders) {
      if (o.id.toLowerCase() !== text && o.receiptNumber?.toLowerCase() !== text) continue;
      const dispute = cases
        .filter((c) => c.record.orderId === o.id)
        .sort((a, b) => b.record.createdAt - a.record.createdAt)[0];
      out.push({
        kind: 'order',
        id: o.id,
        opens: dispute
          ? { section: 'disputes', id: dispute.record.id }
          : { section: 'users', id: o.userId },
        label: o.item?.title ?? `Tip for ${o.tip?.storeName ?? o.storeSlug}`,
        detail: `Order · ${o.status}${dispute ? ' · has a dispute' : ''}`,
      });
    }
    return out.filter((r) => r.opens.id);
  }

  async exportTable(
    account: Account,
    table: 'moderation' | 'reports' | 'disputes',
    query: Map<string, string>,
  ): Promise<Fail | { header: string[]; lines: string[][] }> {
    const need = {
      moderation: 'moderation.view',
      reports: 'reports.view',
      disputes: 'disputes.view',
    } as const;
    if (!this.core.can(account.role, need[table]))
      return { error: this.core.forbidden(account.role) };
    if (table === 'moderation') {
      const rows = await this.moderationRows(account, query);
      return {
        header: ['id', 'status', 'source', 'matched', 'product', 'store', 'created', 'decided_by'],
        lines: rows.map((r) => [
          r.id,
          r.status,
          r.source,
          r.matched.join(' '),
          r.product.title,
          r.seller.storeName,
          r.createdAt,
          r.decision?.by.name ?? '',
        ]),
      };
    }
    if (table === 'reports') {
      const rows = await this.reportRows(account, query);
      return {
        header: ['id', 'kind', 'reason', 'status', 'target', 'reported_user', 'created'],
        lines: rows.map((r) => [
          r.id,
          r.kind,
          r.reason,
          r.status,
          r.target.label,
          r.reportedUser?.name ?? '',
          r.createdAt,
        ]),
      };
    }
    const rows = await this.disputeRows(query);
    return {
      header: ['id', 'order', 'kind', 'status', 'item', 'store', 'overdue', 'created'],
      lines: rows.map((r) => [
        r.id,
        r.orderId,
        r.kind,
        r.status,
        r.itemTitle,
        r.seller.storeName,
        r.sellerOverdue ? 'yes' : 'no',
        r.createdAt,
      ]),
    };
  }
}

export type { AdminActor };
