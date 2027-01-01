import {
  NOTIFICATION_CATALOGUE,
  NOTIFICATION_CATEGORIES,
  type AppNotification,
  type CatalogueEntry,
  type Device,
  type NotificationCategory,
  type NotificationChannel,
  type NotificationEvent,
  type NotificationPreferences,
  type NotificationTarget,
  type UnreadCount,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockChatServer } from '../chat/server';
import type { MockDisputeServer } from '../disputes/server';
import type { MockEarningsServer } from '../earnings/server';
import { mockLog as logger } from '../log';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';

/**
 * Fake notifications backend (F9): the event bus and the worker. Modules publish events here
 * (`publish`); the worker reads the catalogue and the user's preferences and delivers to the
 * inbox, push (the app shows a LOCAL notification in mock mode), email and SMS (recorded only).
 * Every channel decision is written to a log (Dev settings → Notification log).
 *
 * Defaults below are proposals, NOT FINAL (docs/decisions.md).
 */

/** Proposed: sales within 3 hours (and on the same Lagos day) become one item. */
export const SALE_BATCH_HOURS = 3;
/** Proposed: hide amounts in notification text by default (lock screens, shared phones). */
export const HIDE_AMOUNTS_DEFAULT = true;
/** Proposed: email is off by default for these categories (the rest default on). */
const EMAIL_OFF_BY_DEFAULT: NotificationCategory[] = ['sales', 'updates'];

const HOUR = 3_600_000;
const CHANNELS: NotificationChannel[] = ['push', 'in_app', 'email', 'sms'];
const TOKEN = /^(Exponent|Expo)PushToken\[.+\]$/;

export type SkipReason = 'not_allowed' | 'flag_off' | 'opted_out' | 'no_device';

export type DeliveryLogEntry = {
  id: string;
  publishId: string;
  at: string;
  event: NotificationEvent;
  userId: string;
  channel: NotificationChannel;
  result: 'sent' | 'skipped';
  reason: SkipReason | 'mandatory' | null;
  title: string;
  body: string;
};

/** What the app turns into a local notification in mock mode. */
export type MockPush = {
  userId: string;
  deviceIds: string[];
  notificationId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  target: NotificationTarget;
};

/** The facts an event carries. Amounts are kobo from the publishing module. */
export type PublishedEvent = {
  event: NotificationEvent;
  userId: string;
  target: NotificationTarget;
  productTitle?: string;
  buyerFirstName?: string | null;
  amountKobo?: number;
  /** Words for a few events (e.g. which decision). */
  detail?: string;
  /** Chat: who wrote, the message preview, and how many unread from them (batching). */
  senderName?: string;
  preview?: string;
  count?: number;
};

type InboxRecord = AppNotification & {
  userId: string;
  /** Sales batching: the sales in this item and their net total. */
  batch?: { count: number; totalKobo: number; startedAt: number; lagosDay: string };
};

type DeviceRecord = Device & { userId: string; token: string };

type Db = {
  inbox: Record<string, InboxRecord>;
  devices: Record<string, DeviceRecord>;
  /** userId → category → channel → on */
  prefs: Record<
    string,
    Partial<Record<NotificationCategory, Partial<Record<NotificationChannel, boolean>>>>
  >;
  hideAmounts: Record<string, boolean>;
  log: DeliveryLogEntry[];
  seq: number;
  /** Fixture users whose inbox was already seeded (see `seedInbox`). */
  seeded: Record<string, true>;
};

export type MockNotificationServerOptions = {
  auth: MockAuthServer;
  orders?: MockOrderServer;
  earnings?: MockEarningsServer;
  disputes?: MockDisputeServer;
  chat?: MockChatServer;
  persistence: MockPersistence;
  now?: () => number;
  /** Release-module flags (the app's feature flags in mock mode). */
  flagOn?: (flag: NonNullable<CatalogueEntry['flag']>) => boolean;
  /**
   * Start each fixture user's inbox with what already happened in the fixtures (orders, sales,
   * refunds, payouts, chats) instead of empty. The app turns it on; tests leave it off.
   */
  seedInbox?: boolean;
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const naira = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const lagosDay = (ms: number) => new Date(ms + HOUR).toISOString().slice(0, 10);

const fresh = (): Db => ({
  inbox: {},
  devices: {},
  prefs: {},
  hideAmounts: {},
  log: [],
  seq: 1,
  seeded: {},
});

export class MockNotificationServer {
  private db: Db = fresh();
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;

  constructor(private readonly options: MockNotificationServerOptions) {
    this.now = options.now ?? (() => Date.now());
    options.auth.onReset(() => this.reset());
    this.connect();
  }

  // ── The modules that publish (F1, F6, F7, F8) ─────────────────────────────

  private connect() {
    const { auth, orders, earnings, disputes, chat } = this.options;
    chat?.onMessage((m) =>
      this.send({
        event: 'message_received',
        userId: m.toUserId,
        target: { type: 'conversation', id: m.conversationId },
        senderName: m.senderName,
        preview: m.preview,
        count: m.count,
      }),
    );
    auth.onNewDeviceSignIn((userId) =>
      this.send({ event: 'security_new_sign_in', userId, target: { type: 'inbox', id: null } }),
    );
    orders?.onFulfilled((o) =>
      // R15: `ticket_confirmed` says it, with the tickets.
      o.type === 'ticket'
        ? undefined
        : // R3: a renewal is told as `renewal` (an order-paid message for every month is noise).
          o.type === 'subscription' && o.subscription?.kind === 'renewal'
          ? this.send({
              event: 'renewal',
              userId: o.userId,
              target: { type: 'subscription', id: o.subscription.subscriptionId },
              productTitle: `${o.subscription.storeName} membership`,
            })
          : this.send({
              event: 'order_paid',
              userId: o.userId,
              target: { type: 'order', id: o.id },
              productTitle: o.productTitle,
              amountKobo: o.priceKobo,
            }),
    );
    earnings?.onEvent((e) => {
      if (e.type === 'sale') {
        return this.send({
          event: 'sale',
          userId: e.sellerId,
          target: { type: 'sale', id: e.entryId },
          productTitle: e.productTitle,
          buyerFirstName: e.buyerFirstName,
          amountKobo: e.netKobo,
        });
      }
      // Refunds are told through the disputes events; the referral mock listens to these.
      if (e.type === 'refund' || e.type === 'other_sale' || e.type === 'sale_released') return;
      if (e.type === 'bank_account_changed') {
        return this.send({
          event: 'security_bank_account_changed',
          userId: e.sellerId,
          target: { type: 'earnings', id: null },
          detail: e.first ? 'added' : 'changed',
        });
      }
      if (e.type === 'tip') {
        // R1: "New tip" opens the tip detail (amount, message, public or private).
        return this.send({
          event: 'tip_received',
          userId: e.sellerId,
          target: { type: 'tip', id: e.orderId },
          buyerFirstName: e.buyerFirstName,
          amountKobo: e.netKobo,
        });
      }
      return this.send({
        event: e.type,
        userId: e.sellerId,
        target: { type: 'payout', id: e.payoutId },
        amountKobo: e.amountKobo,
      });
    });
    disputes?.onNotify(async (n) => {
      const d = await disputes.record(n.disputeId);
      const facts = d && orders ? await orders.refundFacts(d.orderId) : null;
      const event: NotificationEvent | null = (
        {
          refund_requested: 'refund_requested',
          seller_declined: 'refund_declined',
          escalated: 'refund_escalated',
          decided_no_refund: 'refund_decided',
          closed: 'refund_decided',
          refunded: 'refund_completed',
          refund_failed: 'refund_failed',
          chargeback_opened: 'chargeback_opened',
          chargeback_closed: 'chargeback_closed',
        } as const
      )[n.type];
      await this.send({
        event,
        userId: n.userId,
        target: { type: 'dispute', id: n.disputeId },
        productTitle: facts?.title,
        buyerFirstName: d?.buyerFirstName ?? null,
        amountKobo: n.userId === d?.buyerId ? facts?.priceKobo : facts?.sellerNetKobo,
        detail: n.type,
      });
    });
  }

  private async send(e: PublishedEvent) {
    await this.publish(e);
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...fresh(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = fresh();
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock notifications could not be saved'));
  }

  async reset() {
    this.db = fresh();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  /**
   * Fixture inbox (see `seedInbox`), once per fixture user, the first time their inbox is read
   * (so a phone that already ran the app gets it too): written straight into the inbox (no push, no email, not in
   * the delivery log), with the same words the worker would use. Ages are relative to now so
   * they match the fixtures (Adaeze's sale today, Chidi's refund requests, the 30 Nov payout).
   */
  private async seedFor(userId: string) {
    if (!this.options.seedInbox || this.db.seeded[userId]) return;
    this.db.seeded[userId] = true;
    const now = this.now();
    const add = (e: PublishedEvent, agoMs: number, read: boolean) => {
      if (e.userId !== userId) return;
      const at = now - agoMs;
      const batch =
        e.event === 'sale'
          ? { count: 1, totalKobo: e.amountKobo ?? 0, startedAt: at, lagosDay: lagosDay(at) }
          : undefined;
      const { title, body } = this.words(e, false, batch);
      const item: InboxRecord = {
        id: this.id('ntf'),
        userId: e.userId,
        event: e.event,
        category: NOTIFICATION_CATALOGUE[e.event].category,
        title,
        body,
        target: e.target,
        createdAt: this.iso(at),
        read,
        groupCount: batch ? 1 : null,
        batch,
      };
      this.db.inbox[item.id] = item;
    };
    const DAY = 24 * HOUR;
    const chidi = 'usr_chidi';
    const adaeze = 'usr_adaeze';
    add(
      {
        event: 'message_received',
        userId: chidi,
        target: { type: 'conversation', id: 'cnv_fx_adaeze' },
        senderName: 'Adaeze Prints',
        preview: 'Sorry about that! Try opening it with the Files app.',
      },
      8 * HOUR,
      false,
    );
    add(
      {
        event: 'refund_escalated',
        userId: chidi,
        target: { type: 'dispute', id: 'dsp_fx_review' },
        productTitle: 'Gele Tying Tutorial Bundle',
      },
      3 * DAY,
      true,
    );
    add(
      {
        event: 'order_paid',
        userId: chidi,
        target: { type: 'order', id: 'ord_fx_c_inside' },
        productTitle: 'Adire Textile Mockups',
        amountKobo: 300_000,
      },
      2 * DAY,
      true,
    );
    add(
      {
        event: 'refund_completed',
        userId: chidi,
        target: { type: 'dispute', id: 'dsp_fx_refunded' },
        productTitle: 'Fashion Business OS',
        amountKobo: 800_000,
      },
      6 * DAY,
      true,
    );
    add(
      {
        event: 'sale',
        userId: adaeze,
        target: { type: 'earnings', id: null },
        productTitle: 'Adire Textile Mockups',
        buyerFirstName: 'Emeka',
        amountKobo: 284_000,
      },
      2 * HOUR,
      false,
    );
    add(
      {
        event: 'refund_requested',
        userId: adaeze,
        target: { type: 'dispute', id: 'dsp_fx_waiting' },
        productTitle: 'Bridal Party Pattern Set (private clients)',
        buyerFirstName: 'Chidi',
      },
      11 * HOUR,
      false,
    );
    add(
      {
        event: 'message_received',
        userId: adaeze,
        target: { type: 'conversation', id: 'cnv_fx_adaeze' },
        senderName: 'Chidi',
        preview: 'Hi! The ZIP for the Bridal Party set says it’s damaged when I open it.',
      },
      9 * HOUR,
      true,
    );
    add(
      {
        event: 'payout_paid',
        userId: adaeze,
        target: { type: 'earnings', id: null },
        amountKobo: 10_903_810,
      },
      8 * DAY,
      true,
    );
    await this.persist();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  private iso(ms = this.now()) {
    return new Date(ms).toISOString();
  }

  // ── Preferences ───────────────────────────────────────────────────────────

  private flagOn(entry: CatalogueEntry) {
    return !entry.flag || (this.options.flagOn?.(entry.flag) ?? false);
  }

  private visibleEvents(category: NotificationCategory) {
    return (Object.entries(NOTIFICATION_CATALOGUE) as [NotificationEvent, CatalogueEntry][])
      .filter(([, e]) => e.category === category && this.flagOn(e))
      .map(([event, e]) => ({ event, ...e }));
  }

  /** A category's channel is locked when every visible event in it locks that channel. */
  private lockOf(category: NotificationCategory, channel: NotificationChannel) {
    const events = this.visibleEvents(category);
    const locked = events.length > 0 && events.every((e) => e.locked.includes(channel));
    if (!locked) return null;
    if (category === 'security') return 'Security alerts are always on.';
    if (category === 'payouts') return 'Payout alerts are always on.';
    if (category === 'orders' && channel === 'email') return 'Receipts are always emailed.';
    return 'Everything stays in your inbox.';
  }

  private enabled(userId: string, category: NotificationCategory, channel: NotificationChannel) {
    const set = this.db.prefs[userId]?.[category]?.[channel];
    if (set !== undefined) return set;
    return !(channel === 'email' && EMAIL_OFF_BY_DEFAULT.includes(category));
  }

  private hide(userId: string) {
    return this.db.hideAmounts[userId] ?? HIDE_AMOUNTS_DEFAULT;
  }

  private prefsView(userId: string): NotificationPreferences {
    return {
      categories: NOTIFICATION_CATEGORIES.filter((c) => this.visibleEvents(c).length > 0).map(
        (category) => {
          const allowed = new Set(this.visibleEvents(category).flatMap((e) => e.channels));
          return {
            category,
            channels: CHANNELS.filter((ch) => allowed.has(ch)).map((channel) => {
              const lockReason = this.lockOf(category, channel);
              return {
                channel,
                enabled: lockReason ? true : this.enabled(userId, category, channel),
                locked: !!lockReason,
                lockReason,
              };
            }),
          };
        },
      ),
      hideAmounts: this.hide(userId),
    };
  }

  // ── The worker ────────────────────────────────────────────────────────────

  /** Words for an event, with or without figures. */
  private words(e: PublishedEvent, hide: boolean, batch?: InboxRecord['batch']) {
    const amount = e.amountKobo !== undefined && !hide ? naira(e.amountKobo) : null;
    const product = e.productTitle ?? 'your order';
    const buyer = e.buyerFirstName ?? 'A buyer';
    switch (e.event) {
      case 'sale':
        if (batch && batch.count > 1) {
          return {
            title: `${batch.count} sales today`,
            body: hide ? 'Tap to see your earnings.' : `${naira(batch.totalKobo)} so far today.`,
          };
        }
        return {
          title: 'You made a sale',
          body: amount
            ? `${buyer} bought ${product}. You get ${amount}.`
            : `${buyer} bought ${product}.`,
        };
      case 'order_paid':
        return { title: 'Your purchase is ready', body: `${product} is in your library.` };
      case 'payout_paid':
        return {
          title: 'Payout sent',
          body: amount
            ? `${amount} is on its way to your bank.`
            : 'Your payout is on its way to your bank.',
        };
      case 'payout_failed':
        return {
          title: 'Payout didn’t go through',
          body: `The bank returned ${amount ?? 'your payout'}. We’ll try again.`,
        };
      case 'payout_frozen':
        return {
          title: 'Payout paused',
          body: 'Two attempts were returned by the bank. Our team will contact you.',
        };
      case 'refund_requested':
        return {
          title: 'Refund request',
          body: `${buyer} asked for a refund on ${product}. Please answer within 48 hours.`,
        };
      case 'refund_declined':
        return {
          title: 'Refund request declined',
          body: `The seller declined your request for ${product}. You can ask Nexa to review it.`,
        };
      case 'refund_escalated':
        return { title: 'Nexa is reviewing a request', body: `${product}: Nexa will decide.` };
      case 'refund_decided':
        return {
          title: e.detail === 'closed' ? 'Request closed' : 'Nexa decided',
          body:
            e.detail === 'closed' ? `${product}: the request is closed.` : `${product}: no refund.`,
        };
      case 'refund_completed':
        return {
          title: 'Refund done',
          body: amount ? `${product} was refunded (${amount}).` : `${product} was refunded.`,
        };
      case 'refund_failed':
        return { title: 'Refund delayed', body: `${product}: we’re retrying the refund.` };
      case 'chargeback_opened':
        return {
          title: 'Bank dispute opened',
          body: `The buyer’s bank is disputing the payment for ${product}.`,
        };
      case 'chargeback_closed':
        return { title: 'Bank dispute closed', body: `${product}: the bank decided.` };
      case 'security_new_sign_in':
        return {
          title: 'New sign-in',
          body: 'Your account was just used on a new phone. If this wasn’t you, sign out everywhere now.',
        };
      case 'security_bank_account_changed':
        return {
          title: e.detail === 'added' ? 'Bank account added' : 'Bank account changed',
          body: 'Payouts will go to this account. If this wasn’t you, contact support now.',
        };
      case 'tip_received':
        return {
          title: 'You got a tip',
          body: amount ? `${buyer} tipped you ${amount}.` : `${buyer} tipped you.`,
        };
      case 'referral_earning':
        return {
          title: 'Referral earning',
          body: amount ? `You earned ${amount} from a referral.` : 'You earned from a referral.',
        };
      case 'renewal':
        return { title: 'Membership renewed', body: `${product} renewed.` };
      case 'drop':
        // R3: the post's title (a members' post title is hidden with "Hide amounts").
        return {
          title: `New post from ${product}`,
          body: hide || !e.preview ? `${product} posted something new.` : e.preview,
        };
      case 'review':
        return { title: 'New review', body: `${buyer} reviewed ${product}.` };
      // R11: neutral words only; never a rating ask or anything in return.
      case 'review_request':
        return { title: 'How was it?', body: `Tell others what you thought of ${product}.` };
      case 'review_reply':
        return { title: 'The seller replied', body: `${product} replied to your review.` };
      case 'badge_update':
        return { title: 'Your badges', body: e.detail ?? 'Your badges changed.' };
      case 'student_id_decided':
        // R7: no reason, email or ID details here; the screen has them.
        return e.detail === 'approved'
          ? {
              title: 'You’re a verified student',
              body: `Your ${e.productTitle ?? 'student'} badge is on. Tap to see it.`,
            }
          : {
              title: 'We couldn’t confirm your student ID',
              body: 'Tap to see why and what to do next.',
            };
      case 'level_up':
        return {
          title: e.detail ? `You’re ${e.detail}` : 'You levelled up',
          body: 'Your new Earner level is on your store. Tap to see it and share your card.',
        };
      // R12 Part B.
      case 'challenge_started':
        return { title: `${product} has started`, body: 'Your sales count from now. Good luck.' };
      case 'challenge_progress':
        return { title: product, body: e.detail ?? 'You’re getting closer.' };
      case 'challenge_won':
        return { title: `You won ${product}`, body: `Your reward: ${e.detail ?? 'see it now'}.` };
      case 'reward_shipped':
        return {
          title: `Your ${product} is on the way`,
          body: e.detail ?? 'Tap to follow it.',
        };
      // R14: `productTitle` is the campaign; `detail` is the server's sentence. No amounts.
      case 'campaign_reviewed':
        return { title: `Nexa reviewed ${product}`, body: e.detail ?? 'Tap to see the result.' };
      case 'campaign_live':
        return { title: `${product} is live`, body: 'Clippers can post for it now.' };
      case 'campaign_submission':
        return { title: 'New post to check', body: `${e.detail ?? 'A clipper'} · ${product}` };
      case 'campaign_deadline':
        return {
          title: 'A post is waiting for you',
          body: e.detail ?? `Decide on it soon, or Nexa will decide for ${product}.`,
        };
      case 'submission_decided':
        return { title: product, body: e.detail ?? 'There’s a decision on your post.' };
      case 'social_account_checked':
        return { title: 'Your social account', body: e.detail ?? 'We checked your account.' };
      case 'campaign_budget_low':
        return { title: `${product}: budget running low`, body: 'Less than 20% is left.' };
      case 'campaign_budget_exhausted':
        return {
          title: `${product}: budget fully committed`,
          body: 'No new posts for now. Approved posts are still tracked.',
        };
      case 'campaign_ended':
        return { title: `${product} has ended`, body: e.detail ?? 'Tap to see how it went.' };
      case 'submission_update':
        return { title: product, body: e.detail ?? 'There’s news about your post.' };
      case 'campaign_settled':
        return { title: `${product} is closed`, body: e.detail ?? 'Tap to see the statement.' };
      case 'brand_reviewed':
        return { title: 'Your brand account', body: e.detail ?? 'We checked your details.' };
      // R15: `productTitle` is the event; `detail` is the server's sentence. No amounts.
      case 'ticket_confirmed':
        return { title: `You’re going to ${product}`, body: e.detail ?? 'Tap to see your ticket.' };
      case 'ticket_transfer':
        return { title: product, body: e.detail ?? 'There’s news about a ticket transfer.' };
      case 'event_reminder':
        return { title: `${product} is coming up`, body: e.detail ?? 'Your ticket is ready.' };
      case 'event_reviewed':
        return { title: `Nexa reviewed ${product}`, body: e.detail ?? 'Tap to see the result.' };
      case 'event_sale':
        return {
          title: 'New tickets sold',
          body: `${e.detail ?? 'Someone is coming'} · ${product}`,
        };
      case 'event_sold_out':
        return { title: product, body: e.detail ?? 'A ticket type is sold out.' };
      case 'event_updated':
        return { title: `News about ${product}`, body: e.detail ?? 'Tap to see what changed.' };
      case 'event_postponed':
        return { title: `${product} is moving`, body: e.detail ?? 'Your ticket stays valid.' };
      case 'event_cancelled':
        return {
          title: `${product} is cancelled`,
          body: e.detail ?? 'Tap to see what happens now.',
        };
      case 'ticket_refunded':
        return {
          title: `Your ${product} refund`,
          body: e.detail ?? 'It’s on its way back to you.',
        };
      case 'event_join_ready':
        return { title: `${product} starts soon`, body: e.detail ?? 'The link is in your ticket.' };
      case 'event_early_payout':
        return { title: `Early payout: ${product}`, body: e.detail ?? 'Tap to see it.' };
      case 'event_check_in_summary':
        return { title: `${product} is over`, body: e.detail ?? 'See who came.' };
      case 'event_settled':
        return { title: `${product} is settled`, body: e.detail ?? 'Tap to see the statement.' };
      case 'event_staff':
        return {
          title: `Help at the door: ${product}`,
          body: e.detail ?? 'You can check tickets.',
        };
      case 'event_scan_conflict':
        return {
          title: `Check the door: ${product}`,
          body: e.detail ?? 'A ticket was used twice.',
        };
      case 'airdrop_received':
        return {
          title: 'Nexa sent you money',
          body: amount
            ? `${amount} for ${e.detail ?? 'being an Earner'}. It’s in your Earnings.`
            : 'It’s in your Earnings.',
        };
      // Onboarding nudges (proposed): day 1 and day 3 for a waiting draft, day 2 with no store.
      case 'draft_waiting':
        return e.count && e.count > 1
          ? {
              title: 'Your store is one step from selling',
              body: 'Publish your draft and share your link.',
            }
          : {
              title: 'Your draft is almost ready',
              body: `Finish “${e.productTitle ?? 'your product'}” in a minute.`,
            };
      case 'setup_left':
        return {
          title: `${e.detail ?? 'A few'} steps left`,
          body: 'Finish setting up your store.',
        };
      // Referrals and ambassadors (R8, proposed).
      case 'referral_signed_up':
        return {
          title: 'Someone joined with your code',
          body: `${e.senderName ?? 'Someone'} just joined Nexa with your referral code.`,
        };
      case 'referral_verified':
        return {
          title: 'Your referral is verified',
          body: `${e.senderName ?? 'Your referral'} listed a product or made a purchase.`,
        };
      case 'referral_rejected':
        return {
          title: 'A referral couldn’t be counted',
          body: 'One of your referrals didn’t meet the programme terms.',
        };
      case 'ambassador_statement':
        return {
          title: 'Your ambassador statement is ready',
          body: e.detail
            ? `Your ${e.detail} statement is ready.`
            : 'Your monthly statement is ready.',
        };
      // R2 (proposed): `detail` is the import's server summary ("47 drafts, 3 skipped").
      case 'import_finished':
        return {
          title: 'Your import is ready',
          body: e.detail
            ? `${e.detail}. Finish your products to publish them.`
            : 'Finish your products to publish them.',
        };
      case 'import_failed':
        return {
          title: 'Your import didn’t finish',
          body: 'Open it to see what happened and try again.',
        };
      // R3 (proposed): `productTitle` is the creator's store; `detail` is the server's sentence
      // (dates, what still works, the one thing to do). Failure first, never shaming.
      case 'renewal_upcoming':
        return {
          title: 'Membership renewal',
          body: e.detail ?? `Your ${product} membership renews soon.`,
        };
      case 'renewal_failed':
        return {
          title: 'Payment didn’t go through',
          body: e.detail ?? `You still have ${product}. Pay now to keep it.`,
        };
      case 'grace_ending':
        return {
          title: `Last day to keep your ${/\bretainer\b/.test(e.detail ?? '') ? 'retainer' : 'membership'}`,
          body: e.detail ?? `Pay today to keep ${product}. It takes a minute.`,
        };
      case 'membership_ended':
        return {
          title: /\bretainer\b/.test(e.detail ?? '') ? 'Retainer ended' : 'Membership ended',
          body: e.detail ?? `Your ${product} membership ended. You can re-join any time.`,
        };
      case 'new_member':
        return {
          title: 'New member',
          body: `${buyer} joined ${e.detail ?? 'your membership'}.`,
        };
      case 'broadcast':
        return {
          title: product,
          body: hide ? 'Sent a new update.' : (e.preview ?? 'Sent a new update.'),
        };
      // R4 (proposed): `productTitle` is the item (and variant); `detail` the server's line.
      case 'low_stock':
        return {
          title: 'Running low',
          body: e.detail ?? `${product} is running low. Add stock so you don’t miss sales.`,
        };
      case 'out_of_stock':
        return {
          title: 'Sold out',
          body: e.detail ?? `${product} is sold out. Add stock to sell it again.`,
        };
      case 'back_in_stock':
        return {
          title: 'Back in stock',
          body: `${product} is back. It may go quickly.`,
        };
      // R5 (proposed): `productTitle` is the order's first item; `detail` the server's sentence
      // (what happened and the one thing to do).
      case 'physical_order_new':
        return {
          title: 'New order',
          body: e.detail ?? `${buyer} ordered ${product}. Accept it within 24 hours.`,
        };
      case 'physical_accept_reminder':
        return {
          title: 'Order waiting for you',
          body: e.detail ?? `Accept ${buyer}’s order for ${product} soon or it will be cancelled.`,
        };
      case 'physical_funds_released':
        return {
          title: 'Money released',
          body: e.detail ?? `${buyer} got ${product}. The money is now available.`,
        };
      case 'physical_order_update':
        return {
          title: 'Order update',
          body: e.detail ?? `There’s news about your order for ${product}.`,
        };
      case 'return_requested':
        return {
          title: 'Return requested',
          body: e.detail ?? `${buyer} asked to return ${product}. Reply within 48 hours.`,
        };
      // R9 (proposed): `productTitle` is the service; `detail` the server's sentence.
      case 'service_order_new':
        return {
          title: 'New service order',
          body: e.detail ?? `${buyer} ordered ${product}. They’ll send the brief next.`,
        };
      case 'service_requirements_submitted':
        return {
          title: 'Brief received',
          body: e.detail ?? `${buyer} sent the brief for ${product}. The clock has started.`,
        };
      case 'service_requirements_reminder':
        return {
          title: 'Send your brief',
          body: e.detail ?? `The seller starts ${product} when you send the brief.`,
        };
      case 'service_delivered':
        return {
          title: 'Your order was delivered',
          body: e.detail ?? `Check ${product} and approve it, or ask for changes.`,
        };
      case 'service_revision_requested':
        return {
          title: 'Changes requested',
          body: e.detail ?? `${buyer} asked for changes to ${product}.`,
        };
      case 'service_auto_approve_soon':
        return {
          title: 'Approves in 24 hours',
          body: e.detail ?? `${product} approves itself in 24 hours if there’s no problem.`,
        };
      case 'service_released':
        return {
          title: 'Money released',
          body: e.detail ?? `${buyer} approved ${product}. The money is now available.`,
        };
      case 'service_cancelled':
        return { title: 'Order cancelled', body: e.detail ?? `${product} was cancelled.` };
      case 'message_received': {
        const who = e.senderName ?? 'Someone';
        if (e.count && e.count > 1) return { title: who, body: `${who} sent ${e.count} messages.` };
        // "Hide amounts" also hides chat previews on the lock screen.
        return {
          title: who,
          body: hide ? 'Sent you a message.' : (e.preview ?? 'Sent you a message.'),
        };
      }
    }
  }

  private pushListeners: ((p: MockPush) => void)[] = [];

  /** Mock mode: the app shows these as local notifications on the phone. */
  onPush(listener: (p: MockPush) => void) {
    this.pushListeners.push(listener);
  }

  /** The bus: one event in, the worker decides every channel, everything logged. */
  async publish(e: PublishedEvent) {
    await this.ensureLoaded();
    const entry = NOTIFICATION_CATALOGUE[e.event];
    const hide = this.hide(e.userId);
    const publishId = this.id('pub');
    const now = this.now();

    // Batching: a sale joins today's open sales item if it is recent enough.
    let item: InboxRecord | undefined;
    let batch: InboxRecord['batch'];
    if (e.event === 'sale') {
      item = Object.values(this.db.inbox).find(
        (n) =>
          n.userId === e.userId &&
          n.event === 'sale' &&
          n.batch &&
          n.batch.lagosDay === lagosDay(now) &&
          now - n.batch.startedAt <= SALE_BATCH_HOURS * HOUR,
      );
      batch = item?.batch
        ? {
            ...item.batch,
            count: item.batch.count + 1,
            totalKobo: item.batch.totalKobo + (e.amountKobo ?? 0),
          }
        : { count: 1, totalKobo: e.amountKobo ?? 0, startedAt: now, lagosDay: lagosDay(now) };
    }
    const { title, body } = this.words(e, hide, batch);
    const target: NotificationTarget =
      batch && batch.count > 1 ? { type: 'earnings', id: null } : e.target;

    const decide = (channel: NotificationChannel) => {
      if (!entry.channels.includes(channel)) return { sent: false, reason: 'not_allowed' as const };
      if (!this.flagOn(entry)) return { sent: false, reason: 'flag_off' as const };
      if (entry.locked.includes(channel)) return { sent: true, reason: 'mandatory' as const };
      if (!this.enabled(e.userId, entry.category, channel)) {
        return { sent: false, reason: 'opted_out' as const };
      }
      return { sent: true, reason: null };
    };

    const devices = Object.values(this.db.devices).filter((d) => d.userId === e.userId);
    let notificationId: string | null = null;
    // The inbox first, so the push carries the inbox item's id.
    for (const channel of ['in_app', 'push', 'email', 'sms'] as const) {
      let { sent, reason } = decide(channel) as {
        sent: boolean;
        reason: DeliveryLogEntry['reason'];
      };
      if (sent && channel === 'push' && devices.length === 0) {
        sent = false;
        reason = 'no_device';
      }
      if (sent && channel === 'in_app') {
        if (item) {
          Object.assign(item, { title, body, target, read: false, createdAt: this.iso(now) });
          item.batch = batch;
          item.groupCount = batch!.count;
        } else {
          item = {
            id: this.id('ntf'),
            userId: e.userId,
            event: e.event,
            category: entry.category,
            title,
            body,
            target,
            createdAt: this.iso(now),
            read: false,
            groupCount: batch ? batch.count : null,
            batch,
          };
          this.db.inbox[item.id] = item;
        }
        notificationId = item.id;
      }
      this.db.log.push({
        id: this.id('log'),
        publishId,
        at: this.iso(now),
        event: e.event,
        userId: e.userId,
        channel,
        result: sent ? 'sent' : 'skipped',
        reason,
        title,
        body,
      });
      if (sent && channel === 'push') {
        const push: MockPush = {
          userId: e.userId,
          deviceIds: devices.map((d) => d.id),
          notificationId: notificationId ?? publishId,
          category: entry.category,
          title,
          body,
          target,
        };
        for (const listener of this.pushListeners) listener(push);
      }
    }
    await this.persist();
    return publishId;
  }

  // ── Endpoints ─────────────────────────────────────────────────────────────

  private async user(authorization: string | undefined) {
    await this.ensureLoaded();
    return this.options.auth.resolveUser(authorization);
  }

  private view(n: InboxRecord): AppNotification {
    return {
      id: n.id,
      event: n.event,
      category: n.category,
      title: n.title,
      body: n.body,
      target: n.target,
      createdAt: n.createdAt,
      read: n.read,
      groupCount: n.groupCount,
    };
  }

  private unread(userId: string): UnreadCount {
    return {
      count: Object.values(this.db.inbox).filter((n) => n.userId === userId && !n.read).length,
    };
  }

  /** GET /v1/notifications (unpaginated here; the route paginates). */
  async list(authorization: string | undefined): Promise<MockResult<AppNotification[]>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    await this.seedFor(user.id);
    return ok(
      Object.values(this.db.inbox)
        .filter((n) => n.userId === user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
        .map((n) => this.view(n)),
    );
  }

  /** GET /v1/notifications/unread-count (proposed) */
  async unreadCount(authorization: string | undefined): Promise<MockResult<UnreadCount>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    await this.seedFor(user.id);
    return ok(this.unread(user.id));
  }

  /** POST /v1/notifications/{id}/read (proposed) */
  async markRead(authorization: string | undefined, id: string): Promise<MockResult<UnreadCount>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const n = this.db.inbox[id];
    if (!n || n.userId !== user.id) return err(404, 'NOT_FOUND', 'We couldn’t find that.');
    n.read = true;
    await this.persist();
    return ok(this.unread(user.id));
  }

  /** POST /v1/notifications/read-all (proposed) */
  async markAllRead(authorization: string | undefined): Promise<MockResult<UnreadCount>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    for (const n of Object.values(this.db.inbox)) if (n.userId === user.id) n.read = true;
    await this.persist();
    return ok(this.unread(user.id));
  }

  /** POST /v1/devices */
  async registerDevice(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<Device>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const token = typeof body.expoPushToken === 'string' ? body.expoPushToken : '';
    if (!TOKEN.test(token)) {
      return err(400, 'DEVICE_TOKEN_INVALID', 'This isn’t a valid push token.');
    }
    if (body.platform !== 'ios' && body.platform !== 'android') {
      return err(400, 'VALIDATION_ERROR', 'platform must be ios or android.');
    }
    const appVersion = typeof body.appVersion === 'string' ? body.appVersion : 'unknown';
    // One token, one person: registering it again moves it to this account.
    let d = Object.values(this.db.devices).find((x) => x.token === token);
    if (d) {
      Object.assign(d, { userId: user.id, platform: body.platform, appVersion });
    } else {
      d = {
        id: this.id('dvc'),
        userId: user.id,
        token,
        platform: body.platform,
        appVersion,
        createdAt: this.iso(),
      };
      this.db.devices[d.id] = d;
    }
    await this.persist();
    return ok(
      { id: d.id, platform: d.platform, appVersion: d.appVersion, createdAt: d.createdAt },
      201,
    );
  }

  /** DELETE /v1/devices/{id} (proposed) */
  async removeDevice(authorization: string | undefined, id: string): Promise<MockResult<null>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (this.db.devices[id]?.userId === user.id) {
      delete this.db.devices[id];
      await this.persist();
    }
    return { status: 204, body: null };
  }

  /** GET /v1/notification-preferences (proposed) */
  async getPreferences(
    authorization: string | undefined,
  ): Promise<MockResult<NotificationPreferences>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    return ok(this.prefsView(user.id));
  }

  /** PATCH /v1/notification-preferences */
  async updatePreferences(
    authorization: string | undefined,
    body: Record<string, unknown>,
  ): Promise<MockResult<NotificationPreferences>> {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const changes = Array.isArray(body.changes) ? (body.changes as unknown[]) : [];
    const valid: {
      category: NotificationCategory;
      channel: NotificationChannel;
      enabled: boolean;
    }[] = [];
    for (const c of changes) {
      const { category, channel, enabled } = (c ?? {}) as Record<string, unknown>;
      const view = this.prefsView(user.id).categories.find((x) => x.category === category);
      const ch = view?.channels.find((x) => x.channel === channel);
      if (!view || !ch || typeof enabled !== 'boolean') {
        return err(400, 'VALIDATION_ERROR', 'Unknown category or channel.');
      }
      if (ch.locked && !enabled) return err(409, 'PREFERENCE_LOCKED', ch.lockReason!);
      valid.push({
        category: category as NotificationCategory,
        channel: channel as NotificationChannel,
        enabled,
      });
    }
    if (body.hideAmounts !== undefined && typeof body.hideAmounts !== 'boolean') {
      return err(400, 'VALIDATION_ERROR', 'hideAmounts must be true or false.');
    }
    for (const c of valid) {
      const prefs = (this.db.prefs[user.id] ??= {});
      (prefs[c.category] ??= {})[c.channel] = c.enabled;
    }
    if (typeof body.hideAmounts === 'boolean') this.db.hideAmounts[user.id] = body.hideAmounts;
    await this.persist();
    return ok(this.prefsView(user.id));
  }

  // ── Dev settings and tests ────────────────────────────────────────────────

  /** Dev → Notification log: every channel decision, newest first. */
  async deliveryLog() {
    await this.ensureLoaded();
    return [...this.db.log].reverse();
  }

  async clearLog() {
    await this.ensureLoaded();
    this.db.log = [];
    await this.persist();
  }

  /** Dev: "Send every event to me" (sample facts; flagged events are logged as skipped). */
  async publishSample(userId: string, event: NotificationEvent) {
    const sample: Record<NotificationEvent, Omit<PublishedEvent, 'event' | 'userId'>> = {
      sale: {
        target: { type: 'sale', id: 'txn_sample' },
        productTitle: 'Adire Textile Mockups',
        buyerFirstName: 'Chidi',
        amountKobo: 284_000,
      },
      tip_received: {
        target: { type: 'tip', id: 'ord_fx_tip_01' },
        buyerFirstName: 'Tolu',
        amountKobo: 50_000,
      },
      referral_earning: { target: { type: 'earnings', id: null }, amountKobo: 25_000 },
      order_paid: {
        target: { type: 'order', id: 'ord_fx_c_inside' },
        productTitle: 'Adire Textile Mockups',
        amountKobo: 300_000,
      },
      renewal: { target: { type: 'inbox', id: null }, productTitle: 'VIP membership' },
      payout_paid: { target: { type: 'payout', id: 'pyt_sample' }, amountKobo: 1_250_000 },
      payout_failed: { target: { type: 'payout', id: 'pyt_sample' }, amountKobo: 1_250_000 },
      payout_frozen: { target: { type: 'payout', id: 'pyt_sample' }, amountKobo: 1_250_000 },
      refund_requested: {
        target: { type: 'dispute', id: 'dsp_fx_waiting' },
        productTitle: 'Bridal Party Pattern Set',
        buyerFirstName: 'Chidi',
      },
      refund_declined: {
        target: { type: 'dispute', id: 'dsp_fx_review' },
        productTitle: 'Gele Tying Tutorial Bundle',
      },
      refund_escalated: {
        target: { type: 'dispute', id: 'dsp_fx_review' },
        productTitle: 'Gele Tying Tutorial Bundle',
      },
      refund_decided: {
        target: { type: 'dispute', id: 'dsp_fx_review' },
        productTitle: 'Gele Tying Tutorial Bundle',
      },
      refund_completed: {
        target: { type: 'dispute', id: 'dsp_fx_refunded' },
        productTitle: 'Fashion Business OS',
        amountKobo: 800_000,
      },
      refund_failed: {
        target: { type: 'dispute', id: 'dsp_fx_waiting' },
        productTitle: 'Bridal Party Pattern Set',
      },
      chargeback_opened: {
        target: { type: 'dispute', id: 'dsp_fx_chargeback' },
        productTitle: 'Ankara Print Pattern Pack',
      },
      chargeback_closed: {
        target: { type: 'dispute', id: 'dsp_fx_chargeback' },
        productTitle: 'Ankara Print Pattern Pack',
      },
      security_new_sign_in: { target: { type: 'inbox', id: null } },
      security_bank_account_changed: { target: { type: 'earnings', id: null } },
      drop: {
        target: { type: 'post', id: 'post_fx_ad_4' },
        productTitle: 'Adaeze Prints',
        preview: 'Live session: printing on cotton',
      },
      review: {
        target: { type: 'review', id: 'rvw_fx_adire_1' },
        productTitle: 'Adire Textile Mockups',
        buyerFirstName: 'Ngozi',
      },
      level_up: { target: { type: 'earner', id: null }, detail: 'Gold' },
      challenge_started: {
        target: { type: 'challenge', id: 'chl_fx_sprint' },
        productTitle: 'Year-end sprint',
      },
      challenge_progress: {
        target: { type: 'challenge', id: 'chl_fx_sprint' },
        productTitle: 'Year-end sprint',
        detail: 'You’re 50% of the way there.',
      },
      challenge_won: {
        target: { type: 'challenge', id: 'chl_fx_closers' },
        productTitle: 'November closers',
        detail: 'Earner hoodie',
      },
      reward_shipped: {
        target: { type: 'reward', id: 'rwd_chl_fx_closers_usr_adaeze' },
        productTitle: 'Earner hoodie',
      },
      campaign_reviewed: {
        target: { type: 'my_campaign', id: 'cmp_fx_adaeze_funding' },
        productTitle: 'Budget planner launch',
        detail: 'Approved. Pay the budget to go live.',
      },
      campaign_live: {
        target: { type: 'my_campaign', id: 'cmp_fx_adaeze_clip' },
        productTitle: 'Clip my design course',
      },
      campaign_submission: {
        target: { type: 'campaign_queue', id: 'cmp_fx_adaeze_clip' },
        productTitle: 'Clip my design course',
        detail: '@beatsbytobi',
      },
      campaign_deadline: {
        target: { type: 'campaign_queue', id: 'cmp_fx_adaeze_clip' },
        productTitle: 'Clip my design course',
        detail: '12 hours left to decide on @beatsbytobi’s post.',
      },
      submission_decided: {
        target: { type: 'submission', id: 'sub_fx_chidi_live' },
        productTitle: 'Clip my design course',
        detail: 'Your post was approved. Keep it up until views lock.',
      },
      social_account_checked: {
        target: { type: 'social_accounts', id: null },
        detail: '@chidi.cuts is verified. You can submit posts from it.',
      },
      campaign_budget_low: {
        target: { type: 'my_campaign', id: 'cmp_fx_adaeze_clip' },
        productTitle: 'Clip my design course',
      },
      campaign_budget_exhausted: {
        target: { type: 'my_campaign', id: 'cmp_fx_adaeze_clip' },
        productTitle: 'Clip my design course',
      },
      campaign_ended: {
        target: { type: 'my_campaign', id: 'cmp_fx_adaeze_clip' },
        productTitle: 'Clip my design course',
      },
      submission_update: {
        target: { type: 'submission', id: 'sub_fx_chidi_live' },
        productTitle: 'Clip my design course',
      },
      campaign_settled: {
        target: { type: 'my_campaign', id: 'cmp_fx_adaeze_settled' },
        productTitle: 'Clip my logo lessons',
      },
      brand_reviewed: { target: { type: 'brand', id: null }, productTitle: 'Sabi Sounds' },
      ticket_confirmed: {
        target: { type: 'ticket', id: 'tkt_fx_chidi_1' },
        productTitle: 'Lagos Design Night',
        detail: 'Your 2 tickets are in Tickets.',
      },
      ticket_transfer: {
        target: { type: 'ticket_transfer', id: 'tto_fx_to_chidi' },
        productTitle: 'Mainland Comedy Night',
        detail: 'Tunde is sending you a ticket.',
      },
      event_reminder: {
        target: { type: 'ticket', id: 'tkt_fx_chidi_1' },
        productTitle: 'Lagos Design Night',
        detail: 'It starts in 24 hours.',
      },
      event_reviewed: {
        target: { type: 'my_event', id: 'evt_fx_changes' },
        productTitle: 'Freelance Pricing Workshop',
        detail: 'Nexa asked for a few changes.',
      },
      event_sale: {
        target: { type: 'my_event', id: 'evt_fx_design_night' },
        productTitle: 'Lagos Design Night',
        detail: 'Chidi bought 2 tickets',
      },
      event_updated: {
        target: { type: 'ticket', id: 'tkt_fx_chidi_1' },
        productTitle: 'Lagos Design Night',
        detail: 'The organiser sent a message to guests.',
      },
      event_postponed: {
        target: { type: 'ticket', id: 'tkt_fx_chidi_film' },
        productTitle: 'Sunset Film Club',
        detail: 'It’s moving to a new date. Your ticket stays valid, or get your money back.',
      },
      event_cancelled: {
        target: { type: 'ticket', id: 'tkt_fx_chidi_run' },
        productTitle: 'Harmattan 5K Run',
        detail: 'It was cancelled. All your money is on its way back.',
      },
      ticket_refunded: {
        target: { type: 'ticket', id: 'tkt_fx_chidi_run' },
        productTitle: 'Harmattan 5K Run',
        detail: 'Your money is on its way back to the card you paid with.',
      },
      event_join_ready: {
        target: { type: 'ticket', id: 'tkt_fx_chidi_now' },
        productTitle: 'Exam Week: Ask Me Anything',
        detail: 'The link is open in your ticket.',
      },
      event_early_payout: {
        target: { type: 'my_event', id: 'evt_fx_design_night' },
        productTitle: 'Lagos Design Night',
        detail: 'You can have part of your ticket money before the event.',
      },
      event_check_in_summary: {
        target: { type: 'my_event', id: 'evt_fx_settled' },
        productTitle: 'Logo Clinic',
        detail: '7 of 8 guests checked in. Thanks for hosting.',
      },
      event_settled: {
        target: { type: 'my_event', id: 'evt_fx_settled' },
        productTitle: 'Logo Clinic',
        detail: 'The money is in your Earnings and goes out with your next weekly payout.',
      },
      event_staff: {
        target: { type: 'event_door', id: 'evt_fx_live' },
        productTitle: 'Poster Making Night',
        detail: 'You can check tickets today. Download the guest list before you go.',
      },
      event_scan_conflict: {
        target: { type: 'event_door', id: 'evt_fx_live' },
        productTitle: 'Poster Making Night',
        detail: 'One ticket may have let two people in. Tap to see it.',
      },
      event_sold_out: {
        target: { type: 'my_event', id: 'evt_fx_design_night' },
        productTitle: 'Lagos Design Night',
        detail: 'Early Regular is sold out.',
      },
      airdrop_received: {
        target: { type: 'earnings', id: null },
        amountKobo: 1_500_000,
        detail: 'being an early Earner',
      },
      review_request: {
        target: { type: 'review_order', id: 'ord_fx_c_used' },
        productTitle: 'Lagos street food guide',
      },
      review_reply: {
        target: { type: 'my_review', id: 'rvw_fx_chidi_1' },
        productTitle: 'Adaeze Prints',
      },
      badge_update: {
        target: { type: 'badges', id: null },
        detail: 'You earned the Verified seller badge.',
      },
      student_id_decided: {
        target: { type: 'student_verification', id: null },
        productTitle: 'UNILAG',
        detail: 'approved',
      },
      message_received: {
        target: { type: 'conversation', id: 'cnv_fx_adaeze' },
        senderName: 'Chidi',
        preview: 'Is the Bridal Party set still available?',
      },
      draft_waiting: { target: { type: 'setup', id: null }, productTitle: 'Adire pattern pack' },
      setup_left: { target: { type: 'setup', id: null }, detail: '2' },
      referral_signed_up: { target: { type: 'referrals', id: null }, senderName: 'Emeka' },
      referral_verified: { target: { type: 'referrals', id: null }, senderName: 'Emeka' },
      referral_rejected: { target: { type: 'referrals', id: null } },
      ambassador_statement: { target: { type: 'ambassador', id: null }, detail: 'November 2026' },
      import_finished: {
        target: { type: 'import', id: 'imp_dev' },
        detail: '47 drafts, 3 skipped',
      },
      import_failed: { target: { type: 'import', id: 'imp_dev' } },
      renewal_upcoming: {
        target: { type: 'subscription', id: 'sub_fx_chidi_ss' },
        productTitle: 'Study Smart Abuja',
      },
      renewal_failed: {
        target: { type: 'subscription', id: 'sub_fx_chidi_ad' },
        productTitle: 'Adaeze Prints',
      },
      grace_ending: {
        target: { type: 'subscription', id: 'sub_fx_chidi_ad' },
        productTitle: 'Adaeze Prints',
      },
      membership_ended: {
        target: { type: 'subscription', id: 'sub_fx_chidi_ad' },
        productTitle: 'Adaeze Prints',
      },
      new_member: {
        target: { type: 'earnings', id: null },
        buyerFirstName: 'Chidi',
        detail: 'Standard',
      },
      broadcast: {
        target: { type: 'channel', id: 'adaezeprints' },
        productTitle: 'Adaeze Prints',
        preview: 'New patterns drop on Friday.',
      },
      low_stock: {
        target: { type: 'inventory', id: null },
        productTitle: 'Ankara tote bag',
      },
      out_of_stock: {
        target: { type: 'inventory', id: null },
        productTitle: 'Ankara tote bag',
      },
      back_in_stock: {
        target: { type: 'product', id: 'adaezeprints/leather-slippers-handmade' },
        productTitle: 'Ankara tote bag',
      },
      physical_order_new: {
        target: { type: 'physical_sale', id: 'ord_px_paid' },
        productTitle: 'Ankara tote bag',
        buyerFirstName: 'Chidi',
      },
      physical_accept_reminder: {
        target: { type: 'physical_sale', id: 'ord_px_paid' },
        productTitle: 'Ankara tote bag',
        buyerFirstName: 'Chidi',
      },
      physical_funds_released: {
        target: { type: 'physical_sale', id: 'ord_px_confirmed' },
        productTitle: 'Ankara tote bag',
        buyerFirstName: 'Chidi',
      },
      physical_order_update: {
        target: { type: 'order', id: 'ord_px_dispatched' },
        productTitle: 'Ankara tote bag',
        detail: 'Adaeze Prints sent your order. Musa is bringing it.',
      },
      return_requested: {
        target: { type: 'physical_sale', id: 'ord_px_confirmed' },
        productTitle: 'Ankara tote bag',
        buyerFirstName: 'Chidi',
      },
      service_order_new: {
        target: { type: 'service_sale', id: 'ord_sv_brief' },
        productTitle: 'Logo design',
        buyerFirstName: 'Chidi',
      },
      service_requirements_submitted: {
        target: { type: 'service_sale', id: 'ord_sv_working' },
        productTitle: 'Logo design',
        buyerFirstName: 'Chidi',
      },
      service_requirements_reminder: {
        target: { type: 'order', id: 'ord_sv_brief' },
        productTitle: 'Logo design',
      },
      service_delivered: {
        target: { type: 'order', id: 'ord_sv_delivered' },
        productTitle: 'Logo design',
      },
      service_revision_requested: {
        target: { type: 'service_sale', id: 'ord_sv_revision' },
        productTitle: 'Logo design',
        buyerFirstName: 'Chidi',
      },
      service_auto_approve_soon: {
        target: { type: 'order', id: 'ord_sv_delivered' },
        productTitle: 'Logo design',
      },
      service_released: {
        target: { type: 'service_sale', id: 'ord_sv_released' },
        productTitle: 'Logo design',
        buyerFirstName: 'Chidi',
      },
      service_cancelled: {
        target: { type: 'order', id: 'ord_sv_brief' },
        productTitle: 'Logo design',
        detail: 'Adaeze Prints couldn’t take Logo design. You were refunded in full.',
      },
    };
    return this.publish({ event, userId, ...sample[event] });
  }

  async devicesOf(userId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.devices).filter((d) => d.userId === userId);
  }

  async inboxOf(userId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.inbox).filter((n) => n.userId === userId);
  }
}
