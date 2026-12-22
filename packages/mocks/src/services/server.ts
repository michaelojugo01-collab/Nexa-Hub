import {
  SERVICE_ANSWER_FILES_MAX,
  SERVICE_ANSWER_MAX_LENGTH,
  SERVICE_DELIVERY_FILES_MAX,
  SERVICE_DELIVERY_LINKS_MAX,
  SERVICE_DELIVERY_MESSAGE_MAX,
  SERVICE_FILE_MAX_BYTES,
  SERVICE_NOTE_MAX,
  SERVICE_REVISION_NOTE_MIN,
  type AdminServiceOrder,
  type AdminServiceOrderDetail,
  type DisputeKind,
  type NotificationEvent,
  type NotificationTarget,
  type Order,
  type RequirementQuestion,
  type RetainerCycle,
  type SellerServiceOrder,
  type SellerServiceOrderPage,
  type ServiceAnswer,
  type ServiceCan,
  type ServiceFile,
  type ServiceFileAccess,
  type ServiceFormat,
  type ServiceLink,
  type ServiceOrderInfo,
  type ServiceRequirements,
  type ServiceSalesTab,
  type ServiceStage,
  type ServiceTimelineEvent,
  type UploadTicket,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockEarningsServer } from '../earnings/server';
import { findProductType } from '../fixtures';
import { mockLog as logger } from '../log';
import { platformFeeKobo } from '../orders/fees';
import type { MockDisputeServer } from '../disputes/server';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { MOCK_UPLOAD_ORIGIN } from '../stores/server';
import { formatLabel, type ServicePackageRecord } from './listing';
import {
  AUTO_RELEASE_MS,
  HOUR,
  AUTO_RELEASE_NOTICE_MS,
  BRIEF_REMINDER_MS,
  BUYER_PROTECTION,
  DAY,
  DECLINE_WINDOW_MS,
  dayLabel,
  FILE_LINK_TTL_MS,
  isHttpsLink,
  LATE_CANCEL_AFTER_MS,
  naira,
  NO_BRIEF_CANCEL_MS,
  REVISION_DAYS,
  serviceFileTypeAllowed,
  whenLabel,
} from './rules';
import type { ServiceFact } from '../analytics/facts';
import type { RetainerService } from '../memberships/fixtures';
import { shortDay } from '../memberships/rules';

/**
 * R9 services and escrow (proposed; docs/decisions.md 2026-12-21, R9).
 *
 * - Listings live on the products mock (`ProductRecord.service`); this server owns the
 *   service ORDER: checkout by package, the brief, deliveries, revisions, notes and the timers.
 * - Payment is F6 (`/v1/orders/{id}/pay`); the orders mock calls `onPaid` once the payment is
 *   verified. The order's status (spec Part 5): pending_payment → paid_in_escrow → delivered →
 *   confirmed → released, or disputed / refunded. The seller's share sits in the ledger's
 *   escrow account (`escrow_hold`) from payment until the buyer approves or 72 hours pass
 *   after the latest delivery. Nothing else releases it (Part A; admin force release is Part B).
 * - The clock is the earnings mock's, so Dev "Advance time" moves every timer.
 */

type Actor = ServiceTimelineEvent['actor'];
type MoneyState = 'not_paid' | 'in_escrow' | 'released' | 'refunded';

type FileRecord = {
  id: string;
  orderId: string;
  uploaderId: string;
  purpose: 'requirement' | 'delivery';
  fileName: string;
  contentType: string;
  sizeBytes: number;
  /** Set when storage received it (the app's simulated PUT calls `receiveFile`). */
  uri: string | null;
};

type DeliveryRecord = {
  id: string;
  number: number;
  at: number;
  message: string;
  fileIds: string[];
  links: ServiceLink[];
};

type TimelineRecord = Omit<ServiceTimelineEvent, 'at'> & { at: number };

export type ServiceOrderRecord = {
  orderId: string;
  buyerId: string;
  buyerFirstName: string;
  sellerId: string;
  storeSlug: string;
  productId: string;
  productSlug: string;
  title: string;
  coverUrl: string | null;
  pkg: ServicePackageRecord;
  format: ServiceFormat;
  questions: RequirementQuestion[];
  answers: ServiceAnswer[];
  priceKobo: number;
  feeKobo: number;
  netKobo: number;
  createdAt: number;
  paidAt: number | null;
  savedAt: number | null;
  submittedAt: number | null;
  stage: ServiceStage;
  dueAt: number | null;
  /** The due date the "late" event was written for (once per due date). */
  lateFor: number | null;
  revisionsUsed: number;
  deliveries: DeliveryRecord[];
  autoReleaseAt: number | null;
  /** The delivery the 24-hours-left notice was sent for. */
  noticeFor: string | null;
  briefReminded: boolean;
  money: MoneyState;
  moneyAt: number | null;
  timeline: TimelineRecord[];
  /** F8: the latest case on this order, and the delivery it was about (one per delivery). */
  disputeId?: string | null;
  disputedDelivery?: string | null;
  /** R9-D12: the month of a retainer this order is for. */
  retainer?: { subscriptionId: string; invoiceId: string; cycle: number; period: Period } | null;
  /** While a case is open: the stage to go back to and when the timers stopped. */
  paused?: { stage: ServiceStage; at: number } | null;
};

type Period = { start: number; end: number };

export type RetainerCycleInput = {
  userId: string;
  buyerFirstName: string;
  storeSlug: string;
  service: RetainerService;
  priceKobo: number;
  subscriptionId: string;
  invoiceId: string;
  cycle: number;
  period: Period;
};

/** The memberships engine, which owns when a retainer renews and what is still payable. */
export type RetainerEngine = {
  tick: () => Promise<void>;
  stillPayable: (invoiceId: string) => Promise<MockResult<never> | null>;
};

/** What the admin panel needs about an order (the panel adds the seller and what a role may do). */
export type ServiceAdminRaw = {
  row: Omit<AdminServiceOrder, 'seller'>;
  detail: Omit<AdminServiceOrderDetail, keyof AdminServiceOrder | 'can'>;
  sellerId: string;
  /** Money is in escrow and nothing else is settling it. */
  canForce: boolean;
};

type Db = {
  seq: number;
  orders: Record<string, ServiceOrderRecord>;
  files: Record<string, FileRecord>;
  /** Deliver idempotency: `${orderId}:${key}` → fingerprint and delivery id. */
  deliverKeys: Record<string, { fingerprint: string; deliveryId: string }>;
};

const freshDb = (): Db => ({ seq: 1, orders: {}, files: {}, deliverKeys: {} });

type Notify = (e: {
  event: NotificationEvent;
  userId: string;
  target: NotificationTarget;
  productTitle?: string;
  buyerFirstName?: string | null;
  detail?: string;
}) => Promise<void>;

export type MockServiceServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  orders: MockOrderServer;
  earnings: MockEarningsServer;
  /** F8: problems on service orders are ordinary disputes. */
  disputes?: MockDisputeServer;
  persistence: MockPersistence;
  flagOn?: (flag: string) => boolean;
  /** The store's verified WhatsApp number (R5), for the wa.me link. */
  whatsappOf?: (storeSlug: string) => string | null;
  random?: () => number;
};

const err = (
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): MockResult<never> => ({
  status,
  body: { code, message, ...(details ? { details } : {}) },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
const notFound = () => err(404, 'NOT_FOUND', 'We couldn’t find that order.');
const off = () => err(503, 'SERVICES_DISABLED', 'Services aren’t available yet.');

const OPEN_STAGES: ServiceStage[] = ['needs_requirements', 'in_progress', 'revision', 'delivered'];
const TAB_STAGES: Record<ServiceSalesTab, ServiceStage[]> = {
  needs_requirements: ['needs_requirements'],
  in_progress: ['in_progress'],
  delivered: ['delivered'],
  revisions: ['revision'],
  completed: ['completed', 'refunded'],
  disputed: ['disputed'],
};
const periodLabel = (p: Period) => `${shortDay(p.start)} to ${shortDay(p.end)}`;
const TABS = Object.keys(TAB_STAGES) as ServiceSalesTab[];

const DECLINE_WORDS = {
  too_busy: 'The seller is too busy to take it on.',
  outside_skills: 'It’s outside what the seller does.',
  unclear_brief: 'The seller couldn’t work from the brief.',
  other: 'The seller couldn’t take this order.',
} as const;

export class MockServiceServer {
  private db: Db = freshDb();
  private loaded: Promise<void> | null = null;
  private notify: Notify = async () => {};
  private readonly random: () => number;
  private retainers: RetainerEngine | null = null;

  constructor(private readonly options: MockServiceServerOptions) {
    this.random = options.random ?? Math.random;
    options.auth.onReset(() => this.reset());
    options.orders.setServicePolicy({
      stillPayable: (id) => this.stillPayable(id),
      onPaid: (id) => this.onPaid(id),
      info: (id) => this.buyerInfo(id),
      visible: () => this.on(),
    });
    options.disputes?.setServiceCases({
      check: (id) => this.problemCheck(id),
      opened: (id, disputeId, kind) => this.disputeOpened(id, disputeId, kind),
      released: (id, how) => this.disputeReleased(id, how),
      resumed: (id, why) => this.disputeResumed(id, why),
      refunded: (id, entry) => this.disputeRefunded(id, entry),
    });
    // Reading Earnings runs the timers first, so an approval that is due shows as released.
    options.earnings.addTicker(async () => {
      await this.tick();
      // A case nobody took to Nexa in time ends there too, and its money moves.
      await options.disputes?.tick();
    });
  }

  setNotifier(notify: Notify) {
    this.notify = notify;
  }

  setRetainers(engine: RetainerEngine) {
    this.retainers = engine;
  }

  private on() {
    return this.options.flagOn?.('services') ?? false;
  }

  /** The earnings mock's clock (Dev "Advance time" moves every timer here). */
  now() {
    return this.options.earnings.now();
  }

  private iso(ms: number | null) {
    return ms === null ? null : new Date(ms).toISOString();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.floor(this.random() * 1e6).toString(36)}`;
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...freshDb(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = freshDb();
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock service orders could not be saved'));
  }

  async reset() {
    this.db = freshDb();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private async user(authorization: string | undefined) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!this.on()) return { error: off() };
    // Renewals first: a paid one is a new order.
    await this.retainers?.tick();
    await this.tick();
    return { user };
  }

  private async buyerOrder(authorization: string | undefined, id: string) {
    const ctx = await this.user(authorization);
    if (ctx.error) return { error: ctx.error };
    const rec = this.db.orders[id];
    if (!rec || rec.buyerId !== ctx.user.id) return { error: notFound() };
    return { user: ctx.user, rec };
  }

  private async sellerOrder(authorization: string | undefined, id: string) {
    const ctx = await this.user(authorization);
    if (ctx.error) return { error: ctx.error };
    if (!ctx.user.roles.includes('seller')) {
      return { error: err(403, 'NOT_SELLER', 'Start selling first.') };
    }
    const rec = this.db.orders[id];
    // Only paid orders reach the seller (an unpaid checkout is the buyer's business).
    if (!rec || rec.sellerId !== ctx.user.id || rec.paidAt === null) {
      return { error: notFound() };
    }
    return { user: ctx.user, rec };
  }

  private async storeOf(slug: string) {
    return (await this.options.stores.allStoreRecords()).find((s) => s.slug === slug) ?? null;
  }

  private event(
    rec: ServiceOrderRecord,
    actor: Actor,
    type: ServiceTimelineEvent['type'],
    title: string,
    text: string | null = null,
    deliveryId: string | null = null,
  ) {
    rec.timeline.push({ id: this.id('sve'), at: this.now(), actor, type, title, text, deliveryId });
  }

  private async tell(
    rec: ServiceOrderRecord,
    who: 'buyer' | 'seller',
    event: NotificationEvent,
    detail?: string,
  ) {
    await this.notify({
      event,
      userId: who === 'buyer' ? rec.buyerId : rec.sellerId,
      target:
        who === 'buyer'
          ? { type: 'order', id: rec.orderId }
          : { type: 'service_sale', id: rec.orderId },
      productTitle: rec.title,
      buyerFirstName: rec.buyerFirstName,
      ...(detail ? { detail } : {}),
    });
  }

  // ── Checkout (F6) ─────────────────────────────────────────────────────────

  /** POST /v1/checkout/service: a pending_payment order for one package. */
  async checkout(
    authorization: string | undefined,
    body: Record<string, unknown>,
    key: string | undefined,
    flags: { checkoutDisabled?: boolean } = {},
    fixedId?: string,
  ) {
    const ctx = await this.user(authorization);
    if (ctx.error) return ctx.error;
    const { user } = ctx;
    if (flags.checkoutDisabled) {
      return err(
        503,
        'CHECKOUT_DISABLED',
        'Payments are paused for a short while. Nothing was charged. Please try again soon.',
      );
    }
    const productId = typeof body.productId === 'string' ? body.productId : '';
    const packageId = typeof body.packageId === 'string' ? body.packageId : '';
    const expected = (body.expectedPrice as { amountKobo?: unknown } | undefined)?.amountKobo;
    if (!productId || !packageId || !Number.isSafeInteger(expected)) {
      return err(400, 'VALIDATION_ERROR', 'Send the service, the package and the price you saw.');
    }
    if (!key) return err(400, 'VALIDATION_ERROR', 'Send an Idempotency-Key.');
    const product = this.options.products.serviceRecordOf(productId);
    const store = product ? await this.storeOf(product.storeSlug) : null;
    if (
      !product ||
      !store ||
      product.state !== 'live' ||
      store.visibility === 'private' ||
      !product.service
    ) {
      return err(410, 'PRODUCT_UNAVAILABLE', 'This service isn’t available any more.');
    }
    if (store.ownerId === user.id) {
      return err(403, 'CANNOT_BUY_OWN_SERVICE', 'This is your own service.');
    }
    // R7: a campus service takes orders only while its seller is a verified student.
    const booking = this.options.products.bookingOf(product);
    if (!booking.open) return err(409, 'SERVICE_BOOKING_UNAVAILABLE', booking.message!);
    const pkg = product.service.packages.find((p) => p.id === packageId);
    if (!pkg || pkg.retainer) {
      // R9-D12: retainers are joined through the memberships engine.
      return err(
        409,
        'PACKAGE_UNAVAILABLE',
        'This package isn’t available any more. Choose another one.',
      );
    }
    if (pkg.priceKobo !== expected) {
      return err(
        409,
        'PACKAGE_UNAVAILABLE',
        'The price of this package changed. Check the new price.',
        {
          currentPrice: money(pkg.priceKobo),
        },
      );
    }
    const feeKobo = platformFeeKobo(pkg.priceKobo);
    const created = await this.options.orders.createServiceOrder({
      ...(fixedId ? { id: fixedId } : {}),
      userId: user.id,
      storeSlug: store.slug,
      item: {
        productId: product.id,
        slug: product.slug,
        title: `${product.title} (${pkg.name})`,
        typeName: findProductType(product.typeCode)?.name ?? 'Service',
        imageUrl: product.coverUrl,
        contentMode: product.contentMode,
        store: { slug: store.slug, name: store.name },
      },
      priceKobo: pkg.priceKobo,
      feeKobo,
      key,
      fingerprint: `${product.id}:${pkg.id}:${pkg.priceKobo}`,
    });
    if ('conflict' in created) {
      return err(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for a different checkout.');
    }
    const orderId = created.order.id;
    if (created.created || !this.db.orders[orderId]) {
      this.newRecord({
        orderId,
        buyerId: user.id,
        buyerFirstName: user.displayName?.split(' ')[0] || 'A buyer',
        sellerId: store.ownerId,
        storeSlug: store.slug,
        productId: product.id,
        productSlug: product.slug,
        title: product.title,
        coverUrl: product.coverUrl,
        pkg,
        format: product.service.format,
        questions: product.service.requirements,
        priceKobo: pkg.priceKobo,
      });
      await this.persist();
    }
    const order = (await this.options.orders.viewOf(orderId))!;
    return ok(order, created.created ? 201 : 200);
  }

  private newRecord(
    from: Pick<
      ServiceOrderRecord,
      | 'orderId'
      | 'buyerId'
      | 'buyerFirstName'
      | 'sellerId'
      | 'storeSlug'
      | 'productId'
      | 'productSlug'
      | 'title'
      | 'coverUrl'
      | 'pkg'
      | 'format'
      | 'questions'
      | 'priceKobo'
      | 'retainer'
    >,
  ) {
    const feeKobo = platformFeeKobo(from.priceKobo);
    const rec: ServiceOrderRecord = {
      ...from,
      pkg: { ...from.pkg, includes: [...from.pkg.includes] },
      questions: from.questions.map((q) => ({ ...q, options: [...q.options] })),
      answers: [],
      feeKobo,
      netKobo: from.priceKobo - feeKobo,
      createdAt: this.now(),
      paidAt: null,
      savedAt: null,
      submittedAt: null,
      stage: 'awaiting_payment',
      dueAt: null,
      lateFor: null,
      revisionsUsed: 0,
      deliveries: [],
      autoReleaseAt: null,
      noticeFor: null,
      briefReminded: false,
      money: 'not_paid',
      moneyAt: null,
      timeline: [],
    };
    this.db.orders[rec.orderId] = rec;
    this.event(
      rec,
      from.retainer && from.retainer.cycle > 1 ? 'system' : 'buyer',
      'ordered',
      from.retainer ? `Month ${from.retainer.cycle} of the retainer` : 'Order placed',
      `${rec.pkg.name} package, ${naira(rec.priceKobo)}`,
    );
    return rec;
  }

  // ── Retainers (R9-D12): the memberships engine decides when; each month is an order ───────

  /** One month's order, waiting for its payment (idempotent per invoice). */
  async createCycle(input: RetainerCycleInput): Promise<string> {
    await this.ensureLoaded();
    const store = (await this.storeOf(input.storeSlug))!;
    const { service } = input;
    const created = await this.options.orders.createServiceOrder({
      userId: input.userId,
      storeSlug: store.slug,
      item: {
        productId: service.productId,
        slug: service.productSlug,
        title: `${service.title} (${service.offer.pkg.name})`,
        typeName: 'Monthly retainer',
        imageUrl: service.coverUrl,
        contentMode: 'SERVICE',
        store: { slug: store.slug, name: store.name },
      },
      priceKobo: input.priceKobo,
      feeKobo: platformFeeKobo(input.priceKobo),
      key: `invoice:${input.invoiceId}`,
      fingerprint: `invoice:${input.invoiceId}`,
    });
    if ('conflict' in created) throw new Error('One invoice, one order');
    const orderId = created.order.id;
    if (!this.db.orders[orderId]) {
      this.newRecord({
        orderId,
        buyerId: input.userId,
        buyerFirstName: input.buyerFirstName,
        sellerId: store.ownerId,
        storeSlug: store.slug,
        productId: service.productId,
        productSlug: service.productSlug,
        title: service.title,
        coverUrl: service.coverUrl,
        ...service.offer,
        priceKobo: input.priceKobo,
        retainer: {
          subscriptionId: input.subscriptionId,
          invoiceId: input.invoiceId,
          cycle: input.cycle,
          period: input.period,
        },
      });
      await this.persist();
    }
    return orderId;
  }

  /** The paid months of a retainer, newest first. */
  async cyclesOf(subscriptionId: string): Promise<RetainerCycle[]> {
    await this.ensureLoaded();
    await this.tick();
    const now = this.now();
    return Object.values(this.db.orders)
      .filter((r) => r.retainer?.subscriptionId === subscriptionId && r.paidAt !== null)
      .sort((a, b) => b.retainer!.cycle - a.retainer!.cycle)
      .map((r) => ({
        orderId: r.orderId,
        cycle: r.retainer!.cycle,
        periodLabel: periodLabel(r.retainer!.period),
        stage: r.stage,
        statusLine: this.statusLine(r, 'buyer', now),
      }));
  }

  /** Pay (again): is the package still on sale at the order's price? */
  private async stillPayable(orderId: string): Promise<MockResult<never> | null> {
    await this.ensureLoaded();
    if (!this.on()) return off();
    const rec = this.db.orders[orderId];
    if (!rec) return err(410, 'PRODUCT_UNAVAILABLE', 'This order can’t be paid.');
    // A retainer keeps the package and price it was joined at (R3-3).
    if (rec.retainer) {
      return this.retainers
        ? this.retainers.stillPayable(rec.retainer.invoiceId)
        : err(410, 'PRODUCT_UNAVAILABLE', 'This order can’t be paid.');
    }
    const product = this.options.products.serviceRecordOf(rec.productId);
    const pkg = product?.service?.packages.find((p) => p.id === rec.pkg.id);
    if (!product || product.state !== 'live' || !pkg) {
      return err(410, 'PRODUCT_UNAVAILABLE', 'This service isn’t available any more.');
    }
    const booking = this.options.products.bookingOf(product);
    if (!booking.open) return err(409, 'SERVICE_BOOKING_UNAVAILABLE', booking.message!);
    if (pkg.priceKobo !== rec.priceKobo) {
      return err(
        409,
        'PACKAGE_UNAVAILABLE',
        'The price of this package changed. Check the new price.',
        {
          currentPrice: money(pkg.priceKobo),
        },
      );
    }
    return null;
  }

  /** The payment was verified (once). The earnings mock already holds the share in escrow. */
  private async onPaid(orderId: string) {
    await this.ensureLoaded();
    const rec = this.db.orders[orderId];
    if (!rec || rec.paidAt !== null) return;
    const now = this.now();
    rec.paidAt = now;
    rec.money = 'in_escrow';
    rec.moneyAt = now;
    this.event(rec, 'system', 'paid', 'Paid. Nexa is holding the money', naira(rec.priceKobo));
    if (rec.questions.length > 0) {
      rec.stage = 'needs_requirements';
    } else {
      // R9-D7: no questions, so the clock starts at payment.
      rec.stage = 'in_progress';
      rec.dueAt = now + rec.pkg.deliveryDays * DAY;
    }
    await this.options.earnings.setEscrowLabel(
      orderId,
      'In escrow. Releases when the buyer approves, or 72 hours after you deliver.',
    );
    await this.persist();
    await this.tell(
      rec,
      'seller',
      'service_order_new',
      rec.stage === 'needs_requirements'
        ? `${rec.buyerFirstName} ordered ${rec.title} (${rec.pkg.name}). They’ll send the brief next.`
        : `${rec.buyerFirstName} ordered ${rec.title} (${rec.pkg.name}). Due ${dayLabel(rec.dueAt!)}.`,
    );
  }

  // ── Timers ────────────────────────────────────────────────────────────────

  /**
   * Runs every timer that is due on the earnings clock: the brief reminder, "late", the
   * 24-hours-left notice and the automatic approval (72 h after the latest delivery).
   */
  async tick() {
    await this.ensureLoaded();
    const now = this.now();
    let changed = false;
    for (const rec of Object.values(this.db.orders)) {
      if (!OPEN_STAGES.includes(rec.stage)) continue;
      if (rec.stage === 'needs_requirements' && !rec.briefReminded && rec.paidAt !== null) {
        if (now >= rec.paidAt + BRIEF_REMINDER_MS) {
          rec.briefReminded = true;
          changed = true;
          await this.tell(rec, 'buyer', 'service_requirements_reminder');
        }
      }
      if (
        (rec.stage === 'in_progress' || rec.stage === 'revision') &&
        rec.dueAt !== null &&
        now > rec.dueAt &&
        rec.lateFor !== rec.dueAt
      ) {
        rec.lateFor = rec.dueAt;
        changed = true;
        rec.timeline.push({
          id: this.id('sve'),
          at: rec.dueAt,
          actor: 'system',
          type: 'late',
          title: 'The due date passed',
          text: `You can cancel for a full refund from ${whenLabel(rec.dueAt + LATE_CANCEL_AFTER_MS)} if it isn’t delivered.`,
          deliveryId: null,
        });
      }
      if (rec.stage === 'delivered' && rec.autoReleaseAt !== null) {
        const last = rec.deliveries.at(-1)!;
        if (now >= rec.autoReleaseAt) {
          await this.release(rec, 'auto');
          changed = true;
        } else if (now >= rec.autoReleaseAt - AUTO_RELEASE_NOTICE_MS && rec.noticeFor !== last.id) {
          rec.noticeFor = last.id;
          changed = true;
          await this.tell(rec, 'buyer', 'service_auto_approve_soon');
        }
      }
    }
    if (changed) await this.persist();
  }

  /**
   * How money leaves escrow to the seller without Nexa: the buyer approved a delivery, or
   * 72 hours passed after it. Both need the order to be `delivered`. (The other way is a
   * decision: `disputeReleased`, or an admin's audited force release.)
   */
  private async release(rec: ServiceOrderRecord, how: 'buyer' | 'auto') {
    if (rec.stage !== 'delivered' || rec.money !== 'in_escrow') return;
    const at = how === 'auto' ? rec.autoReleaseAt! : this.now();
    rec.stage = 'completed';
    rec.money = 'released';
    rec.moneyAt = at;
    rec.autoReleaseAt = null;
    rec.timeline.push(
      how === 'buyer'
        ? {
            id: this.id('sve'),
            at,
            actor: 'buyer',
            type: 'approved',
            title: 'Approved',
            text: null,
            deliveryId: null,
          }
        : {
            id: this.id('sve'),
            at,
            actor: 'system',
            type: 'auto_approved',
            title: 'Approved automatically',
            text: '72 hours passed after delivery with no problem reported.',
            deliveryId: null,
          },
      {
        id: this.id('sve'),
        at,
        actor: 'nexa',
        type: 'released',
        title: 'Money released to the seller',
        text: null,
        deliveryId: null,
      },
    );
    // R8 HOOK (nothing is posted; the referrals mock skips escrow sales): a commission for a service would be
    // worked out here, on release and never before, because until now the buyer can get it all back.
    // Spec Part 5: confirmed, and released in the same step.
    await this.options.orders.setServiceStatus(rec.orderId, 'confirmed');
    await this.options.orders.setServiceStatus(rec.orderId, 'released');
    await this.options.earnings.releaseService(rec.orderId);
    await this.tell(
      rec,
      'seller',
      'service_released',
      how === 'buyer'
        ? `${rec.buyerFirstName} approved ${rec.title}. ${naira(rec.netKobo)} is in your earnings.`
        : `${rec.title} approved itself after 72 hours. ${naira(rec.netKobo)} is in your earnings.`,
    );
  }

  /** A full refund from escrow (R9-D3: never partial). Never after release. */
  private async refund(
    rec: ServiceOrderRecord,
    actor: Actor,
    type: 'declined' | 'cancelled_late' | 'cancelled_no_brief' | null,
    title: string,
    text: string | null,
    tellBuyer: string | null,
    tellSeller: string | null,
  ) {
    if (rec.money !== 'in_escrow') return;
    rec.stage = 'refunded';
    rec.money = 'refunded';
    rec.moneyAt = this.now();
    rec.autoReleaseAt = null;
    if (type) this.event(rec, actor, type, title, text);
    this.event(
      rec,
      'nexa',
      'refunded',
      'Refunded in full',
      `${naira(rec.priceKobo)} back to the buyer`,
    );
    await this.options.orders.setServiceStatus(rec.orderId, 'refunded');
    await this.options.earnings.refundService(rec.orderId);
    if (tellBuyer) await this.tell(rec, 'buyer', 'service_cancelled', tellBuyer);
    if (tellSeller) await this.tell(rec, 'seller', 'service_cancelled', tellSeller);
  }

  // ── Problems (F8) ─────────────────────────────────────────────────────────

  /** R9-D8: after a delivery, until it approves itself, once per delivery. */
  private async problemCheck(orderId: string) {
    await this.ensureLoaded();
    await this.tick();
    const rec = this.db.orders[orderId];
    const deadline = rec ? this.iso(rec.autoReleaseAt) : null;
    const no = (code: string, message: string, disputeId: string | null = null) => ({
      deadline,
      no: { code, message, disputeId },
    });
    if (!this.on() || !rec) return no('ORDER_NOT_ELIGIBLE', 'We couldn’t find that order.');
    if (rec.stage === 'disputed') {
      return no(
        'REFUND_ALREADY_REQUESTED',
        'You already reported a problem with this order.',
        rec.disputeId ?? null,
      );
    }
    if (rec.stage === 'completed') {
      const auto = rec.timeline.some((e) => e.type === 'auto_approved');
      return auto
        ? no(
            'DISPUTE_WINDOW_CLOSED',
            'Problems can be reported within 72 hours of delivery. This order is complete.',
          )
        : no('ALREADY_RELEASED', 'This order is complete and the seller has been paid.');
    }
    if (rec.stage === 'refunded') {
      return no('ORDER_NOT_ELIGIBLE', 'This order was already refunded.');
    }
    if (rec.stage !== 'delivered') {
      return no(
        'NOT_DELIVERED',
        'You can report a problem once the seller delivers. If they’re late, you can cancel from the order.',
      );
    }
    if (rec.disputedDelivery === rec.deliveries.at(-1)!.id) {
      return no(
        'REFUND_ALREADY_REQUESTED',
        'You already reported this delivery and cancelled it. You can still ask for changes or approve it.',
        rec.disputeId ?? null,
      );
    }
    return { deadline, no: null };
  }

  /** A case opened: every timer stops and the money stays where it is. */
  private async disputeOpened(orderId: string, disputeId: string, kind: DisputeKind) {
    await this.ensureLoaded();
    const rec = this.db.orders[orderId];
    if (!rec) return;
    rec.disputeId = disputeId;
    if (kind === 'request') rec.disputedDelivery = rec.deliveries.at(-1)?.id ?? null;
    if (rec.money === 'in_escrow' && rec.stage !== 'disputed') {
      rec.paused = { stage: rec.stage, at: this.now() };
      rec.stage = 'disputed';
      await this.options.earnings.setEscrowLabel(
        orderId,
        kind === 'request'
          ? 'In escrow. On hold while a problem is settled.'
          : 'In escrow. On hold while the bank decides.',
      );
    }
    this.event(
      rec,
      kind === 'request' ? 'buyer' : 'system',
      'disputed',
      kind === 'request' ? 'Problem reported' : 'The buyer’s bank opened a dispute',
      'The money stays held until this is settled.',
    );
    await this.options.orders.setDisputeState(orderId, 'disputed');
    await this.persist();
  }

  /** The case ended with no refund: confirmed, so the escrow goes to the seller. */
  private async disputeReleased(orderId: string, how: 'nexa' | 'not_escalated' | 'forced') {
    await this.ensureLoaded();
    const rec = this.db.orders[orderId];
    if (!rec || rec.money !== 'in_escrow') return;
    const now = this.now();
    rec.stage = 'completed';
    rec.money = 'released';
    rec.moneyAt = now;
    rec.autoReleaseAt = null;
    rec.dueAt = null;
    rec.paused = null;
    this.event(
      rec,
      'nexa',
      'released',
      'Money released to the seller',
      how === 'not_escalated'
        ? 'The seller declined the refund and Nexa wasn’t asked to review it.'
        : how === 'nexa'
          ? 'Nexa reviewed the problem and decided there’s no refund.'
          : 'Nexa released it.',
    );
    await this.options.orders.setServiceStatus(orderId, 'confirmed');
    await this.options.orders.setServiceStatus(orderId, 'released');
    await this.options.earnings.releaseService(orderId);
    await this.persist();
    await this.tell(
      rec,
      'seller',
      'service_released',
      `${naira(rec.netKobo)} for ${rec.title} is in your earnings.`,
    );
  }

  /** Carry on where it stopped: the time that was left is still left. */
  private async disputeResumed(orderId: string, why: 'withdrawn' | 'chargeback_won') {
    await this.ensureLoaded();
    const rec = this.db.orders[orderId];
    if (!rec) return;
    await this.options.orders.setDisputeState(orderId, 'restore');
    if (rec.stage === 'disputed' && rec.paused) {
      const away = this.now() - rec.paused.at;
      rec.stage = rec.paused.stage;
      if (rec.autoReleaseAt !== null) rec.autoReleaseAt += away;
      if (rec.dueAt !== null) rec.dueAt += away;
      if (rec.lateFor !== null && rec.dueAt !== null && rec.lateFor === rec.dueAt - away) {
        rec.lateFor = rec.dueAt;
      }
      rec.paused = null;
      await this.options.earnings.setEscrowLabel(
        orderId,
        rec.autoReleaseAt !== null
          ? `In escrow. Releases when the buyer approves, or on ${whenLabel(rec.autoReleaseAt)}.`
          : 'In escrow. Releases when the buyer approves, or 72 hours after you deliver.',
      );
    }
    this.event(
      rec,
      why === 'withdrawn' ? 'buyer' : 'nexa',
      'dispute_closed',
      why === 'withdrawn' ? 'Problem report cancelled' : 'The bank sided with the seller',
      rec.stage === 'delivered' && rec.autoReleaseAt !== null
        ? `Approves itself on ${whenLabel(rec.autoReleaseAt)} if there’s no problem.`
        : null,
    );
    await this.persist();
  }

  /** The buyer was refunded (F8 decided it): in full, from escrow or as a reversal. */
  private async disputeRefunded(orderId: string, entry: 'refund' | 'reversal') {
    await this.ensureLoaded();
    const rec = this.db.orders[orderId];
    if (!rec || rec.money === 'refunded') return;
    rec.stage = 'refunded';
    rec.money = 'refunded';
    rec.moneyAt = this.now();
    rec.autoReleaseAt = null;
    rec.dueAt = null;
    rec.paused = null;
    this.event(
      rec,
      'nexa',
      'refunded',
      'Refunded in full',
      entry === 'refund'
        ? `${naira(rec.priceKobo)} back to the buyer`
        : 'The buyer’s bank took the payment back.',
    );
    await this.options.orders.setServiceStatus(orderId, 'refunded');
    await this.options.earnings.refundService(orderId, entry);
    await this.persist();
  }

  /** F11 Services section: paid orders of a store, with no names (money comes from F7). */
  async analyticsFacts(storeSlug: string): Promise<ServiceFact[]> {
    await this.ensureLoaded();
    if (!this.on()) return [];
    await this.retainers?.tick();
    await this.tick();
    return Object.values(this.db.orders)
      .filter((r) => r.storeSlug === storeSlug && r.paidAt !== null)
      .map((r) => {
        const first = r.deliveries[0];
        return {
          orderId: r.orderId,
          paidAt: r.paidAt!,
          releasedAt: r.money === 'released' ? r.moneyAt : null,
          firstDeliveryAt: first?.at ?? null,
          onTime: !!first && !r.timeline.some((e) => e.type === 'late' && e.at <= first.at),
        };
      });
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  private fileView(id: string): ServiceFile | null {
    const f = this.db.files[id];
    return f
      ? { id: f.id, fileName: f.fileName, contentType: f.contentType, sizeBytes: f.sizeBytes }
      : null;
  }

  private requirementsView(rec: ServiceOrderRecord): ServiceRequirements {
    return {
      questions: rec.questions.map((q) => ({ ...q, options: [...q.options] })),
      answers: rec.answers.map((a) => ({
        ...a,
        ...(a.fileIds
          ? { files: a.fileIds.flatMap((id) => (this.fileView(id) ? [this.fileView(id)!] : [])) }
          : {}),
      })),
      submittedAt: this.iso(rec.submittedAt),
      savedAt: this.iso(rec.savedAt),
      note:
        rec.questions.length === 0
          ? 'The seller doesn’t need a brief for this one.'
          : 'The seller starts when you submit this. You can save and finish later.',
    };
  }

  private statusLine(rec: ServiceOrderRecord, as: 'buyer' | 'seller', now: number) {
    const late = this.isLate(rec, now);
    switch (rec.stage) {
      case 'awaiting_payment':
        return 'Waiting for payment';
      case 'payment_closed':
        return 'Payment not completed';
      case 'needs_requirements':
        return as === 'buyer'
          ? 'Send your brief so the seller can start'
          : `Waiting for ${rec.buyerFirstName}’s brief`;
      case 'in_progress':
        if (late)
          return as === 'buyer' ? 'The seller is late' : 'You’re late. Deliver as soon as you can';
        return as === 'buyer' ? 'The seller is working on it' : 'In progress';
      case 'revision':
        if (late)
          return as === 'buyer' ? 'The seller is late with your changes' : 'The changes are late';
        return as === 'buyer' ? 'The seller is making your changes' : 'Changes requested';
      case 'delivered':
        return as === 'buyer'
          ? 'Delivered. Check it, then approve or ask for changes'
          : `Delivered. Waiting for ${rec.buyerFirstName} to approve`;
      case 'completed':
        return as === 'buyer'
          ? 'Completed. The seller has been paid'
          : 'Completed. The money is in your earnings';
      case 'disputed':
        return as === 'buyer'
          ? 'You reported a problem. The money stays held until it’s settled'
          : `${rec.buyerFirstName} reported a problem with this order`;
      case 'refunded':
        return as === 'buyer' ? 'Refunded in full' : 'Refunded to the buyer';
    }
  }

  private dueLabel(rec: ServiceOrderRecord, as: 'buyer' | 'seller', now: number) {
    const due = whenLabel(rec.dueAt!);
    if (!this.isLate(rec, now)) return `${rec.stage === 'revision' ? 'Changes due' : 'Due'} ${due}`;
    const from = rec.dueAt! + LATE_CANCEL_AFTER_MS;
    if (as === 'seller') {
      return now >= from
        ? `It was due ${due}. ${rec.buyerFirstName} can cancel for a full refund until you deliver.`
        : `It was due ${due}. ${rec.buyerFirstName} can cancel for a full refund from ${whenLabel(from)}.`;
    }
    return now >= from
      ? `It was due ${due}. You can cancel now for a full refund, or keep waiting.`
      : `It was due ${due}. You can cancel for a full refund from ${whenLabel(from)}.`;
  }

  private isLate(rec: ServiceOrderRecord, now: number) {
    return (
      (rec.stage === 'in_progress' || rec.stage === 'revision') &&
      rec.dueAt !== null &&
      now > rec.dueAt
    );
  }

  private moneyView(rec: ServiceOrderRecord, as: 'buyer' | 'seller'): ServiceOrderInfo['money'] {
    const amount = money(as === 'buyer' ? rec.priceKobo : rec.netKobo);
    const when = rec.moneyAt !== null ? dayLabel(rec.moneyAt) : '';
    switch (rec.money) {
      case 'not_paid':
        return { amount, state: 'not_paid', label: 'Not paid yet', releasesAt: null };
      case 'in_escrow':
        if (rec.stage === 'disputed') {
          return {
            amount,
            state: 'in_escrow',
            label: 'Held by Nexa until the problem is settled.',
            releasesAt: null,
          };
        }
        return {
          amount,
          state: 'in_escrow',
          label:
            as === 'buyer'
              ? rec.autoReleaseAt
                ? `Held by Nexa. Released to the seller when you approve, or on ${whenLabel(rec.autoReleaseAt)}.`
                : 'Held by Nexa until you approve the work.'
              : rec.autoReleaseAt
                ? `In escrow. Released when ${rec.buyerFirstName} approves, or on ${whenLabel(rec.autoReleaseAt)}.`
                : `In escrow. Released when ${rec.buyerFirstName} approves, or ${AUTO_RELEASE_MS / HOUR} hours after you deliver.`,
          releasesAt: this.iso(rec.autoReleaseAt),
        };
      case 'released':
        return {
          amount,
          state: 'released',
          label:
            as === 'buyer'
              ? `Released to the seller on ${when}`
              : `Released to your earnings on ${when}`,
          releasesAt: null,
        };
      case 'refunded':
        return {
          amount,
          state: 'refunded',
          label: as === 'buyer' ? `Refunded to you on ${when}` : `Refunded to the buyer on ${when}`,
          releasesAt: null,
        };
    }
  }

  private can(rec: ServiceOrderRecord, as: 'buyer' | 'seller', now: number): ServiceCan {
    const paid = rec.paidAt !== null;
    const working = rec.stage === 'in_progress' || rec.stage === 'revision';
    const beforeRelease =
      rec.stage === 'delivered' && rec.autoReleaseAt !== null && now < rec.autoReleaseAt;
    const open = paid && OPEN_STAGES.includes(rec.stage);
    const buyer = as === 'buyer';
    return {
      pay: buyer && rec.stage === 'awaiting_payment',
      submitRequirements: buyer && rec.stage === 'needs_requirements',
      addNote: open,
      approve: buyer && beforeRelease,
      requestRevision: buyer && beforeRelease && rec.revisionsUsed < rec.pkg.revisions,
      // R9-D8: through F8, once per delivery.
      reportProblem: buyer && beforeRelease && rec.disputedDelivery !== rec.deliveries.at(-1)?.id,
      cancelLate: buyer && working && rec.dueAt !== null && now >= rec.dueAt + LATE_CANCEL_AFTER_MS,
      deliver: !buyer && working,
      decline:
        !buyer &&
        (rec.stage === 'needs_requirements' || rec.stage === 'in_progress') &&
        rec.deliveries.length === 0 &&
        rec.paidAt !== null &&
        now < rec.paidAt + DECLINE_WINDOW_MS,
      cancelNoBrief:
        !buyer &&
        rec.stage === 'needs_requirements' &&
        rec.paidAt !== null &&
        now >= rec.paidAt + NO_BRIEF_CANCEL_MS,
    };
  }

  private async info(rec: ServiceOrderRecord, as: 'buyer' | 'seller'): Promise<ServiceOrderInfo> {
    const now = this.now();
    const store = await this.storeOf(rec.storeSlug);
    const phone =
      as === 'buyer' && rec.paidAt !== null ? this.options.whatsappOf?.(rec.storeSlug) : null;
    const working = rec.stage === 'in_progress' || rec.stage === 'revision';
    const left = rec.pkg.revisions - rec.revisionsUsed;
    return {
      productId: rec.productId,
      productSlug: rec.productSlug,
      title: rec.title,
      coverUrl: rec.coverUrl,
      package: {
        id: rec.pkg.id,
        name: rec.pkg.name,
        price: money(rec.pkg.priceKobo),
        deliveryDays: rec.pkg.deliveryDays,
        deliveryLabel:
          rec.pkg.deliveryDays === 1
            ? 'Delivered in 1 day'
            : `Delivered in ${rec.pkg.deliveryDays} days`,
        revisions: rec.pkg.revisions,
        revisionsLabel:
          rec.pkg.revisions === 1
            ? '1 revision'
            : rec.pkg.revisions === 0
              ? 'No revisions'
              : `${rec.pkg.revisions} revisions`,
        includes: [...rec.pkg.includes],
        retainer: false,
        youReceive: as === 'seller' ? money(rec.netKobo) : null,
      },
      format: rec.format,
      formatLabel: formatLabel(rec.format),
      stage: rec.stage,
      statusLine: this.statusLine(rec, as, now),
      requirements: this.requirementsView(rec),
      dueAt: working ? this.iso(rec.dueAt) : null,
      dueLabel:
        working && rec.dueAt !== null
          ? this.dueLabel(rec, as, now)
          : rec.stage === 'needs_requirements'
            ? `Due ${rec.pkg.deliveryDays === 1 ? '1 day' : `${rec.pkg.deliveryDays} days`} after the brief`
            : null,
      late: this.isLate(rec, now),
      cancelableAt:
        working && rec.dueAt !== null ? this.iso(rec.dueAt + LATE_CANCEL_AFTER_MS) : null,
      declineClosesAt:
        as === 'seller' &&
        rec.paidAt !== null &&
        rec.deliveries.length === 0 &&
        OPEN_STAGES.includes(rec.stage)
          ? this.iso(rec.paidAt + DECLINE_WINDOW_MS)
          : null,
      autoReleaseAt: rec.stage === 'delivered' ? this.iso(rec.autoReleaseAt) : null,
      // R9-D8: a problem can be reported until the automatic approval.
      disputeClosesAt: rec.stage === 'delivered' ? this.iso(rec.autoReleaseAt) : null,
      revisions: {
        allowed: rec.pkg.revisions,
        used: rec.revisionsUsed,
        left,
        label:
          rec.pkg.revisions === 0
            ? 'This package has no revisions'
            : left === 0
              ? 'No revisions left'
              : left === 1
                ? '1 revision left'
                : `${left} revisions left`,
      },
      deliveries: rec.deliveries.map((d) => ({
        id: d.id,
        number: d.number,
        at: new Date(d.at).toISOString(),
        message: d.message,
        files: d.fileIds.flatMap((id) => (this.fileView(id) ? [this.fileView(id)!] : [])),
        links: d.links.map((l) => ({ ...l })),
      })),
      timeline: [...rec.timeline]
        .sort((a, b) => a.at - b.at)
        .map((e) => ({ ...e, at: new Date(e.at).toISOString() })),
      money: this.moneyView(rec, as),
      buyerProtection: BUYER_PROTECTION,
      buyer: { firstName: rec.buyerFirstName },
      seller: {
        storeSlug: rec.storeSlug,
        storeName: store?.name ?? rec.storeSlug,
        avatarUrl: store?.avatar?.small ?? null,
      },
      whatsappUrl: phone ? `https://wa.me/${phone.replace(/\D/g, '')}` : null,
      retainer: rec.retainer
        ? {
            subscriptionId: rec.retainer.subscriptionId,
            cycle: rec.retainer.cycle,
            periodLabel: periodLabel(rec.retainer.period),
          }
        : null,
      disputeId: rec.disputeId ?? null,
      can: this.can(rec, as, now),
    };
  }

  /** The orders mock's view of the service part (the buyer's words). */
  private async buyerInfo(orderId: string) {
    await this.ensureLoaded();
    await this.tick();
    const rec = this.db.orders[orderId];
    return rec ? this.info(rec, 'buyer') : null;
  }

  private async buyerView(rec: ServiceOrderRecord): Promise<Order> {
    return (await this.options.orders.viewOf(rec.orderId))!;
  }

  private nextAction(rec: ServiceOrderRecord, now: number) {
    switch (rec.stage) {
      case 'needs_requirements':
        return 'Wait for the brief';
      case 'in_progress':
        return this.isLate(rec, now) ? 'Deliver now: you’re late' : 'Deliver the work';
      case 'revision':
        return 'Deliver the changes';
      case 'delivered':
        return 'Waiting for approval';
      case 'completed':
        return 'Done';
      case 'refunded':
        return 'Refunded';
      case 'disputed':
        return 'See the problem and answer';
      default:
        return 'Waiting for payment';
    }
  }

  private async sellerView(rec: ServiceOrderRecord): Promise<SellerServiceOrder> {
    const order = (await this.options.orders.viewOf(rec.orderId))!;
    return {
      id: rec.orderId,
      status: order.status,
      createdAt: new Date(rec.createdAt).toISOString(),
      paidAt: this.iso(rec.paidAt),
      nextAction: this.nextAction(rec, this.now()),
      service: await this.info(rec, 'seller'),
    };
  }

  // ── Buyer ─────────────────────────────────────────────────────────────────

  /** GET /v1/orders/{id}/requirements (buyer or seller) */
  async getRequirements(authorization: string | undefined, id: string) {
    const ctx = await this.user(authorization);
    if (ctx.error) return ctx.error;
    const rec = this.db.orders[id];
    if (!rec) return notFound();
    const seller = rec.sellerId === ctx.user.id && rec.paidAt !== null;
    if (rec.buyerId !== ctx.user.id && !seller) return notFound();
    return ok(this.requirementsView(rec));
  }

  private answersProblem(rec: ServiceOrderRecord, answers: unknown, userId: string) {
    if (!Array.isArray(answers)) return 'Send the answers.';
    const seen = new Set<string>();
    for (const raw of answers as ServiceAnswer[]) {
      const q = rec.questions.find((x) => x.id === raw?.questionId);
      if (!q || seen.has(q.id)) return 'One of the answers doesn’t match a question.';
      seen.add(q.id);
      if (q.kind === 'short_text' || q.kind === 'long_text') {
        if (typeof raw.text !== 'string' || raw.text.length > SERVICE_ANSWER_MAX_LENGTH) {
          return `Keep “${q.prompt}” to 2,000 characters.`;
        }
      } else if (q.kind === 'choice') {
        const choices = raw.choices ?? [];
        if (
          !Array.isArray(choices) ||
          choices.some((c) => !q.options.includes(c)) ||
          new Set(choices).size !== choices.length ||
          (!q.multiple && choices.length > 1)
        ) {
          return `Choose from the list for “${q.prompt}”.`;
        }
      } else {
        const ids = raw.fileIds ?? [];
        if (!Array.isArray(ids) || ids.length > SERVICE_ANSWER_FILES_MAX) {
          return `Add up to 5 files for “${q.prompt}”.`;
        }
        for (const fid of ids) {
          const f = this.db.files[fid];
          if (
            !f ||
            f.orderId !== rec.orderId ||
            f.uploaderId !== userId ||
            f.purpose !== 'requirement'
          ) {
            return 'One of the files wasn’t found. Add it again.';
          }
          if (!f.uri) return 'A file is still uploading. Try again in a moment.';
        }
      }
    }
    return null;
  }

  private answered(q: RequirementQuestion, a: ServiceAnswer | undefined) {
    if (!a) return false;
    if (q.kind === 'choice') return (a.choices ?? []).length > 0;
    if (q.kind === 'file') return (a.fileIds ?? []).length > 0;
    return !!a.text?.trim();
  }

  /** PUT /v1/orders/{id}/requirements: save (finish later) or submit (the clock starts). */
  async saveRequirements(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ) {
    const ctx = await this.buyerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    const { rec, user } = ctx;
    if (rec.submittedAt !== null || (rec.paidAt !== null && rec.stage !== 'needs_requirements')) {
      return err(
        409,
        'REQUIREMENTS_ALREADY_SENT',
        'You’ve already sent the brief. Add a note to the order if something changed.',
      );
    }
    if (rec.paidAt === null) return err(409, 'ORDER_NOT_PAID', 'This order isn’t paid yet.');
    const problem = this.answersProblem(rec, body.answers, user.id);
    if (problem) return err(400, 'VALIDATION_ERROR', problem);
    const answers = (body.answers as ServiceAnswer[]).map((a) => ({
      questionId: a.questionId,
      ...(a.text !== undefined ? { text: a.text.trim() } : {}),
      ...(a.choices !== undefined ? { choices: [...a.choices] } : {}),
      ...(a.fileIds !== undefined ? { fileIds: [...a.fileIds] } : {}),
    }));
    if (body.submit === true) {
      const missing = rec.questions.find(
        (q) =>
          q.required &&
          !this.answered(
            q,
            answers.find((a) => a.questionId === q.id),
          ),
      );
      if (missing) {
        return err(400, 'REQUIREMENTS_MISSING', `Answer “${missing.prompt}” to send the brief.`, {
          fields: [missing.id],
        });
      }
    }
    rec.answers = answers;
    rec.savedAt = this.now();
    if (body.submit === true) {
      const now = this.now();
      rec.submittedAt = now;
      rec.stage = 'in_progress';
      // R9-D7: the delivery clock starts when the brief is submitted.
      rec.dueAt = now + rec.pkg.deliveryDays * DAY;
      this.event(
        rec,
        'buyer',
        'requirements_submitted',
        'Brief sent',
        `Due ${whenLabel(rec.dueAt)}`,
      );
      await this.persist();
      await this.tell(
        rec,
        'seller',
        'service_requirements_submitted',
        `${rec.buyerFirstName} sent the brief for ${rec.title}. Due ${dayLabel(rec.dueAt)}.`,
      );
    } else {
      await this.persist();
    }
    return ok(await this.buyerView(rec));
  }

  private noteProblem(text: unknown) {
    if (typeof text !== 'string' || !text.trim()) return 'Write a note.';
    if (text.trim().length > SERVICE_NOTE_MAX) return 'Keep notes to 1,000 characters.';
    return null;
  }

  /** POST /v1/orders/{id}/notes (buyer) */
  async addBuyerNote(authorization: string | undefined, id: string, body: Record<string, unknown>) {
    const ctx = await this.buyerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    const { rec } = ctx;
    const problem = this.noteProblem(body.text);
    if (problem) return err(400, 'VALIDATION_ERROR', problem);
    if (!this.can(rec, 'buyer', this.now()).addNote) {
      return err(409, 'ORDER_NOT_DELIVERABLE', 'You can’t add notes to this order now.');
    }
    this.event(
      rec,
      'buyer',
      'note',
      `Note from ${rec.buyerFirstName}`,
      (body.text as string).trim(),
    );
    await this.persist();
    return ok(await this.buyerView(rec));
  }

  private closedError(rec: ServiceOrderRecord) {
    if (rec.stage === 'completed') {
      return rec.timeline.some((e) => e.type === 'auto_approved')
        ? err(
            409,
            'CONFIRM_WINDOW_CLOSED',
            'The 72 hours have passed, so we approved it for you and paid the seller.',
          )
        : err(
            409,
            'ALREADY_RELEASED',
            'The money for this order has already been released to the seller.',
          );
    }
    if (rec.stage === 'disputed') {
      return err(
        409,
        'ORDER_NOT_DELIVERABLE',
        'You reported a problem with this order. Cancel the report first to approve it.',
      );
    }
    if (rec.stage === 'refunded')
      return err(409, 'ORDER_NOT_DELIVERABLE', 'This order was refunded.');
    return err(
      409,
      'NOT_DELIVERED',
      'You can approve or ask for changes once the seller delivers.',
    );
  }

  /** POST /v1/orders/{id}/approve: releases the money now. */
  async approve(authorization: string | undefined, id: string) {
    const ctx = await this.buyerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    const { rec } = ctx;
    if (rec.stage !== 'delivered') return this.closedError(rec);
    await this.release(rec, 'buyer');
    await this.persist();
    return ok(await this.buyerView(rec));
  }

  /** POST /v1/orders/{id}/revision */
  async requestRevision(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ) {
    const ctx = await this.buyerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    const { rec } = ctx;
    if (rec.stage !== 'delivered') return this.closedError(rec);
    if (rec.revisionsUsed >= rec.pkg.revisions) {
      return err(
        409,
        'NO_REVISIONS_LEFT',
        rec.pkg.revisions === 0
          ? 'This package has no revisions. You can still approve it.'
          : 'You’ve used all the revisions in this package. You can still approve it.',
      );
    }
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length < SERVICE_REVISION_NOTE_MIN) {
      return err(400, 'VALIDATION_ERROR', 'Say what to change (at least 10 characters).');
    }
    if (note.length > SERVICE_NOTE_MAX) {
      return err(400, 'VALIDATION_ERROR', 'Keep it to 1,000 characters.');
    }
    const now = this.now();
    rec.revisionsUsed += 1;
    rec.stage = 'revision';
    rec.autoReleaseAt = null;
    // R9-D6: 3 days, or the package's delivery time if shorter.
    rec.dueAt = now + Math.min(REVISION_DAYS, rec.pkg.deliveryDays) * DAY;
    const left = rec.pkg.revisions - rec.revisionsUsed;
    await this.options.orders.setServiceStatus(id, 'paid_in_escrow');
    this.event(
      rec,
      'buyer',
      'revision_requested',
      `Changes requested (${rec.revisionsUsed} of ${rec.pkg.revisions})`,
      note,
    );
    await this.persist();
    await this.tell(
      rec,
      'seller',
      'service_revision_requested',
      `${rec.buyerFirstName} asked for changes to ${rec.title}. Due ${dayLabel(rec.dueAt)}. ${
        left === 0
          ? 'No revisions left after this.'
          : left === 1
            ? '1 revision left.'
            : `${left} revisions left.`
      }`,
    );
    return ok(await this.buyerView(rec));
  }

  /** POST /v1/orders/{id}/cancel-late (R9-D4): full refund once the seller is 24 h late. */
  async cancelLate(authorization: string | undefined, id: string) {
    const ctx = await this.buyerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    const { rec } = ctx;
    const working = rec.stage === 'in_progress' || rec.stage === 'revision';
    if (!working || rec.dueAt === null) {
      return err(409, 'ORDER_NOT_DELIVERABLE', 'This order can’t be cancelled now.');
    }
    const at = rec.dueAt + LATE_CANCEL_AFTER_MS;
    if (this.now() < at) {
      return err(
        409,
        'SELLER_LATE',
        `The seller still has time. You can cancel for a full refund from ${whenLabel(at)}.`,
        { cancelableAt: new Date(at).toISOString() },
      );
    }
    await this.refund(
      rec,
      'buyer',
      'cancelled_late',
      'Cancelled: the seller was late',
      null,
      null,
      `${rec.buyerFirstName} cancelled ${rec.title} because it was late. They were refunded in full.`,
    );
    await this.persist();
    return ok(await this.buyerView(rec));
  }

  // ── Files ─────────────────────────────────────────────────────────────────

  /** POST /v1/service-files/uploads: a brief file (buyer) or a delivery file (seller). */
  async requestUpload(authorization: string | undefined, body: Record<string, unknown>) {
    const ctx = await this.user(authorization);
    if (ctx.error) return ctx.error;
    const rec = this.db.orders[typeof body.orderId === 'string' ? body.orderId : ''];
    const purpose = body.purpose;
    if (!rec || (purpose !== 'requirement' && purpose !== 'delivery')) return notFound();
    if (purpose === 'requirement') {
      if (rec.buyerId !== ctx.user.id) return notFound();
      if (rec.stage !== 'needs_requirements') {
        return err(409, 'REQUIREMENTS_ALREADY_SENT', 'You’ve already sent the brief.');
      }
    } else {
      if (rec.sellerId !== ctx.user.id || rec.paidAt === null) return notFound();
      if (rec.stage !== 'in_progress' && rec.stage !== 'revision') {
        return err(409, 'ORDER_NOT_DELIVERABLE', 'This order can’t be delivered now.');
      }
    }
    const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
    const contentType = typeof body.contentType === 'string' ? body.contentType : '';
    const sizeBytes = typeof body.sizeBytes === 'number' ? body.sizeBytes : NaN;
    if (!fileName || fileName.length > 200)
      return err(400, 'VALIDATION_ERROR', 'Send the file name.');
    if (!serviceFileTypeAllowed(contentType)) {
      return err(
        400,
        'FILE_TYPE_NOT_ALLOWED',
        'Use a PDF, image, Word, Excel, PowerPoint, ZIP, video, audio or text file.',
      );
    }
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1) {
      return err(400, 'VALIDATION_ERROR', 'Send the file size.');
    }
    if (sizeBytes > SERVICE_FILE_MAX_BYTES) {
      return err(400, 'FILE_TOO_LARGE', 'Files can be up to 50 MB.');
    }
    const fileId = this.id('svf');
    this.db.files[fileId] = {
      id: fileId,
      orderId: rec.orderId,
      uploaderId: ctx.user.id,
      purpose,
      fileName,
      contentType,
      sizeBytes,
      uri: null,
    };
    await this.persist();
    const ticket: UploadTicket = {
      uploadId: fileId,
      uploadUrl: `${MOCK_UPLOAD_ORIGIN}/service-files/${fileId}?signature=mock`,
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      expiresAt: new Date(this.now() + 15 * 60_000).toISOString(),
      maxBytes: SERVICE_FILE_MAX_BYTES,
    };
    return ok(ticket, 201);
  }

  /** The mock storage received the PUT (the app's simulated upload calls this). */
  async receiveFile(id: string, uri: string) {
    await this.ensureLoaded();
    const f = this.db.files[id];
    if (!f) return false;
    f.uri = uri;
    await this.persist();
    return true;
  }

  /**
   * GET /v1/orders/{id}/files/{fileId}/access: a 10-minute signed link (R9-D2). The buyer gets
   * their own brief files and delivered files; the seller gets brief files and their own.
   */
  async fileAccess(authorization: string | undefined, orderId: string, fileId: string) {
    const ctx = await this.user(authorization);
    if (ctx.error) return ctx.error;
    const rec = this.db.orders[orderId];
    const f = this.db.files[fileId];
    if (!rec || !f || f.orderId !== orderId || !f.uri) return notFound();
    const isBuyer = rec.buyerId === ctx.user.id;
    const isSeller = rec.sellerId === ctx.user.id && rec.paidAt !== null;
    const inBrief = rec.answers.some((a) => a.fileIds?.includes(fileId));
    const delivered = rec.deliveries.some((d) => d.fileIds.includes(fileId));
    const allowed =
      (isBuyer && (delivered || (f.purpose === 'requirement' && f.uploaderId === ctx.user.id))) ||
      (isSeller && (inBrief || (f.purpose === 'delivery' && f.uploaderId === ctx.user.id)));
    return allowed ? ok(this.signed(f)) : notFound();
  }

  private signed(f: FileRecord): ServiceFileAccess {
    const expiresAt = this.now() + FILE_LINK_TTL_MS;
    return {
      url: `${MOCK_UPLOAD_ORIGIN}/service-files/${f.id}?expires=${expiresAt}&signature=mock`,
      expiresAt: new Date(expiresAt).toISOString(),
      fileName: f.fileName,
      contentType: f.contentType,
    };
  }

  /**
   * The mock storage gateway: a signed link gives the file until it expires (the app calls
   * this instead of downloading in mock mode).
   */
  async openSignedUrl(url: string) {
    await this.ensureLoaded();
    const u = new URL(url);
    const f = this.db.files[u.pathname.split('/').pop() ?? ''];
    if (!f?.uri || Number(u.searchParams.get('expires')) < this.now()) return null;
    return { uri: f.uri, fileName: f.fileName, contentType: f.contentType };
  }

  // ── Seller ────────────────────────────────────────────────────────────────

  /** GET /v1/me/sales/services?tab= (with the count per tab) */
  async listSales(
    authorization: string | undefined,
    tab: string | undefined,
    cursor: string | undefined,
  ) {
    const ctx = await this.user(authorization);
    if (ctx.error) return ctx.error;
    if (!ctx.user.roles.includes('seller')) return err(403, 'NOT_SELLER', 'Start selling first.');
    const wanted = (tab || 'needs_requirements') as ServiceSalesTab;
    if (!TABS.includes(wanted)) return err(400, 'VALIDATION_ERROR', 'Unknown tab.');
    const mine = Object.values(this.db.orders).filter(
      (o) => o.sellerId === ctx.user.id && o.paidAt !== null,
    );
    const counts = Object.fromEntries(
      TABS.map((t) => [t, mine.filter((o) => TAB_STAGES[t].includes(o.stage)).length]),
    );
    const now = this.now();
    // Most urgent first: due soonest (late at the top); finished ones newest first.
    const inTab = mine
      .filter((o) => TAB_STAGES[wanted].includes(o.stage))
      .sort((a, b) =>
        wanted === 'completed'
          ? (b.moneyAt ?? 0) - (a.moneyAt ?? 0)
          : (a.dueAt ?? a.autoReleaseAt ?? a.paidAt ?? now) -
            (b.dueAt ?? b.autoReleaseAt ?? b.paidAt ?? now),
      );
    const offset = cursor ? parseInt(cursor.replace(/^cur_/, ''), 36) : 0;
    if (Number.isNaN(offset)) return err(400, 'VALIDATION_ERROR', 'Invalid cursor.');
    const limit = 20;
    const page = inTab.slice(offset, offset + limit);
    const body: SellerServiceOrderPage = {
      data: await Promise.all(page.map((o) => this.sellerView(o))),
      nextCursor: offset + limit < inTab.length ? `cur_${(offset + limit).toString(36)}` : null,
      counts,
    };
    return ok(body);
  }

  /** GET /v1/me/sales/services/{id} */
  async getSale(authorization: string | undefined, id: string) {
    const ctx = await this.sellerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    return ok(await this.sellerView(ctx.rec));
  }

  /** POST /v1/me/sales/services/{id}/deliver (Idempotency-Key). R9-D1: restarts the 72 h timer. */
  async deliver(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
    key: string | undefined,
  ) {
    const ctx = await this.sellerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    const { rec, user } = ctx;
    if (!key) return err(400, 'VALIDATION_ERROR', 'Send an Idempotency-Key.');
    const fileIds = Array.isArray(body.fileIds) ? (body.fileIds as unknown[]) : [];
    const links = Array.isArray(body.links) ? (body.links as ServiceLink[]) : [];
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const fingerprint = JSON.stringify([message, fileIds, links]);
    const again = this.db.deliverKeys[`${id}:${key}`];
    if (again) {
      if (again.fingerprint !== fingerprint) {
        return err(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for a different delivery.');
      }
      return ok(await this.sellerView(rec));
    }
    if (rec.stage === 'needs_requirements') {
      return err(
        409,
        'REQUIREMENTS_MISSING',
        'The buyer hasn’t sent the brief yet. You can deliver once it’s in.',
      );
    }
    if (rec.stage !== 'in_progress' && rec.stage !== 'revision') {
      return err(409, 'ORDER_NOT_DELIVERABLE', 'This order can’t be delivered now.');
    }
    if (!message) return err(400, 'VALIDATION_ERROR', 'Write a message with the delivery.');
    if (message.length > SERVICE_DELIVERY_MESSAGE_MAX) {
      return err(400, 'VALIDATION_ERROR', 'Keep the message to 2,000 characters.');
    }
    if (fileIds.length > SERVICE_DELIVERY_FILES_MAX || new Set(fileIds).size !== fileIds.length) {
      return err(400, 'VALIDATION_ERROR', 'Add up to 10 files.');
    }
    for (const fid of fileIds) {
      const f = typeof fid === 'string' ? this.db.files[fid] : undefined;
      if (!f || f.orderId !== id || f.uploaderId !== user.id || f.purpose !== 'delivery') {
        return err(400, 'VALIDATION_ERROR', 'One of the files wasn’t found. Add it again.');
      }
      if (!f.uri)
        return err(400, 'ASSET_NOT_READY', 'A file is still uploading. Try again in a moment.');
    }
    if (links.length > SERVICE_DELIVERY_LINKS_MAX) {
      return err(400, 'VALIDATION_ERROR', 'Add up to 5 links.');
    }
    if (
      links.some((l) => !isHttpsLink(l?.url) || (l.label != null && String(l.label).length > 60))
    ) {
      return err(400, 'LINK_INVALID', 'Enter full https:// links.');
    }
    const now = this.now();
    const delivery: DeliveryRecord = {
      id: this.id('svd'),
      number: rec.deliveries.length + 1,
      at: now,
      message,
      fileIds: fileIds as string[],
      links: links.map((l) => ({ url: l.url.trim(), label: l.label?.trim() || null })),
    };
    rec.deliveries.push(delivery);
    rec.stage = 'delivered';
    rec.autoReleaseAt = now + AUTO_RELEASE_MS;
    await this.options.orders.setServiceStatus(id, 'delivered');
    this.db.deliverKeys[`${id}:${key}`] = { fingerprint, deliveryId: delivery.id };
    this.event(
      rec,
      'seller',
      'delivered',
      delivery.number === 1 ? 'Delivered' : `Delivered again (${delivery.number})`,
      `Approves itself on ${whenLabel(rec.autoReleaseAt)} if there’s no problem.`,
      delivery.id,
    );
    await this.options.earnings.setEscrowLabel(
      id,
      `In escrow. Releases when the buyer approves, or on ${whenLabel(rec.autoReleaseAt)}.`,
    );
    await this.persist();
    await this.tell(
      rec,
      'buyer',
      'service_delivered',
      `Check ${rec.title} and approve it, or ask for changes. It approves itself on ${dayLabel(rec.autoReleaseAt)}.`,
    );
    return ok(await this.sellerView(rec));
  }

  /** POST /v1/me/sales/services/{id}/notes */
  async addSellerNote(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ) {
    const ctx = await this.sellerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    const { rec } = ctx;
    const problem = this.noteProblem(body.text);
    if (problem) return err(400, 'VALIDATION_ERROR', problem);
    if (!this.can(rec, 'seller', this.now()).addNote) {
      return err(409, 'ORDER_NOT_DELIVERABLE', 'You can’t add notes to this order now.');
    }
    const store = await this.storeOf(rec.storeSlug);
    this.event(
      rec,
      'seller',
      'note',
      `Note from ${store?.name ?? 'the seller'}`,
      (body.text as string).trim(),
    );
    await this.persist();
    return ok(await this.sellerView(rec));
  }

  /** POST /v1/me/sales/services/{id}/decline (R9-D5): within 24 h of payment, full refund. */
  async decline(authorization: string | undefined, id: string, body: Record<string, unknown>) {
    const ctx = await this.sellerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    const { rec } = ctx;
    const reason = body.reason as keyof typeof DECLINE_WORDS;
    if (!(reason in DECLINE_WORDS)) return err(400, 'VALIDATION_ERROR', 'Choose a reason.');
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > 280) return err(400, 'VALIDATION_ERROR', 'Keep the note to 280 characters.');
    if (!this.can(rec, 'seller', this.now()).decline) {
      return err(
        409,
        'DECLINE_WINDOW_CLOSED',
        'You can decline within 24 hours of payment. Deliver the work or talk to the buyer.',
      );
    }
    await this.refund(
      rec,
      'seller',
      'declined',
      'The seller declined',
      note ? `${DECLINE_WORDS[reason]} “${note}”` : DECLINE_WORDS[reason],
      `The seller couldn’t take ${rec.title}. You were refunded ${naira(rec.priceKobo)} in full.`,
      null,
    );
    await this.persist();
    return ok(await this.sellerView(rec));
  }

  /** POST /v1/me/sales/services/{id}/cancel-no-brief (R9-D9): 7 days with no brief. */
  async cancelNoBrief(authorization: string | undefined, id: string) {
    const ctx = await this.sellerOrder(authorization, id);
    if (ctx.error) return ctx.error;
    const { rec } = ctx;
    if (rec.stage !== 'needs_requirements') {
      return err(409, 'REQUIREMENTS_ALREADY_SENT', 'The buyer has sent the brief.');
    }
    if (!this.can(rec, 'seller', this.now()).cancelNoBrief) {
      return err(
        409,
        'NO_BRIEF_NOT_YET',
        `You can cancel if the brief hasn’t arrived by ${whenLabel(rec.paidAt! + NO_BRIEF_CANCEL_MS)}.`,
      );
    }
    await this.refund(
      rec,
      'seller',
      'cancelled_no_brief',
      'Cancelled: no brief after 7 days',
      null,
      `${rec.title} was cancelled because the brief didn’t arrive. You were refunded ${naira(rec.priceKobo)} in full.`,
      null,
    );
    await this.persist();
    return ok(await this.sellerView(rec));
  }

  // ── Admin (the panel checks the role, the reason and the version) ─────────

  private async adminRaw(rec: ServiceOrderRecord): Promise<ServiceAdminRaw> {
    const now = this.now();
    const info = await this.info(rec, 'seller');
    const order = await this.options.orders.viewOf(rec.orderId);
    const settled = rec.moneyAt === null ? '' : ` on ${dayLabel(rec.moneyAt)}`;
    const label =
      rec.money === 'released'
        ? `Released to the seller${settled}`
        : rec.money === 'refunded'
          ? `Refunded to the buyer${settled}`
          : rec.stage === 'disputed'
            ? 'In escrow, on hold until the problem is settled'
            : rec.autoReleaseAt !== null
              ? `In escrow until the buyer approves, or ${whenLabel(rec.autoReleaseAt)}`
              : 'In escrow until the buyer approves';
    const sold = Object.values(this.db.orders).filter(
      (o) => o.sellerId === rec.sellerId && o.paidAt !== null,
    );
    const open = await this.options.disputes?.openCaseOf(rec.orderId);
    return {
      row: {
        id: rec.orderId,
        version: rec.timeline.length,
        status: order!.status,
        stage: rec.stage,
        title: rec.title,
        packageName: rec.pkg.name,
        buyer: { userId: rec.buyerId, firstName: rec.buyerFirstName },
        total: money(rec.priceKobo),
        money: { state: rec.money, label },
        late: this.isLate(rec, now),
        dueAt: info.dueAt,
        autoReleaseAt: info.autoReleaseAt,
        paidAt: this.iso(rec.paidAt),
        disputeId: info.disputeId,
        retainerPeriod: info.retainer?.periodLabel ?? null,
      },
      detail: {
        fee: money(rec.feeKobo),
        sellerReceives: money(rec.netKobo),
        brief: info.requirements,
        deliveries: info.deliveries,
        revisions: { allowed: rec.pkg.revisions, used: rec.revisionsUsed },
        cancelableAt: info.cancelableAt,
        declineClosesAt: info.declineClosesAt,
        timeline: info.timeline,
        sellerDeclines: {
          declined: sold.filter((o) => o.timeline.some((e) => e.type === 'declined')).length,
          orders: sold.length,
        },
      },
      sellerId: rec.sellerId,
      canForce: rec.money === 'in_escrow' && (rec.stage !== 'disputed' || !!open?.decidable),
    };
  }

  /** Paid orders, newest first. */
  async adminList() {
    await this.ensureLoaded();
    await this.tick();
    return Promise.all(
      Object.values(this.db.orders)
        .filter((o) => o.paidAt !== null)
        .sort((a, b) => b.paidAt! - a.paidAt!)
        .map((o) => this.adminRaw(o)),
    );
  }

  async adminView(orderId: string) {
    await this.ensureLoaded();
    await this.tick();
    const rec = this.db.orders[orderId];
    return rec?.paidAt ? this.adminRaw(rec) : null;
  }

  /** Any file that is part of the order (in the brief or a delivery), never a half-sent one. */
  async adminFile(orderId: string, fileId: string) {
    await this.ensureLoaded();
    const rec = this.db.orders[orderId];
    const f = this.db.files[fileId];
    if (!rec || !f?.uri || f.orderId !== orderId) return null;
    const used =
      rec.answers.some((a) => a.fileIds?.includes(fileId)) ||
      rec.deliveries.some((d) => d.fileIds.includes(fileId));
    return used ? this.signed(f) : null;
  }

  /**
   * Nexa settles the escrow by hand. With a problem open, F8 decides it the same way, so the
   * case and the money can never disagree. Never after release or a refund.
   */
  async adminForce(orderId: string, action: 'force-release' | 'force-refund') {
    const raw = await this.adminView(orderId);
    const rec = this.db.orders[orderId];
    if (!raw?.canForce || !rec) return false;
    if (rec.stage === 'disputed') {
      const open = await this.options.disputes!.openCaseOf(orderId);
      return this.options.disputes!.adminDecide(
        open!.id,
        action === 'force-refund' ? 'refund' : 'no_refund',
        action === 'force-refund'
          ? 'Nexa reviewed this order and refunded the buyer in full.'
          : 'Nexa reviewed this order and released the money to the seller.',
      );
    }
    if (action === 'force-refund') {
      const text = `Nexa refunded ${rec.title} in full.`;
      await this.refund(rec, 'nexa', null, '', null, text, text);
      await this.persist();
    } else {
      await this.disputeReleased(orderId, 'forced');
      await this.tell(
        rec,
        'buyer',
        'service_released',
        `Nexa reviewed ${rec.title} and released the money to the seller.`,
      );
    }
    return true;
  }

  // ── Dev tools (Dev settings → Services) ───────────────────────────────────

  /** Every service order (newest first) for the Dev tools list. */
  async devOrders() {
    await this.ensureLoaded();
    await this.tick();
    return Object.values(this.db.orders)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((o) => ({
        orderId: o.orderId,
        title: o.title,
        packageName: o.pkg.name,
        stage: o.stage,
        money: o.money,
        revisionsLeft: o.pkg.revisions - o.revisionsUsed,
        autoReleaseAt: this.iso(o.autoReleaseAt),
      }));
  }

  /** Dev: the buyer approves (as if they tapped Approve). */
  async devApprove(orderId: string) {
    await this.ensureLoaded();
    await this.tick();
    const rec = this.db.orders[orderId];
    if (!rec || rec.stage !== 'delivered') return false;
    await this.release(rec, 'buyer');
    await this.persist();
    return true;
  }

  /** Dev: the buyer stays silent: move the earnings clock to the automatic approval. */
  async devStaySilent(orderId: string) {
    await this.ensureLoaded();
    await this.tick();
    const rec = this.db.orders[orderId];
    if (!rec || rec.stage !== 'delivered' || rec.autoReleaseAt === null) return false;
    const wait = rec.autoReleaseAt - this.now();
    if (wait > 0) await this.options.earnings.advanceTime(wait);
    await this.tick();
    return true;
  }

  /** Dev: the due date passed 25 hours ago, so the buyer may cancel (R9-D4). */
  async devMakeLate(orderId: string) {
    await this.ensureLoaded();
    const rec = this.db.orders[orderId];
    if (!rec || rec.dueAt === null) return false;
    if (rec.stage !== 'in_progress' && rec.stage !== 'revision') return false;
    rec.dueAt = this.now() - LATE_CANCEL_AFTER_MS - HOUR;
    await this.tick();
    await this.persist();
    return true;
  }

  /** Dev: the brief is 7 days late, so the seller may cancel (R9-D9). */
  async devNoBrief(orderId: string) {
    await this.ensureLoaded();
    const rec = this.db.orders[orderId];
    if (!rec || rec.stage !== 'needs_requirements') return false;
    rec.paidAt = this.now() - NO_BRIEF_CANCEL_MS - HOUR;
    await this.persist();
    return true;
  }

  /**
   * Dev: the buyer asks for changes until none are left (the seller redelivers each time), so
   * the last delivery shows "No revisions left".
   */
  async devUseAllRevisions(orderId: string) {
    await this.ensureLoaded();
    await this.tick();
    const rec = this.db.orders[orderId];
    if (!rec || rec.stage !== 'delivered') return false;
    while (rec.revisionsUsed < rec.pkg.revisions) {
      const now = this.now();
      rec.revisionsUsed += 1;
      this.event(
        rec,
        'buyer',
        'revision_requested',
        `Changes requested (${rec.revisionsUsed} of ${rec.pkg.revisions})`,
        'Dev: please change the colours.',
      );
      const delivery: DeliveryRecord = {
        id: this.id('svd'),
        number: rec.deliveries.length + 1,
        at: now,
        message: 'Dev: here are the changes.',
        fileIds: [],
        links: [],
      };
      rec.deliveries.push(delivery);
      rec.autoReleaseAt = now + AUTO_RELEASE_MS;
      this.event(
        rec,
        'seller',
        'delivered',
        `Delivered again (${delivery.number})`,
        null,
        delivery.id,
      );
    }
    await this.persist();
    return true;
  }

  /** Fixtures: put a ready-made order in (used by the seeds below). */
  seed(rec: ServiceOrderRecord, files: FileRecord[] = []) {
    this.db.orders[rec.orderId] = rec;
    for (const f of files) this.db.files[f.id] = f;
  }

  /** Tests: the record behind an order. */
  async recordOf(orderId: string) {
    await this.ensureLoaded();
    return this.db.orders[orderId] ?? null;
  }
}
