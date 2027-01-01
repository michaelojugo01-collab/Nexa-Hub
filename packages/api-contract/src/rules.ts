import type {
  NotificationCategory,
  NotificationChannel,
  NotificationEvent,
  UploadKind,
} from './client';

/**
 * Format rules that mirror the contract (openapi.yaml). Shared by the app, the mock backend
 * and the web. Availability (taken / reserved) is only ever decided by the server.
 */

// ── Store links ("slugs") ───────────────────────────────────────────────────

export const SLUG_MIN = 3;
export const SLUG_MAX = 30;

const SLUG_PATTERN = /^(?!.*--)[a-z0-9][a-z0-9-]*[a-z0-9]$/;

export type SlugProblem = 'empty' | 'too-short' | 'too-long' | 'characters' | 'hyphens';

/** Why a slug is not a valid format, or null if it is. */
export function slugProblem(slug: string): SlugProblem | null {
  if (slug.length === 0) return 'empty';
  if (/[^a-z0-9-]/.test(slug)) return 'characters';
  if (slug.length < SLUG_MIN) return 'too-short';
  if (slug.length > SLUG_MAX) return 'too-long';
  if (!SLUG_PATTERN.test(slug)) return 'hyphens';
  return null;
}

export function isValidSlug(slug: string) {
  return slugProblem(slug) === null;
}

// ── Stores ──────────────────────────────────────────────────────────────────

export const STORE_BIO_MAX = 150;
export const STORE_NAME_MIN = 2;
export const STORE_NAME_MAX = 40;

// ── Store images ────────────────────────────────────────────────────────────

/** PROPOSED (docs/decisions.md, F2): the spec asks for limits but gives no numbers. */
export const uploadLimits: Record<UploadKind, { maxBytes: number; label: string }> = {
  avatar: { maxBytes: 5 * 1024 * 1024, label: '5 MB' },
  banner: { maxBytes: 10 * 1024 * 1024, label: '10 MB' },
};

export const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageType = (typeof allowedImageTypes)[number];

export function isAllowedImageType(type: string): type is AllowedImageType {
  return (allowedImageTypes as readonly string[]).includes(type);
}

// ── Products (F4) ───────────────────────────────────────────────────────────

export const PRODUCT_TITLE_MAX = 80;
export const PRODUCT_DESCRIPTION_MAX = 500;
/** ₦100 minimum price, in kobo. */
export const PRODUCT_MIN_PRICE_KOBO = 10_000;
export const PRODUCT_TAGS_MAX = 5;
export const PRODUCT_PREVIEW_PAGES_MAX = 5;
/** Cover images are 4:3. */
export const PRODUCT_COVER_ASPECT = 4 / 3;
/** Bytes per multipart part (S3's minimum is 5 MB except the last part). */
export const UPLOAD_PART_SIZE = 5 * 1024 * 1024;

// ── Physical products (R4, proposed; docs/decisions.md 2026-12-20) ─────────────
/** Photos per physical listing (TOO_MANY_PHOTOS). */
export const PHYSICAL_PHOTOS_MAX = 5;
/** The app shrinks photos before upload: long edge, JPEG quality (0–1), size before shrinking. */
export const PHYSICAL_PHOTO_LONG_EDGE = 1600;
export const PHYSICAL_PHOTO_QUALITY = 0.8;
export const PHYSICAL_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
/** Variant limits (VARIANT_LIMIT): option types, values per type, combinations. */
export const VARIANT_OPTIONS_MAX = 2;
export const VARIANT_VALUES_MAX = 10;
export const VARIANT_COMBINATIONS_MAX = 50;
/** Default low-stock threshold (the seller can change it per product). */
export const LOW_STOCK_DEFAULT = 3;
/** How long a checkout holds stock before it is released (mock; the real API uses row locks). */
export const STOCK_RESERVATION_MS = 15 * 60_000;

// ── Physical orders (R5, proposed; docs/decisions.md 2026-12-21). Mock defaults, not final. ──
/** Most of one item a cart line can hold. */
export const CART_LINE_MAX_QUANTITY = 10;
/** Saved addresses per buyer. */
export const ADDRESSES_MAX = 10;
/** R5-3: the seller accepts within 24 hours (reminder at 12), or the order is refunded. */
export const ACCEPT_WINDOW_MS = 24 * 3_600_000;
export const ACCEPT_REMINDER_MS = 12 * 3_600_000;
/** R5-1 / R5-2: days after delivery before the order confirms itself and money is released. */
export const AUTO_CONFIRM_COURIER_DAYS = 3;
export const AUTO_CONFIRM_SELF_DAYS = 5;
/** R5-4: returns within 7 days of delivery. */
export const RETURN_WINDOW_DAYS = 7;
/** R5-9: delivery quotes last 15 minutes. */
export const DELIVERY_QUOTE_TTL_MS = 15 * 60_000;
/** R5-6: wrong pickup codes allowed before a short lock (RATE_LIMITED). */
export const PICKUP_CODE_ATTEMPTS = 5;
/** R5 Part B: the seller answers a return within 48 hours, or it goes to Nexa by itself. */
export const RETURN_RESPOND_MS = 48 * 3_600_000;
/** R5 Part B: after a declined return the buyer has 3 days to ask Nexa, then the order confirms. */
export const RETURN_ESCALATE_DAYS = 3;
/** R5 Part B: photos on a return request. */
export const RETURN_PHOTOS_MAX = 5;
/** R5 Part B: a problem can be reported up to 30 days after delivery (or dispatch). */
export const PROBLEM_WINDOW_DAYS = 30;

/** A link buyers get after paying: https only, with a real host. */
export function isValidProductLink(link: string) {
  if (!/^https:\/\/[^\s/$.?#][^\s]*$/i.test(link.trim())) return false;
  const host = /^https:\/\/([^/?#:]+)/i.exec(link.trim())?.[1] ?? '';
  return host.includes('.') && !host.endsWith('.');
}

// ── Library (F5) ────────────────────────────────────────────────────────────

/** Spec, F5: maximum 2 devices per entitlement. */
export const LIBRARY_DEVICE_LIMIT = 2;
/** Default downloads per DOWNLOAD_LIMITED purchase (F4 decision). */
export const LIBRARY_DEFAULT_DOWNLOAD_LIMIT = 5;
/** Signed URLs last about 5 minutes (the server decides; this is the mock's default). */
export const SIGNED_URL_TTL_SEC = 300;
/** PROPOSED: one device removal per entitlement every 30 days. */
export const DEVICE_REMOVAL_COOLDOWN_DAYS = 30;
export const REPORT_DETAIL_MAX = 500;

/** Error codes of the library endpoints (openapi.yaml, F5). */
export const LibraryErrorCode = {
  ENTITLEMENT_NOT_FOUND: 'ENTITLEMENT_NOT_FOUND',
  ENTITLEMENT_REVOKED: 'ENTITLEMENT_REVOKED',
  ENTITLEMENT_EXPIRED: 'ENTITLEMENT_EXPIRED',
  DEVICE_LIMIT_REACHED: 'DEVICE_LIMIT_REACHED',
  DOWNLOAD_LIMIT_REACHED: 'DOWNLOAD_LIMIT_REACHED',
  SIGNED_URL_EXPIRED: 'SIGNED_URL_EXPIRED',
  SIGNED_URL_INVALID: 'SIGNED_URL_INVALID',
  WATERMARK_PENDING: 'WATERMARK_PENDING',
  NOT_DOWNLOADABLE: 'NOT_DOWNLOADABLE',
  DEVICE_REMOVAL_LIMITED: 'DEVICE_REMOVAL_LIMITED',
} as const;

// ── Checkout (F6) ───────────────────────────────────────────────────────────

/** Error codes of the checkout endpoints (openapi.yaml, F6). */
export const CheckoutErrorCode = {
  ALREADY_OWNED: 'ALREADY_OWNED',
  OWN_PRODUCT: 'OWN_PRODUCT',
  PRODUCT_UNAVAILABLE: 'PRODUCT_UNAVAILABLE',
  PRICE_CHANGED: 'PRICE_CHANGED',
  CHECKOUT_DISABLED: 'CHECKOUT_DISABLED',
  PAYMENT_EXPIRED: 'PAYMENT_EXPIRED',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  ORDER_ALREADY_PAID: 'ORDER_ALREADY_PAID',
} as const;

/** Final payment states: nothing changes after these. */
export const FINAL_PAYMENT_STATUSES = ['successful', 'failed', 'cancelled', 'expired'] as const;

/** The app's return address after the hosted checkout. A redirect only means "go and ask". */
export const CHECKOUT_RETURN_PATH = 'checkout/return';

// ── Earnings and payouts (F7) ───────────────────────────────────────────────

/** NUBAN: Nigerian account numbers have 10 digits. Format only; the bank decides the rest. */
export const ACCOUNT_NUMBER_LENGTH = 10;
export function isAccountNumberFormat(value: string) {
  return /^\d{10}$/.test(value);
}

/** Error codes of the earnings and payout endpoints (openapi.yaml, F7). */
export const EarningsErrorCode = {
  ACCOUNT_RESOLVE_FAILED: 'ACCOUNT_RESOLVE_FAILED',
  ACCOUNT_NAME_MISMATCH: 'ACCOUNT_NAME_MISMATCH',
  INVALID_ACCOUNT_NUMBER: 'INVALID_ACCOUNT_NUMBER',
  BANK_NOT_SUPPORTED: 'BANK_NOT_SUPPORTED',
  STEP_UP_REQUIRED: 'STEP_UP_REQUIRED',
  PAYOUT_ACCOUNT_LOCKED: 'PAYOUT_ACCOUNT_LOCKED',
  PAYOUTS_DISABLED: 'PAYOUTS_DISABLED',
  TIER_LIMIT_REACHED: 'TIER_LIMIT_REACHED',
} as const;

// ── Refunds and disputes (F8) ───────────────────────────────────────────────
// The server decides whether a refund is allowed, the amount and every outcome. These are
// only the request-format limits, mirrored so the app can stop a file before uploading it.

export const REFUND_DETAILS_MAX = 500;
export const DISPUTE_NOTE_MAX = 500;
export const DECLINE_REASON_MIN = 10;
/** PROPOSED (default, not final): evidence images, 10 MB each, 5 per side per case. */
export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const EVIDENCE_MAX_LABEL = '10 MB';
export const EVIDENCE_MAX_FILES = 5;

/** Error codes of the refund and dispute endpoints (openapi.yaml, F8). */
export const RefundErrorCode = {
  REFUND_WINDOW_CLOSED: 'REFUND_WINDOW_CLOSED',
  CONTENT_SUBSTANTIALLY_USED: 'CONTENT_SUBSTANTIALLY_USED',
  REFUND_ALREADY_REQUESTED: 'REFUND_ALREADY_REQUESTED',
  REFUND_NOT_ALLOWED: 'REFUND_NOT_ALLOWED',
  ORDER_NOT_ELIGIBLE: 'ORDER_NOT_ELIGIBLE',
  EVIDENCE_TOO_LARGE: 'EVIDENCE_TOO_LARGE',
  EVIDENCE_TYPE_NOT_ALLOWED: 'EVIDENCE_TYPE_NOT_ALLOWED',
  EVIDENCE_LIMIT_REACHED: 'EVIDENCE_LIMIT_REACHED',
  RESPONSE_DEADLINE_PASSED: 'RESPONSE_DEADLINE_PASSED',
  DISPUTE_NOT_OPEN: 'DISPUTE_NOT_OPEN',
} as const;

// ── Notifications (F9) ──────────────────────────────────────────────────────

export type CatalogueEntry = {
  category: NotificationCategory;
  /** Channels this event may use. */
  channels: NotificationChannel[];
  /** Channels that can't be turned off (PREFERENCE_LOCKED). */
  locked: NotificationChannel[];
  module: string;
  /** Release modules: hidden until this feature flag is on. */
  flag?:
    | 'tips'
    | 'referrals'
    | 'ambassadors'
    | 'memberships'
    | 'broadcast'
    | 'reviews'
    | 'sellerBadges'
    | 'studentMarketplace'
    | 'earnerLevels'
    | 'challenges'
    | 'rewards'
    | 'airdrops'
    | 'campaigns'
    | 'imports'
    | 'physicalProducts'
    | 'physicalOrders'
    | 'services'
    | 'events';
};

const money = (category: NotificationCategory, module: string, flag?: CatalogueEntry['flag']) =>
  ({
    category,
    channels: ['push', 'in_app', 'email'],
    locked: ['in_app'],
    module,
    flag,
  }) satisfies CatalogueEntry;
const quiet = (category: NotificationCategory, module: string, flag?: CatalogueEntry['flag']) =>
  ({
    category,
    channels: ['push', 'in_app'],
    locked: ['in_app'],
    module,
    flag,
  }) satisfies CatalogueEntry;
/** R12: push and inbox only; `keep` = the inbox copy can't be turned off. */
const earner = (flag: CatalogueEntry['flag'], keep = false) =>
  ({
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: keep ? ['in_app'] : [],
    module: 'R12',
    flag,
  }) satisfies CatalogueEntry;
/** R14: push and inbox only, never SMS or email. */
const campaign = (keep = true) =>
  ({
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: keep ? ['in_app'] : [],
    module: 'R14',
    flag: 'campaigns',
  }) satisfies CatalogueEntry;
const alert = (category: NotificationCategory, module: string) =>
  ({
    category,
    channels: ['push', 'in_app', 'email', 'sms'],
    locked: ['in_app', 'sms'],
    module,
  }) satisfies CatalogueEntry;

/**
 * The event catalogue (openapi.yaml `NotificationEvent` x-catalogue; a test keeps them equal).
 * The server's worker uses it; the app only uses it to label and to hide flagged categories.
 */
export const NOTIFICATION_CATALOGUE: Record<NotificationEvent, CatalogueEntry> = {
  sale: money('sales', 'F7'),
  tip_received: money('sales', 'R1', 'tips'),
  referral_earning: money('sales', 'R8', 'referrals'),
  order_paid: { ...money('orders', 'F6'), locked: ['in_app', 'email'] },
  renewal: money('orders', 'R3', 'memberships'),
  payout_paid: alert('payouts', 'F7'),
  payout_failed: alert('payouts', 'F7'),
  payout_frozen: alert('payouts', 'F7'),
  refund_requested: money('disputes', 'F8'),
  refund_declined: money('disputes', 'F8'),
  refund_escalated: money('disputes', 'F8'),
  refund_decided: money('disputes', 'F8'),
  refund_completed: { ...money('disputes', 'F8'), locked: ['in_app', 'email'] },
  refund_failed: money('disputes', 'F8'),
  chargeback_opened: money('disputes', 'F8'),
  chargeback_closed: money('disputes', 'F8'),
  security_new_sign_in: alert('security', 'F1'),
  security_bank_account_changed: alert('security', 'F7'),
  drop: { ...money('updates', 'R3', 'memberships'), locked: [] },
  review: { ...money('updates', 'R11', 'reviews'), locked: [] },
  // R11 (proposed): the buyer's neutral "How was it?" (at most one reminder) and the seller's
  // reply; the seller's badge awarded/removed. Never SMS.
  review_request: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: [],
    module: 'R11',
    flag: 'reviews',
  },
  review_reply: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: [],
    module: 'R11',
    flag: 'reviews',
  },
  badge_update: { ...money('updates', 'R11', 'sellerBadges'), locked: ['in_app'] },
  // R7 (proposed): a person approved or rejected a student ID. Never the reason, never SMS.
  student_id_decided: { ...money('updates', 'R7', 'studentMarketplace'), locked: ['in_app'] },
  level_up: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: [],
    module: 'R12',
    flag: 'earnerLevels',
  },
  challenge_started: earner('challenges'),
  challenge_progress: earner('challenges'),
  challenge_won: earner('challenges', true),
  reward_shipped: earner('rewards', true),
  airdrop_received: earner('airdrops', true),
  campaign_reviewed: campaign(),
  campaign_live: campaign(),
  campaign_submission: campaign(),
  campaign_deadline: campaign(),
  submission_decided: campaign(),
  social_account_checked: campaign(),
  campaign_budget_low: campaign(false),
  campaign_budget_exhausted: campaign(),
  campaign_ended: campaign(),
  submission_update: campaign(),
  campaign_settled: campaign(),
  brand_reviewed: campaign(),
  ticket_confirmed: money('orders', 'R15', 'events'),
  ticket_transfer: money('orders', 'R15', 'events'),
  event_reminder: { ...quiet('updates', 'R15', 'events'), locked: [] },
  event_reviewed: quiet('updates', 'R15', 'events'),
  event_sale: { ...quiet('sales', 'R15', 'events'), locked: [] },
  event_sold_out: quiet('sales', 'R15', 'events'),
  event_updated: quiet('updates', 'R15', 'events'),
  event_postponed: money('orders', 'R15', 'events'),
  event_cancelled: money('orders', 'R15', 'events'),
  ticket_refunded: money('orders', 'R15', 'events'),
  event_join_ready: money('orders', 'R15', 'events'),
  event_early_payout: money('sales', 'R15', 'events'),
  event_check_in_summary: quiet('sales', 'R15', 'events'),
  event_settled: money('sales', 'R15', 'events'),
  event_staff: quiet('updates', 'R15', 'events'),
  event_scan_conflict: quiet('sales', 'R15', 'events'),
  // Chat lives in the Messages tab, so a new message is a push only (never the inbox, never SMS).
  message_received: { category: 'messages', channels: ['push'], locked: [], module: 'CHAT' },
  // Onboarding nudges (proposed, mocked): gentle, never SMS, every channel can be turned off.
  draft_waiting: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: [],
    module: 'ONBOARDING',
  },
  setup_left: { category: 'updates', channels: ['in_app'], locked: [], module: 'ONBOARDING' },
  import_finished: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: ['in_app'],
    module: 'R2',
    flag: 'imports',
  },
  import_failed: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: ['in_app'],
    module: 'R2',
    flag: 'imports',
  },
  // R3 (proposed): renewals are designed for failure first. A failed renewal and the last
  // grace day always reach email as well (never SMS: that is for security and payouts).
  renewal_upcoming: money('orders', 'R3', 'memberships'),
  renewal_failed: { ...money('orders', 'R3', 'memberships'), locked: ['in_app', 'email'] },
  grace_ending: { ...money('orders', 'R3', 'memberships'), locked: ['in_app', 'email'] },
  membership_ended: money('orders', 'R3', 'memberships'),
  new_member: money('sales', 'R3', 'memberships'),
  broadcast: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: [],
    module: 'R3',
    flag: 'broadcast',
  },
  // R4 (proposed): stock alerts for the seller (never SMS) and back-in-stock for buyers who
  // asked. Sold out can't be turned off in the inbox.
  low_stock: {
    category: 'sales',
    channels: ['push', 'in_app'],
    locked: [],
    module: 'R4',
    flag: 'physicalProducts',
  },
  out_of_stock: {
    category: 'sales',
    channels: ['push', 'in_app'],
    locked: ['in_app'],
    module: 'R4',
    flag: 'physicalProducts',
  },
  back_in_stock: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: [],
    module: 'R4',
    flag: 'physicalProducts',
  },
  // R5 (proposed): physical orders. New orders and releases for the seller (a new order can't
  // be turned off in the inbox: it has a deadline); one "order update" event for the buyer
  // (accepted, declined, dispatched, ready for pickup, delivered, cancelled). WhatsApp is a
  // separate channel the server adds in Part B for buyers who opted in.
  physical_order_new: money('sales', 'R5', 'physicalOrders'),
  physical_accept_reminder: {
    category: 'sales',
    channels: ['push', 'in_app'],
    locked: ['in_app'],
    module: 'R5',
    flag: 'physicalOrders',
  },
  physical_funds_released: {
    category: 'sales',
    channels: ['push', 'in_app'],
    locked: ['in_app'],
    module: 'R5',
    flag: 'physicalOrders',
  },
  physical_order_update: money('orders', 'R5', 'physicalOrders'),
  return_requested: money('disputes', 'R5', 'physicalOrders'),
  // R9 (proposed): service orders. Push and in-app (email for the ones that need an answer).
  service_order_new: money('sales', 'R9', 'services'),
  service_requirements_submitted: quiet('sales', 'R9', 'services'),
  service_requirements_reminder: money('orders', 'R9', 'services'),
  service_delivered: money('orders', 'R9', 'services'),
  service_revision_requested: quiet('sales', 'R9', 'services'),
  service_auto_approve_soon: money('orders', 'R9', 'services'),
  service_released: quiet('sales', 'R9', 'services'),
  service_cancelled: money('orders', 'R9', 'services'),
  // Referrals and ambassadors (R8, proposed): in-app and push, never SMS.
  referral_signed_up: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: [],
    module: 'R8',
    flag: 'referrals',
  },
  referral_verified: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: [],
    module: 'R8',
    flag: 'referrals',
  },
  referral_rejected: {
    category: 'updates',
    channels: ['push', 'in_app'],
    locked: ['in_app'],
    module: 'R8',
    flag: 'referrals',
  },
  ambassador_statement: {
    category: 'sales',
    channels: ['push', 'in_app'],
    locked: ['in_app'],
    module: 'R8',
    flag: 'ambassadors',
  },
};

export const NOTIFICATION_CATEGORIES: NotificationCategory[] = [
  'sales',
  'orders',
  'payouts',
  'disputes',
  'security',
  'updates',
  'messages',
];

/** Error codes of the notification endpoints (openapi.yaml, F9). */
export const NotificationErrorCode = {
  DEVICE_TOKEN_INVALID: 'DEVICE_TOKEN_INVALID',
  PREFERENCE_LOCKED: 'PREFERENCE_LOCKED',
} as const;

// ── Chat (owner's addition; proposed) ───────────────────────────────────────
// Format limits only. Who can message whom, flags and rate limits are the server's.

export const CHAT_MESSAGE_MAX = 1000;
export const CHAT_PHOTOS_MAX = 4;
/** Proposed: your own messages can be unsent for 15 minutes. */
export const CHAT_UNSEND_MINUTES = 15;

export const ChatErrorCode = {
  RECIPIENT_UNAVAILABLE: 'RECIPIENT_UNAVAILABLE',
  CANNOT_MESSAGE_SELF: 'CANNOT_MESSAGE_SELF',
  MESSAGE_TOO_LONG: 'MESSAGE_TOO_LONG',
  REQUEST_LIMIT_REACHED: 'REQUEST_LIMIT_REACHED',
  CHAT_RATE_LIMITED: 'CHAT_RATE_LIMITED',
  UNSEND_WINDOW_PASSED: 'UNSEND_WINDOW_PASSED',
  ATTACHMENT_TOO_LARGE: 'ATTACHMENT_TOO_LARGE',
  ATTACHMENT_TYPE_NOT_ALLOWED: 'ATTACHMENT_TYPE_NOT_ALLOWED',
  ORDER_NOT_IN_CONVERSATION: 'ORDER_NOT_IN_CONVERSATION',
} as const;

// ── Admin panel (F12) ───────────────────────────────────────────────────────

/** Error codes of `/admin/v1` (openapi.yaml, tag Admin). */
export const AdminErrorCode = {
  FORBIDDEN_ROLE: 'FORBIDDEN_ROLE',
  REASON_REQUIRED: 'REASON_REQUIRED',
  SELF_APPROVAL_NOT_ALLOWED: 'SELF_APPROVAL_NOT_ALLOWED',
  ALREADY_DECIDED: 'ALREADY_DECIDED',
  STALE_VERSION: 'STALE_VERSION',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  TWO_STEP_REQUIRED: 'TWO_STEP_REQUIRED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  TWO_STEP_INVALID: 'TWO_STEP_INVALID',
  TWO_STEP_EXPIRED: 'TWO_STEP_EXPIRED',
  INVALID_STATE: 'INVALID_STATE',
} as const;

/** What a user sees after an admin restricted or suspended them (F12). */
export const AccountStatusErrorCode = {
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  ACCOUNT_RESTRICTED: 'ACCOUNT_RESTRICTED',
} as const;

/** What the app sees while a kill switch is off (503). Checkout and payouts predate F12. */
export const KillSwitchErrorCode = {
  CHECKOUT_DISABLED: 'CHECKOUT_DISABLED',
  PAYOUTS_DISABLED: 'PAYOUTS_DISABLED',
  SIGNUPS_DISABLED: 'SIGNUPS_DISABLED',
  PUBLISHING_DISABLED: 'PUBLISHING_DISABLED',
  UPLOADS_DISABLED: 'UPLOADS_DISABLED',
} as const;

/** Moderation (F12 Part B): the category is on the prohibited list (listing and publish). */
export const ModerationErrorCode = {
  PROHIBITED_CATEGORY: 'PROHIBITED_CATEGORY',
} as const;

/** A rejected listing's note for the seller: this long at least (and at most 300). */
export const SELLER_NOTE_MIN = 10;
export const SELLER_NOTE_MAX = 300;

/** Every admin change needs a reason of at least this many characters (after trimming). */
export const ADMIN_REASON_MIN = 10;
export const ADMIN_REASON_MAX = 500;

/** The admin session ends after this long without a request (proposal: 15 minutes). */
export const ADMIN_IDLE_TIMEOUT_SEC = 900;

// ── R1: tips, pay what you want, bundles (proposed; the server enforces every one) ──

/** Smallest tip or pay-what-you-want amount (provider minimum, spec R1). */
export const R1_MIN_AMOUNT_KOBO = 10_000;
/** Proposed cap for one tip or pay-what-you-want order (AMOUNT_TOO_HIGH): ₦500,000. Not final. */
export const R1_MAX_AMOUNT_KOBO = 50_000_000;
/** Tip message length. */
export const TIP_MESSAGE_MAX = 280;
/** The creator's thank-you note length. */
export const TIP_THANK_YOU_MAX = 200;
/** A bundle holds 2 to 20 of the seller's own live products. */
export const BUNDLE_MIN_ITEMS = 2;
export const BUNDLE_MAX_ITEMS = 20;

// ── R9: services and escrow (proposed, R9-D10; the server enforces every one) ──

/** Packages per service (Basic / Standard / Premium). */
export const SERVICE_PACKAGES_MAX = 3;
export const SERVICE_PACKAGE_NAME_MAX = 30;
/** Delivery time per package, in days. */
export const SERVICE_DELIVERY_DAYS_MIN = 1;
export const SERVICE_DELIVERY_DAYS_MAX = 30;
/** Revisions per package (R9-D6): 0–5, never unlimited. */
export const SERVICE_REVISIONS_MAX = 5;
/** "What's included" lines per package, and their length. */
export const SERVICE_INCLUDES_MAX = 8;
export const SERVICE_INCLUDE_MAX_LENGTH = 80;
/** Requirement questions per service, choices per question, and lengths. */
export const SERVICE_QUESTIONS_MAX = 10;
export const SERVICE_CHOICES_MAX = 6;
export const SERVICE_QUESTION_MIN_LENGTH = 3;
export const SERVICE_QUESTION_MAX_LENGTH = 200;
export const SERVICE_CHOICE_MAX_LENGTH = 60;
export const SERVICE_ANSWER_MAX_LENGTH = 2000;
export const SERVICE_ANSWER_FILES_MAX = 5;
/** Gallery images per service (the first is the cover). */
export const SERVICE_GALLERY_MAX = 5;
/** A delivery: message, files and links. */
export const SERVICE_DELIVERY_MESSAGE_MAX = 2000;
export const SERVICE_DELIVERY_FILES_MAX = 10;
export const SERVICE_DELIVERY_LINKS_MAX = 5;
/** Timeline notes and revision requests. */
export const SERVICE_NOTE_MAX = 1000;
export const SERVICE_REVISION_NOTE_MIN = 10;
/** One requirement or delivery file (50 MB, default, not final). */
export const SERVICE_FILE_MAX_BYTES = 50 * 1024 * 1024;
/** live_online meeting note and in_person area. */
export const SERVICE_MEETING_NOTE_MAX = 200;
export const SERVICE_AREA_MAX = 80;

// ── R12 Earner (proposed) ────────────────────────────────────────────────────
/** Level thresholds in kobo, server side only (Bronze = the first completed sale). */
export const EARNER_LEVELS = [
  { key: 'bronze', name: 'Bronze', rank: 1, thresholdKobo: null },
  { key: 'silver', name: 'Silver', rank: 2, thresholdKobo: 5_000_000 },
  { key: 'gold', name: 'Gold', rank: 3, thresholdKobo: 50_000_000 },
  { key: 'platinum', name: 'Platinum', rank: 4, thresholdKobo: 500_000_000 },
] as const;

export const EarnerErrorCode = {
  NOT_ELIGIBLE: 'NOT_ELIGIBLE',
  CHALLENGE_ENDED: 'CHALLENGE_ENDED',
  ALREADY_JOINED: 'ALREADY_JOINED',
  REWARD_ALREADY_CLAIMED: 'REWARD_ALREADY_CLAIMED',
  REWARD_OUT_OF_STOCK: 'REWARD_OUT_OF_STOCK',
  ADDRESS_REQUIRED: 'ADDRESS_REQUIRED',
  AIRDROP_CAP_EXCEEDED: 'AIRDROP_CAP_EXCEEDED',
} as const;
