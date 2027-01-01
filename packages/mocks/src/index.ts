// The mock Nexa Hub backend, shared by the app (EXPO_PUBLIC_USE_MOCKS), the web (USE_MOCKS)
// and tests. Fixtures are plain data typed by the generated API types.
export * from './fixtures';
export {
  DELETION_GRACE_DAYS,
  maskEmail,
  maskPhone,
  MockAuthServer,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_MS,
  OTP_TTL_MS,
  type MockResult,
  type MockServerOptions,
} from './auth/server';
export { MOCK_UPLOAD_ORIGIN, MockStoreServer, type MockStoreServerOptions } from './stores/server';
export {
  createMockServer,
  handleMockRequest,
  type MockFlags,
  type MockRequest,
  type MockResponse,
  type MockScenario,
} from './handlers';
export { createMockFetch, type MockFetchOptions } from './mock-fetch';
export {
  contentKindOf,
  MOCK_FILES_ORIGIN,
  MockLibraryServer,
  SAMPLE_CONTENT,
  SAMPLE_FIRST_PAGE,
  type GatewayResult,
  type MockLibraryServerOptions,
  type SampleFile,
} from './library/server';
export {
  MOCK_CHECKOUT_ORIGIN,
  isFixtureOrderId,
  MockOrderServer,
  type CaseProvider,
  type FulfilledOrder,
  type CheckoutFlags,
  type MockCheckoutOutcome,
  type MockOrderServerOptions,
  type SavedCardOutcome,
} from './orders/server';
export { platformFeeKobo } from './orders/fees';
export {
  ACCOUNT_CHANGE_HOLD_HOURS,
  DIGITAL_HOLD_DAYS,
  maskAccount,
  MINIMUM_PAYOUT_KOBO,
  MockEarningsServer,
  nextPayoutDate,
  TIER0_PAYOUT_LIMIT_KOBO,
  type EarningsEvent,
  type MockEarningsServerOptions,
  type PayoutRunOutcome,
} from './earnings/server';
export {
  ESCALATION_WINDOW_DAYS,
  MockDisputeServer,
  REFUND_RETRY_MINUTES,
  REFUND_WINDOW_DAYS,
  SELLER_RESPONSE_HOURS,
  SUBSTANTIAL_USE_SHARE,
  type DisputeNotification,
  type MockDisputeServerOptions,
} from './disputes/server';
export {
  HIDE_AMOUNTS_DEFAULT,
  MockNotificationServer,
  SALE_BATCH_HOURS,
  type DeliveryLogEntry,
  type MockNotificationServerOptions,
  type MockPush,
  type PublishedEvent,
  type SkipReason,
} from './notifications/server';
export {
  MockChatServer,
  REQUEST_MESSAGE_LIMIT,
  type ChatEvent,
  type MockChatServerOptions,
} from './chat/server';
export { bankFixtures, UNSUPPORTED_BANK_CODE } from './fixtures/banks';
export { MockProductServer, type MockProductServerOptions } from './products/server';
export { memoryPersistence, type MockPersistence } from './persistence';
export { setMockLogger, type MockLogger } from './log';
export { MockEventServer } from './events/server';
export { eventPublicKey, readTicketToken, setTicketHash } from './events/tokens';
export {
  DEFAULT_CATALOGUE_PRODUCTS,
  DEFAULT_CATALOGUE_STORES,
  generateCatalogue,
  seededRandom,
  type Catalogue,
  type CatalogueOptions,
} from './search/catalogue';
export { MockSearchServer, type HomeFlags, type MockSearchServerOptions } from './search/server';
export { SYNONYM_GROUPS } from './search/synonyms';
export { correctWord, normalize, parseQuery, searchable } from './search/text';
export { createSearchBackend, type SearchBackendOptions } from './search/backend';
export {
  maskBuyer,
  MockAnalyticsServer,
  type AnalyticsFlags,
  type MockAnalyticsServerOptions,
} from './analytics/server';
export { DEFAULT_LAYOUT, METRICS } from './analytics/metrics';
export { HISTORY_DAYS } from './earnings/server';
export {
  maskAccountAdmin,
  maskEmailAdmin,
  maskPhoneAdmin,
  MockAdminServer,
  type MockAdminServerOptions,
} from './admin/server';
export {
  adminAccounts,
  FLAG_CATALOGUE,
  KILL_SWITCH_CATALOGUE,
  MOCK_ADMIN_PASSWORD,
  MOCK_ADMIN_TWO_STEP_CODE,
  ROLE_PERMISSIONS,
  ROLE_SECTIONS,
} from './admin/catalogue';
export { createMockBackend, type MockBackend, type MockBackendOptions } from './backend';
export { MockReferralServer, type MockReferralServerOptions } from './referrals/server';
export { CAMPUSES, R8_SEED_USERS } from './referrals/fixtures';
export * as referralRules from './referrals/rules';
// R1: tips, pay what you want, bundles (all proposed)
export { MockTipServer, TIP_PRESETS_KOBO, type MockTipServerOptions } from './tips/server';
// R2: imports by CSV (all proposed)
export {
  checkCoverUrl,
  CONSENT_TEXT_VERSION,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ROWS,
  MOCK_FILE_ORIGIN,
  MockImportServer,
  type MockImportServerOptions,
  type SentEmail,
} from './imports/server';
// R9: services and escrow (all proposed)
export { MockServiceServer, type MockServiceServerOptions } from './services/server';
export { seedServiceOrders, SAMPLE_SERVICE_ORDER_IDS } from './services/seed';
export { serviceCategories } from './services/listing';
// R5: physical orders (all proposed)
export {
  MockPhysicalOrderServer,
  nigerianE164,
  type MockPhysicalOrderServerOptions,
} from './physical/orders';
export {
  seedPhysicalOrders,
  SAMPLE_PART_B_ORDER_IDS,
  SAMPLE_PHYSICAL_ORDER_IDS,
} from './physical/seed';
// R3: memberships (all proposed)
export {
  MockMembershipServer,
  type MockMembershipServerOptions,
  ACCESS_STATUSES,
} from './memberships/server';
export * as membershipRules from './memberships/rules';
export {
  MockMemberContentServer,
  MOCK_POST_FILES_ORIGIN,
  POST_URL_TTL_MS,
  REMOVED_NOTE,
  type MockMemberContentServerOptions,
} from './memberships/content';
export { decodeCsvBytes, parseCsv, detectSeparator, utf8Bytes } from './imports/csv';
export { parsePrice, suggestNaira } from './imports/prices';
export * from './imports/fixtures';
export {
  MockBundleServer,
  PARTLY_OWNED_PRICE_NOTE,
  type MockBundleServerOptions,
} from './bundles/server';
export { tipFeeKobo, TIP_FEE_LABEL } from './orders/fees';
export { effectivePricing, quickPicksKobo } from './products/pricing';

// R7 student marketplace (proposed)
export { MockCampusServer, maskSchoolEmail } from './campus/server';
export {
  BOOKING_SOON,
  CAMPUS_BLOCK_KEYWORDS,
  CAMPUS_FLAG_KEYWORDS,
  CAMPUS_SAFETY_TIPS,
  CAMPUS_SERVICE_CATEGORIES,
  CAMPUS_SERVICES_GROUP,
  ORIGINAL_WORK_RULE,
} from './campus/data';
export { MockEarnerServer, NEAR_PERCENT, type MockEarnerServerOptions } from './earner/server';
export { LinkedAccounts, type LinkSignal } from './earner/linked-accounts';
