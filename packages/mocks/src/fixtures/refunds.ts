import type {
  DisputeKind,
  DisputeStatus,
  LibraryProgress,
  PaymentMethod,
  RefundReason,
  TimelineActor,
  TimelineEventType,
} from '@nexa/api-contract';

/**
 * F8 fixtures: paid orders in every refund state, shared by the mock orders, library,
 * earnings and disputes servers so they all agree. Dates are relative to "now" (when the
 * mock starts or resets), so the 7-day window and the 48-hour deadline stay meaningful.
 *
 * Buyer Chidi (+234 805 555 0000) bought six things from Adaeze (adaezeprints).
 * Buyer Ngozi (+234 804 444 0000) is over the refund abuse limit (server-only) and her bank
 * opened a chargeback on one of Adaeze's products.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type RefundOrderFixture = {
  orderId: string;
  entitlementId: string;
  userId: string;
  buyerFirstName: string;
  sellerId: string;
  productId: string;
  /** When it was bought and paid. */
  paidAgoMs: number;
  method: PaymentMethod;
  progress?: Omit<LibraryProgress, 'updatedAt'>;
  downloadsUsed?: number;
  /** Refunded already: access was revoked this long ago. */
  revokedAgoMs?: number;
  /** The sale is held for an open chargeback. */
  onHold?: boolean;
};

export type DisputeEventFixture = {
  agoMs: number;
  actor: TimelineActor;
  type: TimelineEventType;
  note?: string;
};

export type DisputeFixture = {
  id: string;
  orderId: string;
  kind: DisputeKind;
  status: DisputeStatus;
  reason: RefundReason | null;
  details: string | null;
  createdAgoMs: number;
  declineReason?: string;
  /** Since when the buyer could ask Nexa (the decline), for seller_declined. */
  declinedAgoMs?: number;
  closedAgoMs?: number;
  events: DisputeEventFixture[];
};

export const refundOrderFixtures: RefundOrderFixture[] = [
  // Inside the window, not used: the happy path.
  {
    orderId: 'ord_fx_c_inside',
    entitlementId: 'ent_f01',
    userId: 'usr_chidi',
    buyerFirstName: 'Chidi',
    sellerId: 'usr_adaeze',
    productId: 'prd_007',
    paidAgoMs: 2 * DAY,
    method: 'card',
  },
  // Outside the 7-day window.
  {
    orderId: 'ord_fx_c_outside',
    entitlementId: 'ent_f02',
    userId: 'usr_chidi',
    buyerFirstName: 'Chidi',
    sellerId: 'usr_adaeze',
    productId: 'prd_025',
    paidAgoMs: 20 * DAY,
    method: 'bank_transfer',
  },
  // Inside the window but heavily used: 10 of 12 pages read.
  {
    orderId: 'ord_fx_c_used',
    entitlementId: 'ent_f03',
    userId: 'usr_chidi',
    buyerFirstName: 'Chidi',
    sellerId: 'usr_adaeze',
    productId: 'prd_013',
    paidAgoMs: 3 * DAY,
    method: 'card',
    progress: { page: 10, pageCount: 12, positionSec: null, durationSec: null },
  },
  // Already refunded (approved by Adaeze).
  {
    orderId: 'ord_fx_c_refunded',
    entitlementId: 'ent_f04',
    userId: 'usr_chidi',
    buyerFirstName: 'Chidi',
    sellerId: 'usr_adaeze',
    productId: 'prd_030',
    paidAgoMs: 12 * DAY,
    method: 'card',
    revokedAgoMs: 10 * DAY,
  },
  // Under review by Nexa (declined, then escalated by Chidi).
  {
    orderId: 'ord_fx_c_review',
    entitlementId: 'ent_f05',
    userId: 'usr_chidi',
    buyerFirstName: 'Chidi',
    sellerId: 'usr_adaeze',
    productId: 'prd_019',
    paidAgoMs: 5 * DAY,
    method: 'ussd',
    progress: { page: null, pageCount: null, positionSec: 40, durationSec: 600 },
  },
  // Waiting for Adaeze: about 38 hours left to answer.
  {
    orderId: 'ord_fx_c_waiting',
    entitlementId: 'ent_f06',
    userId: 'usr_chidi',
    buyerFirstName: 'Chidi',
    sellerId: 'usr_adaeze',
    productId: 'prd_033',
    paidAgoMs: 2 * DAY,
    method: 'card',
  },
  // Ngozi's bank opened a chargeback; the sale is on hold.
  {
    orderId: 'ord_fx_n_chargeback',
    entitlementId: 'ent_f07',
    userId: 'usr_ngozi',
    buyerFirstName: 'Ngozi',
    sellerId: 'usr_adaeze',
    productId: 'prd_001',
    paidAgoMs: 2 * DAY,
    method: 'card',
    onHold: true,
  },
  // Ngozi again, inside the window and unused: refused by the abuse limit.
  {
    orderId: 'ord_fx_n_new',
    entitlementId: 'ent_f08',
    userId: 'usr_ngozi',
    buyerFirstName: 'Ngozi',
    sellerId: 'usr_adaeze',
    productId: 'prd_007',
    paidAgoMs: 1 * DAY,
    method: 'card',
  },
];

export const disputeFixtures: DisputeFixture[] = [
  {
    id: 'dsp_fx_refunded',
    orderId: 'ord_fx_c_refunded',
    kind: 'request',
    status: 'refunded',
    reason: 'not_as_described',
    details: 'The Notion template is missing the inventory pages shown in the photos.',
    createdAgoMs: 11 * DAY,
    closedAgoMs: 10 * DAY,
    events: [
      {
        agoMs: 11 * DAY,
        actor: 'buyer',
        type: 'refund_requested',
        note: 'The Notion template is missing the inventory pages shown in the photos.',
      },
      { agoMs: 10 * DAY + 2 * HOUR, actor: 'seller', type: 'seller_approved' },
      { agoMs: 10 * DAY + 2 * HOUR, actor: 'system', type: 'refund_started' },
      { agoMs: 10 * DAY, actor: 'system', type: 'refunded' },
      { agoMs: 10 * DAY, actor: 'system', type: 'access_removed' },
      { agoMs: 10 * DAY, actor: 'system', type: 'earnings_adjusted' },
    ],
  },
  {
    id: 'dsp_fx_review',
    orderId: 'ord_fx_c_review',
    kind: 'request',
    status: 'escalated',
    reason: 'cant_open',
    details: 'The videos stop after a few seconds on my phone.',
    createdAgoMs: 4 * DAY,
    declineReason: 'The videos play fine for every other buyer. Please try on Wi-Fi.',
    events: [
      {
        agoMs: 4 * DAY,
        actor: 'buyer',
        type: 'refund_requested',
        note: 'The videos stop after a few seconds on my phone.',
      },
      {
        agoMs: 3 * DAY,
        actor: 'seller',
        type: 'seller_declined',
        note: 'The videos play fine for every other buyer. Please try on Wi-Fi.',
      },
      {
        agoMs: 2 * DAY,
        actor: 'buyer',
        type: 'escalated',
        note: 'I tried on Wi-Fi and on another phone. Same problem.',
      },
    ],
  },
  {
    id: 'dsp_fx_waiting',
    orderId: 'ord_fx_c_waiting',
    kind: 'request',
    status: 'requested',
    reason: 'cant_open',
    details: 'The ZIP says it is damaged when I open it.',
    createdAgoMs: 10 * HOUR,
    events: [
      {
        agoMs: 10 * HOUR,
        actor: 'buyer',
        type: 'refund_requested',
        note: 'The ZIP says it is damaged when I open it.',
      },
    ],
  },
  {
    id: 'dsp_fx_chargeback',
    orderId: 'ord_fx_n_chargeback',
    kind: 'chargeback',
    status: 'chargeback_open',
    reason: null,
    details: null,
    createdAgoMs: 1 * DAY,
    events: [
      {
        agoMs: 1 * DAY,
        actor: 'system',
        type: 'chargeback_opened',
        note: 'The buyer’s bank opened a dispute about this payment.',
      },
    ],
  },
];
