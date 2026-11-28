import type { UploadKind } from './client';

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
