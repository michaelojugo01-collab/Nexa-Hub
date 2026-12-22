// Fixtures are plain data typed by the generated API types.
// The mock API and the tests both import from here.
export { discoverHome, discoverHomeEmpty } from './discover-home';
export { meAmaka, meBuyer, meKemi, meNgozi, meSeller, meTunde } from './me';
export {
  disputeFixtures,
  refundOrderFixtures,
  type DisputeEventFixture,
  type DisputeFixture,
  type RefundOrderFixture,
} from './refunds';
export {
  DEFAULT_DOWNLOAD_LIMIT,
  entitlementFixtures,
  type DeviceRecord,
  type EntitlementFixture,
} from './library';
export {
  isListed,
  productRecords,
  productRecordsFresh,
  products,
  SAMPLE_AUDIO_CLIP,
  SAMPLE_VIDEO_CLIP,
  toProductSummary,
  type AssetRecord,
  type ProductRecord,
} from './products';
export { findProductType, productTypes, prohibitedCategories, tagFixtures } from './product-types';
export { profileFixtures, type ProfileSeed } from './profiles';
export { slugify } from './slugify';
export {
  findStore,
  fixtureFollows,
  reservedSlugs,
  storeRecords,
  stores,
  toPublicStore,
  toSummary,
  type StoreRecord,
} from './stores';
export { categories } from './categories';
export {
  CAMPUS_FIXTURE_STORES,
  CAMPUS_MODERATION_FIXTURES,
  STUDENT_FIXTURES,
  UNILAG_HOSTELS,
  meDayo,
  meTemi,
  type StudentFixture,
} from './campus';
export { fixtureUsers, MOCK_OTP_CODE, reservedUsernames, takenUsernames } from './users';
export { coverVariants } from './image-variants';
export {
  bundleFixtures,
  fixtureSupporters,
  tipFixtures,
  tipSettingsFixtures,
  type BundleFixture,
  type TipFixture,
} from './r1';
