import type {
  AdminMembership,
  AdminSubscriptionDetail,
  AdminUserMemberships,
  CardUpdateStart,
  InvoiceFailureCode,
  MembershipSettings,
  MembershipTier,
  NotificationEvent,
  Order,
  OwnTier,
  OwnTierPage,
  PaymentMethod,
  RetainerCycle,
  StoreMembershipViewer,
  StoreTiers,
  SubscribeResult,
  Subscriber,
  SubscriberSummary,
  Subscription,
  SubscriptionAlert,
  SubscriptionInvoice,
  SubscriptionNotice,
  SubscriptionPayResult,
  SubscriptionStatus,
  TierChangePreview,
  TierChangeResult,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { FEE_LABEL, type MockEarningsServer } from '../earnings/server';
import { mockLog as logger } from '../log';
import { platformFeeKobo } from '../orders/fees';
import {
  MOCK_CHECKOUT_ORIGIN,
  type CheckoutFlags,
  type FulfilledOrder,
  type MockOrderServer,
  type SavedCardOutcome,
  type SubscriptionPolicy,
} from '../orders/server';
import type { MockPersistence } from '../persistence';
import type { MockProductServer } from '../products/server';
import type { RetainerCycleInput } from '../services/server';
import type { MockStoreServer } from '../stores/server';
import type { MockMemberContentServer } from './content';
import {
  membershipFixtures,
  type InvoiceRecord,
  type MembershipsDb,
  type RetainerService,
  type SubRecord,
  type TierRecord,
} from './fixtures';
import {
  addMonths,
  CARD_RETRY_DAYS,
  DAY_MS,
  GRACE_DAYS,
  GRACE_ENDING_DAY,
  LAPSED_ALERT_DAYS,
  MAX_LIVE_TIERS,
  naira,
  REMINDER_DAYS_BEFORE,
  shortDay,
  SLOW_CHARGE_MS,
  TIER_MAX_PRICE_KOBO,
  TIER_MIN_PRICE_KOBO,
  TRANSFER_GRACE_REMINDER_DAY,
  upgradeChargeKobo,
} from './rules';
import { featureOff } from '../feature-off';

/**
 * R3 memberships (all proposed), acting like the real server:
 * - Tiers (monthly only, up to 3 live, never deleted), subscriptions and invoices.
 * - Every invoice is paid through an ORDER of type `subscription` (F6 checkout, idempotency
 *   and status screens; F7 earnings; F8 refunds). Joining makes a `pending` membership that
 *   becomes `active` only when the server marks the order paid.
 * - Renewals run from the clock (the earnings mock's, so Dev "Advance time" drives them):
 *   failure first. Cards: the provider's token is charged (never seen here), retried on grace
 *   days 1 and 3. Bank transfer and USSD: reminders and a pay-to-renew order. Grace is 5 days
 *   (default, not final); then the member lapses and loses access at once.
 * - Behind the `memberships` flag.
 */

/** R9 retainers: the services mock makes each month's order (money goes to escrow). */
type RetainerOrders = {
  createCycle: (input: RetainerCycleInput) => Promise<string>;
  cyclesOf: (subscriptionId: string) => Promise<RetainerCycle[]>;
};

/** A tier, or a service's monthly package: what `subscribe` joins. */
type Offer = {
  id: string;
  name: string;
  priceKobo: number;
  storeSlug: string;
  live: boolean;
  service: RetainerService | null;
};

/** A retainer isn't a membership: same engine, its own words. */
const say = (s: { service?: RetainerService | null }, text: string) =>
  s.service
    ? text
        .replaceAll('membership', 'retainer')
        .replaceAll('Membership', 'Retainer')
        .replaceAll('your access ended', 'your retainer ended')
        .replaceAll('You have access until', 'Your retainer runs until')
        .replaceAll('Re-join', 'Start again')
        .replaceAll('re-join', 'start again')
        .replaceAll('Finish joining', 'Finish starting')
        .replaceAll('You still have access.', 'Work you already paid for carries on.')
        .replace(/You still have (?!access)[^.]*\. /, 'Work you already paid for carries on. ')
    : text;

type Notify = (e: {
  event: NotificationEvent;
  userId: string;
  target: { type: 'subscription' | 'earnings'; id: string | null };
  productTitle?: string;
  buyerFirstName?: string | null;
  detail?: string;
}) => Promise<void>;

export type MockMembershipServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  orders: MockOrderServer;
  earnings: MockEarningsServer;
  /** R9 retainers: the monthly packages of live services. */
  products?: MockProductServer;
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
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/** Statuses that give access to members-only content (R3-1). */
export const ACCESS_STATUSES: SubscriptionStatus[] = [
  'active',
  'renewing',
  'past_due',
  'cancelled_active',
];
const ENDED = 'This membership has ended. Re-join to start again.';
const hasAccess = (s: SubRecord) => ACCESS_STATUSES.includes(s.status);

const FAILURE_WORDS: Record<
  Exclude<SavedCardOutcome, 'success' | 'pending'>,
  [InvoiceFailureCode, string]
> = {
  insufficient_funds: [
    'insufficient_funds',
    'Your bank declined the card: not enough money in the account.',
  ],
  declined: ['declined', 'Your bank declined the card.'],
  three_ds_failed: [
    'three_ds_failed',
    'Your bank asked for a one-time code and it wasn’t completed.',
  ],
};

export class MockMembershipServer implements SubscriptionPolicy {
  private db: MembershipsDb;
  private loaded: Promise<void> | null = null;
  private flagSource: (flag: string) => boolean;
  private notify: Notify = async () => {};
  private retainerOrders: RetainerOrders | null = null;
  private ticking = false;
  /** Part B: posts, drip and broadcast (wired by createMockBackend). */
  content: MockMemberContentServer | null = null;

  constructor(private readonly options: MockMembershipServerOptions) {
    this.db = membershipFixtures(this.now());
    this.flagSource = (flag) => options.flagOn?.(flag) ?? false;
    options.auth.onReset(() => this.reset());
    options.orders.setSubscriptionPolicy(this);
    options.orders.onFulfilled((order) => this.onPaid(order));
    options.orders.onRefunded((orderId) => this.onRefunded(orderId));
  }

  setNotifier(notify: Notify) {
    this.notify = notify;
  }

  attachContent(content: MockMemberContentServer) {
    this.content = content;
  }

  setFlagSource(flagOn: (flag: string) => boolean) {
    this.flagSource = flagOn;
  }

  setRetainerOrders(orders: RetainerOrders) {
    this.retainerOrders = orders;
  }

  on() {
    return this.flagSource('memberships');
  }

  /** Retainers need services, memberships and their own flag. */
  private retainersOn() {
    return this.on() && this.flagSource('services') && this.flagSource('retainers');
  }

  private visible(s: SubRecord) {
    return !s.service || this.retainersOn();
  }

  /** The earnings mock's clock (Dev "Advance time" moves renewals too). */
  now() {
    return this.options.earnings.now();
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json)
          this.db = {
            ...membershipFixtures(this.now()),
            ...(JSON.parse(json) as Partial<MembershipsDb>),
          };
      })
      .catch(() => {
        this.db = membershipFixtures(this.now());
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock memberships could not be saved'));
  }

  async reset() {
    this.db = membershipFixtures(this.now());
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  // ── Lookups ───────────────────────────────────────────────────────────────

  private liveTiers(storeSlug: string) {
    return Object.values(this.db.tiers)
      .filter((t) => t.storeSlug === storeSlug && t.state === 'live')
      .sort((a, b) => a.position - b.position);
  }

  /** Members only: a retainer isn't a membership and opens no members-only content. */
  private subsOfStore(storeSlug: string) {
    return Object.values(this.db.subs).filter((s) => s.storeSlug === storeSlug && !s.service);
  }

  private subOf(userId: string, storeSlug: string) {
    return Object.values(this.db.subs).find(
      (s) => s.userId === userId && s.storeSlug === storeSlug && !s.service,
    );
  }

  private invoicesOf(subId: string) {
    return Object.values(this.db.invoices)
      .filter((i) => i.subscriptionId === subId)
      .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  }

  private async storeInfo(slug: string) {
    const store = await this.options.stores.findStoreRecord(slug);
    return {
      slug,
      name: store?.name ?? slug,
      avatarUrl: store?.avatar?.small ?? null,
      ownerId: store?.ownerId ?? '',
      visibility: store?.visibility ?? 'public',
    };
  }

  private async viewerId(authorization: string | undefined) {
    if (!authorization) return null;
    const { user } = await this.options.auth.resolveUser(authorization);
    return user ?? null;
  }

  private history(
    s: SubRecord,
    what: string,
    actor: 'fan' | 'creator' | 'system' | 'admin',
    at = this.now(),
  ) {
    s.history.push({ at, what, actor });
  }

  private openSpan(s: SubRecord, at: number) {
    const last = s.spans.at(-1);
    if (!last || last[1] !== null) s.spans.push([at, null]);
  }

  private closeSpan(s: SubRecord, at: number) {
    const last = s.spans.at(-1);
    if (last && last[1] === null) last[1] = at;
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  private tierView(t: TierRecord): MembershipTier {
    return {
      id: t.id,
      storeSlug: t.storeSlug,
      name: t.name,
      price: money(t.priceKobo),
      description: t.description,
      benefits: [...t.benefits],
      position: t.position,
    };
  }

  private methodLabel(s: SubRecord) {
    if (s.method === 'card') return `Card ending ${s.cardLast4 ?? '4242'}`;
    if (s.method === 'bank_transfer') return 'Bank transfer (a reminder each month)';
    if (s.method === 'ussd') return 'USSD (a reminder each month)';
    return null;
  }

  private notice(s: SubRecord): SubscriptionNotice | null {
    const n = this.memberNotice(s);
    return n && { ...n, title: say(s, n.title), message: say(s, n.message) };
  }

  private memberNotice(s: SubRecord): SubscriptionNotice | null {
    const inv = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
    switch (s.status) {
      case 'pending':
        return {
          tone: 'info',
          title: 'Finish joining',
          message: 'Your first payment isn’t done yet. Pay to start your membership.',
          action: 'pay_now',
          payBy: null,
        };
      case 'renewing':
        return {
          tone: 'info',
          title: 'Renewing now',
          message: 'We’re confirming your payment with your bank. You still have access.',
          action: null,
          payBy: null,
        };
      case 'past_due': {
        const by = shortDay(s.graceEndsAt!);
        const last = this.now() >= s.graceEndsAt! - DAY_MS;
        if (s.method === 'card' && inv?.failure) {
          return {
            tone: 'warning',
            title: last ? 'Last day to keep your membership' : 'Payment didn’t go through',
            message: `${inv.failure.message} You still have access. Pay by ${by} to keep your membership.`,
            action: 'pay_now',
            payBy: iso(s.graceEndsAt),
          };
        }
        return {
          tone: 'warning',
          title: last ? 'Last day to keep your membership' : 'Time to renew',
          message: `You still have access. Pay by ${by} to keep your membership. Bank transfer or USSD takes a minute.`,
          action: 'pay_now',
          payBy: iso(s.graceEndsAt),
        };
      }
      case 'cancelled_active':
        return {
          tone: 'info',
          title: 'Membership cancelled',
          message: `You have access until ${shortDay(s.periodEnd!)}. Changed your mind? Resume any time before then.`,
          action: 'resume',
          payBy: null,
        };
      case 'lapsed':
        return {
          tone: 'info',
          title: 'Membership ended',
          message: `Your payment didn’t arrive, so your access ended on ${shortDay(s.endedAt ?? this.now())}. Re-join any time.`,
          action: this.liveTiers(s.storeSlug).length ? 'rejoin' : null,
          payBy: null,
        };
      case 'ended':
        return {
          tone: 'info',
          title: 'Membership ended',
          message: `It ended on ${shortDay(s.endedAt ?? this.now())}. Re-join any time.`,
          action: this.liveTiers(s.storeSlug).length ? 'rejoin' : null,
          payBy: null,
        };
      case 'active':
        if (s.pendingChange) {
          return {
            tone: 'info',
            title: `Changing to ${s.pendingChange.tierName}`,
            message: `From ${shortDay(s.periodEnd!)} you’ll pay ${naira(s.pendingChange.priceKobo)} a month.`,
            action: null,
            payBy: null,
          };
        }
        if (s.pendingUpgrade) {
          return {
            tone: 'info',
            title: `Upgrade to ${s.pendingUpgrade.tierName}`,
            message: 'Your upgrade starts as soon as the payment is confirmed.',
            action: null,
            payBy: null,
          };
        }
        return null;
    }
  }

  private async view(s: SubRecord): Promise<Subscription> {
    const store = await this.storeInfo(s.storeSlug);
    const live = this.liveTiers(s.storeSlug);
    const open = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
    return {
      id: s.id,
      status: s.status,
      store: { slug: store.slug, name: store.name, avatarUrl: store.avatarUrl },
      tier: { id: s.tierId, name: s.tierName },
      service: s.service
        ? {
            productId: s.service.productId,
            productSlug: s.service.productSlug,
            title: s.service.title,
            coverUrl: s.service.coverUrl,
          }
        : null,
      price: money(s.priceKobo),
      pendingChange: s.pendingChange
        ? {
            tier: { id: s.pendingChange.tierId, name: s.pendingChange.tierName },
            price: money(s.pendingChange.priceKobo),
            effectiveAt: iso(s.periodEnd)!,
          }
        : null,
      currentPeriod:
        s.periodStart !== null && s.periodEnd !== null && s.status !== 'pending'
          ? { start: iso(s.periodStart)!, end: iso(s.periodEnd)! }
          : null,
      startedAt: iso(s.status === 'pending' ? null : s.startedAt),
      reactivatedAt: iso(s.reactivatedAt),
      nextRenewalAt: s.status === 'active' || s.status === 'renewing' ? iso(s.periodEnd) : null,
      accessEndsAt: s.status === 'cancelled_active' ? iso(s.periodEnd) : null,
      graceEndsAt: s.status === 'past_due' ? iso(s.graceEndsAt) : null,
      methodType: s.method,
      methodLabel: this.methodLabel(s),
      canAccess: hasAccess(s),
      notice: this.notice(s),
      can: {
        cancel: ['active', 'renewing', 'past_due'].includes(s.status),
        resume: s.status === 'cancelled_active',
        changeTier:
          !s.service &&
          s.status === 'active' &&
          !s.pendingUpgrade &&
          live.some((t) => t.id !== s.tierId),
        payNow: (s.status === 'past_due' || s.status === 'pending') && !!open,
        updateCard: ['active', 'past_due', 'cancelled_active'].includes(s.status),
        rejoin:
          (s.status === 'lapsed' || s.status === 'ended') &&
          (s.service ? !!this.offerOf(s.tierId)?.live : live.length > 0),
      },
      openInvoiceId: open?.id ?? null,
      version: s.version,
    };
  }

  private invoiceView(i: InvoiceRecord): SubscriptionInvoice {
    return {
      id: i.id,
      kind: i.kind,
      status: i.status,
      amount: money(i.amountKobo),
      periodStart: iso(i.periodStart)!,
      periodEnd: iso(i.periodEnd)!,
      orderId: i.orderId,
      createdAt: iso(i.createdAt)!,
      paidAt: iso(i.paidAt),
      failure: i.failure ? { ...i.failure } : null,
      nextRetryAt: iso(i.nextRetryAt),
      attempts: i.attempts,
    };
  }

  // ── The renewal engine (runs before every read and write) ────────────────

  /** Applies what the clock says should have happened by now, for every membership. */
  async tick() {
    await this.ensureLoaded();
    // Flag off: nothing renews, so nothing reaches earnings or notifications (no trace).
    if (this.ticking || !this.on()) return;
    this.ticking = true;
    try {
      // Transfers and USSD confirm on the orders mock's clock: ask it about open orders first.
      for (const inv of Object.values(this.db.invoices)) {
        if (
          inv.orderId &&
          (inv.status === 'pending' || inv.status === 'retrying' || inv.status === 'failed')
        ) {
          await this.options.orders.statusOf(inv.orderId);
        }
      }
      let changed = false;
      for (const s of Object.values(this.db.subs)) {
        if (!this.visible(s)) continue;
        for (let i = 0; i < 40; i++) {
          if (!(await this.step(s))) break;
          changed = true;
        }
      }
      if (changed) await this.persist();
    } finally {
      this.ticking = false;
    }
  }

  /** What the notices call it: the creator, or the service for a retainer. */
  private async nameOf(s: SubRecord) {
    return s.service?.title ?? (await this.storeInfo(s.storeSlug)).name;
  }

  private tellFan(
    s: SubRecord,
    e: { event: NotificationEvent; productTitle: string; detail: string },
  ) {
    return this.notify({
      ...e,
      detail: say(s, e.detail),
      userId: s.userId,
      target: { type: 'subscription', id: s.id },
    });
  }

  /** One thing that is due for this membership, or false when nothing is. */
  private async step(s: SubRecord): Promise<boolean> {
    const now = this.now();
    const once = async (key: string, send: () => Promise<void>) => {
      if (s.sent[key]) return false;
      s.sent[key] = true;
      await send();
      return true;
    };
    switch (s.status) {
      case 'active': {
        const end = s.periodEnd!;
        if (end > now) {
          if (end - REMINDER_DAYS_BEFORE * DAY_MS <= now) {
            return once(`${s.id}:${end}:upcoming`, async () => {
              const name = await this.nameOf(s);
              const price = s.pendingChange?.priceKobo ?? s.priceKobo;
              await this.tellFan(s, {
                event: 'renewal_upcoming',
                productTitle: name,
                detail:
                  s.method === 'card'
                    ? `Your ${name} membership renews on ${shortDay(end)}. We’ll charge ${naira(price)} to your ${this.methodLabel(s)!.toLowerCase()}.`
                    : `Your ${name} membership renews on ${shortDay(end)}. Pay ${naira(price)} by bank transfer or USSD from Manage.`,
              });
            });
          }
          return false;
        }
        await this.startRenewal(s, end);
        return true;
      }
      case 'renewing': {
        if (s.renewingSince !== null && now >= s.renewingSince + SLOW_CHARGE_MS) {
          const inv = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
          s.renewingSince = null;
          if (inv?.orderId) await this.options.orders.settlePendingCharge(inv.orderId, true);
          return true;
        }
        return false;
      }
      case 'cancelled_active': {
        if (s.periodEnd! > now) return false;
        s.status = 'ended';
        s.endedAt = s.periodEnd;
        this.closeSpan(s, s.periodEnd!);
        this.voidUpgrade(s);
        this.history(s, 'Membership ended (cancelled)', 'system', s.periodEnd!);
        s.version += 1;
        const name = await this.nameOf(s);
        await this.tellFan(s, {
          event: 'membership_ended',
          productTitle: name,
          detail: `Your ${name} membership ended. You can re-join any time.`,
        });
        return true;
      }
      case 'past_due':
        return this.graceStep(s, now, once);
      default:
        return false;
    }
  }

  /** The renewal date arrived: a downgrade applies, an invoice is made and paid if we can. */
  private async startRenewal(s: SubRecord, at: number) {
    if (s.pendingChange) {
      s.tierId = s.pendingChange.tierId;
      s.tierName = s.pendingChange.tierName;
      s.priceKobo = s.pendingChange.priceKobo;
      this.history(s, `Changed to ${s.tierName} at renewal`, 'system', at);
      s.pendingChange = null;
    }
    this.voidUpgrade(s);
    const inv: InvoiceRecord = {
      id: this.id('inv'),
      subscriptionId: s.id,
      kind: 'renewal',
      status: 'pending',
      amountKobo: s.priceKobo,
      periodStart: at,
      periodEnd: addMonths(at, 1),
      orderId: null,
      createdAt: at,
      paidAt: null,
      failure: null,
      nextRetryAt: null,
      attempts: 0,
      retriesDone: 0,
      tierId: s.tierId,
      tierName: s.tierName,
    };
    this.db.invoices[inv.id] = inv;
    s.openInvoiceId = inv.id;
    s.graceEndsAt = at + GRACE_DAYS * DAY_MS;
    s.version += 1;
    await this.ensureOrder(s, inv);
    const name = await this.nameOf(s);
    if (s.method === 'card') {
      s.status = 'renewing';
      this.history(s, 'Renewal charge started', 'system', at);
      const outcome = s.nextOutcome;
      await this.chargeCard(s, inv, outcome);
      // chargeCard and onPaid move the status on (TypeScript can't see that).
      const after = s.status as SubscriptionStatus;
      if (outcome === 'pending' && after === 'renewing') s.renewingSince = this.now();
      if (after === 'past_due') {
        s.sent[`${s.id}:${at}:due`] = true;
        await this.tellFan(s, {
          event: 'renewal_failed',
          productTitle: name,
          detail: `${inv.failure?.message ?? 'Your payment didn’t go through.'} You still have ${name}. Pay by ${shortDay(s.graceEndsAt)} to keep it.`,
        });
      }
      return;
    }
    // Bank transfer and USSD: a pay-to-renew order and a reminder; the member is in grace.
    s.status = 'past_due';
    this.history(s, 'Renewal due (pay by transfer or USSD)', 'system', at);
    s.sent[`${s.id}:${at}:due`] = true;
    await this.tellFan(s, {
      event: 'renewal_upcoming',
      productTitle: name,
      detail: `Your ${name} membership is due today. Pay by ${shortDay(s.graceEndsAt)} to keep it.`,
    });
  }

  /** Grace: card retries, reminders, "last day", then lapse. */
  private async graceStep(
    s: SubRecord,
    now: number,
    once: (key: string, send: () => Promise<void>) => Promise<boolean>,
  ) {
    const inv = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
    const due = inv?.periodStart ?? s.periodEnd ?? now;
    const name = await this.nameOf(s);
    if (
      inv &&
      inv.status === 'retrying' &&
      inv.nextRetryAt !== null &&
      inv.nextRetryAt <= now &&
      inv.nextRetryAt < s.graceEndsAt!
    ) {
      inv.retriesDone += 1;
      await this.chargeCard(s, inv, s.nextOutcome);
      return true;
    }
    if (
      s.method !== 'card' &&
      due + TRANSFER_GRACE_REMINDER_DAY * DAY_MS <= now &&
      now < s.graceEndsAt!
    ) {
      if (
        await once(`${s.id}:${due}:transfer3`, () =>
          this.tellFan(s, {
            event: 'renewal_upcoming',
            productTitle: name,
            detail: `Your ${name} membership is waiting for payment. Pay by ${shortDay(s.graceEndsAt!)} to keep it.`,
          }),
        )
      ) {
        return true;
      }
    }
    if (due + GRACE_ENDING_DAY * DAY_MS <= now && now < s.graceEndsAt!) {
      if (
        await once(`${s.id}:${due}:grace_ending`, () =>
          this.tellFan(s, {
            event: 'grace_ending',
            productTitle: name,
            detail: `Pay today to keep ${name}. It takes a minute.`,
          }),
        )
      ) {
        return true;
      }
    }
    if (s.graceEndsAt! <= now) {
      await this.lapse(s, s.graceEndsAt!);
      return true;
    }
    return false;
  }

  /** Grace ended unpaid: access ends at once (R3 brief), nothing more is charged. */
  private async lapse(s: SubRecord, at: number) {
    const inv = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
    if (inv) {
      inv.status = s.method === 'card' && inv.failure ? 'failed' : 'void';
      inv.nextRetryAt = null;
    }
    this.voidUpgrade(s);
    s.status = 'lapsed';
    s.endedAt = at;
    s.openInvoiceId = null;
    s.pendingChange = null;
    this.closeSpan(s, at);
    this.history(s, 'Grace ended unpaid: access ended', 'system', at);
    s.version += 1;
    const name = await this.nameOf(s);
    await this.tellFan(s, {
      event: 'membership_ended',
      productTitle: name,
      detail: `Your payment didn’t arrive, so your ${name} membership ended. You can re-join any time.`,
    });
  }

  /** A saved-card charge on the invoice's order; a failure puts (or keeps) the member in grace. */
  private async chargeCard(s: SubRecord, inv: InvoiceRecord, outcome: SavedCardOutcome) {
    const orderId = await this.ensureOrder(s, inv);
    inv.attempts += 1;
    const status = await this.options.orders.chargeSavedCard(orderId, outcome);
    if (status === 'successful' || status === 'pending') return; // onPaid did the rest
    const [code, message] =
      FAILURE_WORDS[outcome === 'success' || outcome === 'pending' ? 'declined' : outcome];
    inv.failure = { code, message };
    const next = CARD_RETRY_DAYS[inv.retriesDone];
    const nextAt = next === undefined ? null : inv.periodStart + next * DAY_MS;
    if (nextAt !== null && nextAt < (s.graceEndsAt ?? 0)) {
      inv.status = 'retrying';
      inv.nextRetryAt = nextAt;
    } else {
      inv.status = 'failed';
      inv.nextRetryAt = null;
    }
    if (s.status !== 'past_due') {
      s.status = 'past_due';
      this.history(s, `Renewal charge failed: ${message}`, 'system');
    } else {
      this.history(s, `Retry failed: ${message}`, 'system');
    }
    s.version += 1;
  }

  /** Every invoice that can be paid gets one order (made the first time it is needed). */
  private async ensureOrder(s: SubRecord, inv: InvoiceRecord) {
    if (inv.orderId) return inv.orderId;
    if (s.service) {
      inv.orderId = await this.retainerOrders!.createCycle({
        userId: s.userId,
        buyerFirstName: s.fanName,
        storeSlug: s.storeSlug,
        service: s.service,
        priceKobo: inv.amountKobo,
        subscriptionId: s.id,
        invoiceId: inv.id,
        cycle: this.invoicesOf(s.id).filter((i) => i.status === 'paid').length + 1,
        period: { start: inv.periodStart, end: inv.periodEnd },
      });
      return inv.orderId;
    }
    const store = await this.storeInfo(s.storeSlug);
    const order = await this.options.orders.createSubscriptionOrder({
      userId: s.userId,
      storeSlug: s.storeSlug,
      priceKobo: inv.amountKobo,
      key: `invoice:${inv.id}`,
      subscription: {
        subscriptionId: s.id,
        invoiceId: inv.id,
        kind: inv.kind,
        tierName: inv.tierName,
        storeSlug: s.storeSlug,
        storeName: store.name,
        periodStart: iso(inv.periodStart)!,
        periodEnd: iso(inv.periodEnd)!,
      },
    });
    inv.orderId = order.id;
    return order.id;
  }

  private voidUpgrade(s: SubRecord) {
    if (!s.pendingUpgrade) return;
    const inv = this.db.invoices[s.pendingUpgrade.invoiceId];
    if (inv && inv.status !== 'paid') inv.status = 'void';
    s.pendingUpgrade = null;
  }

  // ── Orders → memberships (fulfilment, refunds, payability) ───────────────

  /** SubscriptionPolicy: can this invoice still be paid? */
  async stillPayable(invoiceId: string) {
    await this.ensureLoaded();
    const inv = this.db.invoices[invoiceId];
    if (!inv || inv.status === 'paid' || inv.status === 'void') {
      return err(410, 'PRODUCT_UNAVAILABLE', 'This payment is no longer needed.');
    }
    const s = this.db.subs[inv.subscriptionId];
    if (s && !this.visible(s)) return this.unavailable();
    if (!s || s.status === 'lapsed' || s.status === 'ended') {
      return err(409, 'SUBSCRIPTION_LAPSED', say(s ?? {}, ENDED), {
        subscriptionId: inv.subscriptionId,
      });
    }
    return null;
  }

  /** An invoice's order was paid (the server's truth): the membership moves on. */
  private async onPaid(order: FulfilledOrder) {
    await this.ensureLoaded();
    // A retainer's month is a service order: found by its invoice.
    const inv = order.subscription
      ? this.db.invoices[order.subscription.invoiceId]
      : order.type === 'service'
        ? Object.values(this.db.invoices).find((i) => i.orderId === order.id)
        : undefined;
    const s = inv ? this.db.subs[inv.subscriptionId] : undefined;
    if (!inv || !s) return;
    const now = this.now();
    if (inv.status === 'void') {
      logger.warn(`[memberships] payment for void invoice ${inv.id} (refund due)`);
      return;
    }
    inv.status = 'paid';
    inv.paidAt = now;
    inv.failure = null;
    inv.nextRetryAt = null;
    const method = await this.lastMethod(inv.orderId);
    if (method) {
      if (method === 'card' && s.method !== 'card') s.cardLast4 = '4242';
      s.method = method;
    }
    if (inv.kind === 'upgrade') {
      s.tierId = inv.tierId;
      s.tierName = inv.tierName;
      s.priceKobo =
        s.pendingUpgrade?.priceKobo ?? this.db.tiers[inv.tierId]?.priceKobo ?? s.priceKobo;
      s.pendingUpgrade = null;
      s.pendingChange = null;
      this.history(s, `Upgraded to ${s.tierName}`, 'fan');
    } else if (inv.kind === 'first') {
      const rejoin = s.startedAt !== null && s.spans.length > 0;
      s.status = 'active';
      s.tierId = inv.tierId;
      s.tierName = inv.tierName;
      s.priceKobo = inv.amountKobo;
      s.periodStart = now;
      s.periodEnd = addMonths(now, 1);
      s.startedAt = now;
      s.reactivatedAt = rejoin ? now : null;
      s.cancelledAt = null;
      s.endedAt = null;
      s.graceEndsAt = null;
      s.openInvoiceId = null;
      s.nextOutcome = 'success';
      this.openSpan(s, now);
      this.history(s, rejoin ? `Re-joined ${s.tierName}` : `Joined ${s.tierName}`, 'fan');
      const fan = await this.options.auth.findUserById(s.userId);
      const store = await this.storeInfo(s.storeSlug);
      // A retainer's seller hears about the order itself (services mock).
      if (store.ownerId && !s.service) {
        await this.notify({
          event: 'new_member',
          userId: store.ownerId,
          target: { type: 'earnings', id: null },
          buyerFirstName: fan?.displayName?.split(' ')[0] ?? s.fanName,
          detail: s.tierName,
        });
      }
    } else {
      // Renewal paid (on time, in grace, or by Pay now). Paying after lapse reactivates.
      if (s.status === 'lapsed' || s.status === 'ended') {
        s.periodStart = now;
        s.periodEnd = addMonths(now, 1);
        s.startedAt = now;
        s.reactivatedAt = now;
        this.openSpan(s, now);
        this.history(s, 'Payment arrived after grace: membership reactivated', 'system');
      } else {
        s.periodStart = inv.periodStart;
        s.periodEnd = inv.periodEnd;
        this.history(
          s,
          s.status === 'past_due' ? 'Renewed in grace' : 'Renewed',
          s.status === 'past_due' ? 'fan' : 'system',
        );
      }
      s.status = 'active';
      s.graceEndsAt = null;
      s.openInvoiceId = null;
      s.renewingSince = null;
      s.nextOutcome =
        method === 'card' && s.nextOutcome !== 'success' && inv.attempts === 0
          ? 'success'
          : s.nextOutcome;
    }
    s.version += 1;
    await this.persist();
  }

  private async lastMethod(orderId: string | null): Promise<PaymentMethod | null> {
    if (!orderId) return null;
    const payments = await this.options.orders.paymentsOf(orderId);
    const paid = payments.filter((p) => p.status === 'successful').at(-1);
    return (paid?.method as PaymentMethod | undefined) ?? null;
  }

  /** R3-8: refunding the latest paid invoice ends access and stops renewals. */
  private async onRefunded(orderId: string) {
    await this.ensureLoaded();
    const inv = Object.values(this.db.invoices).find((i) => i.orderId === orderId);
    const s = inv ? this.db.subs[inv.subscriptionId] : undefined;
    if (!inv || !s) return;
    const latestPaid = this.invoicesOf(s.id).find((i) => i.status === 'paid');
    if (latestPaid?.id !== inv.id || !hasAccess(s)) return;
    const now = this.now();
    if (s.openInvoiceId) {
      const open = this.db.invoices[s.openInvoiceId];
      if (open && open.status !== 'paid') open.status = 'void';
    }
    this.voidUpgrade(s);
    s.status = 'ended';
    s.endedAt = now;
    s.openInvoiceId = null;
    s.pendingChange = null;
    this.closeSpan(s, now);
    this.history(s, 'Payment refunded: access ended', 'system');
    s.version += 1;
    await this.persist();
  }

  // ── Fan: creator page ─────────────────────────────────────────────────────

  private unavailable() {
    return featureOff('Memberships aren’t available yet.');
  }

  private async publicStore(slug: string) {
    const store = await this.options.stores.findStoreRecord(slug);
    return store && store.visibility === 'public' ? store : null;
  }

  private memberCount(storeSlug: string) {
    return this.subsOfStore(storeSlug).filter(hasAccess).length;
  }

  /** GET /v1/stores/{slug}/tiers */
  async storeTiers(
    authorization: string | undefined,
    slug: string,
  ): Promise<MockResult<StoreTiers>> {
    await this.tick();
    if (!this.on()) return this.unavailable();
    const store = await this.publicStore(slug);
    if (!store) return err(404, 'NOT_FOUND', 'We couldn’t find that store.');
    const viewer = await this.viewerId(authorization);
    const show = this.db.settings[store.slug]?.showSubscriberCount ?? true;
    const mine = viewer ? this.subOf(viewer.id, store.slug) : undefined;
    return ok({
      data: this.liveTiers(store.slug).map((t) => this.tierView(t)),
      nextCursor: null,
      subscriberCount: show ? this.memberCount(store.slug) : null,
      viewer: viewer
        ? {
            isOwnStore: viewer.id === store.ownerId,
            subscription: mine ? await this.view(mine) : null,
          }
        : null,
    });
  }

  /** GET /v1/stores/{slug}/membership */
  async storeMembership(
    authorization: string | undefined,
    slug: string,
  ): Promise<MockResult<StoreMembershipViewer>> {
    await this.tick();
    if (!this.on()) return this.unavailable();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    const store = await this.publicStore(slug);
    if (!store) return err(404, 'NOT_FOUND', 'We couldn’t find that store.');
    const mine = this.subOf(user.id, store.slug);
    return ok({
      isOwnStore: user.id === store.ownerId,
      subscription: mine ? await this.view(mine) : null,
    });
  }

  /** The tier or monthly package with this id. */
  private offerOf(id: string): Offer | null {
    const tier = this.db.tiers[id];
    if (tier) return { ...tier, live: tier.state === 'live', service: null };
    const found = this.retainersOn() ? this.options.products?.retainerOf(id) : null;
    if (!found) return null;
    const { product, pkg } = found;
    return {
      id: pkg.id,
      name: pkg.name,
      priceKobo: pkg.priceKobo,
      storeSlug: product.storeSlug,
      live: product.state === 'live',
      service: {
        productId: product.id,
        productSlug: product.slug,
        title: product.title,
        coverUrl: product.coverUrl,
        offer: {
          pkg: { ...pkg, includes: [...pkg.includes] },
          format: product.service!.format,
          questions: product.service!.requirements.map((q) => ({ ...q, options: [...q.options] })),
        },
      },
    };
  }

  /** The buyer's retainer on this service (one at a time). */
  private retainerSub(userId: string, productId: string) {
    return Object.values(this.db.subs).find(
      (s) => s.userId === userId && s.service?.productId === productId,
    );
  }

  // ── Fan: join ─────────────────────────────────────────────────────────────

  /** POST /v1/tiers/{id}/subscribe */
  async subscribe(
    authorization: string | undefined,
    tierId: string,
    body: { expectedPrice?: { amountKobo?: number }; method?: string } | undefined,
    idempotencyKey: string | undefined,
    flags: CheckoutFlags = {},
  ): Promise<MockResult<SubscribeResult>> {
    await this.tick();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    if (!this.on()) return this.unavailable();
    if (flags.checkoutDisabled) {
      return err(
        503,
        'CHECKOUT_DISABLED',
        'Payments are paused for a short while. Nothing was charged. Please try again soon.',
      );
    }
    if (flags.rateLimited)
      return err(429, 'RATE_LIMITED', 'Too many attempts. Try again in a minute.');
    if (!idempotencyKey || idempotencyKey.length < 16 || idempotencyKey.length > 64) {
      return err(400, 'VALIDATION_ERROR', 'Send an Idempotency-Key (16 to 64 characters).');
    }
    const method = body?.method;
    const expected = body?.expectedPrice?.amountKobo;
    if (
      !['card', 'bank_transfer', 'ussd'].includes(method ?? '') ||
      !Number.isSafeInteger(expected)
    ) {
      return err(400, 'VALIDATION_ERROR', 'Send the price you saw and how you’ll pay.');
    }
    const fingerprint = JSON.stringify([tierId, expected, method]);
    const seen = this.db.keys[`${user.id}:${idempotencyKey}`];
    if (seen) {
      if (seen.fingerprint !== fingerprint) {
        return err(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This request was already used for something else.',
        );
      }
      const s = this.db.subs[seen.subscriptionId]!;
      const order = seen.orderId ? await this.options.orders.orderView(seen.orderId) : null;
      return ok({ subscription: await this.view(s), order: order! });
    }
    const tier = this.offerOf(tierId);
    const store = tier ? await this.publicStore(tier.storeSlug) : null;
    if (!tier || !store) return err(404, 'NOT_FOUND', 'We couldn’t find that tier.');
    if (store.ownerId === user.id)
      return err(
        409,
        'CANNOT_SUBSCRIBE_SELF',
        tier.service ? 'This is your own service.' : 'You can’t join your own membership.',
      );
    if (!tier.live) {
      return err(
        409,
        'TIER_ARCHIVED',
        tier.service
          ? 'This package isn’t available any more. Choose another one.'
          : 'This tier isn’t taking new members. Have a look at the others.',
      );
    }
    if (tier.priceKobo !== expected) {
      return err(409, 'PRICE_CHANGED', `The price changed to ${naira(tier.priceKobo)} a month.`, {
        currentPrice: money(tier.priceKobo),
      });
    }
    let s = tier.service
      ? this.retainerSub(user.id, tier.service.productId)
      : this.subOf(user.id, tier.storeSlug);
    if (s && hasAccess(s)) {
      return err(
        409,
        'ALREADY_SUBSCRIBED',
        tier.service
          ? `You already have this retainer with ${store.name}.`
          : `You’re already a member of ${store.name}. You can change tier from Manage.`,
        {
          subscriptionId: s.id,
        },
      );
    }
    const now = this.now();
    const fanName = user.displayName?.trim().split(/\s+/)[0] || user.username || 'A member';
    if (!s) {
      s = {
        id: this.id('sub'),
        userId: user.id,
        fanName,
        storeSlug: tier.storeSlug,
        tierId: tier.id,
        tierName: tier.name,
        priceKobo: tier.priceKobo,
        status: 'pending',
        method: method as PaymentMethod,
        cardLast4: method === 'card' ? '4242' : null,
        periodStart: null,
        periodEnd: null,
        startedAt: null,
        reactivatedAt: null,
        cancelledAt: null,
        graceEndsAt: null,
        endedAt: null,
        pendingChange: null,
        pendingUpgrade: null,
        openInvoiceId: null,
        nextOutcome: 'success',
        renewingSince: null,
        spans: [],
        sent: {},
        history: [],
        version: 1,
      };
      this.db.subs[s.id] = s;
    } else {
      // Pending (unpaid) or lapsed/ended: the earlier unpaid invoice is no longer needed.
      if (s.openInvoiceId) {
        const old = this.db.invoices[s.openInvoiceId];
        if (old && old.status !== 'paid') old.status = 'void';
      }
      s.status = 'pending';
      s.method = method as PaymentMethod;
      s.version += 1;
    }
    const inv: InvoiceRecord = {
      id: this.id('inv'),
      subscriptionId: s.id,
      kind: 'first',
      status: 'pending',
      amountKobo: tier.priceKobo,
      periodStart: now,
      periodEnd: addMonths(now, 1),
      orderId: null,
      createdAt: now,
      paidAt: null,
      failure: null,
      nextRetryAt: null,
      attempts: 0,
      retriesDone: 0,
      tierId: tier.id,
      tierName: tier.name,
    };
    this.db.invoices[inv.id] = inv;
    s.openInvoiceId = inv.id;
    s.tierId = tier.id;
    s.tierName = tier.name;
    s.priceKobo = tier.priceKobo;
    s.service = tier.service;
    this.history(s, `Started joining ${tier.name}`, 'fan');
    const orderId = await this.ensureOrder(s, inv);
    this.db.keys[`${user.id}:${idempotencyKey}`] = { subscriptionId: s.id, orderId, fingerprint };
    await this.persist();
    const order = (await this.options.orders.orderView(orderId))!;
    return ok({ subscription: await this.view(s), order }, 201);
  }

  // ── Fan: my memberships ───────────────────────────────────────────────────

  private async mine(authorization: string | undefined, id?: string) {
    await this.tick();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!this.on()) return { error: this.unavailable() };
    if (id === undefined) return { user };
    const s = this.db.subs[id];
    if (!s || s.userId !== user.id || !this.visible(s))
      return { error: err(404, 'NOT_FOUND', 'We couldn’t find that membership.') };
    return { user, s };
  }

  /** GET /v1/me/subscriptions: with access first (past due on top), then the rest. */
  async list(authorization: string | undefined): Promise<MockResult<Subscription[]>> {
    const ctx = await this.mine(authorization);
    if (ctx.error) return ctx.error;
    const order: SubscriptionStatus[] = [
      'past_due',
      'renewing',
      'active',
      'cancelled_active',
      'pending',
      'lapsed',
      'ended',
    ];
    const rows = Object.values(this.db.subs)
      .filter(
        (s) =>
          s.userId === ctx.user.id &&
          this.visible(s) &&
          !(s.status === 'pending' && s.startedAt === null && !s.openInvoiceId),
      )
      .sort(
        (a, b) =>
          order.indexOf(a.status) - order.indexOf(b.status) ||
          (b.periodEnd ?? 0) - (a.periodEnd ?? 0),
      );
    return ok(await Promise.all(rows.map((s) => this.view(s))));
  }

  /** GET /v1/me/subscriptions/alerts: what needs the fan now (Home, Library, creator page). */
  async alerts(authorization: string | undefined): Promise<MockResult<SubscriptionAlert[]>> {
    const ctx = await this.mine(authorization);
    if (ctx.error) return ctx.error;
    const now = this.now();
    const out: SubscriptionAlert[] = [];
    const rows = Object.values(this.db.subs)
      .filter((s) => s.userId === ctx.user.id && this.visible(s))
      .filter(
        (s) =>
          s.status === 'past_due' ||
          (s.status === 'lapsed' &&
            s.endedAt !== null &&
            now - s.endedAt < LAPSED_ALERT_DAYS * DAY_MS),
      )
      .sort((a, b) => (a.graceEndsAt ?? Infinity) - (b.graceEndsAt ?? Infinity));
    for (const s of rows) {
      const store = await this.storeInfo(s.storeSlug);
      const n = this.notice(s)!;
      out.push({
        subscriptionId: s.id,
        storeSlug: store.slug,
        storeName: store.name,
        tierName: s.tierName,
        retainer: !!s.service,
        title: n.title,
        message: n.message,
        payBy: n.payBy,
        action: s.status === 'past_due' ? 'pay_now' : 'rejoin',
      });
    }
    return ok(out);
  }

  /** GET /v1/me/subscriptions/{id} */
  async get(authorization: string | undefined, id: string): Promise<MockResult<Subscription>> {
    const ctx = await this.mine(authorization, id);
    if (ctx.error) return ctx.error;
    return ok(await this.view(ctx.s!));
  }

  /** POST /v1/me/subscriptions/{id}/cancel */
  async cancel(authorization: string | undefined, id: string): Promise<MockResult<Subscription>> {
    const ctx = await this.mine(authorization, id);
    if (ctx.error) return ctx.error;
    const s = ctx.s!;
    if (s.status === 'cancelled_active') return ok(await this.view(s));
    const now = this.now();
    if (s.status === 'active' || s.status === 'renewing') {
      s.status = 'cancelled_active';
      s.cancelledAt = now;
      s.pendingChange = null;
      this.voidUpgrade(s);
      this.history(s, 'Cancelled (access to the end of the period)', 'fan');
    } else if (s.status === 'past_due') {
      // Nothing paid for this month: cancelling in grace ends the membership now.
      const inv = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
      if (inv) {
        inv.status = 'void';
        inv.nextRetryAt = null;
      }
      s.status = 'ended';
      s.cancelledAt = now;
      s.endedAt = now;
      s.openInvoiceId = null;
      s.pendingChange = null;
      this.closeSpan(s, now);
      this.history(s, 'Cancelled in grace: ended', 'fan');
    } else {
      return err(409, 'NOT_A_MEMBER', say(s, 'This membership has already ended.'));
    }
    s.version += 1;
    await this.persist();
    return ok(await this.view(s));
  }

  /** POST /v1/me/subscriptions/{id}/resume */
  async resume(authorization: string | undefined, id: string): Promise<MockResult<Subscription>> {
    const ctx = await this.mine(authorization, id);
    if (ctx.error) return ctx.error;
    const s = ctx.s!;
    if (s.status === 'active') return ok(await this.view(s));
    if (s.status !== 'cancelled_active') {
      return err(409, 'SUBSCRIPTION_LAPSED', say(s, ENDED), {
        subscriptionId: s.id,
      });
    }
    s.status = 'active';
    s.cancelledAt = null;
    this.history(s, 'Resumed', 'fan');
    s.version += 1;
    await this.persist();
    return ok(await this.view(s));
  }

  private changeTarget(s: SubRecord, tierId: string) {
    const tier = this.db.tiers[tierId];
    if (!tier || tier.storeSlug !== s.storeSlug)
      return { error: err(404, 'NOT_FOUND', 'We couldn’t find that tier.') };
    if (tier.state !== 'live') {
      return {
        error: err(
          409,
          'TIER_ARCHIVED',
          'This tier isn’t taking new members. Have a look at the others.',
        ),
      };
    }
    if (s.status !== 'active' || s.pendingUpgrade || s.service) {
      return {
        error: err(409, 'NOT_A_MEMBER', 'You can change tier while your membership is active.'),
      };
    }
    if (tier.id === s.tierId && !s.pendingChange) {
      return { error: err(400, 'VALIDATION_ERROR', 'You’re already on this tier.') };
    }
    return { tier };
  }

  private preview(s: SubRecord, tier: TierRecord): TierChangePreview {
    const now = this.now();
    const upgrade = tier.priceKobo > s.priceKobo && tier.id !== s.tierId;
    if (upgrade) {
      const charge = upgradeChargeKobo({
        currentPriceKobo: s.priceKobo,
        newPriceKobo: tier.priceKobo,
        periodStart: s.periodStart!,
        periodEnd: s.periodEnd!,
        now,
      });
      return {
        tierId: tier.id,
        direction: 'upgrade',
        chargeNow: money(charge),
        newPrice: money(tier.priceKobo),
        effectiveAt: iso(now)!,
        message: `You’ll pay ${naira(charge)} now for the rest of this month, then ${naira(tier.priceKobo)} a month from ${shortDay(s.periodEnd!)}. ${tier.name} starts as soon as the payment is confirmed.`,
      };
    }
    const back = tier.id === s.tierId;
    return {
      tierId: tier.id,
      direction: 'downgrade',
      chargeNow: null,
      newPrice: money(back ? s.priceKobo : tier.priceKobo),
      effectiveAt: iso(s.periodEnd)!,
      message: back
        ? `You’ll stay on ${tier.name}.`
        : `You keep ${s.tierName} until ${shortDay(s.periodEnd!)}. From then you’ll pay ${naira(tier.priceKobo)} a month for ${tier.name}.`,
    };
  }

  /** GET /v1/me/subscriptions/{id}/change-tier-preview */
  async changePreview(
    authorization: string | undefined,
    id: string,
    tierId: string,
  ): Promise<MockResult<TierChangePreview>> {
    const ctx = await this.mine(authorization, id);
    if (ctx.error) return ctx.error;
    const t = this.changeTarget(ctx.s!, tierId);
    if (t.error) return t.error;
    return ok(this.preview(ctx.s!, t.tier));
  }

  /** POST /v1/me/subscriptions/{id}/change-tier */
  async changeTier(
    authorization: string | undefined,
    id: string,
    body: { tierId?: string; expectedChargeNow?: { amountKobo?: number } | null } | undefined,
    idempotencyKey: string | undefined,
  ): Promise<MockResult<TierChangeResult>> {
    const ctx = await this.mine(authorization, id);
    if (ctx.error) return ctx.error;
    const s = ctx.s!;
    if (!idempotencyKey || idempotencyKey.length < 16 || idempotencyKey.length > 64) {
      return err(400, 'VALIDATION_ERROR', 'Send an Idempotency-Key (16 to 64 characters).');
    }
    const fingerprint = JSON.stringify([
      'change',
      id,
      body?.tierId,
      body?.expectedChargeNow?.amountKobo ?? null,
    ]);
    const seen = this.db.keys[`${ctx.user.id}:${idempotencyKey}`];
    if (seen) {
      if (seen.fingerprint !== fingerprint) {
        return err(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This request was already used for something else.',
        );
      }
      const order = seen.orderId ? await this.options.orders.orderView(seen.orderId) : null;
      return ok({ subscription: await this.view(s), order });
    }
    const t = this.changeTarget(s, body?.tierId ?? '');
    if (t.error) return t.error;
    const p = this.preview(s, t.tier);
    const expected = body?.expectedChargeNow?.amountKobo ?? null;
    const actual = p.chargeNow?.amountKobo ?? null;
    if (expected !== actual) {
      return err(409, 'PRICE_CHANGED', p.message, { currentPrice: p.chargeNow ?? money(0) });
    }
    let order: Order | null = null;
    if (p.direction === 'downgrade') {
      if (t.tier.id === s.tierId) {
        s.pendingChange = null;
        this.history(s, 'Kept the current tier', 'fan');
      } else {
        s.pendingChange = { tierId: t.tier.id, tierName: t.tier.name, priceKobo: t.tier.priceKobo };
        this.history(s, `Changes to ${t.tier.name} at the next renewal`, 'fan');
      }
    } else if (actual === 0) {
      s.tierId = t.tier.id;
      s.tierName = t.tier.name;
      s.priceKobo = t.tier.priceKobo;
      s.pendingChange = null;
      this.history(s, `Upgraded to ${t.tier.name}`, 'fan');
    } else {
      const now = this.now();
      const inv: InvoiceRecord = {
        id: this.id('inv'),
        subscriptionId: s.id,
        kind: 'upgrade',
        status: 'pending',
        amountKobo: actual!,
        periodStart: now,
        periodEnd: s.periodEnd!,
        orderId: null,
        createdAt: now,
        paidAt: null,
        failure: null,
        nextRetryAt: null,
        attempts: 0,
        retriesDone: 0,
        tierId: t.tier.id,
        tierName: t.tier.name,
      };
      this.db.invoices[inv.id] = inv;
      s.pendingUpgrade = {
        invoiceId: inv.id,
        tierId: t.tier.id,
        tierName: t.tier.name,
        priceKobo: t.tier.priceKobo,
      };
      const orderId = await this.ensureOrder(s, inv);
      order = await this.options.orders.orderView(orderId);
      this.history(s, `Started upgrading to ${t.tier.name}`, 'fan');
    }
    this.db.keys[`${ctx.user.id}:${idempotencyKey}`] = {
      subscriptionId: s.id,
      orderId: order?.id ?? null,
      fingerprint,
    };
    s.version += 1;
    await this.persist();
    return ok({ subscription: await this.view(s), order });
  }

  /** POST /v1/me/subscriptions/{id}/pay: the open invoice's order (one-tap recovery). */
  async payNow(
    authorization: string | undefined,
    id: string,
    idempotencyKey: string | undefined,
  ): Promise<MockResult<SubscriptionPayResult>> {
    const ctx = await this.mine(authorization, id);
    if (ctx.error) return ctx.error;
    const s = ctx.s!;
    if (!idempotencyKey || idempotencyKey.length < 16 || idempotencyKey.length > 64) {
      return err(400, 'VALIDATION_ERROR', 'Send an Idempotency-Key (16 to 64 characters).');
    }
    const inv = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
    if (s.status === 'lapsed' || s.status === 'ended') {
      return err(409, 'SUBSCRIPTION_LAPSED', say(s, ENDED), {
        subscriptionId: s.id,
      });
    }
    if (!inv || (s.status !== 'past_due' && s.status !== 'pending')) {
      return err(409, 'NOT_A_MEMBER', 'There’s nothing to pay right now.');
    }
    const orderId = await this.ensureOrder(s, inv);
    await this.persist();
    const order = (await this.options.orders.orderView(orderId))!;
    return ok({ subscription: await this.view(s), order });
  }

  /** POST /v1/me/subscriptions/{id}/update-card: the provider's hosted card page (no card details here). */
  async updateCard(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<CardUpdateStart>> {
    const ctx = await this.mine(authorization, id);
    if (ctx.error) return ctx.error;
    const s = ctx.s!;
    if (!['active', 'past_due', 'cancelled_active'].includes(s.status)) {
      return err(409, 'NOT_A_MEMBER', 'This membership has ended. Re-join to start again.');
    }
    return ok({
      checkoutUrl: `${MOCK_CHECKOUT_ORIGIN}/card/${s.id}`,
      returnUrl: `nexahub://memberships/card?subscription=${s.id}`,
      expiresAt: iso(this.now() + 30 * 60_000)!,
    });
  }

  /** Mock checkout: the card page finished (`saved`) or was closed. A past-due invoice is charged at once. */
  async completeCardUpdate(subscriptionId: string, saved: boolean) {
    await this.ensureLoaded();
    const s = this.db.subs[subscriptionId];
    if (!s || !saved) return null;
    s.method = 'card';
    s.cardLast4 = '1881';
    s.nextOutcome = 'success';
    this.history(s, 'Card updated', 'fan');
    s.version += 1;
    const inv = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
    if (s.status === 'past_due' && inv) await this.chargeCard(s, inv, 'success');
    await this.persist();
    return this.view(s);
  }

  /** GET /v1/me/subscriptions/{id}/invoices */
  async invoices(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<SubscriptionInvoice[]>> {
    const ctx = await this.mine(authorization, id);
    if (ctx.error) return ctx.error;
    return ok(this.invoicesOf(id).map((i) => this.invoiceView(i)));
  }

  /** GET /v1/me/subscriptions/{id}/cycles (R9 retainers): each paid month is a service order. */
  async cycles(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<RetainerCycle[]>> {
    const ctx = await this.mine(authorization, id);
    if (ctx.error) return ctx.error;
    return ok(ctx.s!.service ? await this.retainerOrders!.cyclesOf(id) : []);
  }

  // ── Creator: tiers ────────────────────────────────────────────────────────

  private async seller(authorization: string | undefined) {
    await this.tick();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!this.on()) return { error: this.unavailable() };
    if (!user.roles.includes('seller')) {
      return { error: err(403, 'NOT_SELLER', 'Start selling first to offer memberships.') };
    }
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    if (!store) return { error: err(409, 'STORE_REQUIRED', 'Set up your store first.') };
    return { user, store };
  }

  private ownTierView(t: TierRecord): OwnTier {
    const members = this.subsOfStore(t.storeSlug).filter((s) => s.tierId === t.id && hasAccess(s));
    const older = members.filter((s) => s.priceKobo !== t.priceKobo);
    const fee = platformFeeKobo(t.priceKobo);
    return {
      ...this.tierView(t),
      state: t.state,
      version: t.version,
      memberCount: members.length,
      youReceive: money(t.priceKobo - fee),
      feeLabel: `${FEE_LABEL} per payment`,
      priceNote: older.length
        ? `${older.length} ${older.length === 1 ? 'member keeps' : 'members keep'} an earlier price until they change tier.`
        : null,
    };
  }

  private tierPage(storeSlug: string): OwnTierPage {
    const all = Object.values(this.db.tiers)
      .filter((t) => t.storeSlug === storeSlug)
      .sort((a, b) =>
        a.state === b.state ? a.position - b.position : a.state === 'live' ? -1 : 1,
      );
    return {
      data: all.map((t) => this.ownTierView(t)),
      nextCursor: null,
      maxLiveTiers: MAX_LIVE_TIERS,
      minimumPrice: money(TIER_MIN_PRICE_KOBO),
      showSubscriberCount: this.db.settings[storeSlug]?.showSubscriberCount ?? true,
    };
  }

  /** GET /v1/me/store/tiers */
  async myTiers(authorization: string | undefined): Promise<MockResult<OwnTierPage>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    return ok(this.tierPage(ctx.store.slug));
  }

  private tierProblem(body: Record<string, unknown>, partial: boolean): MockResult<never> | null {
    const { name, price, description, benefits } = body as {
      name?: unknown;
      price?: { amountKobo?: unknown };
      description?: unknown;
      benefits?: unknown;
    };
    if (!partial || name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 40) {
        return err(400, 'VALIDATION_ERROR', 'Give the tier a name (up to 40 characters).');
      }
    }
    if (!partial || price !== undefined) {
      const kobo = price?.amountKobo;
      if (typeof kobo !== 'number' || !Number.isSafeInteger(kobo)) {
        return err(400, 'VALIDATION_ERROR', 'Set a monthly price.');
      }
      if (kobo < TIER_MIN_PRICE_KOBO) {
        return err(
          400,
          'PRICE_BELOW_MINIMUM',
          `The lowest monthly price is ${naira(TIER_MIN_PRICE_KOBO)}.`,
          {
            minimum: money(TIER_MIN_PRICE_KOBO),
          },
        );
      }
      if (kobo > TIER_MAX_PRICE_KOBO) {
        return err(
          400,
          'VALIDATION_ERROR',
          `The highest monthly price is ${naira(TIER_MAX_PRICE_KOBO)}.`,
        );
      }
    }
    if (
      description !== undefined &&
      (typeof description !== 'string' || description.length > 500)
    ) {
      return err(400, 'VALIDATION_ERROR', 'Descriptions can be up to 500 characters.');
    }
    if (benefits !== undefined) {
      if (
        !Array.isArray(benefits) ||
        benefits.length > 8 ||
        benefits.some((b) => typeof b !== 'string' || !b.trim() || b.trim().length > 80)
      ) {
        return err(400, 'VALIDATION_ERROR', 'Up to 8 benefits, each up to 80 characters.');
      }
    }
    return null;
  }

  /** POST /v1/me/store/tiers */
  async createTier(
    authorization: string | undefined,
    body: Record<string, unknown> | undefined,
  ): Promise<MockResult<OwnTier>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const problem = this.tierProblem(body ?? {}, false);
    if (problem) return problem;
    const live = this.liveTiers(ctx.store.slug);
    if (live.length >= MAX_LIVE_TIERS) {
      return err(
        409,
        'TIER_LIMIT_REACHED',
        `You can have up to ${MAX_LIVE_TIERS} live tiers. Archive one to add another.`,
      );
    }
    const b = body as {
      name: string;
      price: { amountKobo: number };
      description?: string;
      benefits?: string[];
    };
    const t: TierRecord = {
      id: this.id('tier'),
      storeSlug: ctx.store.slug,
      name: b.name.trim(),
      priceKobo: b.price.amountKobo,
      description: b.description?.trim() ?? '',
      benefits: (b.benefits ?? []).map((x) => x.trim()),
      position: (live.at(-1)?.position ?? 0) + 1,
      state: 'live',
      version: 1,
      createdAt: this.now(),
    };
    this.db.tiers[t.id] = t;
    await this.persist();
    return ok(this.ownTierView(t), 201);
  }

  private ownTier(storeSlug: string, id: string) {
    const t = this.db.tiers[id];
    return t && t.storeSlug === storeSlug ? t : null;
  }

  /** PATCH /v1/me/store/tiers/{id}: a new price is for new joiners (R3-3), after a confirm. */
  async updateTier(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown> | undefined,
  ): Promise<MockResult<OwnTier>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const t = this.ownTier(ctx.store.slug, id);
    if (!t) return err(404, 'NOT_FOUND', 'We couldn’t find that tier.');
    const b = (body ?? {}) as {
      expectedVersion?: number;
      name?: string;
      price?: { amountKobo: number };
      description?: string;
      benefits?: string[];
      confirmPriceChange?: boolean;
    };
    if (b.expectedVersion !== t.version) {
      return err(
        409,
        'VERSION_CONFLICT',
        'This tier changed somewhere else. Reload and try again.',
      );
    }
    const problem = this.tierProblem(b, true);
    if (problem) return problem;
    const priceChange = b.price !== undefined && b.price.amountKobo !== t.priceKobo;
    if (priceChange && t.state !== 'live') {
      return err(409, 'TIER_ARCHIVED', 'Archived tiers keep their price.');
    }
    if (priceChange) {
      const members = this.subsOfStore(t.storeSlug).filter(
        (s) => s.tierId === t.id && hasAccess(s),
      ).length;
      if (members > 0 && !b.confirmPriceChange) {
        const message = `${members} ${members === 1 ? 'member keeps' : 'members keep'} ${naira(t.priceKobo)} a month until they change tier. New members pay ${naira(b.price!.amountKobo)}.`;
        return err(409, 'TIER_PRICE_CHANGE_CONFIRM', message, { impact: { members, message } });
      }
    }
    if (b.name !== undefined) t.name = b.name.trim();
    if (b.price !== undefined) t.priceKobo = b.price.amountKobo;
    if (b.description !== undefined) t.description = b.description.trim();
    if (b.benefits !== undefined) t.benefits = b.benefits.map((x) => x.trim());
    t.version += 1;
    await this.persist();
    return ok(this.ownTierView(t));
  }

  /** POST /v1/me/store/tiers/{id}/archive: members keep it, nobody new joins (R3-9). */
  async archiveTier(
    authorization: string | undefined,
    id: string,
    body: { expectedVersion?: number; confirm?: boolean } | undefined,
  ): Promise<MockResult<OwnTier>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const t = this.ownTier(ctx.store.slug, id);
    if (!t) return err(404, 'NOT_FOUND', 'We couldn’t find that tier.');
    if (body?.expectedVersion !== t.version) {
      return err(
        409,
        'VERSION_CONFLICT',
        'This tier changed somewhere else. Reload and try again.',
      );
    }
    if (t.state === 'archived') return ok(this.ownTierView(t));
    const members = this.subsOfStore(t.storeSlug).filter(
      (s) => s.tierId === t.id && hasAccess(s),
    ).length;
    if (members > 0 && !body?.confirm) {
      const message = `${members} ${members === 1 ? 'member keeps' : 'members keep'} this tier. Nobody new can join it.`;
      return err(409, 'TIER_ARCHIVE_CONFIRM', message, { impact: { members, message } });
    }
    t.state = 'archived';
    t.version += 1;
    await this.persist();
    return ok(this.ownTierView(t));
  }

  /** PUT /v1/me/store/tiers/order */
  async reorderTiers(
    authorization: string | undefined,
    body: { tierIds?: string[] } | undefined,
  ): Promise<MockResult<OwnTierPage>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const live = this.liveTiers(ctx.store.slug).map((t) => t.id);
    const ids = body?.tierIds ?? [];
    if (
      ids.length !== live.length ||
      new Set(ids).size !== ids.length ||
      ids.some((x) => !live.includes(x))
    ) {
      return err(400, 'VALIDATION_ERROR', 'Send every live tier once, in the new order.');
    }
    ids.forEach((tid, i) => {
      const t = this.db.tiers[tid]!;
      // Order isn't the tier's content: no version bump, so an open edit stays valid.
      t.position = i + 1;
    });
    await this.persist();
    return ok(this.tierPage(ctx.store.slug));
  }

  // ── Creator: members ──────────────────────────────────────────────────────

  /** GET /v1/me/store/subscribers: first name or username only. */
  async subscribers(
    authorization: string | undefined,
    status: string | undefined,
    tierId: string | undefined,
  ): Promise<MockResult<Subscriber[]>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const groups: Record<string, SubscriptionStatus[]> = {
      active: ['active', 'renewing'],
      past_due: ['past_due'],
      cancelled: ['cancelled_active'],
      ended: ['lapsed', 'ended'],
    };
    if (status && !groups[status]) return err(400, 'VALIDATION_ERROR', 'Unknown status filter.');
    const rows = this.subsOfStore(ctx.store.slug)
      .filter((s) => s.status !== 'pending' && s.startedAt !== null)
      .filter((s) => !status || groups[status]!.includes(s.status))
      .filter((s) => !tierId || s.tierId === tierId)
      .sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0));
    return ok(
      rows.map((s) => ({
        subscriptionId: s.id,
        name: s.fanName,
        avatarUrl: null,
        status: s.status,
        tier: { id: s.tierId, name: s.tierName },
        since: iso(s.startedAt)!,
      })),
    );
  }

  /** GET /v1/me/store/subscribers/summary */
  async subscriberSummary(
    authorization: string | undefined,
  ): Promise<MockResult<SubscriberSummary>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    const subs = this.subsOfStore(ctx.store.slug).filter(
      (s) => s.startedAt !== null && s.status !== 'pending',
    );
    const count = (st: SubscriptionStatus[]) => subs.filter((s) => st.includes(s.status)).length;
    const withAccess = subs.filter(hasAccess);
    return ok({
      total: withAccess.length,
      byStatus: {
        active: count(['active', 'renewing']),
        past_due: count(['past_due']),
        cancelled: count(['cancelled_active']),
        ended: count(['lapsed', 'ended']),
      },
      byTier: Object.values(this.db.tiers)
        .filter((t) => t.storeSlug === ctx.store.slug)
        .sort((a, b) => a.position - b.position)
        .map((t) => ({
          tier: { id: t.id, name: t.name },
          count: withAccess.filter((s) => s.tierId === t.id).length,
        })),
      showSubscriberCount: this.db.settings[ctx.store.slug]?.showSubscriberCount ?? true,
    });
  }

  /** PATCH /v1/me/store/membership-settings (R3-14) */
  async updateSettings(
    authorization: string | undefined,
    body: Partial<MembershipSettings> | undefined,
  ): Promise<MockResult<MembershipSettings>> {
    const ctx = await this.seller(authorization);
    if (ctx.error) return ctx.error;
    if (typeof body?.showSubscriberCount !== 'boolean') {
      return err(400, 'VALIDATION_ERROR', 'showSubscriberCount is true or false.');
    }
    this.db.settings[ctx.store.slug] = { showSubscriberCount: body.showSubscriberCount };
    await this.persist();
    return ok({ showSubscriberCount: body.showSubscriberCount });
  }

  // ── Other mocks (analytics, Part B access) ───────────────────────────────

  /** Does this user have access to this creator's members-only content right now? */
  async accessOf(userId: string, storeSlug: string) {
    await this.tick();
    const s = this.subOf(userId, storeSlug);
    return s
      ? {
          subscriptionId: s.id,
          status: s.status,
          canAccess: hasAccess(s),
          tierId: s.tierId,
          startedAt: s.startedAt,
          graceEndsAt: s.status === 'past_due' ? s.graceEndsAt : null,
        }
      : null;
  }

  /** Part B: the creator behind the token (seller with a store, flag on), or the error. */
  async sellerOf(authorization: string | undefined) {
    return this.seller(authorization);
  }

  /** Part B: a tier record (archived ones too: members keep them). */
  tierRecord(id: string): TierRecord | undefined {
    return this.db.tiers[id];
  }

  /** Onboarding (R3): has this creator a live tier yet? (optional checklist item) */
  async hasLiveTier(storeSlug: string) {
    await this.tick();
    return this.liveTiers(storeSlug).length > 0;
  }

  /** Part B: the creator's live tiers, in the creator's order. */
  liveTierViews(storeSlug: string) {
    return this.liveTiers(storeSlug).map((t) => this.tierView(t));
  }

  tierViewOf(t: TierRecord) {
    return this.tierView(t);
  }

  /** Part B (R3-13): members with access right now, including those in grace. */
  async membersWithAccess(storeSlug: string) {
    await this.tick();
    return this.subsOfStore(storeSlug)
      .filter(hasAccess)
      .map((s) => ({ userId: s.userId, tierId: s.tierId, fanName: s.fanName }));
  }

  /** Part B: creators this fan has access to right now (channels, Home). */
  async storesWithAccess(userId: string) {
    await this.tick();
    return Object.values(this.db.subs)
      .filter((s) => s.userId === userId && hasAccess(s) && !s.service)
      .map((s) => s.storeSlug);
  }

  /** F11: access spans and prices per member (no names). */
  async analyticsFacts(storeSlug: string) {
    await this.tick();
    if (!this.on()) return [];
    return this.subsOfStore(storeSlug).map((s) => ({
      priceKobo: s.priceKobo,
      spans: s.spans.map(([a, b]) => [a, b] as [number, number | null]),
    }));
  }

  /** Signature for analytics caches. */
  version() {
    return `${this.db.seq}:${Object.values(this.db.subs).reduce((n, s) => n + s.version, 0)}`;
  }

  // ── Admin (F12) ──────────────────────────────────────────────────────────

  private async adminRow(s: SubRecord): Promise<AdminMembership> {
    const store = await this.storeInfo(s.storeSlug);
    return {
      subscriptionId: s.id,
      fan: { id: s.userId, name: s.fanName },
      creator: { storeSlug: store.slug, name: store.name },
      tierName: s.tierName,
      status: s.status,
      price: money(s.priceKobo),
      since: iso(s.startedAt),
      nextRenewalAt: s.status === 'active' || s.status === 'renewing' ? iso(s.periodEnd) : null,
    };
  }

  async adminUserMemberships(userId: string): Promise<AdminUserMemberships> {
    await this.tick();
    const asFan = await Promise.all(
      Object.values(this.db.subs)
        .filter((s) => s.userId === userId && s.startedAt !== null)
        .map((s) => this.adminRow(s)),
    );
    const store = await this.options.stores.findStoreRecordByOwner(userId);
    if (!store) return { asFan, asCreator: null };
    const tiers = Object.values(this.db.tiers).filter((t) => t.storeSlug === store.slug);
    const subs = this.subsOfStore(store.slug).filter((s) => s.startedAt !== null);
    if (!tiers.length && !subs.length) return { asFan, asCreator: null };
    return {
      asFan,
      asCreator: {
        tiers: tiers
          .sort((a, b) => a.position - b.position)
          .map((t) => ({
            id: t.id,
            name: t.name,
            price: money(t.priceKobo),
            state: t.state,
            members: subs.filter((s) => s.tierId === t.id && hasAccess(s)).length,
          })),
        members: await Promise.all(
          subs
            .sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))
            .slice(0, 20)
            .map((s) => this.adminRow(s)),
        ),
      },
    };
  }

  async adminDetail(id: string): Promise<AdminSubscriptionDetail | null> {
    await this.tick();
    const s = this.db.subs[id];
    if (!s) return null;
    return {
      ...(await this.adminRow(s)),
      version: s.version,
      graceEndsAt: s.status === 'past_due' ? iso(s.graceEndsAt) : null,
      accessEndsAt: s.status === 'cancelled_active' ? iso(s.periodEnd) : null,
      methodType: s.method,
      invoices: this.invoicesOf(s.id).map((i) => this.invoiceView(i)),
      history: [...s.history]
        .sort((a, b) => b.at - a.at)
        .map((h) => ({ at: iso(h.at)!, what: h.what, actor: h.actor })),
      can: { cancel: hasAccess(s) },
    };
  }

  async adminVersion(id: string) {
    await this.ensureLoaded();
    const s = this.db.subs[id];
    return s ? s.version : null;
  }

  /** Admin cancel: at period end (like the fan's) or now (access ends at once). */
  async adminCancel(id: string, when: 'period_end' | 'now') {
    await this.tick();
    const s = this.db.subs[id];
    if (!s || !hasAccess(s)) return null;
    const now = this.now();
    if (when === 'period_end' && (s.status === 'active' || s.status === 'renewing')) {
      s.status = 'cancelled_active';
      s.cancelledAt = now;
      s.pendingChange = null;
      this.voidUpgrade(s);
      this.history(s, 'Cancelled by Nexa (access to the end of the period)', 'admin');
    } else {
      const inv = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
      if (inv && inv.status !== 'paid') {
        inv.status = 'void';
        inv.nextRetryAt = null;
      }
      this.voidUpgrade(s);
      s.status = 'ended';
      s.cancelledAt = now;
      s.endedAt = now;
      s.openInvoiceId = null;
      s.pendingChange = null;
      this.closeSpan(s, now);
      this.history(s, 'Ended by Nexa', 'admin');
    }
    s.version += 1;
    await this.persist();
    return this.adminDetail(id);
  }

  // ── Dev settings (mock only) ──────────────────────────────────────────────

  /** The signed-in user's memberships for the Dev settings renewal tools. */
  async devList(userId: string) {
    await this.tick();
    return Object.values(this.db.subs)
      .filter((s) => s.userId === userId)
      .map((s) => ({
        id: s.id,
        storeSlug: s.storeSlug,
        tierName: s.tierName,
        status: s.status,
        nextOutcome: s.nextOutcome,
      }));
  }

  /** How the next saved-card charge ends. */
  async devSetNextOutcome(id: string, outcome: SavedCardOutcome) {
    await this.ensureLoaded();
    const s = this.db.subs[id];
    if (!s) return false;
    s.nextOutcome = outcome;
    await this.persist();
    return true;
  }

  /** Moves the membership to its next due moment (renewal, retry or lapse) and runs it. */
  async devRenewNow(id: string) {
    await this.ensureLoaded();
    const s = this.db.subs[id];
    if (!s) return null;
    const now = this.now();
    const inv = s.openInvoiceId ? this.db.invoices[s.openInvoiceId] : undefined;
    if (s.status === 'active' || s.status === 'cancelled_active') {
      const shift = s.periodEnd! - now;
      s.periodEnd = now;
      s.periodStart = (s.periodStart ?? now) - shift;
    } else if (s.status === 'past_due' && inv?.status === 'retrying' && inv.nextRetryAt !== null) {
      const shift = inv.nextRetryAt - now;
      inv.periodStart -= shift;
      inv.nextRetryAt = now;
      s.graceEndsAt = (s.graceEndsAt ?? now) - shift;
    } else if (s.status === 'renewing') {
      s.renewingSince = now - SLOW_CHARGE_MS;
    }
    await this.tick();
    return this.view(s);
  }

  /** Ends grace now (the member lapses). */
  async devEndGrace(id: string) {
    await this.ensureLoaded();
    const s = this.db.subs[id];
    if (!s || s.status !== 'past_due') return null;
    s.graceEndsAt = this.now();
    await this.tick();
    return this.view(s);
  }
}
