import type { components, operations } from './generated/schema';
import {
  createRequester,
  type AdminCampus,
  type AdminCampusCreate,
  type AdminCampusPage,
  type AdminCampusUpdate,
  type AdminStudentRejectRequest,
  type AdminStudentVerification,
  type AdminStudentVerificationPage,
  type DeliveryAreaPage,
  type FetchLike,
} from './client';

type S = components['schemas'];
type AmbassadorCampus = S['AmbassadorCampus'];

export type AdminRole = S['AdminRole'];
export type AdminSection = S['AdminSection'];
export type AdminPermission = S['AdminPermission'];
export type AdminActor = S['AdminActor'];
export type AdminSignInRequest = S['AdminSignInRequest'];
export type AdminTwoStepChallenge = S['AdminTwoStepChallenge'];
export type AdminTwoStepRequest = S['AdminTwoStepRequest'];
export type AdminSession = S['AdminSession'];
export type AdminMe = S['AdminMe'];
export type AdminSearchResult = S['AdminSearchResult'];
export type AdminSearchResults = S['AdminSearchResults'];
export type MaskedField = S['MaskedField'];
export type AdminUserStatus = S['AdminUserStatus'];
export type AdminStoreRef = S['AdminStoreRef'];
export type AdminUserSummary = S['AdminUserSummary'];
export type AdminStatusChange = S['AdminStatusChange'];
export type AdminProductInventory = S['AdminProductInventory'];
export type AdminUserDetail = S['AdminUserDetail'];
export type AdminUserPage = S['AdminUserPage'];
export type AdminActionRequest = S['AdminActionRequest'];
export type AdminTipMessage = S['AdminTipMessage'];
export type AdminTipMessagePage = S['AdminTipMessagePage'];
export type AdminImport = S['AdminImport'];
export type AdminImportPage = S['AdminImportPage'];
export type AdminImportDetail = S['AdminImportDetail'];
export type AdminMembership = S['AdminMembership'];
export type AdminUserMemberships = S['AdminUserMemberships'];
export type AdminSubscriptionDetail = S['AdminSubscriptionDetail'];
export type AdminSubscriptionCancel = S['AdminSubscriptionCancel'];
export type AdminChallenge = S['AdminChallenge'];
export type AdminChallengeInput = S['AdminChallengeInput'];
export type AdminChallengePage = S['AdminChallengePage'];
export type AdminChallengeState = S['AdminChallengeState'];
export type AdminChallengeAction = S['AdminChallengeAction'];
export type AdminRewardClaim = S['AdminRewardClaim'];
export type AdminRewardClaimPage = S['AdminRewardClaimPage'];
export type AdminRewardClaimAction = S['AdminRewardClaimAction'];
export type AdminRewardStock = S['AdminRewardStock'];
export type AdminRewardStockUpdate = S['AdminRewardStockUpdate'];
export type Airdrop = S['Airdrop'];
export type AirdropBudget = S['AirdropBudget'];
export type AirdropCreate = S['AirdropCreate'];
export type AirdropPage = S['AirdropPage'];
export type AdminCampaign = S['AdminCampaign'];
export type AdminCampaignPage = S['AdminCampaignPage'];
export type AdminCampaignAction = S['AdminCampaignAction'];
export type AdminCampaignCreate = S['AdminCampaignCreate'];
export type AdminCampaignEscrow = S['AdminCampaignEscrow'];
export type AdminCampaignLimitUpdate = S['AdminCampaignLimitUpdate'];
export type AdminCampaignQueues = S['AdminCampaignQueues'];
export type AdminSocialAccount = S['AdminSocialAccount'];
export type AdminSocialAccountPage = S['AdminSocialAccountPage'];
export type AdminSocialAccountDecision = S['AdminSocialAccountDecision'];
export type AdminClipper = S['AdminClipper'];
export type AdminCampaignPost = S['AdminCampaignPost'];
export type AdminCampaignPostPage = S['AdminCampaignPostPage'];
export type AdminCampaignPostAction = S['AdminCampaignPostAction'];
export type AdminBrand = S['AdminBrand'];
export type AdminBrandPage = S['AdminBrandPage'];
export type AirdropStatus = S['AirdropStatus'];
export type AdminEventSummary = S['AdminEventSummary'];
export type AdminEventQueues = S['AdminEventQueues'];
export type AdminEventReserve = S['AdminEventReserve'];
export type AdminEventPage = S['AdminEventPage'];
export type AdminEventActions = S['AdminEventActions'];
export type AdminEventTier = S['AdminEventTier'];
export type AdminEvent = S['AdminEvent'];
export type AdminEventAction = S['AdminEventAction'];
export type AdminEventCreateTier = S['AdminEventCreateTier'];
export type AdminEventCreate = S['AdminEventCreate'];
export type AdminTrustCheck = S['AdminTrustCheck'];
export type AdminEventOrganiser = S['AdminEventOrganiser'];
export type AdminEventOrganiserPage = S['AdminEventOrganiserPage'];
export type AdminEarlyPayout = S['AdminEarlyPayout'];
export type AdminEarlyPayoutPage = S['AdminEarlyPayoutPage'];
export type AdminReserveUpdate = S['AdminReserveUpdate'];
export type AdminCheckIn = S['AdminCheckIn'];
export type AdminCheckInPage = S['AdminCheckInPage'];
export type AdminDisputeEvent = S['AdminDisputeEvent'];
export type AdminDisputeTicket = S['AdminDisputeTicket'];
export type LeaderboardExclusion = S['LeaderboardExclusion'];
export type LeaderboardExclusionPage = S['LeaderboardExclusionPage'];
export type LeaderboardExclusionCreate = S['LeaderboardExclusionCreate'];
export type AdminEarner = S['AdminEarner'];
export type AdminEarnerPage = S['AdminEarnerPage'];
export type AdminEarnerOrder = S['AdminEarnerOrder'];
export type AdminEarnerDetail = S['AdminEarnerDetail'];
export type AdminFraudReset = S['AdminFraudReset'];
export type AdminPhysicalOrder = S['AdminPhysicalOrder'];
export type AdminPhysicalOrderPage = S['AdminPhysicalOrderPage'];
export type AdminServiceOrder = S['AdminServiceOrder'];
export type AdminServiceOrderDetail = S['AdminServiceOrderDetail'];
export type AdminServiceOrderPage = S['AdminServiceOrderPage'];
export type AdminCourierStatus = S['AdminCourierStatus'];
export type AdminWhatsappMessage = S['AdminWhatsappMessage'];
export type AdminWhatsappMessagePage = S['AdminWhatsappMessagePage'];
export type AdminReview = S['AdminReview'];
export type AdminReviewPage = S['AdminReviewPage'];
export type AdminReviewAlert = S['AdminReviewAlert'];
export type AdminReviewAlertPage = S['AdminReviewAlertPage'];
export type AdminBadgeCandidate = S['AdminBadgeCandidate'];
export type AdminBadgeCandidatePage = S['AdminBadgeCandidatePage'];
export type BadgeJobResult = S['BadgeJobResult'];
export type BadgeCriteria = S['BadgeCriteria'];
export type BadgeCriteriaUpdate = S['BadgeCriteriaUpdate'];
type ImportStatus = S['ImportStatus'];
type ImportKind = S['ImportKind'];
export type TipMessageStatus = S['TipMessageStatus'];
export type AdminRevealRequest = S['AdminRevealRequest'];
export type AdminRevealedValue = S['AdminRevealedValue'];
export type AdminFlag = S['AdminFlag'];
export type AdminFlagPage = S['AdminFlagPage'];
export type AdminFlagUpdate = S['AdminFlagUpdate'];
export type KillSwitchKey = S['KillSwitchKey'];
export type KillSwitch = S['KillSwitch'];
export type KillSwitchPage = S['KillSwitchPage'];
export type KillSwitchUpdate = S['KillSwitchUpdate'];
export type AuditTargetType = S['AuditTargetType'];
export type AuditEntry = S['AuditEntry'];
export type AuditPage = S['AuditPage'];
export type AdminExportRequest = S['AdminExportRequest'];
export type AdminExport = S['AdminExport'];
export type ProductReview = S['ProductReview'];
export type ModerationStatus = S['ModerationStatus'];
export type ModerationSource = S['ModerationSource'];
export type ModerationItem = S['ModerationItem'];
export type ModerationPage = S['ModerationPage'];
export type ModerationRejectRequest = S['ModerationRejectRequest'];
export type AdminReportStatus = S['AdminReportStatus'];
export type ReportAction = S['ReportAction'];
export type AdminReport = S['AdminReport'];
export type AdminReportPage = S['AdminReportPage'];
export type ReportResolveRequest = S['ReportResolveRequest'];
export type ListEntryStatus = S['ListEntryStatus'];
export type ListEntryUpdate = S['ListEntryUpdate'];
export type ProhibitedCategory = S['ProhibitedCategory'];
export type ProhibitedCategoryPage = S['ProhibitedCategoryPage'];
export type ProhibitedCategoryCreate = S['ProhibitedCategoryCreate'];
export type ScreeningKeyword = S['ScreeningKeyword'];
export type ScreeningKeywordPage = S['ScreeningKeywordPage'];
export type ScreeningKeywordCreate = S['ScreeningKeywordCreate'];
export type ReservedName = S['ReservedName'];
export type ReservedNamePage = S['ReservedNamePage'];
export type ReservedNameCreate = S['ReservedNameCreate'];
export type NameClaimStatus = S['NameClaimStatus'];
export type NameClaim = S['NameClaim'];
export type NameClaimPage = S['NameClaimPage'];
export type NameClaimCreate = S['NameClaimCreate'];
export type NameClaimDecision = S['NameClaimDecision'];
export type AdminDisputeSummary = S['AdminDisputeSummary'];
export type AdminDisputePage = S['AdminDisputePage'];
export type AdminDispute = S['AdminDispute'];
export type AdminDisputeNote = S['AdminDisputeNote'];
export type AdminDisputeNoteCreate = S['AdminDisputeNoteCreate'];
export type AdminDisputeDecision = S['AdminDisputeDecision'];
export type AdminReasonOnly = S['AdminReasonOnly'];
export type KycCaseKind = S['KycCaseKind'];
export type KycCase = S['KycCase'];
export type KycCasePage = S['KycCasePage'];
export type KycRejectRequest = S['KycRejectRequest'];
export type KycDocumentLink = S['KycDocumentLink'];
export type AdminUserCompliance = S['AdminUserCompliance'];
export type AdminSellerRef = S['AdminSellerRef'];
export type AdminPayoutAction = S['AdminPayoutAction'];
export type AdminPayoutSummary = S['AdminPayoutSummary'];
export type AdminPayoutPage = S['AdminPayoutPage'];
export type AdminPayoutEvent = S['AdminPayoutEvent'];
export type AdminPayout = S['AdminPayout'];
export type LedgerAccountKey = S['LedgerAccountKey'];
export type LedgerAccount = S['LedgerAccount'];
export type LedgerAccountList = S['LedgerAccountList'];
export type LedgerPostingKind = S['LedgerPostingKind'];
export type LedgerLine = S['LedgerLine'];
export type LedgerPosting = S['LedgerPosting'];
export type LedgerPostingPage = S['LedgerPostingPage'];
export type AdjustmentStatus = S['AdjustmentStatus'];
export type AdjustmentSide = S['AdjustmentSide'];
export type Adjustment = S['Adjustment'];
export type AdjustmentPage = S['AdjustmentPage'];
export type AdjustmentCreate = S['AdjustmentCreate'];
export type FeaturedSlotStatus = S['FeaturedSlotStatus'];
export type FeaturedSlot = S['FeaturedSlot'];
export type FeaturedSlotPage = S['FeaturedSlotPage'];
export type FeaturedSlotCreate = S['FeaturedSlotCreate'];
export type FeaturedPlacement = S['FeaturedPlacement'];
export type AdminCollectionStatus = S['AdminCollectionStatus'];
export type AdminCollectionItem = S['AdminCollectionItem'];
export type AdminCollection = S['AdminCollection'];
export type AdminCollectionPage = S['AdminCollectionPage'];
export type AdminCollectionCreate = S['AdminCollectionCreate'];
export type AdminCollectionUpdate = S['AdminCollectionUpdate'];
export type FeedWeightValues = S['FeedWeightValues'];
export type FeedWeights = S['FeedWeights'];
export type FeedWeightsUpdate = S['FeedWeightsUpdate'];
export type FeedScoreBreakdown = S['FeedScoreBreakdown'];
export type FeedPreviewItem = S['FeedPreviewItem'];
export type FeedPreview = S['FeedPreview'];
export type DiscoveryExclusion = S['DiscoveryExclusion'];
export type DiscoveryExclusionPage = S['DiscoveryExclusionPage'];
export type DiscoveryExclusionCreate = S['DiscoveryExclusionCreate'];
export type PlatformMetric = S['PlatformMetric'];
export type PlatformMetrics = S['PlatformMetrics'];
export type AdminAccount = S['AdminAccount'];
export type AdminAccountPage = S['AdminAccountPage'];
export type AdminAccountCreate = S['AdminAccountCreate'];
export type AdminRoleChange = S['AdminRoleChange'];
type Q<Op extends keyof operations> = NonNullable<operations[Op]['parameters']['query']>;
export type ModerationQuery = Q<'adminListModeration'>;
export type AdminReportsQuery = Q<'adminListReports'>;
export type ReservedNamesQuery = Q<'adminListReservedNames'>;
export type NameClaimsQuery = Q<'adminListNameClaims'>;
export type AdminDisputesQuery = Q<'adminListDisputes'>;
export type KycQuery = Q<'adminListKyc'>;
export type KeywordsQuery = Q<'adminListKeywords'>;
export type StudentVerificationsQuery = Q<'adminListStudentVerifications'>;
export type AdminCampusesQuery = Q<'adminListCampuses'>;
export type AdminReferralSignal = S['AdminReferralSignal'];
export type AdminReferralParty = S['AdminReferralParty'];
export type AdminReferralReview = S['AdminReferralReview'];
export type AdminReferralReviewPage = S['AdminReferralReviewPage'];
export type AdminReferralDecision = S['AdminReferralDecision'];
export type AdminAmbassadorRequest = S['AdminAmbassadorRequest'];
export type AdminAmbassador = S['AdminAmbassador'];
export type AdminAmbassadorPage = S['AdminAmbassadorPage'];
export type AdminAmbassadorMonth = S['AdminAmbassadorMonth'];
export type ReferralReviewsQuery = Q<'adminListReferralReviews'>;
export type AdminPayoutsQuery = Q<'adminListPayouts'>;
export type LedgerEntriesQuery = Q<'adminLedgerEntries'>;
export type AdjustmentsQuery = Q<'adminListAdjustments'>;
export type FeaturedQuery = Q<'adminListFeatured'>;
export type MetricsQuery = Q<'adminMetrics'>;
export type AdminCollectionsQuery = Q<'adminListCollections'>;
export type FeedPreviewQuery = Q<'adminPreviewFeed'>;
export type DiscoveryExclusionsQuery = Q<'adminListDiscoveryExclusions'>;
export type AdminAccountsQuery = Q<'adminListAdminUsers'>;
export type AdminAccountAction = 'disable' | 'enable' | 'reset-two-step';
export type AdminUsersQuery = NonNullable<operations['adminListUsers']['parameters']['query']>;
export type AuditLogQuery = NonNullable<operations['adminListAuditLog']['parameters']['query']>;
export type AdminUserAction = 'restrict' | 'suspend' | 'reinstate';

export type AdminClientOptions = {
  /** e.g. http://localhost:4010 (mock server) — no trailing slash */
  baseUrl: string;
  fetch?: FetchLike;
  /** The admin session token (memory/sessionStorage in the panel; a cookie in production). */
  getToken: () => string | null;
  /** Called once when the server answers 401 (SESSION_EXPIRED / TWO_STEP_REQUIRED). */
  onSessionEnded: () => void;
  timeoutMs?: number;
};

const enc = encodeURIComponent;
type Call = { signal?: AbortSignal };

/** Typed client for `/admin/v1` (F12). The server checks the role on every call. */
export function createAdminClient(options: AdminClientOptions) {
  const request = createRequester({
    baseUrl: options.baseUrl,
    fetch: options.fetch,
    timeoutMs: options.timeoutMs,
    auth: {
      getAccessToken: options.getToken,
      // Admin sessions are never refreshed: a 401 always means sign in again.
      refresh: async () => null,
      onSessionEnded: options.onSessionEnded,
    },
  });

  return {
    signIn: (body: AdminSignInRequest) =>
      request<AdminTwoStepChallenge>('POST', '/admin/v1/auth/sign-in', { body, skipAuth: true }),
    twoStep: (body: AdminTwoStepRequest) =>
      request<AdminSession>('POST', '/admin/v1/auth/two-step', { body, skipAuth: true }),
    signOut: (token: string) =>
      request<void>('POST', '/admin/v1/auth/sign-out', {
        skipAuth: true,
        headers: { Authorization: `Bearer ${token}` },
      }),
    getMe: () => request<AdminMe>('GET', '/admin/v1/me'),
    search: (q: string, call: { signal?: AbortSignal } = {}) =>
      request<AdminSearchResults>('GET', '/admin/v1/search', { query: { q }, ...call }),

    listUsers: (query: AdminUsersQuery = {}, call: { signal?: AbortSignal } = {}) =>
      request<AdminUserPage>('GET', '/admin/v1/users', { query, ...call }),
    getUser: (id: string) => request<AdminUserDetail>('GET', `/admin/v1/users/${enc(id)}`),
    /** R4 (proposed): a physical product's stock and movements, read only. */
    getProductInventory: (id: string) =>
      request<AdminProductInventory>('GET', `/admin/v1/products/${enc(id)}/inventory`),
    userAction: (id: string, action: AdminUserAction, body: AdminActionRequest) =>
      request<AdminUserDetail>('POST', `/admin/v1/users/${enc(id)}/${action}`, { body }),
    revealUserField: (id: string, body: AdminRevealRequest) =>
      request<AdminRevealedValue>('POST', `/admin/v1/users/${enc(id)}/reveal`, { body }),

    listFlags: () => request<AdminFlagPage>('GET', '/admin/v1/flags'),
    updateFlag: (key: string, body: AdminFlagUpdate) =>
      request<AdminFlag>('PATCH', `/admin/v1/flags/${enc(key)}`, { body }),

    listKillSwitches: () => request<KillSwitchPage>('GET', '/admin/v1/kill-switches'),
    setKillSwitch: (key: KillSwitchKey, body: KillSwitchUpdate) =>
      request<KillSwitch>('PUT', `/admin/v1/kill-switches/${enc(key)}`, { body }),

    listAuditLog: (query: AuditLogQuery = {}, call: { signal?: AbortSignal } = {}) =>
      request<AuditPage>('GET', '/admin/v1/audit-log', { query, ...call }),

    createExport: (body: AdminExportRequest) =>
      request<AdminExport>('POST', '/admin/v1/exports', { body }),

    // ── Part B ──
    listModeration: (query: ModerationQuery = {}, call: Call = {}) =>
      request<ModerationPage>('GET', '/admin/v1/moderation', { query, ...call }),
    getModerationItem: (id: string) =>
      request<ModerationItem>('GET', `/admin/v1/moderation/${enc(id)}`),
    approveListing: (id: string, body: AdminActionRequest) =>
      request<ModerationItem>('POST', `/admin/v1/moderation/${enc(id)}/approve`, { body }),
    rejectListing: (id: string, body: ModerationRejectRequest) =>
      request<ModerationItem>('POST', `/admin/v1/moderation/${enc(id)}/reject`, { body }),
    // R1 (proposed): reported tip messages in the moderation queue.
    listTipMessages: (
      query: { status?: TipMessageStatus; cursor?: string; limit?: number } = {},
      call: { signal?: AbortSignal } = {},
    ) => request<AdminTipMessagePage>('GET', '/admin/v1/tip-messages', { query, ...call }),
    decideTipMessage: (id: string, action: 'hide' | 'keep', body: AdminActionRequest) =>
      request<AdminTipMessage>('POST', `/admin/v1/tip-messages/${enc(id)}/${action}`, { body }),
    // R3 (proposed): memberships. Contact details never appear here.
    getUserMemberships: (id: string) =>
      request<AdminUserMemberships>('GET', `/admin/v1/users/${enc(id)}/memberships`),
    getSubscription: (id: string) =>
      request<AdminSubscriptionDetail>('GET', `/admin/v1/subscriptions/${enc(id)}`),
    cancelSubscription: (id: string, body: AdminSubscriptionCancel) =>
      request<AdminSubscriptionDetail>('POST', `/admin/v1/subscriptions/${enc(id)}/cancel`, {
        body,
      }),

    // R5 Part B (proposed): physical orders, couriers, WhatsApp log. Contact details masked.
    listPhysicalOrders: (
      query: {
        status?: S['OrderStatus'];
        needsNexa?: boolean;
        cursor?: string;
        limit?: number;
      } = {},
      call: Call = {},
    ) => request<AdminPhysicalOrderPage>('GET', '/admin/v1/physical-orders', { query, ...call }),
    getPhysicalOrder: (id: string) =>
      request<AdminPhysicalOrder>('GET', `/admin/v1/physical-orders/${enc(id)}`),
    actOnPhysicalOrder: (
      id: string,
      action: 'force-confirm' | 'refund',
      body: AdminActionRequest,
    ) =>
      request<AdminPhysicalOrder>('POST', `/admin/v1/physical-orders/${enc(id)}/${action}`, {
        body,
      }),
    // R9 Part B (proposed): service orders and their escrow.
    listServiceOrders: (
      query: { stage?: S['ServiceStage']; late?: boolean; cursor?: string; limit?: number } = {},
      call: Call = {},
    ) => request<AdminServiceOrderPage>('GET', '/admin/v1/service-orders', { query, ...call }),
    getServiceOrder: (id: string) =>
      request<AdminServiceOrderDetail>('GET', `/admin/v1/service-orders/${enc(id)}`),
    actOnServiceOrder: (
      id: string,
      action: 'force-release' | 'force-refund',
      body: AdminActionRequest,
    ) =>
      request<AdminServiceOrderDetail>('POST', `/admin/v1/service-orders/${enc(id)}/${action}`, {
        body,
      }),
    openServiceFile: (id: string, fileId: string, body: { reason: string }) =>
      request<S['ServiceFileAccess']>(
        'POST',
        `/admin/v1/service-orders/${enc(id)}/files/${enc(fileId)}/access`,
        { body },
      ),
    getCourierStatus: () => request<AdminCourierStatus>('GET', '/admin/v1/couriers'),
    listWhatsappMessages: (query: { cursor?: string; limit?: number } = {}, call: Call = {}) =>
      request<AdminWhatsappMessagePage>('GET', '/admin/v1/whatsapp-messages', { query, ...call }),

    // R11 (proposed): review moderation, bombing alerts, Verified approvals, badge criteria.
    listReviews: (
      query: { status?: 'open' | 'kept' | 'hidden' | 'removed' | 'all'; cursor?: string } = {},
      call: Call = {},
    ) => request<AdminReviewPage>('GET', '/admin/v1/reviews', { query, ...call }),
    actOnReview: (
      id: string,
      action: 'keep' | 'hide' | 'remove' | 'restore',
      body: AdminActionRequest,
    ) => request<AdminReview>('POST', `/admin/v1/reviews/${enc(id)}/${action}`, { body }),
    listReviewAlerts: (query: { cursor?: string } = {}, call: Call = {}) =>
      request<AdminReviewAlertPage>('GET', '/admin/v1/review-alerts', { query, ...call }),
    actOnReviewAlert: (id: string, action: 'hide-all' | 'dismiss', body: AdminActionRequest) =>
      request<AdminReviewAlert>('POST', `/admin/v1/review-alerts/${enc(id)}/${action}`, { body }),
    listBadgeCandidates: (
      query: {
        status?: 'pending' | 'awarded' | 'rejected' | 'revoked' | 'all';
        cursor?: string;
      } = {},
      call: Call = {},
    ) => request<AdminBadgeCandidatePage>('GET', '/admin/v1/badges', { query, ...call }),
    decideBadge: (id: string, action: 'approve' | 'reject' | 'revoke', body: AdminActionRequest) =>
      request<AdminBadgeCandidate>('POST', `/admin/v1/badges/${enc(id)}/${action}`, { body }),
    runBadgeJob: (body: AdminActionRequest) =>
      request<BadgeJobResult>('POST', '/admin/v1/badges/run', { body }),
    getBadgeCriteria: () => request<BadgeCriteria>('GET', '/admin/v1/badge-criteria'),
    updateBadgeCriteria: (body: BadgeCriteriaUpdate) =>
      request<BadgeCriteria>('PUT', '/admin/v1/badge-criteria', { body }),

    // R2 (proposed): sellers' CSV imports. Contact details never appear here.
    listImports: (
      query: { status?: ImportStatus; kind?: ImportKind; q?: string; cursor?: string } = {},
      call: Call = {},
    ) => request<AdminImportPage>('GET', '/admin/v1/imports', { query, ...call }),
    getImport: (id: string) => request<AdminImportDetail>('GET', `/admin/v1/imports/${enc(id)}`),
    cancelImport: (id: string, body: AdminActionRequest) =>
      request<AdminImportDetail>('POST', `/admin/v1/imports/${enc(id)}/cancel`, { body }),

    listReports: (query: AdminReportsQuery = {}, call: Call = {}) =>
      request<AdminReportPage>('GET', '/admin/v1/reports', { query, ...call }),
    getReport: (id: string) => request<AdminReport>('GET', `/admin/v1/reports/${enc(id)}`),
    resolveReport: (id: string, body: ReportResolveRequest) =>
      request<AdminReport>('POST', `/admin/v1/reports/${enc(id)}/resolve`, { body }),

    listProhibitedCategories: () =>
      request<ProhibitedCategoryPage>('GET', '/admin/v1/lists/prohibited-categories'),
    addProhibitedCategory: (body: ProhibitedCategoryCreate) =>
      request<ProhibitedCategory>('POST', '/admin/v1/lists/prohibited-categories', { body }),
    updateProhibitedCategory: (id: string, body: ListEntryUpdate) =>
      request<ProhibitedCategory>('PATCH', `/admin/v1/lists/prohibited-categories/${enc(id)}`, {
        body,
      }),
    listKeywords: (query: KeywordsQuery = {}) =>
      request<ScreeningKeywordPage>('GET', '/admin/v1/lists/keywords', { query }),
    addKeyword: (body: ScreeningKeywordCreate) =>
      request<ScreeningKeyword>('POST', '/admin/v1/lists/keywords', { body }),
    updateKeyword: (id: string, body: ListEntryUpdate) =>
      request<ScreeningKeyword>('PATCH', `/admin/v1/lists/keywords/${enc(id)}`, { body }),
    listReservedNames: (query: ReservedNamesQuery = {}, call: Call = {}) =>
      request<ReservedNamePage>('GET', '/admin/v1/lists/reserved-names', { query, ...call }),
    addReservedName: (body: ReservedNameCreate) =>
      request<ReservedName>('POST', '/admin/v1/lists/reserved-names', { body }),
    removeReservedName: (name: string, body: AdminReasonOnly) =>
      request<void>('DELETE', `/admin/v1/lists/reserved-names/${enc(name)}`, { body }),

    listNameClaims: (query: NameClaimsQuery = {}, call: Call = {}) =>
      request<NameClaimPage>('GET', '/admin/v1/name-claims', { query, ...call }),
    fileNameClaim: (body: NameClaimCreate) =>
      request<NameClaim>('POST', '/admin/v1/name-claims', { body }),
    decideNameClaim: (id: string, body: NameClaimDecision) =>
      request<NameClaim>('POST', `/admin/v1/name-claims/${enc(id)}/decide`, { body }),

    listDisputes: (query: AdminDisputesQuery = {}, call: Call = {}) =>
      request<AdminDisputePage>('GET', '/admin/v1/disputes', { query, ...call }),
    getDispute: (id: string) => request<AdminDispute>('GET', `/admin/v1/disputes/${enc(id)}`),
    addDisputeNote: (id: string, body: AdminDisputeNoteCreate) =>
      request<AdminDispute>('POST', `/admin/v1/disputes/${enc(id)}/notes`, { body }),
    decideDispute: (id: string, body: AdminDisputeDecision) =>
      request<AdminDispute>('POST', `/admin/v1/disputes/${enc(id)}/decide`, { body }),

    // F13 KYC queue (proposed)
    listKyc: (query: KycQuery = {}, call: Call = {}) =>
      request<KycCasePage>('GET', '/admin/v1/kyc', { query, ...call }),
    getKyc: (id: string) => request<KycCase>('GET', `/admin/v1/kyc/${enc(id)}`),
    approveKyc: (id: string, body: AdminActionRequest) =>
      request<KycCase>('POST', `/admin/v1/kyc/${enc(id)}/approve`, { body }),
    rejectKyc: (id: string, body: KycRejectRequest) =>
      request<KycCase>('POST', `/admin/v1/kyc/${enc(id)}/reject`, { body }),
    kycDocumentUrl: (id: string, documentId: string, body: AdminReasonOnly) =>
      request<KycDocumentLink>(
        'POST',
        `/admin/v1/kyc/${enc(id)}/documents/${enc(documentId)}/url`,
        { body },
      ),
    revealKycNumber: (id: string, body: AdminReasonOnly) =>
      request<AdminRevealedValue>('POST', `/admin/v1/kyc/${enc(id)}/reveal`, { body }),

    // R7 (proposed): student checks and campuses. School emails arrive masked.
    listStudentVerifications: (query: StudentVerificationsQuery = {}, call: Call = {}) =>
      request<AdminStudentVerificationPage>('GET', '/admin/v1/student-verifications', {
        query,
        ...call,
      }),
    getStudentVerification: (id: string) =>
      request<AdminStudentVerification>('GET', `/admin/v1/student-verifications/${enc(id)}`),
    studentDocumentUrl: (id: string, documentId: string, body: AdminReasonOnly) =>
      request<KycDocumentLink>(
        'POST',
        `/admin/v1/student-verifications/${enc(id)}/documents/${enc(documentId)}/url`,
        { body },
      ),
    approveStudent: (id: string, body: AdminActionRequest) =>
      request<AdminStudentVerification>(
        'POST',
        `/admin/v1/student-verifications/${enc(id)}/approve`,
        { body },
      ),
    rejectStudent: (id: string, body: AdminStudentRejectRequest) =>
      request<AdminStudentVerification>(
        'POST',
        `/admin/v1/student-verifications/${enc(id)}/reject`,
        { body },
      ),
    listCampuses: (query: AdminCampusesQuery = {}, call: Call = {}) =>
      request<AdminCampusPage>('GET', '/admin/v1/campuses', { query, ...call }),
    getCampus: (id: string) => request<AdminCampus>('GET', `/admin/v1/campuses/${enc(id)}`),
    createCampus: (body: AdminCampusCreate) =>
      request<AdminCampus>('POST', '/admin/v1/campuses', { body }),
    updateCampus: (id: string, body: AdminCampusUpdate) =>
      request<AdminCampus>('PATCH', `/admin/v1/campuses/${enc(id)}`, { body }),
    /** Public list of states (a campus names one). */
    listStates: () => request<DeliveryAreaPage>('GET', '/v1/delivery-areas'),

    // R12 Earner (proposed)
    listEarners: (
      query: {
        level?: S['EarnerLevelKey'];
        q?: string;
        linked?: boolean;
        cursor?: string;
        limit?: number;
      } = {},
      call: Call = {},
    ) => request<AdminEarnerPage>('GET', '/admin/v1/earners', { query, ...call }),
    getEarner: (id: string) => request<AdminEarnerDetail>('GET', `/admin/v1/earners/${enc(id)}`),
    fraudResetEarner: (id: string, body: AdminFraudReset) =>
      request<AdminEarnerDetail>('POST', `/admin/v1/earners/${enc(id)}/fraud-reset`, { body }),

    listChallenges: (
      query: { state?: AdminChallengeState; cursor?: string; limit?: number } = {},
      call: Call = {},
    ) => request<AdminChallengePage>('GET', '/admin/v1/challenges', { query, ...call }),
    getChallenge: (id: string) => request<AdminChallenge>('GET', `/admin/v1/challenges/${enc(id)}`),
    createChallenge: (body: AdminChallengeInput) =>
      request<AdminChallenge>('POST', '/admin/v1/challenges', { body }),
    updateChallenge: (id: string, body: AdminChallengeInput) =>
      request<AdminChallenge>('PATCH', `/admin/v1/challenges/${enc(id)}`, { body }),
    actOnChallenge: (id: string, action: 'publish' | 'end', body: AdminChallengeAction) =>
      request<AdminChallenge>('POST', `/admin/v1/challenges/${enc(id)}/${action}`, { body }),
    listRewardClaims: (
      query: { status?: S['RewardClaimStatus']; cursor?: string; limit?: number } = {},
      call: Call = {},
    ) => request<AdminRewardClaimPage>('GET', '/admin/v1/reward-claims', { query, ...call }),
    actOnRewardClaim: (
      id: string,
      action: 'confirm-address' | 'ship' | 'deliver',
      body: AdminRewardClaimAction,
    ) =>
      request<AdminRewardClaim>('POST', `/admin/v1/reward-claims/${enc(id)}/${action}`, { body }),
    getRewardStock: () => request<AdminRewardStock>('GET', '/admin/v1/reward-stock'),
    updateRewardStock: (body: AdminRewardStockUpdate) =>
      request<AdminRewardStock>('PUT', '/admin/v1/reward-stock', { body }),
    // Campaigns (R14 Part B, proposed).
    listCampaigns: (
      query: {
        state?: S['CampaignState'];
        owner?: 'seller' | 'brand' | 'nexa';
        q?: string;
        cursor?: string;
        limit?: number;
      } = {},
      call: Call = {},
    ) => request<AdminCampaignPage>('GET', '/admin/v1/campaigns', { query, ...call }),
    getCampaign: (id: string) => request<AdminCampaign>('GET', `/admin/v1/campaigns/${enc(id)}`),
    proposeCampaign: (body: AdminCampaignCreate) =>
      request<AdminCampaign>('POST', '/admin/v1/campaigns', { body }),
    updateCampaignLimit: (body: AdminCampaignLimitUpdate) =>
      request<AdminCampaignEscrow>('PUT', '/admin/v1/campaign-limit', { body }),
    actOnCampaign: (
      id: string,
      action: 'approve' | 'changes' | 'reject' | 'pause' | 'resume' | 'end',
      body: AdminCampaignAction,
    ) => request<AdminCampaign>('POST', `/admin/v1/campaigns/${enc(id)}/${action}`, { body }),
    listSocialAccounts: (query: { cursor?: string; limit?: number } = {}, call: Call = {}) =>
      request<AdminSocialAccountPage>('GET', '/admin/v1/campaign-accounts', { query, ...call }),
    decideSocialAccount: (
      id: string,
      decision: 'verify' | 'fail',
      body: AdminSocialAccountDecision,
    ) =>
      request<AdminSocialAccount>('POST', `/admin/v1/campaign-accounts/${enc(id)}/${decision}`, {
        body,
      }),
    listCampaignPosts: (
      query: {
        queue?: 'decide' | 'views' | 'hold';
        campaignId?: string;
        cursor?: string;
        limit?: number;
      } = {},
      call: Call = {},
    ) => request<AdminCampaignPostPage>('GET', '/admin/v1/campaign-posts', { query, ...call }),
    getCampaignPost: (id: string) =>
      request<AdminCampaignPost>('GET', `/admin/v1/campaign-posts/${enc(id)}`),
    actOnCampaignPost: (
      id: string,
      action: 'approve' | 'reject' | 'check' | 'void',
      body: AdminCampaignPostAction,
    ) =>
      request<AdminCampaignPost>('POST', `/admin/v1/campaign-posts/${enc(id)}/${action}`, { body }),
    blockClipper: (userId: string, action: 'block' | 'unblock', reason: string) =>
      request<AdminClipper>('POST', `/admin/v1/campaign-people/${enc(userId)}/${action}`, {
        body: { reason },
      }),
    listBrands: (
      query: { state?: S['BrandState']; cursor?: string; limit?: number } = {},
      call: Call = {},
    ) => request<AdminBrandPage>('GET', '/admin/v1/campaign-brands', { query, ...call }),
    decideBrand: (id: string, decision: 'approve' | 'reject', body: AdminCampaignAction) =>
      request<AdminBrand>('POST', `/admin/v1/campaign-brands/${enc(id)}/${decision}`, { body }),
    // Events (R15 Part B, proposed).
    listEvents: (
      query: {
        state?: S['EventState'];
        waiting?: boolean;
        conflicts?: boolean;
        q?: string;
        cursor?: string;
        limit?: number;
      } = {},
      call: Call = {},
    ) => request<AdminEventPage>('GET', '/admin/v1/events', { query, ...call }),
    getEvent: (id: string) => request<AdminEvent>('GET', `/admin/v1/events/${enc(id)}`),
    createEvent: (body: AdminEventCreate) =>
      request<AdminEvent>('POST', '/admin/v1/events', { body }),
    actOnEvent: (
      id: string,
      action:
        | 'approve'
        | 'changes'
        | 'reject'
        | 'pause'
        | 'resume'
        | 'cancel'
        | 'approve-change'
        | 'reject-change'
        | 'settle',
      body: AdminEventAction,
    ) => request<AdminEvent>('POST', `/admin/v1/events/${enc(id)}/${action}`, { body }),
    listEventCheckIns: (
      id: string,
      query: { conflicts?: boolean; cursor?: string; limit?: number } = {},
      call: Call = {},
    ) =>
      request<AdminCheckInPage>('GET', `/admin/v1/events/${enc(id)}/check-ins`, {
        query,
        ...call,
      }),
    listEventOrganisers: (
      query: { trusted?: boolean; q?: string; cursor?: string; limit?: number } = {},
      call: Call = {},
    ) => request<AdminEventOrganiserPage>('GET', '/admin/v1/event-organisers', { query, ...call }),
    setOrganiserTrust: (
      userId: string,
      action: 'grant' | 'remove' | 'automatic',
      body: AdminEventAction,
    ) =>
      request<AdminEventOrganiser>('POST', `/admin/v1/event-organisers/${enc(userId)}/${action}`, {
        body,
      }),
    listEarlyPayouts: (query: { cursor?: string; limit?: number } = {}, call: Call = {}) =>
      request<AdminEarlyPayoutPage>('GET', '/admin/v1/early-payouts', { query, ...call }),
    decideEarlyPayout: (id: string, decision: 'approve' | 'refuse', body: AdminEventAction) =>
      request<AdminEarlyPayout>('POST', `/admin/v1/early-payouts/${enc(id)}/${decision}`, { body }),
    setEventReserve: (body: AdminReserveUpdate) =>
      request<AdminEventReserve>('PUT', '/admin/v1/event-reserve', { body }),
    listAirdrops: (
      query: { status?: AirdropStatus; cursor?: string; limit?: number } = {},
      call: Call = {},
    ) => request<AirdropPage>('GET', '/admin/v1/airdrops', { query, ...call }),
    getAirdrop: (id: string) => request<Airdrop>('GET', `/admin/v1/airdrops/${enc(id)}`),
    proposeAirdrop: (body: AirdropCreate) =>
      request<Airdrop>('POST', '/admin/v1/airdrops', { body }),
    decideAirdrop: (id: string, decision: 'approve' | 'reject', body: AdminChallengeAction) =>
      request<Airdrop>('POST', `/admin/v1/airdrops/${enc(id)}/${decision}`, { body }),
    listLeaderboardExclusions: (query: { cursor?: string; limit?: number } = {}, call: Call = {}) =>
      request<LeaderboardExclusionPage>('GET', '/admin/v1/leaderboard-exclusions', {
        query,
        ...call,
      }),
    excludeFromLeaderboards: (body: LeaderboardExclusionCreate) =>
      request<LeaderboardExclusion>('POST', '/admin/v1/leaderboard-exclusions', { body }),
    includeInLeaderboards: (userId: string, body: AdminChallengeAction) =>
      request<LeaderboardExclusion>(
        'POST',
        `/admin/v1/leaderboard-exclusions/${enc(userId)}/remove`,
        { body },
      ),

    // ── Part C ──
    listPayouts: (query: AdminPayoutsQuery = {}, call: Call = {}) =>
      request<AdminPayoutPage>('GET', '/admin/v1/payouts', { query, ...call }),
    getPayout: (id: string) => request<AdminPayout>('GET', `/admin/v1/payouts/${enc(id)}`),
    payoutAction: (id: string, action: AdminPayoutAction, body: AdminActionRequest) =>
      request<AdminPayout>('POST', `/admin/v1/payouts/${enc(id)}/${action}`, { body }),

    ledgerAccounts: (query: { sellerId?: string } = {}, call: Call = {}) =>
      request<LedgerAccountList>('GET', '/admin/v1/ledger/accounts', { query, ...call }),
    ledgerEntries: (query: LedgerEntriesQuery = {}, call: Call = {}) =>
      request<LedgerPostingPage>('GET', '/admin/v1/ledger/entries', { query, ...call }),
    ledgerEntry: (id: string) =>
      request<LedgerPosting>('GET', `/admin/v1/ledger/entries/${enc(id)}`),

    listAdjustments: (query: AdjustmentsQuery = {}, call: Call = {}) =>
      request<AdjustmentPage>('GET', '/admin/v1/adjustments', { query, ...call }),
    getAdjustment: (id: string) => request<Adjustment>('GET', `/admin/v1/adjustments/${enc(id)}`),
    proposeAdjustment: (body: AdjustmentCreate) =>
      request<Adjustment>('POST', '/admin/v1/adjustments', { body }),
    decideAdjustment: (id: string, decision: 'approve' | 'reject', body: AdminActionRequest) =>
      request<Adjustment>('POST', `/admin/v1/adjustments/${enc(id)}/${decision}`, { body }),

    listFeatured: (query: FeaturedQuery = {}, call: Call = {}) =>
      request<FeaturedSlotPage>('GET', '/admin/v1/featured', { query, ...call }),
    createFeatured: (body: FeaturedSlotCreate) =>
      request<FeaturedSlot>('POST', '/admin/v1/featured', { body }),
    removeFeatured: (id: string, body: AdminActionRequest) =>
      request<FeaturedSlot>('DELETE', `/admin/v1/featured/${enc(id)}`, { body }),

    // R10 (proposed): collections, feed weights and preview, leaderboard exclusions.
    listCollections: (query: AdminCollectionsQuery = {}, call: Call = {}) =>
      request<AdminCollectionPage>('GET', '/admin/v1/collections', { query, ...call }),
    getCollection: (id: string) =>
      request<AdminCollection>('GET', `/admin/v1/collections/${enc(id)}`),
    createCollection: (body: AdminCollectionCreate) =>
      request<AdminCollection>('POST', '/admin/v1/collections', { body }),
    updateCollection: (id: string, body: AdminCollectionUpdate) =>
      request<AdminCollection>('PATCH', `/admin/v1/collections/${enc(id)}`, { body }),
    collectionAction: (id: string, action: 'publish' | 'unpublish', body: AdminActionRequest) =>
      request<AdminCollection>('POST', `/admin/v1/collections/${enc(id)}/${action}`, { body }),
    getFeedWeights: (call: Call = {}) =>
      request<FeedWeights>('GET', '/admin/v1/feed/weights', call),
    updateFeedWeights: (body: FeedWeightsUpdate) =>
      request<FeedWeights>('PUT', '/admin/v1/feed/weights', { body }),
    previewFeed: (query: FeedPreviewQuery = {}, call: Call = {}) =>
      request<FeedPreview>('GET', '/admin/v1/feed/preview', { query, ...call }),
    listDiscoveryExclusions: (query: DiscoveryExclusionsQuery = {}, call: Call = {}) =>
      request<DiscoveryExclusionPage>('GET', '/admin/v1/leaderboards/exclusions', {
        query,
        ...call,
      }),
    createDiscoveryExclusion: (body: DiscoveryExclusionCreate) =>
      request<DiscoveryExclusion>('POST', '/admin/v1/leaderboards/exclusions', { body }),
    removeDiscoveryExclusion: (id: string, body: AdminActionRequest) =>
      request<DiscoveryExclusion>('DELETE', `/admin/v1/leaderboards/exclusions/${enc(id)}`, {
        body,
      }),

    metrics: (query: MetricsQuery, call: Call = {}) =>
      request<PlatformMetrics>('GET', '/admin/v1/metrics', { query, ...call }),

    listAdminAccounts: (query: AdminAccountsQuery = {}, call: Call = {}) =>
      request<AdminAccountPage>('GET', '/admin/v1/admin-users', { query, ...call }),
    createAdminAccount: (body: AdminAccountCreate) =>
      request<AdminAccount>('POST', '/admin/v1/admin-users', { body }),
    changeAdminRole: (id: string, body: AdminRoleChange) =>
      request<AdminAccount>('POST', `/admin/v1/admin-users/${enc(id)}/role`, { body }),
    adminAccountAction: (id: string, action: AdminAccountAction, body: AdminActionRequest) =>
      request<AdminAccount>('POST', `/admin/v1/admin-users/${enc(id)}/${action}`, { body }),
    // Referrals and ambassadors (R8, proposed).
    listReferralReviews: (query: ReferralReviewsQuery = {}, call: Call = {}) =>
      request<AdminReferralReviewPage>('GET', '/admin/v1/referral-reviews', { query, ...call }),
    getReferralReview: (id: string) =>
      request<AdminReferralReview>('GET', `/admin/v1/referral-reviews/${enc(id)}`),
    decideReferralReview: (id: string, body: AdminReferralDecision) =>
      request<AdminReferralReview>('POST', `/admin/v1/referral-reviews/${enc(id)}/decision`, {
        body,
      }),
    listAmbassadors: (query: { cursor?: string; limit?: number } = {}, call: Call = {}) =>
      request<AdminAmbassadorPage>('GET', '/admin/v1/ambassadors', { query, ...call }),
    setAmbassador: (userId: string, body: AdminAmbassadorRequest) =>
      request<AdminAmbassador>('PUT', `/admin/v1/users/${enc(userId)}/ambassador`, { body }),
    removeAmbassador: (userId: string, body: AdminActionRequest) =>
      request<AdminAmbassador>('DELETE', `/admin/v1/users/${enc(userId)}/ambassador`, { body }),
    getAmbassadorMonth: (month: string) =>
      request<AdminAmbassadorMonth>('GET', `/admin/v1/ambassador-months/${enc(month)}`),
    approveAmbassadorMonth: (month: string, body: AdminActionRequest) =>
      request<AdminAmbassadorMonth>('POST', `/admin/v1/ambassador-months/${enc(month)}/approvals`, {
        body,
      }),
    listAmbassadorCampuses: () =>
      request<AmbassadorCampus[]>('GET', '/admin/v1/ambassador-campuses'),
  };
}

export type AdminClient = ReturnType<typeof createAdminClient>;
