import type {
  AnalyticsDimension,
  AnalyticsProductsQuery,
  AnalyticsRangeQuery,
  ListProductsQuery,
  SearchKind,
  SearchQuery,
} from '@nexa/api-contract';

/** All query keys in one place so invalidation stays consistent. */
export const queryKeys = {
  me: ['me'] as const,
  /** Onboarding (proposed): GET/PATCH /v1/me/onboarding. */
  onboarding: ['me', 'onboarding'] as const,
  /** Onboarding Phase 3 (proposed): GET /v1/onboarding/product-ideas. */
  productIdeas: (category: string | null) => ['onboarding', 'ideas', category ?? 'all'] as const,
  /** Onboarding Phase 4 (proposed): GET /v1/explainers (public teaching text). */
  explainers: ['explainers'] as const,
  /** Onboarding Phase 4 (proposed): GET /v1/announcements. */
  announcements: ['announcements'] as const,
  /** F12: release-module flags from the server (GET /v1/flags). */
  appFlags: ['flags'] as const,
  /** Maintenance and forced updates (GET /v1/app-status, proposed). */
  appStatus: ['app-status'] as const,
  discoverHome: ['discover', 'home'] as const,
  /** R10 (proposed): the For You feed, per signed-in user (pages from the server). */
  feed: (userId: string | null) => ['feed', userId] as const,
  feedAll: ['feed'] as const,
  /** R10: leaderboards per tab, period and category. Prefix ['discovery-leaderboards'] refreshes all. */
  leaderboards: ['discovery-leaderboards'] as const,
  leaderboard: (tab: 'creators' | 'products', period: string, category: string | null) =>
    ['discovery-leaderboards', tab, period, category] as const,
  /** R10: featured collections. */
  collections: ['collections'] as const,
  collection: (slug: string) => ['collections', slug] as const,
  /** F10. One key per kind and query: an old search can never overwrite a newer one. */
  search: (kind: SearchKind, query: Omit<SearchQuery, 'kind' | 'cursor' | 'limit'>) =>
    ['search', kind, query] as const,
  searchSuggestions: (q: string) => ['search', 'suggestions', q] as const,
  trending: ['discover', 'trending'] as const,
  newArrivals: ['discover', 'new'] as const,
  /** F11 seller analytics. Prefix ['analytics'] refreshes all of it. */
  analytics: ['analytics'] as const,
  analyticsMetrics: ['analytics', 'metrics'] as const,
  analyticsSummary: (keys: string[], range: AnalyticsRangeQuery) =>
    ['analytics', 'summary', keys.join(','), range] as const,
  analyticsTimeseries: (
    metric: string,
    range: AnalyticsRangeQuery,
    bucket: string | null,
    breakdown: AnalyticsDimension | null,
  ) => ['analytics', 'timeseries', metric, range, bucket, breakdown] as const,
  analyticsBreakdown: (metric: string, by: AnalyticsDimension, range: AnalyticsRangeQuery) =>
    ['analytics', 'breakdown', metric, by, range] as const,
  analyticsCustomers: (range: AnalyticsRangeQuery, scope: 'all' | 'physical' = 'all') =>
    ['analytics', 'customers', range, scope] as const,
  analyticsInsights: (range: AnalyticsRangeQuery, section: string | null = null) =>
    ['analytics', 'insights', range, section] as const,
  analyticsDashboard: ['analytics', 'dashboard'] as const,
  /** R6 (proposed): tracking links refresh with the rest of analytics. */
  trackingLinks: (archived: boolean, range: AnalyticsRangeQuery) =>
    ['analytics', 'tracking-links', archived, range] as const,
  trackingLink: (id: string, range: AnalyticsRangeQuery) =>
    ['analytics', 'tracking-link', id, range] as const,
  analyticsRestock: ['analytics', 'restock'] as const,
  analyticsAreas: (range: AnalyticsRangeQuery, state: string | null) =>
    ['analytics', 'areas', range, state] as const,
  analyticsDelivery: (range: AnalyticsRangeQuery) => ['analytics', 'delivery', range] as const,
  analyticsProducts: (query: Omit<AnalyticsProductsQuery, 'cursor' | 'limit'>) =>
    ['analytics', 'products', query] as const,
  analyticsProduct: (id: string, range: AnalyticsRangeQuery) =>
    ['analytics', 'product', id, range] as const,
  analyticsFunnel: (
    range: AnalyticsRangeQuery,
    productId: string | null,
    funnel: 'buy' | 'cart' = 'buy',
  ) => ['analytics', 'funnel', range, productId, funnel] as const,
  analyticsSources: (range: AnalyticsRangeQuery) => ['analytics', 'sources', range] as const,
  analyticsHeatmap: (range: AnalyticsRangeQuery, metric: string) =>
    ['analytics', 'heatmap', range, metric] as const,
  categories: ['discover', 'categories'] as const,
  /** R7 student marketplace. Prefix ['campus'] refreshes all of it. */
  campus: ['campus'] as const,
  campusList: (q: string, type: string | null) => ['campus', 'list', q, type] as const,
  campusOne: (id: string) => ['campus', 'one', id] as const,
  myCampus: ['campus', 'mine'] as const,
  pickupPoints: (campusId: string) => ['campus', 'pickup-points', campusId] as const,
  studentVerification: ['campus', 'verification'] as const,
  studentMarketplace: (campusId: string) => ['campus', 'marketplace', campusId] as const,
  usernameAvailability: (username: string) => ['usernames', username] as const,
  dataExport: ['me', 'data-export'] as const,
  /** F13 privacy: consents and the deletion facts (blockers, what's kept). */
  consents: ['me', 'consents'] as const,
  deletion: ['me', 'deletion'] as const,
  /** F13 legal. Prefix ['legal'] refreshes all of it (e.g. after a new version). */
  legal: ['legal'] as const,
  legalDocuments: ['legal', 'documents'] as const,
  legalDocument: (id: string, version: number | null) =>
    ['legal', 'document', id, version] as const,
  legalRequired: ['legal', 'required'] as const,
  /** F13 verification (tiers, Tier 1, Tier 2 documents): the server's view, never the number. */
  verification: ['verification'] as const,
  /** Public store reads, by the slug in the URL. Prefix ['stores'] invalidates all of them. */
  store: (slug: string) => ['stores', slug] as const,
  stores: ['stores'] as const,
  myStore: ['me', 'store'] as const,
  publicProduct: (store: string, product: string) =>
    ['products', 'public', store, product] as const,
  publicProfile: (username: string) => ['users', username] as const,
  productTypes: ['product-types'] as const,
  tags: (q: string) => ['tags', q] as const,
  feePreview: (priceKobo: number) => ['fees', priceKobo] as const,
  /** Prefix for every seller product query. */
  myProducts: ['me', 'products'] as const,
  myProductList: (state: string) => ['me', 'products', 'list', state] as const,
  ownProduct: (id: string) => ['me', 'products', 'one', id] as const,
  slugAvailability: (slug: string) => ['slugs', slug] as const,
  products: (query: Omit<ListProductsQuery, 'cursor'> = {}) => ['products', query] as const,
  storeProducts: (slug: string, kind?: 'service') =>
    ['products', { storeSlug: slug, ...(kind ? { kind } : {}) }, 'infinite'] as const,
  /** Prefix for every library list (all tabs and searches). */
  library: ['library'] as const,
  libraryList: (tab: string, q: string) => ['library', 'list', tab, q] as const,
  /**
   * Short-lived access (signed URL or link) for one item. Its own prefix, so refreshing the
   * library never refetches access, and so it can be cleared on its own.
   */
  libraryAccess: (entitlementId: string) => ['library-access', entitlementId] as const,
  libraryAccessAll: ['library-access'] as const,
  libraryDevices: (entitlementId: string) => ['library', 'devices', entitlementId] as const,
  /** Prefix for every order query (F6). */
  orders: ['orders'] as const,
  orderList: (filter: string) => ['orders', 'list', filter] as const,
  serviceOrders: (state: string) => ['orders', 'services', state] as const,
  order: (id: string) => ['orders', 'one', id] as const,
  /** Earnings and payouts (F7). Prefix ['earnings'] refreshes all of them. */
  earnings: ['earnings'] as const,
  earningsSummary: ['earnings', 'summary'] as const,
  earningsTransactions: (filter: string) => ['earnings', 'transactions', filter] as const,
  payouts: ['earnings', 'payouts'] as const,
  payout: (id: string) => ['earnings', 'payouts', 'one', id] as const,
  payoutAccount: ['earnings', 'payout-account'] as const,
  banks: ['banks'] as const,
  /** Chat (owner's addition). Prefix ['chat'] refreshes lists, chats and the badge. */
  chat: ['chat'] as const,
  conversationList: (folder: string) => ['chat', 'list', folder] as const,
  conversation: (id: string) => ['chat', 'one', id] as const,
  messages: (id: string) => ['chat', 'messages', id] as const,
  chatUnread: ['chat', 'unread'] as const,
  chatSettings: ['chat', 'settings'] as const,
  blocks: ['chat', 'blocks'] as const,
  /** Notifications (F9). Prefix ['notifications'] refreshes the inbox, badge and settings. */
  notifications: ['notifications'] as const,
  notificationList: ['notifications', 'list'] as const,
  notificationUnread: ['notifications', 'unread'] as const,
  notificationPrefs: ['notifications', 'preferences'] as const,
  /** Refunds and disputes (F8). Prefix ['disputes'] refreshes every case and list. */
  disputes: ['disputes'] as const,
  dispute: (id: string) => ['disputes', 'one', id] as const,
  disputeList: (role: string, status: string) => ['disputes', 'list', role, status] as const,
  refundEligibility: (orderId: string, reason: string) =>
    ['disputes', 'eligibility', orderId, reason] as const,
  /** Referrals and ambassadors (R8, proposed). Prefix ['referrals'] refreshes all of R8. */
  referrals: ['referrals'] as const,
  referralProgramme: ['referrals', 'me'] as const,
  referredPeople: ['referrals', 'referred'] as const,
  referredPerson: (id: string) => ['referrals', 'referred', 'one', id] as const,
  referralEarnings: (referredId: string | null) =>
    ['referrals', 'earnings', referredId ?? 'all'] as const,
  referralCode: (code: string) => ['referrals', 'code', code] as const,
  referralLeaderboard: (month: string | null) =>
    ['referrals', 'leaderboard', month ?? 'current'] as const,
  ambassador: ['referrals', 'ambassador'] as const,
  ambassadorSignups: (period: string | null) =>
    ['referrals', 'ambassador', 'signups', period ?? 'current'] as const,
  ambassadorPeriods: ['referrals', 'ambassador', 'periods'] as const,
  ambassadorPeriod: (id: string) => ['referrals', 'ambassador', 'periods', id] as const,
  /** Prefix for every public product read (to refresh `viewer` after a purchase). */
  publicProducts: ['products', 'public'] as const,
  /** R1 tips. Prefix ['tips'] refreshes settings, supporters and received tips. */
  tips: ['tips'] as const,
  storeTipSettings: (slug: string) => ['tips', 'store', slug] as const,
  supporters: (slug: string, month: string | null) => ['tips', 'supporters', slug, month] as const,
  myTipSettings: ['tips', 'mine'] as const,
  receivedTip: (id: string) => ['tips', 'received', id] as const,
  /**
   * R3 memberships. Prefix ['memberships'] refreshes everything a payment can change
   * (tiers, my memberships, alerts, invoices, members).
   */
  memberships: ['memberships'] as const,
  storeTiers: (slug: string) => ['memberships', 'store', slug] as const,
  myTiers: ['memberships', 'tiers', 'mine'] as const,
  mySubscriptions: ['memberships', 'subscriptions'] as const,
  subscriptionAlerts: ['memberships', 'alerts'] as const,
  subscription: (id: string) => ['memberships', 'subscription', id] as const,
  subscriptionInvoices: (id: string) => ['memberships', 'invoices', id] as const,
  retainerCycles: (id: string) => ['memberships', 'cycles', id] as const,
  tierChangePreview: (id: string, tierId: string) =>
    ['memberships', 'change-preview', id, tierId] as const,
  subscriberSummary: ['memberships', 'subscribers', 'summary'] as const,
  subscribers: (status: string | null, tierId: string | null) =>
    ['memberships', 'subscribers', 'list', status, tierId] as const,
  /** R3 Part B: posts (the creator's and as a viewer sees them) and broadcast. */
  myPosts: ['memberships', 'posts', 'mine'] as const,
  myPost: (id: string) => ['memberships', 'posts', 'mine', id] as const,
  postPreview: (id: string, as: string, memberDay: number) =>
    ['memberships', 'posts', 'preview', id, as, memberDay] as const,
  storePosts: (slug: string) => ['memberships', 'posts', 'store', slug] as const,
  post: (id: string) => ['memberships', 'post', id] as const,
  postAttachmentAccess: (postId: string, attachmentId: string) =>
    ['memberships', 'post-file', postId, attachmentId] as const,
  myBroadcasts: ['memberships', 'broadcasts', 'mine'] as const,
  broadcastAudience: (minTierId: string | null) =>
    ['memberships', 'broadcasts', 'audience', minTierId] as const,
  channels: ['memberships', 'channels'] as const,
  channelMessages: (slug: string) => ['memberships', 'channels', slug] as const,
  /** R12 Earner. Prefix ['earner'] refreshes the level, history and card. */
  earnerAll: ['earner'] as const,
  earner: ['earner', 'me'] as const,
  earnerHistory: ['earner', 'history'] as const,
  earnerCard: (show: string) => ['earner', 'card', show] as const,
  /** R12 Part B. Prefix ['leaderboards'] refreshes the boards and the privacy settings. */
  leaderboardsAll: ['leaderboards'] as const,
  leaderboardHub: ['leaderboards', 'hub'] as const,
  earnerLeaderboards: ['leaderboards', 'earners'] as const,
  earnerLeaderboard: (month: string | null, category: string | null) =>
    ['leaderboards', 'earners', month, category] as const,
  topClippersAll: ['leaderboards', 'clippers'] as const,
  topClippers: (month: string | null) => ['leaderboards', 'clippers', month] as const,
  leaderboardPrivacy: ['leaderboards', 'privacy'] as const,
  challengesAll: ['challenges'] as const,
  challenges: (status: string) => ['challenges', 'list', status] as const,
  challenge: (id: string) => ['challenges', 'one', id] as const,
  challengeResults: (id: string) => ['challenges', 'results', id] as const,
  rewardsAll: ['rewards'] as const,
  rewards: ['rewards', 'list'] as const,
  reward: (id: string) => ['rewards', 'one', id] as const,
  airdrops: ['airdrops'] as const,
  /** R14 campaigns. Prefix ['campaigns'] refreshes every clipper and owner read. */
  campaignsAll: ['campaigns'] as const,
  campaignOptions: ['campaigns', 'options'] as const,
  campaigns: (filters: string) => ['campaigns', 'list', filters] as const,
  campaign: (id: string) => ['campaigns', 'one', id] as const,
  campaignAssets: (id: string) => ['campaigns', 'one', id, 'assets'] as const,
  mySubmissionsAll: ['campaigns', 'posts'] as const,
  mySubmissions: (group: string) => ['campaigns', 'posts', 'list', group] as const,
  mySubmission: (id: string) => ['campaigns', 'posts', 'one', id] as const,
  socialAccounts: ['campaigns', 'accounts'] as const,
  myCampaignsAll: ['campaigns', 'mine'] as const,
  myCampaigns: ['campaigns', 'mine', 'list'] as const,
  myCampaign: (id: string) => ['campaigns', 'mine', 'one', id] as const,
  campaignStatement: (id: string) => ['campaigns', 'mine', 'one', id, 'statement'] as const,
  brand: ['campaigns', 'mine', 'brand'] as const,
  campaignQuote: (request: string) => ['campaigns', 'mine', 'quote', request] as const,
  campaignPosts: (id: string, group: string) => ['campaigns', 'mine', 'posts', id, group] as const,
  /** R4 physical products. Prefix ['physical'] refreshes stock reads. */
  physicalCategories: ['physical', 'categories'] as const,
  deliveryAreas: ['physical', 'areas'] as const,
  deliveryDefaults: ['physical', 'delivery-defaults'] as const,
  inventory: (filter: string) => ['physical', 'inventory', filter] as const,
  stockMovements: (itemId: string) => ['physical', 'movements', itemId] as const,
  /** R5 physical orders. Prefix ['cart'] refreshes the cart and its quotes. */
  cart: ['cart'] as const,
  deliveryQuotes: (addressId: string | null) => ['cart', 'quotes', addressId] as const,
  addresses: ['addresses'] as const,
  /** R5 Part B: the buyer's WhatsApp order updates setting and the store's number. */
  orderUpdates: ['order-updates'] as const,
  storeWhatsapp: ['store-whatsapp'] as const,
  /** Prefix ['physical-sales'] refreshes the seller's inbox and order screens. */
  physicalSalesAll: ['physical-sales'] as const,
  physicalSales: (tab: string) => ['physical-sales', 'list', tab] as const,
  physicalSale: (id: string) => ['physical-sales', 'one', id] as const,
  /** R9 services. Prefix ['service-sales'] refreshes the seller's inbox and order screens. */
  serviceCategories: (typeCode: string) => ['service-categories', typeCode] as const,
  serviceSalesAll: ['service-sales'] as const,
  serviceSales: (tab: string) => ['service-sales', 'list', tab] as const,
  serviceSale: (id: string) => ['service-sales', 'one', id] as const,
  /** R1 bundles. Prefix ['bundles'] refreshes public and own bundle reads. */
  bundles: ['bundles'] as const,
  storeBundles: (slug: string) => ['bundles', 'store', slug] as const,
  bundlesWithProduct: (productId: string) => ['bundles', 'with-product', productId] as const,
  publicBundle: (store: string, bundle: string) => ['bundles', 'public', store, bundle] as const,
  myBundles: ['bundles', 'mine'] as const,
  ownBundle: (id: string) => ['bundles', 'mine', 'one', id] as const,
  bundleCandidates: (q: string) => ['bundles', 'candidates', q] as const,
  /** R2 imports. Prefix ['imports'] refreshes every import read. */
  imports: ['imports'] as const,
  importList: ['imports', 'list'] as const,
  importSources: (kind: string) => ['imports', 'sources', kind] as const,
  importOne: (id: string) => ['imports', 'one', id] as const,
  importPreview: (id: string) => ['imports', 'one', id, 'preview'] as const,
  importAllRows: (id: string) => ['imports', 'one', id, 'rows'] as const,
  importRows: (id: string, outcome: string | null) =>
    ['imports', 'one', id, 'rows', outcome] as const,
  importTodo: (id: string) => ['imports', 'one', id, 'todo'] as const,
  importInvite: (id: string) => ['imports', 'one', id, 'invite'] as const,
  importConsentText: (purpose: string) => ['imports', 'consent-text', purpose] as const,
  /** R11 reviews. Prefix ['reviews'] refreshes every review read (lists, summaries, mine). */
  reviews: ['reviews'] as const,
  reviewEligibility: (orderId: string) => ['reviews', 'eligibility', orderId] as const,
  productReviews: (id: string, sort: string, stars: number | null) =>
    ['reviews', 'product', id, sort, stars] as const,
  storeReviews: (slug: string, sort: string, stars: number | null) =>
    ['reviews', 'store', slug, sort, stars] as const,
  myReviews: ['reviews', 'mine'] as const,
  sellerReviews: (filter: string) => ['reviews', 'seller', filter] as const,
  sellerReview: (id: string) => ['reviews', 'seller', 'one', id] as const,
  reviewAnalytics: ['reviews', 'analytics'] as const,
  /** R11 badges. */
  myBadges: ['badges', 'mine'] as const,
  /** R15 events. Prefix ['ticketing'] refreshes every guest read (not F11's events). */
  eventsAll: ['ticketing'] as const,
  eventOptions: ['ticketing', 'options'] as const,
  eventSections: (state: string | null) => ['ticketing', 'home', state] as const,
  events: (filters: string) => ['ticketing', 'list', filters] as const,
  event: (id: string) => ['ticketing', 'one', id] as const,
  eventUpdates: (id: string) => ['ticketing', 'one', id, 'updates'] as const,
  eventReviews: (id: string) => ['ticketing', 'one', id, 'reviews'] as const,
  ticketQuotes: (id: string) => ['ticketing', 'one', id, 'quote'] as const,
  ticketQuote: (id: string, selection: string) =>
    ['ticketing', 'one', id, 'quote', selection] as const,
  ticketReservation: (id: string) => ['ticket-reservations', id] as const,
  /** My tickets and transfers. */
  myTicketsAll: ['tickets'] as const,
  myTickets: (group: string) => ['tickets', 'list', group] as const,
  myTicket: (id: string) => ['tickets', 'one', id] as const,
  savedTickets: ['saved-tickets'] as const,
  savedTicket: (id: string) => ['saved-tickets', id] as const,
  /** The door: events I check tickets for, and where one stands. */
  doorEvents: ['door', 'events'] as const,
  doorStatus: (id: string) => ['door', 'one', id] as const,
  ticketTransfersAll: ['ticket-transfers'] as const,
  ticketTransfers: ['ticket-transfers', 'list'] as const,
  ticketTransfer: (id: string) => ['ticket-transfers', 'one', id] as const,
  /** The organiser's side. */
  myEvents: ['my-events', 'list'] as const,
  myEvent: (id: string) => ['my-events', 'one', id] as const,
  eventPromoCodes: (id: string) => ['my-events', 'one', id, 'promo-codes'] as const,
  eventMoney: (id: string) => ['my-events', 'one', id, 'money'] as const,
  eventGuests: (id: string, status: string, q: string) =>
    ['my-events', 'one', id, 'guests', status, q] as const,
  eventMessages: (id: string) => ['my-events', 'one', id, 'messages'] as const,
  eventStaff: (id: string) => ['my-events', 'one', id, 'staff'] as const,
  campusGroups: ['my-events', 'groups'] as const,
};
