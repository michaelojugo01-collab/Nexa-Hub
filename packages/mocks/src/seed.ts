/**
 * What `apps/api/seed` copies into a local database (`@nexa/mocks/seed`): the fixtures only, no
 * pretend server. Nothing about the ledger, earnings or payouts: those come from the real ledger.
 */
export { FLAG_CATALOGUE } from './admin/catalogue';
export { campaignFixtures } from './campaigns/fixtures';
export type { CampaignRecord } from './campaigns/server';
export { CAMPUS_SEEDS } from './campus/data';
export {
  categories,
  entitlementFixtures,
  fixtureFollows,
  fixtureUsers,
  productRecordsFresh,
  productTypes,
  profileFixtures,
  refundOrderFixtures,
  slugify,
  storeRecords,
} from './fixtures';
export { KEMI_USER_ID, kemiHistory } from './fixtures/kemi';
export { platformFeeKobo } from './orders/fees';
export { meHalima, meTolu } from './referrals/fixtures';
export { chidiReviews, seedReviews } from './reviews/fixtures';
