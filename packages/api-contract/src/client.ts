import { createAttemptKeys, needsAttemptKey } from './attempts';
import type { components, operations } from './generated/schema';

export type Schemas = components['schemas'];
export type ApiErrorBody = Schemas['Error'];
export type AppStatus = Schemas['AppStatus'];
export type AppStatusQuery = operations['getAppStatus']['parameters']['query'];
export type Money = Schemas['Money'];
export type Me = Schemas['Me'];
export type MeUpdate = Schemas['MeUpdate'];
export type Role = Schemas['Role'];
export type EarnerLevelKey = Schemas['EarnerLevelKey'];
export type EarnerLevel = Schemas['EarnerLevel'];
export type MyEarner = Schemas['MyEarner'];
export type LevelUp = Schemas['LevelUp'];
export type LevelEvent = Schemas['LevelEvent'];
export type LevelEventPage = Schemas['LevelEventPage'];
export type LeaderboardHub = Schemas['LeaderboardHub'];
export type LeaderboardMonth = Schemas['LeaderboardMonth'];
export type LeaderboardEntry = Schemas['LeaderboardEntry'];
export type LeaderboardPage = Schemas['LeaderboardPage'];
export type LeaderboardPrivacy = Schemas['LeaderboardPrivacy'];
export type LeaderboardPrivacyUpdate = Schemas['LeaderboardPrivacyUpdate'];
export type MyRank = Schemas['MyRank'];
export type CampaignType = Schemas['CampaignType'];
export type CampaignPlatform = Schemas['CampaignPlatform'];
export type CampaignState = Schemas['CampaignState'];
export type SubmissionState = Schemas['SubmissionState'];
export type SocialAccountStatus = Schemas['SocialAccountStatus'];
export type CampaignOwner = Schemas['CampaignOwner'];
export type CampaignPay = Schemas['CampaignPay'];
export type CampaignBudgetLeft = Schemas['CampaignBudgetLeft'];
export type CampaignBlock = Schemas['CampaignBlock'];
export type CampaignSummary = Schemas['CampaignSummary'];
export type CampaignPage = Schemas['CampaignPage'];
export type CampaignBrief = Schemas['CampaignBrief'];
export type CampaignExample = Schemas['CampaignExample'];
export type CampaignStep = Schemas['CampaignStep'];
export type CampaignRequirement = Schemas['CampaignRequirement'];
export type Campaign = Schemas['Campaign'];
export type CampaignAsset = Schemas['CampaignAsset'];
export type CampaignAssetList = Schemas['CampaignAssetList'];
export type CampaignAssetCreate = Schemas['CampaignAssetCreate'];
export type CampaignAssetCreated = Schemas['CampaignAssetCreated'];
export type CampaignOptions = Schemas['CampaignOptions'];
export type CampaignInput = Schemas['CampaignInput'];
export type CampaignUpdate = Schemas['CampaignUpdate'];
export type CampaignFieldProblem = Schemas['CampaignFieldProblem'];
export type CampaignQuote = Schemas['CampaignQuote'];
export type CampaignEstimateRequest = Schemas['CampaignEstimateRequest'];
export type CampaignMoney = Schemas['CampaignMoney'];
export type MyCampaign = Schemas['MyCampaign'];
export type MyCampaignPage = Schemas['MyCampaignPage'];
export type EventKind = Schemas['EventKind'];
export type EventState = Schemas['EventState'];
export type EventRefundPolicyKey = Schemas['EventRefundPolicyKey'];
export type EventOrganiserKind = Schemas['EventOrganiserKind'];
export type EventTicketState = Schemas['EventTicketState'];
export type TicketAvailability = Schemas['TicketAvailability'];
export type TicketTransferState = Schemas['TicketTransferState'];
export type EventBlock = Schemas['EventBlock'];
export type EventChoice = Schemas['EventChoice'];
export type EventOrganiserOption = Schemas['EventOrganiserOption'];
export type EventLimits = Schemas['EventLimits'];
export type EventOptions = Schemas['EventOptions'];
export type EventPolicyOption = Schemas['EventPolicyOption'];
export type EventPlace = Schemas['EventPlace'];
export type EventOrganiser = Schemas['EventOrganiser'];
export type HostedEventSummary = Schemas['HostedEventSummary'];
export type HostedEventPage = Schemas['HostedEventPage'];
export type EventSection = Schemas['EventSection'];
export type EventSectionFilters = Schemas['EventSectionFilters'];
export type EventSections = Schemas['EventSections'];
export type EventVenue = Schemas['EventVenue'];
export type EventOnline = Schemas['EventOnline'];
export type EventPerson = Schemas['EventPerson'];
export type EventQuestion = Schemas['EventQuestion'];
export type EventTicketType = Schemas['EventTicketType'];
export type EventRefundPolicy = Schemas['EventRefundPolicy'];
export type EventTransferRule = Schemas['EventTransferRule'];
export type EventNotice = Schemas['EventNotice'];
export type EventCalendar = Schemas['EventCalendar'];
export type HostedEventFields = Schemas['HostedEventFields'];
export type HostedEvent = Schemas['HostedEvent'];
export type TicketSelectionItem = Schemas['TicketSelectionItem'];
export type TicketSelection = Schemas['TicketSelection'];
export type TicketReservationCreate = Schemas['TicketReservationCreate'];
export type TicketQuoteLine = Schemas['TicketQuoteLine'];
export type TicketPromoApplied = Schemas['TicketPromoApplied'];
export type TicketQuote = Schemas['TicketQuote'];
export type TicketSeat = Schemas['TicketSeat'];
export type TicketReservationState = Schemas['TicketReservationState'];
export type TicketReservation = Schemas['TicketReservation'];
export type TicketAttendee = Schemas['TicketAttendee'];
export type TicketAnswer = Schemas['TicketAnswer'];
export type TicketCheckout = Schemas['TicketCheckout'];
export type TicketCheckoutResult = Schemas['TicketCheckoutResult'];
export type EventTicketSummary = Schemas['EventTicketSummary'];
export type EventTicketPage = Schemas['EventTicketPage'];
export type EventTicketJoin = Schemas['EventTicketJoin'];
export type EventTicketTransfer = Schemas['EventTicketTransfer'];
export type EventTicketFields = Schemas['EventTicketFields'];
export type EventTicket = Schemas['EventTicket'];
export type TicketTransferCreate = Schemas['TicketTransferCreate'];
export type TicketTransferAccept = Schemas['TicketTransferAccept'];
export type TicketTransfer = Schemas['TicketTransfer'];
export type TicketTransferActions = Schemas['TicketTransferActions'];
export type TicketTransferPage = Schemas['TicketTransferPage'];
export type CampusGroup = Schemas['CampusGroup'];
export type CampusGroupCreate = Schemas['CampusGroupCreate'];
export type CampusGroupPage = Schemas['CampusGroupPage'];
export type EventVenueInput = Schemas['EventVenueInput'];
export type EventOnlineInput = Schemas['EventOnlineInput'];
export type EventEarlyBird = Schemas['EventEarlyBird'];
export type EventTicketTypeInput = Schemas['EventTicketTypeInput'];
export type EventQuestionInput = Schemas['EventQuestionInput'];
export type EventInput = Schemas['EventInput'];
export type EventCreate = Schemas['EventCreate'];
export type EventUpdate = Schemas['EventUpdate'];
export type EventVersion = Schemas['EventVersion'];
export type EventSubmit = Schemas['EventSubmit'];
export type EventStep = Schemas['EventStep'];
export type EventProblem = Schemas['EventProblem'];
export type EventReviewRule = Schemas['EventReviewRule'];
export type EventActions = Schemas['EventActions'];
export type EventTierSales = Schemas['EventTierSales'];
export type EventSales = Schemas['EventSales'];
export type EventImage = Schemas['EventImage'];
export type EventImageCreate = Schemas['EventImageCreate'];
export type EventImageCreated = Schemas['EventImageCreated'];
export type MyEvent = Schemas['MyEvent'];
export type MyEventSummary = Schemas['MyEventSummary'];
export type MyEventPage = Schemas['MyEventPage'];
export type PromoCode = Schemas['PromoCode'];
export type PromoCodeInput = Schemas['PromoCodeInput'];
export type PromoCodeUpdate = Schemas['PromoCodeUpdate'];
export type PromoCodePage = Schemas['PromoCodePage'];
export type OrderTicket = Schemas['OrderTicket'];
export type EventTicketRefund = Schemas['EventTicketRefund'];
export type EventTicketReview = Schemas['EventTicketReview'];
export type EventTicketProblem = Schemas['EventTicketProblem'];
export type EventTicketUpdates = Schemas['EventTicketUpdates'];
export type EventGuestUpdate = Schemas['EventGuestUpdate'];
export type EventGuestUpdatePage = Schemas['EventGuestUpdatePage'];
export type EventGuestUpdateCreate = Schemas['EventGuestUpdateCreate'];
export type TicketJoin = Schemas['TicketJoin'];
export type EventReview = Schemas['EventReview'];
export type EventReviewCreate = Schemas['EventReviewCreate'];
export type EventReviewPage = Schemas['EventReviewPage'];
export type EventPendingChange = Schemas['EventPendingChange'];
export type EventDetailsChange = Schemas['EventDetailsChange'];
export type EventPostpone = Schemas['EventPostpone'];
export type EventCancel = Schemas['EventCancel'];
export type EventStaffMember = Schemas['EventStaffMember'];
export type EventStaffPage = Schemas['EventStaffPage'];
export type EventStaffCreate = Schemas['EventStaffCreate'];
export type EventAttendeeAnswer = Schemas['EventAttendeeAnswer'];
export type EventAttendee = Schemas['EventAttendee'];
export type EventAttendeePage = Schemas['EventAttendeePage'];
export type EventAttendeeExport = Schemas['EventAttendeeExport'];
export type EventMoneyRow = Schemas['EventMoneyRow'];
export type EventEarlyPayout = Schemas['EventEarlyPayout'];
export type EventStatement = Schemas['EventStatement'];
export type EventMoney = Schemas['EventMoney'];
export type EventEarlyPayoutRequest = Schemas['EventEarlyPayoutRequest'];
export type DoorEvent = Schemas['DoorEvent'];
export type DoorEventPage = Schemas['DoorEventPage'];
export type DoorTierCount = Schemas['DoorTierCount'];
export type DoorAlert = Schemas['DoorAlert'];
export type DoorStatus = Schemas['DoorStatus'];
export type DoorPackTicket = Schemas['DoorPackTicket'];
export type DoorPack = Schemas['DoorPack'];
export type DoorScan = Schemas['DoorScan'];
export type DoorSync = Schemas['DoorSync'];
export type DoorScanResult = Schemas['DoorScanResult'];
export type DoorSyncResult = Schemas['DoorSyncResult'];
export type HomeEventSection = Schemas['HomeEventSection'];
export type CampaignSubmitRequest = Schemas['CampaignSubmitRequest'];
export type CampaignJoinRequest = Schemas['CampaignJoinRequest'];
export type SocialAccount = Schemas['SocialAccount'];
export type SocialAccountList = Schemas['SocialAccountList'];
export type SocialAccountCreate = Schemas['SocialAccountCreate'];
export type SubmissionRejectReason = Schemas['SubmissionRejectReason'];
export type CampaignSubmission = Schemas['CampaignSubmission'];
export type CampaignSubmissionPage = Schemas['CampaignSubmissionPage'];
export type CampaignSubmissionCreate = Schemas['CampaignSubmissionCreate'];
export type SubmissionCheck = Schemas['SubmissionCheck'];
export type OwnerSubmission = Schemas['OwnerSubmission'];
export type OwnerSubmissionPage = Schemas['OwnerSubmissionPage'];
export type SubmissionRejectRequest = Schemas['SubmissionRejectRequest'];
export type SubmissionEscalateRequest = Schemas['SubmissionEscalateRequest'];
export type OrderCampaign = Schemas['OrderCampaign'];
export type CampaignRefund = Schemas['CampaignRefund'];
export type CampaignTracking = Schemas['CampaignTracking'];
export type CampaignStatement = Schemas['CampaignStatement'];
export type CampaignStatementLine = Schemas['CampaignStatementLine'];
export type SubmissionInsightsCreate = Schemas['SubmissionInsightsCreate'];
export type SubmissionInsightsCreated = Schemas['SubmissionInsightsCreated'];
export type SubmissionDisputeRequest = Schemas['SubmissionDisputeRequest'];
export type BrandState = Schemas['BrandState'];
export type BrandAccount = Schemas['BrandAccount'];
export type BrandApplication = Schemas['BrandApplication'];
export type ClipperBoard = Schemas['ClipperBoard'];
export type ClipperEntry = Schemas['ClipperEntry'];
export type ClipperRank = Schemas['ClipperRank'];
export type ListCampaignsQuery = NonNullable<operations['listCampaigns']['parameters']['query']>;
export type Challenge = Schemas['Challenge'];
export type ChallengeSummary = Schemas['ChallengeSummary'];
export type ChallengeStatus = Schemas['ChallengeStatus'];
export type ChallengePage = Schemas['ChallengePage'];
export type ChallengeMetric = Schemas['ChallengeMetric'];
export type ChallengeProgress = Schemas['ChallengeProgress'];
export type ChallengeResult = Schemas['ChallengeResult'];
export type ChallengeWinner = Schemas['ChallengeWinner'];
export type ChallengeResultsPage = Schemas['ChallengeResultsPage'];
export type MyReward = Schemas['MyReward'];
export type MyRewardPage = Schemas['MyRewardPage'];
export type RewardClaimStatus = Schemas['RewardClaimStatus'];
export type RewardClaimRequest = Schemas['RewardClaimRequest'];
export type RewardType = Schemas['RewardType'];
export type HoodieSize = Schemas['HoodieSize'];
export type MyAirdrop = Schemas['MyAirdrop'];
export type MyAirdropPage = Schemas['MyAirdropPage'];
export type EarnerCard = Schemas['EarnerCard'];
export type EarnerCardFigure = Schemas['EarnerCardFigure'];
export type StoreSummary = Schemas['StoreSummary'];
export type Store = Schemas['Store'];
export type OwnStore = Schemas['OwnStore'];
export type StoreVisibility = Schemas['StoreVisibility'];
export type StoreCreate = Schemas['StoreCreate'];
export type StoreUpdate = Schemas['StoreUpdate'];
export type ImageVariants = Schemas['ImageVariants'];
export type SlugAvailability = Schemas['SlugAvailability'];
export type FollowState = Schemas['FollowState'];
export type UploadKind = Schemas['UploadKind'];
export type UploadRequest = Schemas['UploadRequest'];
export type UploadTicket = Schemas['UploadTicket'];
export type ProductSummary = Schemas['ProductSummary'];
export type ProductPage = Schemas['ProductPage'];
export type Product = Schemas['Product'];
export type ContentMode = Schemas['ContentMode'];
export type ProductState = Schemas['ProductState'];
export type ProductVisibility = Schemas['ProductVisibility'];
export type ProductTypeDef = Schemas['ProductTypeDef'];
export type FileRules = Schemas['FileRules'];
export type Tag = Schemas['Tag'];
export type FeePreview = Schemas['FeePreview'];
export type AssetKind = Schemas['AssetKind'];
export type AssetStatus = Schemas['AssetStatus'];
export type ProductAsset = Schemas['ProductAsset'];
export type ProductPreview = Schemas['ProductPreview'];
export type OwnProduct = Schemas['OwnProduct'];
export type OwnProductPage = Schemas['OwnProductPage'];
export type ProductCreate = Schemas['ProductCreate'];
export type ProductUpdate = Schemas['ProductUpdate'];
export type UploadStart = Schemas['UploadStart'];
export type MultipartUpload = Schemas['MultipartUpload'];
export type CompletedPart = Schemas['CompletedPart'];
export type PublicProfile = Schemas['PublicProfile'];
export type SitemapEntry = Schemas['SitemapEntry'];
export type SitemapPage = Schemas['SitemapPage'];
export type DiscoverHome = Schemas['DiscoverHome'];
export type Category = Schemas['Category'];
export type CategoryPage = Schemas['CategoryPage'];
export type HomeSection = Schemas['HomeSection'];
export type HomeProductSection = Schemas['HomeProductSection'];
export type HomeStoreSection = Schemas['HomeStoreSection'];
export type HomeCategorySection = Schemas['HomeCategorySection'];
export type SearchKind = Schemas['SearchKind'];
export type SearchSort = Schemas['SearchSort'];
export type StoreResult = Schemas['StoreResult'];
export type SearchFacets = Schemas['SearchFacets'];
export type SearchFacetCount = Schemas['SearchFacetCount'];
export type SearchPriceRange = Schemas['SearchPriceRange'];
export type SearchMeta = Schemas['SearchMeta'];
export type ProductSearchPage = Schemas['ProductSearchPage'];
export type StoreSearchPage = Schemas['StoreSearchPage'];
export type SearchPage = Schemas['SearchPage'];
export type SearchSuggestion = Schemas['SearchSuggestion'];
export type SearchSuggestionPage = Schemas['SearchSuggestionPage'];
export type OtpChannel = Schemas['OtpChannel'];
export type OtpRequest = Schemas['OtpRequest'];
export type OtpChallenge = Schemas['OtpChallenge'];
export type OtpVerifyRequest = Schemas['OtpVerifyRequest'];
export type TokenPair = Schemas['TokenPair'];
export type AuthSession = Schemas['AuthSession'];
export type UsernameAvailability = Schemas['UsernameAvailability'];
export type EmailVerificationSent = Schemas['EmailVerificationSent'];
export type AccountDeletion = Schemas['AccountDeletion'];
export type DataExport = Schemas['DataExport'];
export type LibraryTab = Schemas['LibraryTab'];
export type EntitlementStatus = Schemas['EntitlementStatus'];
export type ContentKind = Schemas['ContentKind'];
export type LibraryItem = Schemas['LibraryItem'];
export type LibraryPage = Schemas['LibraryPage'];
export type LibraryProgress = Schemas['LibraryProgress'];
export type ProgressUpdate = Schemas['ProgressUpdate'];
export type DownloadAllowance = Schemas['DownloadAllowance'];
export type ContentAccess = Schemas['ContentAccess'];
export type Watermark = Schemas['Watermark'];
export type DownloadRequest = Schemas['DownloadRequest'];
export type DownloadTicket = Schemas['DownloadTicket'];
export type LibraryDevice = Schemas['LibraryDevice'];
export type DevicePage = Schemas['DevicePage'];
export type Report = Schemas['Report'];
export type ReportCreate = Schemas['ReportCreate'];
export type ReportReason = Schemas['ReportReason'];
export type ReportStatus = Schemas['ReportStatus'];
export type OrderStatus = Schemas['OrderStatus'];
export type PaymentStatus = Schemas['PaymentStatus'];
export type PaymentMethod = Schemas['PaymentMethod'];
export type PaymentFailureCode = Schemas['PaymentFailureCode'];
export type OrderFilter = Schemas['OrderFilter'];
export type OrderCreate = Schemas['OrderCreate'];
export type PaymentStart = Schemas['PaymentStart'];
export type Payment = Schemas['Payment'];
export type OrderItem = Schemas['OrderItem'];
export type Receipt = Schemas['Receipt'];
export type Order = Schemas['Order'];
// R11: reviews and badges (all proposed)
export type RatingCompact = Schemas['RatingCompact'];
export type RatingSummary = Schemas['RatingSummary'];
export type BadgeCode = Schemas['BadgeCode'];
export type PublicBadge = Schemas['PublicBadge'];
export type StoreBadges = Schemas['StoreBadges'];
export type BadgeCriterion = Schemas['BadgeCriterion'];
export type BadgeStatus = Schemas['BadgeStatus'];
export type MyBadge = Schemas['MyBadge'];
export type MyBadges = Schemas['MyBadges'];
export type Review = Schemas['Review'];
export type ReviewReply = Schemas['ReviewReply'];
export type ReviewProductRef = Schemas['ReviewProductRef'];
export type ReviewSort = Schemas['ReviewSort'];
export type ReviewPage = Schemas['ReviewPage'];
export type ReviewEligibility = Schemas['ReviewEligibility'];
export type ReviewEligibilityCode = Schemas['ReviewEligibilityCode'];
export type ReviewCreate = Schemas['ReviewCreate'];
export type ReviewUpdate = Schemas['ReviewUpdate'];
export type OwnReview = Schemas['OwnReview'];
export type OwnReviewStatus = Schemas['OwnReviewStatus'];
export type ReviewWaiting = Schemas['ReviewWaiting'];
export type MyReviewPage = Schemas['MyReviewPage'];
export type ReviewReplyUpsert = Schemas['ReviewReplyUpsert'];
export type ReviewReportReason = Schemas['ReviewReportReason'];
export type ReviewReportCreate = Schemas['ReviewReportCreate'];
export type ReviewReportReceipt = Schemas['ReviewReportReceipt'];
export type SellerReview = Schemas['SellerReview'];
export type SellerReviewPage = Schemas['SellerReviewPage'];
export type ReviewAnalytics = Schemas['ReviewAnalytics'];
// R1: tips, pay what you want, bundles (all proposed)
export type OrderType = Schemas['OrderType'];
export type OrderTip = Schemas['OrderTip'];
export type OrderBundle = Schemas['OrderBundle'];
export type OrderBundleItem = Schemas['OrderBundleItem'];
export type TipVisibility = Schemas['TipVisibility'];
export type TipSettings = Schemas['TipSettings'];
export type OwnTipSettings = Schemas['OwnTipSettings'];
export type TipSettingsUpdate = Schemas['TipSettingsUpdate'];
export type Supporter = Schemas['Supporter'];
export type SupporterMonth = Schemas['SupporterMonth'];
export type SupporterPage = Schemas['SupporterPage'];
export type ReceivedTip = Schemas['ReceivedTip'];
export type PricingMode = Schemas['PricingMode'];
export type ProductPricing = Schemas['ProductPricing'];
export type BundleState = Schemas['BundleState'];
export type BundleCover = Schemas['BundleCover'];
export type BundleItem = Schemas['BundleItem'];
export type BundleSummary = Schemas['BundleSummary'];
export type BundleSummaryPage = Schemas['BundleSummaryPage'];
export type BundleViewer = Schemas['BundleViewer'];
export type Bundle = Schemas['Bundle'];
export type OwnBundle = Schemas['OwnBundle'];
export type OwnBundlePage = Schemas['OwnBundlePage'];
export type BundleUpdate = Schemas['BundleUpdate'];
export type BundleCandidate = Schemas['BundleCandidate'];
export type BundleCandidatePage = Schemas['BundleCandidatePage'];
export type LibraryBundleGroup = Schemas['LibraryBundleGroup'];

// R2: moving from another platform by CSV (all proposed)
export type ImportKind = Schemas['ImportKind'];
export type ImportSourceId = Schemas['ImportSourceId'];
export type ImportSource = Schemas['ImportSource'];
export type ImportSourcePage = Schemas['ImportSourcePage'];
export type ImportFileLink = Schemas['ImportFileLink'];
export type ImportConsentPurpose = Schemas['ImportConsentPurpose'];
export type ImportConsentText = Schemas['ImportConsentText'];
export type ImportConsentRequest = Schemas['ImportConsentRequest'];
export type ImportConsent = Schemas['ImportConsent'];
export type ImportUploadRequest = Schemas['ImportUploadRequest'];
export type ImportStartRequest = Schemas['ImportStartRequest'];
export type ImportStatus = Schemas['ImportStatus'];
export type ImportOutcome = Schemas['ImportOutcome'];
export type ImportCounts = Schemas['ImportCounts'];
export type ImportProgress = Schemas['ImportProgress'];
export type Import = Schemas['Import'];
export type ImportPage = Schemas['ImportPage'];
export type ImportField = Schemas['ImportField'];
export type ImportFieldDef = Schemas['ImportFieldDef'];
export type ImportColumn = Schemas['ImportColumn'];
export type ImportFieldMapping = Schemas['ImportFieldMapping'];
export type ImportCategoryMapping = Schemas['ImportCategoryMapping'];
export type ImportCategoryChoice = Schemas['ImportCategoryChoice'];
export type ImportOriginalPrice = Schemas['ImportOriginalPrice'];
export type ImportSuggestedPrice = Schemas['ImportSuggestedPrice'];
export type ImportReason = Schemas['ImportReason'];
export type ImportPreviewRow = Schemas['ImportPreviewRow'];
export type ImportPreview = Schemas['ImportPreview'];
export type ImportMappingUpdate = Schemas['ImportMappingUpdate'];
export type ImportContact = Schemas['ImportContact'];
export type ImportEditorStep = Schemas['ImportEditorStep'];
export type ImportRow = Schemas['ImportRow'];
export type ImportRowPage = Schemas['ImportRowPage'];
export type ImportMissing = Schemas['ImportMissing'];
export type ImportTodoTotals = Schemas['ImportTodoTotals'];
export type ImportTodoItem = Schemas['ImportTodoItem'];
export type ImportTodoPage = Schemas['ImportTodoPage'];
export type ImportBulkUpdate = Schemas['ImportBulkUpdate'];
export type ImportPublishRequest = Schemas['ImportPublishRequest'];
export type ImportItemResult = Schemas['ImportItemResult'];
export type ImportItemResults = Schemas['ImportItemResults'];
export type ImportInviteStatus = Schemas['ImportInviteStatus'];
export type ImportInvite = Schemas['ImportInvite'];
export type ImportInviteSend = Schemas['ImportInviteSend'];
export type UnsubscribeResult = Schemas['UnsubscribeResult'];
export type ImportedProductInfo = Schemas['ImportedProductInfo'];
// R3 memberships, posts and broadcast (proposed)
export type MembershipTier = Schemas['MembershipTier'];
export type StoreMembershipViewer = Schemas['StoreMembershipViewer'];
export type StoreTiers = Schemas['StoreTiers'];
export type TierState = Schemas['TierState'];
export type OwnTier = Schemas['OwnTier'];
export type OwnTierPage = Schemas['OwnTierPage'];
export type TierCreate = Schemas['TierCreate'];
export type TierUpdate = Schemas['TierUpdate'];
export type TierArchiveRequest = Schemas['TierArchiveRequest'];
export type TierOrder = Schemas['TierOrder'];
export type TierImpact = Schemas['TierImpact'];
export type SubscriptionStatus = Schemas['SubscriptionStatus'];
export type SubscriptionAction = Schemas['SubscriptionAction'];
export type SubscriptionNotice = Schemas['SubscriptionNotice'];
export type SubscriptionStoreRef = Schemas['SubscriptionStoreRef'];
export type SubscriptionTierRef = Schemas['SubscriptionTierRef'];
export type SubscriptionPendingChange = Schemas['SubscriptionPendingChange'];
export type Subscription = Schemas['Subscription'];
export type SubscriptionPage = Schemas['SubscriptionPage'];
export type SubscriptionAlert = Schemas['SubscriptionAlert'];
export type SubscriptionAlertPage = Schemas['SubscriptionAlertPage'];
export type InvoiceStatus = Schemas['InvoiceStatus'];
export type InvoiceKind = Schemas['InvoiceKind'];
export type InvoiceFailureCode = Schemas['InvoiceFailureCode'];
export type SubscriptionInvoice = Schemas['SubscriptionInvoice'];
export type InvoicePage = Schemas['InvoicePage'];
export type RetainerCycle = Schemas['RetainerCycle'];
export type RetainerCyclePage = Schemas['RetainerCyclePage'];
export type SubscribeRequest = Schemas['SubscribeRequest'];
export type SubscribeResult = Schemas['SubscribeResult'];
export type SubscriptionPayResult = Schemas['SubscriptionPayResult'];
export type TierChangePreview = Schemas['TierChangePreview'];
export type TierChangeRequest = Schemas['TierChangeRequest'];
export type TierChangeResult = Schemas['TierChangeResult'];
export type CardUpdateStart = Schemas['CardUpdateStart'];
export type OrderSubscription = Schemas['OrderSubscription'];
export type SubscriberFilter = Schemas['SubscriberFilter'];
export type Subscriber = Schemas['Subscriber'];
export type SubscriberPage = Schemas['SubscriberPage'];
export type SubscriberSummary = Schemas['SubscriberSummary'];
export type MembershipSettings = Schemas['MembershipSettings'];
export type PostVisibility = Schemas['PostVisibility'];
export type PostState = Schemas['PostState'];
export type PostAttachmentKind = Schemas['PostAttachmentKind'];
export type PostAttachment = Schemas['PostAttachment'];
export type PostAccessState = Schemas['PostAccessState'];
export type PostAccess = Schemas['PostAccess'];
export type Post = Schemas['Post'];
export type PostPage = Schemas['PostPage'];
export type OwnPost = Schemas['OwnPost'];
export type OwnPostPage = Schemas['OwnPostPage'];
export type PostUpdate = Schemas['PostUpdate'];
export type PostAttachmentStart = Schemas['PostAttachmentStart'];
export type PostAttachmentTicket = Schemas['PostAttachmentTicket'];
export type PostAttachmentAccess = Schemas['PostAttachmentAccess'];
export type BroadcastAudienceSpec = Schemas['BroadcastAudienceSpec'];
export type BroadcastCreate = Schemas['BroadcastCreate'];
export type BroadcastAudience = Schemas['BroadcastAudience'];
export type OwnBroadcast = Schemas['OwnBroadcast'];
export type OwnBroadcastPage = Schemas['OwnBroadcastPage'];
export type Channel = Schemas['Channel'];
export type ChannelPage = Schemas['ChannelPage'];
export type ChannelMessage = Schemas['ChannelMessage'];
export type HomePostSection = Schemas['HomePostSection'];
export type ChannelMessagePage = Schemas['ChannelMessagePage'];
export type ChannelReadRequest = Schemas['ChannelReadRequest'];
// R4 physical listings, variants and stock (proposed)
export type ProductKind = Schemas['ProductKind'];
export type PhysicalCategory = Schemas['PhysicalCategory'];
export type PhysicalCategoryPage = Schemas['PhysicalCategoryPage'];
export type DeliveryArea = Schemas['DeliveryArea'];
export type DeliveryAreaPage = Schemas['DeliveryAreaPage'];
export type SizeClass = Schemas['SizeClass'];
export type DeliveryOption = Schemas['DeliveryOption'];
export type DeliveryOptionKind = Schemas['DeliveryOptionKind'];
export type DeliverySettings = Schemas['DeliverySettings'];
export type ProductDelivery = Schemas['ProductDelivery'];
export type ProductPhoto = Schemas['ProductPhoto'];
export type Availability = Schemas['Availability'];
export type VariantOption = Schemas['VariantOption'];
export type VariantInput = Schemas['VariantInput'];
export type OwnVariant = Schemas['OwnVariant'];
export type PublicVariant = Schemas['PublicVariant'];
export type VariantsRequest = Schemas['VariantsRequest'];
export type StockStatus = Schemas['StockStatus'];
export type PhysicalDetails = Schemas['PhysicalDetails'];
export type PhysicalUpdate = Schemas['PhysicalUpdate'];
export type PublicPhysical = Schemas['PublicPhysical'];
export type ListingSuggestion = Schemas['ListingSuggestion'];
export type InventoryItem = Schemas['InventoryItem'];
export type InventoryPage = Schemas['InventoryPage'];
export type StockMovement = Schemas['StockMovement'];
export type StockMovementPage = Schemas['StockMovementPage'];
export type StockMovementReason = Schemas['StockMovementReason'];
export type StockAdjustRequest = Schemas['StockAdjustRequest'];
export type StockAdjustResult = Schemas['StockAdjustResult'];
export type RestockAlert = Schemas['RestockAlert'];
// R5 (proposed): physical orders.
export type Cart = Schemas['Cart'];
export type CartLine = Schemas['CartLine'];
export type CartItemAdd = Schemas['CartItemAdd'];
export type CartItemUpdate = Schemas['CartItemUpdate'];
export type Address = Schemas['Address'];
export type AddressInput = Schemas['AddressInput'];
export type AddressPage = Schemas['AddressPage'];
export type DeliveryMethod = Schemas['DeliveryMethod'];
export type DeliveryQuote = Schemas['DeliveryQuote'];
export type DeliveryQuoteRequest = Schemas['DeliveryQuoteRequest'];
export type DeliveryQuoteSet = Schemas['DeliveryQuoteSet'];
export type PhysicalCheckoutRequest = Schemas['PhysicalCheckoutRequest'];
export type PhysicalOrderLine = Schemas['PhysicalOrderLine'];
export type PhysicalOrderInfo = Schemas['PhysicalOrderInfo'];
export type PhysicalStage = Schemas['PhysicalStage'];
export type Fulfilment = Schemas['Fulfilment'];
export type ShipmentEvent = Schemas['ShipmentEvent'];
export type ShipmentEventType = Schemas['ShipmentEventType'];
export type SellerOrder = Schemas['SellerOrder'];
export type SellerOrderPage = Schemas['SellerOrderPage'];
export type SellerOrderTab = Schemas['SellerOrderTab'];
export type DeclineReason = Schemas['DeclineReason'];
export type DeclineRequest = Schemas['DeclineRequest'];
export type DispatchRequest = Schemas['DispatchRequest'];
export type TrackingUpdateRequest = Schemas['TrackingUpdateRequest'];
// R9: services and escrow (proposed)
export type ServiceFormat = Schemas['ServiceFormat'];
export type ServiceCategory = Schemas['ServiceCategory'];
export type ServiceCategoryPage = Schemas['ServiceCategoryPage'];
export type ServicePackage = Schemas['ServicePackage'];
export type ServicePackageInput = Schemas['ServicePackageInput'];
export type RequirementKind = Schemas['RequirementKind'];
export type RequirementQuestion = Schemas['RequirementQuestion'];
export type RequirementQuestionInput = Schemas['RequirementQuestionInput'];
export type ServiceDetails = Schemas['ServiceDetails'];
export type ServiceBooking = Schemas['ServiceBooking'];
export type ServiceUpdate = Schemas['ServiceUpdate'];
export type ServiceCheckoutRequest = Schemas['ServiceCheckoutRequest'];
export type ServiceStage = Schemas['ServiceStage'];
export type ServiceFile = Schemas['ServiceFile'];
export type ServiceLink = Schemas['ServiceLink'];
export type ServiceAnswer = Schemas['ServiceAnswer'];
export type ServiceRequirements = Schemas['ServiceRequirements'];
export type ServiceRequirementsInput = Schemas['ServiceRequirementsInput'];
export type ServiceDelivery = Schemas['ServiceDelivery'];
export type ServiceTimelineEvent = Schemas['ServiceTimelineEvent'];
export type ServiceMoney = Schemas['ServiceMoney'];
export type ServiceCan = Schemas['ServiceCan'];
export type ServiceOrderInfo = Schemas['ServiceOrderInfo'];
export type ServiceSalesTab = Schemas['ServiceSalesTab'];
export type SellerServiceOrder = Schemas['SellerServiceOrder'];
export type SellerServiceOrderPage = Schemas['SellerServiceOrderPage'];
export type ServiceNoteRequest = Schemas['ServiceNoteRequest'];
export type ServiceRevisionRequest = Schemas['ServiceRevisionRequest'];
export type ServiceDeliveryRequest = Schemas['ServiceDeliveryRequest'];
export type ServiceDeclineRequest = Schemas['ServiceDeclineRequest'];
export type ServiceFileUploadRequest = Schemas['ServiceFileUploadRequest'];
export type ServiceFileAccess = Schemas['ServiceFileAccess'];
export type MarkDeliveredRequest = Schemas['MarkDeliveredRequest'];
export type ReturnReason = Schemas['ReturnReason'];
export type ReturnStatus = Schemas['ReturnStatus'];
export type ReturnCreate = Schemas['ReturnCreate'];
export type ReturnAction = Schemas['ReturnAction'];
export type ProblemNote = Schemas['ProblemNote'];
export type PhysicalProblemKind = Schemas['PhysicalProblemKind'];
export type PhysicalProblemCreate = Schemas['PhysicalProblemCreate'];
export type PhysicalProblem = Schemas['PhysicalProblem'];
export type ReturnInfo = Schemas['ReturnInfo'];
export type OrderUpdatesSetting = Schemas['OrderUpdatesSetting'];
export type StoreWhatsapp = Schemas['StoreWhatsapp'];
export type OrderPage = Schemas['OrderPage'];
export type ReceiptEmailSent = Schemas['ReceiptEmailSent'];
export type ProductViewer = Schemas['ProductViewer'];
export type EarningsSummary = Schemas['EarningsSummary'];
export type EarningsStatus = Schemas['EarningsStatus'];
export type EarningsEntryType = Schemas['EarningsEntryType'];
export type EarningsTransaction = Schemas['EarningsTransaction'];
export type EarningsTransactionPage = Schemas['EarningsTransactionPage'];
export type NoPayoutReason = Schemas['NoPayoutReason'];
export type PayoutStatus = Schemas['PayoutStatus'];
export type TierLimit = Schemas['TierLimit'];
export type StatementRequest = Schemas['StatementRequest'];
export type StatementFile = Schemas['StatementFile'];
// F11 analytics and events
export type EventType = Schemas['EventType'];
export type EventSource = Schemas['EventSource'];
export type WebPlatform = Schemas['WebPlatform'];
export type TrackedEvent = Schemas['TrackedEvent'];
export type EventBatch = Schemas['EventBatch'];
export type EventBatchResult = Schemas['EventBatchResult'];
export type AnalyticsRangeKey = Schemas['AnalyticsRangeKey'];
export type AnalyticsRange = Schemas['AnalyticsRange'];
export type MetricUnit = Schemas['MetricUnit'];
export type MetricKind = Schemas['MetricKind'];
export type AnalyticsSection = Schemas['AnalyticsSection'];
export type AnalyticsDimension = Schemas['AnalyticsDimension'];
export type AnalyticsBucket = Schemas['AnalyticsBucket'];
export type MetricDef = Schemas['MetricDef'];
export type MetricDefPage = Schemas['MetricDefPage'];
export type MetricChange = Schemas['MetricChange'];
export type MetricValue = Schemas['MetricValue'];
export type MetricError = Schemas['MetricError'];
export type AnalyticsSummary = Schemas['AnalyticsSummary'];
export type SeriesPoint = Schemas['SeriesPoint'];
export type AnalyticsTimeseries = Schemas['AnalyticsTimeseries'];
export type BreakdownRow = Schemas['BreakdownRow'];
export type AnalyticsBreakdown = Schemas['AnalyticsBreakdown'];
export type AnalyticsProductTag = Schemas['AnalyticsProductTag'];
export type AnalyticsProductRow = Schemas['AnalyticsProductRow'];
export type AnalyticsProductPage = Schemas['AnalyticsProductPage'];
export type ContentEngagement = Schemas['ContentEngagement'];
export type AnalyticsProductDetail = Schemas['AnalyticsProductDetail'];
export type TopBuyer = Schemas['TopBuyer'];
export type AnalyticsCustomers = Schemas['AnalyticsCustomers'];
export type FunnelStep = Schemas['FunnelStep'];
export type AnalyticsFunnel = Schemas['AnalyticsFunnel'];
export type SourceRow = Schemas['SourceRow'];
export type AnalyticsSources = Schemas['AnalyticsSources'];
export type HeatmapCell = Schemas['HeatmapCell'];
export type AnalyticsHeatmap = Schemas['AnalyticsHeatmap'];
export type AnalyticsInsight = Schemas['AnalyticsInsight'];
export type AnalyticsInsightPage = Schemas['AnalyticsInsightPage'];
export type AnalyticsDashboard = Schemas['AnalyticsDashboard'];
export type AnalyticsDashboardUpdate = Schemas['AnalyticsDashboardUpdate'];
export type AnalyticsExportRequest = Schemas['AnalyticsExportRequest'];
// R6 vendor analytics and attribution (proposed)
export type LinkTagSource = Schemas['LinkTagSource'];
export type LinkTag = Schemas['LinkTag'];
export type AttributionEntry = Schemas['AttributionEntry'];
export type AttributionInput = Schemas['AttributionInput'];
export type AttributedSource = Schemas['AttributedSource'];
export type OrderAttribution = Schemas['OrderAttribution'];
export type LinkClickRequest = Schemas['LinkClickRequest'];
export type LinkClickResult = Schemas['LinkClickResult'];
export type TrackingLinkStats = Schemas['TrackingLinkStats'];
export type TrackingLink = Schemas['TrackingLink'];
export type TrackingLinkCreate = Schemas['TrackingLinkCreate'];
export type TrackingLinkPage = Schemas['TrackingLinkPage'];
export type TrackingLinkDetail = Schemas['TrackingLinkDetail'];
export type AttributedSourceRow = Schemas['AttributedSourceRow'];
export type PhysicalVariantStats = Schemas['PhysicalVariantStats'];
export type PhysicalProductStats = Schemas['PhysicalProductStats'];
export type RestockItem = Schemas['RestockItem'];
export type AnalyticsRestock = Schemas['AnalyticsRestock'];
export type AreaRow = Schemas['AreaRow'];
export type AnalyticsAreas = Schemas['AnalyticsAreas'];
export type DeliveryStage = Schemas['DeliveryStage'];
export type DeliveryGroupRow = Schemas['DeliveryGroupRow'];
export type AnalyticsDelivery = Schemas['AnalyticsDelivery'];
export type AnalyticsScope = 'all' | 'physical';
/** The range every analytics read takes (custom needs from/to, Africa/Lagos dates). */
export type AnalyticsRangeQuery = {
  range: AnalyticsRangeKey;
  from?: string;
  to?: string;
  compare?: boolean;
};
export type AnalyticsProductsQuery = NonNullable<
  operations['listAnalyticsProducts']['parameters']['query']
>;
export type AppFlags = Schemas['AppFlags'];
export type Bank = Schemas['Bank'];
export type BankPage = Schemas['BankPage'];
export type NameCheck = Schemas['NameCheck'];
export type AccountResolution = Schemas['AccountResolution'];
export type PayoutAccount = Schemas['PayoutAccount'];
export type PayoutAccountUpdate = Schemas['PayoutAccountUpdate'];
export type Payout = Schemas['Payout'];
export type PayoutPage = Schemas['PayoutPage'];
export type PayoutDetail = Schemas['PayoutDetail'];
export type StepUpGrant = Schemas['StepUpGrant'];
export type NotificationCategory = Schemas['NotificationCategory'];
export type NotificationChannel = Schemas['NotificationChannel'];
export type NotificationEvent = Schemas['NotificationEvent'];
export type NotificationTarget = Schemas['NotificationTarget'];
export type AppNotification = Schemas['Notification'];
export type NotificationPage = Schemas['NotificationPage'];
export type UnreadCount = Schemas['UnreadCount'];
export type DeviceRegistration = Schemas['DeviceRegistration'];
export type Device = Schemas['Device'];
export type ChannelPreference = Schemas['ChannelPreference'];
export type NotificationPreferences = Schemas['NotificationPreferences'];
export type NotificationPreferencesUpdate = Schemas['NotificationPreferencesUpdate'];
export type ChatParticipant = Schemas['ChatParticipant'];
export type ChatAttachment = Schemas['ChatAttachment'];
export type ChatProductCard = Schemas['ChatProductCard'];
export type ChatOrderCard = Schemas['ChatOrderCard'];
export type ChatMessage = Schemas['ChatMessage'];
export type MessagePage = Schemas['MessagePage'];
export type Conversation = Schemas['Conversation'];
export type ConversationPage = Schemas['ConversationPage'];
export type ConversationCreate = Schemas['ConversationCreate'];
export type MessageCreate = Schemas['MessageCreate'];
export type ChatUnreadCount = Schemas['ChatUnreadCount'];
export type ChatSettings = Schemas['ChatSettings'];
export type Block = Schemas['Block'];
export type BlockPage = Schemas['BlockPage'];
export type RefundReason = Schemas['RefundReason'];
export type DisputeKind = Schemas['DisputeKind'];
export type DisputeStatus = Schemas['DisputeStatus'];
export type DisputeListStatus = Schemas['DisputeListStatus'];
export type TimelineActor = Schemas['TimelineActor'];
export type TimelineEventType = Schemas['TimelineEventType'];
export type TimelineEvent = Schemas['TimelineEvent'];
export type Evidence = Schemas['Evidence'];
export type EvidencePage = Schemas['EvidencePage'];
export type RefundInfo = Schemas['RefundInfo'];
export type DisputeRef = Schemas['DisputeRef'];
export type Dispute = Schemas['Dispute'];
export type DisputePage = Schemas['DisputePage'];
export type RefundRequestCreate = Schemas['RefundRequestCreate'];
export type RefundEligibility = Schemas['RefundEligibility'];
export type DisputeResponse = Schemas['DisputeResponse'];
export type DisputeNoteCreate = Schemas['DisputeNoteCreate'];
export type EvidenceUploadRequest = Schemas['EvidenceUploadRequest'];
export type LegalDocumentId = Schemas['LegalDocumentId'];
export type LegalDocumentSummary = Schemas['LegalDocumentSummary'];
export type LegalDocumentList = Schemas['LegalDocumentList'];
export type LegalSection = Schemas['LegalSection'];
export type LegalDocument = Schemas['LegalDocument'];
export type LegalRequirement = Schemas['LegalRequirement'];
export type LegalRequired = Schemas['LegalRequired'];
export type LegalAcceptanceItem = Schemas['LegalAcceptanceItem'];
export type LegalAcceptanceRequest = Schemas['LegalAcceptanceRequest'];
export type LegalAcceptance = Schemas['LegalAcceptance'];
export type LegalAcceptanceList = Schemas['LegalAcceptanceList'];
export type ConsentKey = Schemas['ConsentKey'];
export type Consent = Schemas['Consent'];
export type ConsentList = Schemas['ConsentList'];
export type ConsentUpdate = Schemas['ConsentUpdate'];
export type Onboarding = Schemas['Onboarding'];
export type OnboardingUpdate = Schemas['OnboardingUpdate'];
export type OnboardingIntent = Schemas['OnboardingIntent'];
export type WelcomeItemId = Schemas['WelcomeItemId'];
export type ChecklistItemId = Schemas['ChecklistItemId'];
export type SellerChecklist = Schemas['SellerChecklist'];
export type ProductIdea = Schemas['ProductIdea'];
export type ProductIdeaPage = Schemas['ProductIdeaPage'];
export type ExplainerId = Schemas['ExplainerId'];
export type Explainer = Schemas['Explainer'];
export type Explainers = Schemas['Explainers'];
export type RuleLine = Schemas['RuleLine'];
export type Guide = Schemas['Guide'];
export type Tip = Schemas['Tip'];
export type TipKind = Schemas['TipKind'];
export type TipAudience = Schemas['TipAudience'];
export type Announcement = Schemas['Announcement'];
export type AnnouncementPage = Schemas['AnnouncementPage'];
export type ProductTypePage = Schemas['ProductTypePage'];
export type VerificationTier = Schemas['VerificationTier'];
export type Tier1Status = Schemas['Tier1Status'];
export type VerificationDocumentKind = Schemas['VerificationDocumentKind'];
export type VerificationDocumentStatus = Schemas['VerificationDocumentStatus'];
export type Verification = Schemas['Verification'];
export type VerificationDocument = Schemas['VerificationDocument'];
export type VerificationEvent = Schemas['VerificationEvent'];
export type Tier1Request = Schemas['Tier1Request'];
export type VerificationUploadRequest = Schemas['VerificationUploadRequest'];
export type VerificationDocumentAttach = Schemas['VerificationDocumentAttach'];
export type DeletionBlocker = Schemas['DeletionBlocker'];
export type DeletionInfo = Schemas['DeletionInfo'];
// R10 discovery feed, leaderboards and collections (proposed)
export type FeedItemKind = Schemas['FeedItemKind'];
export type FeedReasonCode = Schemas['FeedReasonCode'];
export type FeedReason = Schemas['FeedReason'];
export type FeedFeatured = Schemas['FeedFeatured'];
export type FeedFeedbackAction = Schemas['FeedFeedbackAction'];
export type FeedItem = Schemas['FeedItem'];
export type FeedPage = Schemas['FeedPage'];
export type FeedFeedbackCreate = Schemas['FeedFeedbackCreate'];
export type FeedFeedback = Schemas['FeedFeedback'];
export type FeedFeedbackUndo = Schemas['FeedFeedbackUndo'];
export type CollectionSummary = Schemas['CollectionSummary'];
export type CollectionPage = Schemas['CollectionPage'];
export type Collection = Schemas['Collection'];
export type HomeCollectionSection = Schemas['HomeCollectionSection'];
export type LeaderboardPeriod = Schemas['LeaderboardPeriod'];
export type LeaderboardChange = Schemas['LeaderboardChange'];
export type LeaderboardBadge = Schemas['LeaderboardBadge'];
export type LeaderboardMe = Schemas['LeaderboardMe'];
export type CreatorLeaderboardRow = Schemas['CreatorLeaderboardRow'];
export type ProductLeaderboardRow = Schemas['ProductLeaderboardRow'];
export type CreatorLeaderboardPage = Schemas['CreatorLeaderboardPage'];
export type ProductLeaderboardPage = Schemas['ProductLeaderboardPage'];
export type LeaderboardSettings = Schemas['LeaderboardSettings'];
export type LeaderboardSettingsResult = Schemas['LeaderboardSettingsResult'];
export type LeaderboardQuery = NonNullable<operations['listTopCreators']['parameters']['query']>;
export type FeedQuery = NonNullable<operations['getFeed']['parameters']['query']>;
export type ReferralPerson = Schemas['ReferralPerson'];
export type ReferralCodeLookup = Schemas['ReferralCodeLookup'];
export type ReferralCodeRequest = Schemas['ReferralCodeRequest'];
export type ReferralSource = Schemas['ReferralSource'];
export type ReferralAttachRequest = Schemas['ReferralAttachRequest'];
export type ReferralAttachResult = Schemas['ReferralAttachResult'];
export type ReferralProgramme = Schemas['ReferralProgramme'];
export type ReferralStatus = Schemas['ReferralStatus'];
export type ReferredPerson = Schemas['ReferredPerson'];
export type ReferredPersonPage = Schemas['ReferredPersonPage'];
export type ReferredPersonDetail = Schemas['ReferredPersonDetail'];
export type ReferralEarningStatus = Schemas['ReferralEarningStatus'];
export type ReferralEarning = Schemas['ReferralEarning'];
export type ReferralEarningPage = Schemas['ReferralEarningPage'];
export type ReferralSettingsUpdate = Schemas['ReferralSettingsUpdate'];
export type ReferralLeaderboardEntry = Schemas['ReferralLeaderboardEntry'];
export type ReferralLeaderboard = Schemas['ReferralLeaderboard'];
export type AffiliateBadge = Schemas['AffiliateBadge'];
export type AmbassadorCampus = Schemas['AmbassadorCampus'];
export type AmbassadorPeriodStatus = Schemas['AmbassadorPeriodStatus'];
export type AmbassadorPeriod = Schemas['AmbassadorPeriod'];
export type AmbassadorDashboard = Schemas['AmbassadorDashboard'];
export type AmbassadorSignup = Schemas['AmbassadorSignup'];
export type AmbassadorSignupPage = Schemas['AmbassadorSignupPage'];
export type AmbassadorPeriodPage = Schemas['AmbassadorPeriodPage'];
export type AmbassadorStatementRequest = Schemas['AmbassadorStatementRequest'];
export type ApiErrorDetails = NonNullable<ApiErrorBody['details']>;
export type ListLibraryQuery = NonNullable<operations['listLibrary']['parameters']['query']>;
export type ListProductsQuery = NonNullable<operations['listProducts']['parameters']['query']>;
export type ListCategoriesQuery = NonNullable<operations['listCategories']['parameters']['query']>;
export type SearchQuery = NonNullable<operations['search']['parameters']['query']>;
export type ListTrendingQuery = NonNullable<operations['listTrending']['parameters']['query']>;

/** Error codes the client itself produces (the server adds its own, e.g. NOT_FOUND). */
export const ClientErrorCode = {
  /** No response at all: offline, DNS failure, connection reset. */
  NETWORK_ERROR: 'NETWORK_ERROR',
  TIMEOUT: 'TIMEOUT',
  /** The caller cancelled the request (e.g. a newer search replaced it). */
  ABORTED: 'ABORTED',
  /** The server answered with something that is not the `{ code, message }` shape. */
  INVALID_RESPONSE: 'INVALID_RESPONSE',
} as const;

/** The only error type API calls throw. `status` is 0 when there was no HTTP response. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Optional facts for a few codes (PRICE_CHANGED → currentPrice). From the server. */
  readonly details: ApiErrorDetails | null;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.code;
    this.details = body.details ?? null;
  }

  /** True for failures worth retrying automatically (network, timeout, 5xx, 429). */
  get isRetryable() {
    // 501: that part of the server isn't built, so asking again can't help.
    return this.status === 0 || this.status === 429 || (this.status >= 500 && this.status !== 501);
  }

  /** True when there was no HTTP response at all (offline, timeout). */
  get isNetworkError() {
    return this.status === 0;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Session hooks. The client never stores tokens itself; the app owns storage.
 * On a 401 the client calls `refresh` once (concurrent 401s share one refresh),
 * then retries the original request once with the new token.
 */
export type AuthHandlers = {
  /** The current access token, or null when signed out. */
  getAccessToken: () => string | null | Promise<string | null>;
  /**
   * Get a new access token. Return it on success; return null when the session is over
   * (the client then calls `onSessionEnded`). Throw an ApiError with status 0 for network
   * problems: the session is kept and the original error is surfaced.
   */
  refresh: () => Promise<string | null>;
  /** Called once when a refresh is refused. The app signs the user out. */
  onSessionEnded: () => void;
};

// R7: student marketplace and campus services (proposed).
export type Campus = Schemas['Campus'];
export type CampusType = Schemas['CampusType'];
export type CampusPage = Schemas['CampusPage'];
export type CampusRef = Schemas['CampusRef'];
export type CampusEmailDomain = Schemas['CampusEmailDomain'];
export type CampusScope = Schemas['CampusScope'];
export type PickupPoint = Schemas['PickupPoint'];
export type PickupPointKind = Schemas['PickupPointKind'];
export type PickupPointPage = Schemas['PickupPointPage'];
export type PickupPointSuggestion = Schemas['PickupPointSuggestion'];
export type MyCampus = Schemas['MyCampus'];
export type MyCampusUpdate = Schemas['MyCampusUpdate'];
export type StudentVerification = Schemas['StudentVerification'];
export type StudentVerificationStatus = Schemas['StudentVerificationStatus'];
export type StudentBadge = Schemas['StudentBadge'];
export type StudentEmailStart = Schemas['StudentEmailStart'];
export type StudentEmailChallenge = Schemas['StudentEmailChallenge'];
export type StudentEmailVerify = Schemas['StudentEmailVerify'];
export type StudentIdUploadStart = Schemas['StudentIdUploadStart'];
export type StudentIdUpload = Schemas['StudentIdUpload'];
export type StudentIdSubmit = Schemas['StudentIdSubmit'];
export type StudentMarketplace = Schemas['StudentMarketplace'];
export type StudentMarketplaceSection = Schemas['StudentMarketplaceSection'];
export type StudentMarketplaceSectionType = Schemas['StudentMarketplaceSectionType'];
export type HomeStudentSection = Schemas['HomeStudentSection'];
export type OriginalWork = Schemas['OriginalWork'];
export type CampusDeliveryHostels = Schemas['CampusDeliveryHostels'];
export type HostelDeliveryDetails = Schemas['HostelDeliveryDetails'];
export type PayoutGuard = Schemas['PayoutGuard'];
export type AdminStudentVerification = Schemas['AdminStudentVerification'];
export type AdminStudentVerificationPage = Schemas['AdminStudentVerificationPage'];
export type AdminStudentRejectRequest = Schemas['AdminStudentRejectRequest'];
export type AdminCampus = Schemas['AdminCampus'];
export type AdminCampusPage = Schemas['AdminCampusPage'];
export type AdminCampusCreate = Schemas['AdminCampusCreate'];
export type AdminCampusUpdate = Schemas['AdminCampusUpdate'];

export type ApiClientOptions = {
  /** e.g. https://api.nexahub.ng — no trailing slash */
  baseUrl: string;
  /** Injected so tests and mock mode can answer requests without a network. */
  fetch?: FetchLike;
  auth?: AuthHandlers;
  timeoutMs?: number;
};

type Query = Record<string, string | number | boolean | undefined>;
export type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export type RequestOptions = {
  query?: Query;
  body?: unknown;
  /** Public endpoints that must not trigger a refresh (auth endpoints themselves). */
  skipAuth?: boolean;
  /** Extra request headers (e.g. Idempotency-Key). */
  headers?: Record<string, string>;
  /** Cancels the request (TanStack Query passes one per query). */
  signal?: AbortSignal;
};

/** Per-call options for read methods that can be cancelled. */
export type CallOptions = { signal?: AbortSignal };

function buildUrl(baseUrl: string, path: string, query?: Query) {
  const params = Object.entries(query ?? {})
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${baseUrl}${path}${params ? `?${params}` : ''}`;
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ApiErrorBody).code === 'string' &&
    typeof (value as ApiErrorBody).message === 'string'
  );
}

const invalidResponse = {
  code: ClientErrorCode.INVALID_RESPONSE,
  message: 'Something went wrong.',
};

/** The shared transport: timeouts, cancellation, `{ code, message }` errors, one refresh on 401. */
export function createRequester(options: ApiClientOptions) {
  const { baseUrl, auth, timeoutMs = 15_000 } = options;
  const doFetch: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));

  const attempts = createAttemptKeys();
  let refreshing: Promise<string | null> | null = null;

  /** One refresh at a time: concurrent 401s wait for the same promise. */
  function refreshOnce() {
    if (!auth) return Promise.resolve(null);
    refreshing ??= auth.refresh().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function send(method: Method, path: string, opts: RequestOptions, token: string | null) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const external = opts.signal;
    const cancel = () => controller.abort();
    if (external?.aborted) controller.abort();
    else external?.addEventListener('abort', cancel);
    const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      return await doFetch(buildUrl(baseUrl, path, opts.query), {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: controller.signal,
      });
    } catch {
      if (external?.aborted) {
        throw new ApiError(0, { code: ClientErrorCode.ABORTED, message: 'Cancelled.' });
      }
      throw controller.signal.aborted
        ? new ApiError(0, {
            code: ClientErrorCode.TIMEOUT,
            message: 'The request took too long. Please try again.',
          })
        : new ApiError(0, {
            code: ClientErrorCode.NETWORK_ERROR,
            message: 'We couldn’t reach Nexa Hub. Check your connection.',
          });
    } finally {
      clearTimeout(timer);
      external?.removeEventListener('abort', cancel);
    }
  }

  async function parse<T>(response: Response): Promise<T> {
    if (response.status === 204) return undefined as T;
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      throw new ApiError(response.status, isErrorBody(body) ? body : invalidResponse);
    }
    if (body === undefined) throw new ApiError(response.status, invalidResponse);
    return body as T;
  }

  /** Money and stock actions (audit M-02): one key per attempt, kept until the server answers. */
  async function request<T>(method: Method, path: string, opts: RequestOptions = {}): Promise<T> {
    if (opts.headers?.['Idempotency-Key'] || !needsAttemptKey(method, path)) {
      return exchange<T>(method, path, opts);
    }
    const key = attempts.start(method, path, opts.body);
    try {
      const answer = await exchange<T>(method, path, {
        ...opts,
        headers: { ...opts.headers, 'Idempotency-Key': key },
      });
      attempts.done(path);
      return answer;
    } catch (error) {
      if (error instanceof ApiError && !error.isRetryable) {
        attempts.refused(method, path, opts.body);
      }
      throw error;
    }
  }

  async function exchange<T>(method: Method, path: string, opts: RequestOptions): Promise<T> {
    const useAuth = !!auth && !opts.skipAuth;
    const token = useAuth ? ((await auth.getAccessToken()) ?? null) : null;
    const response = await send(method, path, opts, token);

    if (response.status !== 401 || !useAuth) return parse<T>(response);

    // 401: refresh once (shared by concurrent requests), then retry once.
    const fresh = await refreshOnce(); // network errors propagate; session is kept
    if (!fresh) {
      auth.onSessionEnded();
      return parse<T>(response);
    }
    const retried = await send(method, path, opts, fresh);
    if (retried.status === 401) auth.onSessionEnded();
    return parse<T>(retried);
  }

  return request;
}

export type Requester = ReturnType<typeof createRequester>;

/** Thin typed client over the generated OpenAPI types. One method per operation. */
export function createApiClient(options: ApiClientOptions) {
  const request = createRequester(options);

  return {
    /** May this version be used now? Maintenance and forced updates (proposed, public). */
    getAppStatus: (query: AppStatusQuery) =>
      request<AppStatus>('GET', '/v1/app-status', { skipAuth: true, query }),
    // Feature flags (F12, proposed). Public; the app keeps its defaults as the fallback.
    getAppFlags: () => request<AppFlags>('GET', '/v1/flags', { skipAuth: true }),

    // Auth (public; never trigger a refresh)
    requestOtp: (body: OtpRequest) =>
      request<OtpChallenge>('POST', '/v1/auth/otp/request', { body, skipAuth: true }),
    verifyOtp: (body: OtpVerifyRequest) =>
      request<AuthSession>('POST', '/v1/auth/otp/verify', { body, skipAuth: true }),
    refreshSession: (body: { refreshToken: string; deviceId: string }) =>
      request<TokenPair>('POST', '/v1/auth/refresh', { body, skipAuth: true }),
    logout: (body: { refreshToken: string }) =>
      request<void>('POST', '/v1/auth/logout', { body, skipAuth: true }),

    // Me
    getMe: () => request<Me>('GET', '/v1/me'),
    updateMe: (body: MeUpdate) => request<Me>('PATCH', '/v1/me', { body }),
    /** F13: the server may answer 409 ACCEPTANCE_REQUIRED; resend with the acceptances. */
    becomeSeller: (body?: LegalAcceptanceRequest) =>
      request<Me>('POST', '/v1/me/seller', body ? { body } : {}),
    /** F13: needs a step-up token; 409 DELETION_BLOCKED lists the blockers. */
    deleteMe: (stepUpToken?: string) =>
      request<AccountDeletion>('DELETE', '/v1/me', {
        body: { confirmation: 'DELETE' },
        headers: stepUpToken ? { 'X-Step-Up-Token': stepUpToken } : undefined,
      }),
    getDeletion: () => request<DeletionInfo>('GET', '/v1/me/deletion'),
    cancelDeletion: () => request<Me>('POST', '/v1/me/deletion/cancel'),
    sendEmailVerification: () =>
      request<EmailVerificationSent>('POST', '/v1/me/email/verification'),
    getDataExport: () => request<DataExport>('GET', '/v1/me/data-export'),
    requestDataExport: () => request<DataExport>('POST', '/v1/me/data-export'),
    // Legal (F13, proposed). The documents are public; with a token they carry acceptedVersion.
    listLegalDocuments: () => request<LegalDocumentList>('GET', '/v1/legal/documents'),
    getLegalDocument: (id: LegalDocumentId, version?: number) =>
      request<LegalDocument>('GET', `/v1/legal/documents/${encodeURIComponent(id)}`, {
        query: version ? { version } : undefined,
      }),
    getRequiredLegal: () => request<LegalRequired>('GET', '/v1/legal/required'),
    listMyLegalAcceptances: () => request<LegalAcceptanceList>('GET', '/v1/legal/acceptances'),
    acceptLegalDocuments: (body: LegalAcceptanceRequest) =>
      request<LegalAcceptanceList>('POST', '/v1/legal/acceptances', { body }),
    getConsents: () => request<ConsentList>('GET', '/v1/me/consents'),
    updateConsents: (body: ConsentUpdate) =>
      request<ConsentList>('PATCH', '/v1/me/consents', { body }),
    /** Onboarding state (proposed). */
    getOnboarding: () => request<Onboarding>('GET', '/v1/me/onboarding'),
    updateOnboarding: (body: OnboardingUpdate) =>
      request<Onboarding>('PATCH', '/v1/me/onboarding', { body }),
    /** Product ideas for new sellers (proposed). */
    listProductIdeas: (query: { category?: string; cursor?: string; limit?: number } = {}) =>
      request<ProductIdeaPage>('GET', '/v1/onboarding/product-ideas', { query }),
    // Teaching text (onboarding Phase 4, proposed): explainers, guides, trust sheet, tips.
    getExplainers: () => request<Explainers>('GET', '/v1/explainers'),
    listAnnouncements: (query: { cursor?: string; limit?: number } = {}) =>
      request<AnnouncementPage>('GET', '/v1/announcements', { query }),

    // Verification (F13, proposed). The server decides tiers, limits and results.
    getVerification: () => request<Verification>('GET', '/v1/me/verification'),
    startTier1Verification: (body: Tier1Request) =>
      request<Verification>('POST', '/v1/me/verification/tier1', { body }),
    requestVerificationUpload: (body: VerificationUploadRequest) =>
      request<UploadTicket>('POST', '/v1/me/verification/documents/uploads', { body }),
    attachVerificationDocument: (body: VerificationDocumentAttach) =>
      request<Verification>('POST', '/v1/me/verification/documents', { body }),
    submitTier2Verification: () => request<Verification>('POST', '/v1/me/verification/tier2'),

    checkUsername: (username: string) =>
      request<UsernameAvailability>('GET', '/v1/usernames/availability', { query: { username } }),

    // Discovery
    getDiscoverHome: (call: CallOptions = {}) =>
      request<DiscoverHome>('GET', '/v1/discover/home', call),
    listTrending: (query: ListTrendingQuery = {}, call: CallOptions = {}) =>
      request<ProductPage>('GET', '/v1/discover/trending', { query, ...call }),
    // R10 (proposed)
    getFeed: (query: FeedQuery = {}, call: CallOptions = {}) =>
      request<FeedPage>('GET', '/v1/feed', { query, ...call }),
    sendFeedFeedback: (body: FeedFeedbackCreate) =>
      request<FeedFeedback>('POST', '/v1/feed/feedback', { body }),
    undoFeedFeedback: (id: string) =>
      request<FeedFeedbackUndo>('DELETE', `/v1/feed/feedback/${encodeURIComponent(id)}`),
    listTopCreators: (query: LeaderboardQuery = {}, call: CallOptions = {}) =>
      request<CreatorLeaderboardPage>('GET', '/v1/leaderboards/creators', { query, ...call }),
    listProductLeaderboard: (query: LeaderboardQuery = {}, call: CallOptions = {}) =>
      request<ProductLeaderboardPage>('GET', '/v1/leaderboards/products', { query, ...call }),
    updateLeaderboardSettings: (body: LeaderboardSettings) =>
      request<LeaderboardSettingsResult>('PATCH', '/v1/me/store/leaderboard', { body }),
    listCollections: (query: FeedQuery = {}, call: CallOptions = {}) =>
      request<CollectionPage>('GET', '/v1/collections', { query, ...call }),
    getCollection: (slug: string, call: CallOptions = {}) =>
      request<Collection>('GET', `/v1/collections/${encodeURIComponent(slug)}`, call),
    /** GET /v1/search with kind=products. */
    searchProducts: (query: Omit<SearchQuery, 'kind'>, call: CallOptions = {}) =>
      request<ProductSearchPage>('GET', '/v1/search', {
        query: { ...query, kind: 'products' },
        ...call,
      }),
    /** GET /v1/search with kind=stores. */
    searchStores: (query: Omit<SearchQuery, 'kind'>, call: CallOptions = {}) =>
      request<StoreSearchPage>('GET', '/v1/search', {
        query: { ...query, kind: 'stores' },
        ...call,
      }),
    listSearchSuggestions: (q: string, call: CallOptions = {}) =>
      request<SearchSuggestionPage>('GET', '/v1/search/suggestions', { query: { q }, ...call }),
    listCategories: (query: ListCategoriesQuery = {}) =>
      request<CategoryPage>('GET', '/v1/discover/categories', { query }),

    // R7 student marketplace (proposed, `studentMarketplace`; 404 while it is off)
    listCampuses: (
      query: {
        q?: string;
        state?: string;
        type?: CampusType;
        cursor?: string;
        limit?: number;
      } = {},
      call: CallOptions = {},
    ) => request<CampusPage>('GET', '/v1/campuses', { query, ...call }),
    getCampus: (id: string) => request<Campus>('GET', `/v1/campuses/${encodeURIComponent(id)}`),
    listPickupPoints: (campusId: string) =>
      request<PickupPointPage>('GET', `/v1/campuses/${encodeURIComponent(campusId)}/pickup-points`),
    suggestPickupPoint: (campusId: string, body: PickupPointSuggestion) =>
      request<PickupPoint>(
        'POST',
        `/v1/campuses/${encodeURIComponent(campusId)}/pickup-point-suggestions`,
        { body },
      ),
    getMyCampus: () => request<MyCampus>('GET', '/v1/me/campus'),
    setMyCampus: (body: MyCampusUpdate) => request<MyCampus>('PUT', '/v1/me/campus', { body }),
    getStudentVerification: () =>
      request<StudentVerification>('GET', '/v1/me/student-verification'),
    startStudentEmailVerification: (body: StudentEmailStart) =>
      request<StudentEmailChallenge>('POST', '/v1/me/student-verification/email', { body }),
    verifyStudentEmail: (body: StudentEmailVerify) =>
      request<StudentVerification>('POST', '/v1/me/student-verification/email/verify', { body }),
    requestStudentIdUpload: (body: StudentIdUploadStart) =>
      request<StudentIdUpload>('POST', '/v1/me/student-verification/uploads', { body }),
    submitStudentId: (body: StudentIdSubmit) =>
      request<StudentVerification>('POST', '/v1/me/student-verification/id', { body }),
    getStudentMarketplace: (query: { campusId?: string } = {}) =>
      request<StudentMarketplace>('GET', '/v1/student-marketplace', { query }),

    // Stores
    getStore: (slug: string) => request<Store>('GET', `/v1/stores/${encodeURIComponent(slug)}`),
    getMyStore: () => request<OwnStore>('GET', '/v1/me/store'),
    createStore: (body: StoreCreate) => request<OwnStore>('POST', '/v1/stores', { body }),
    updateStore: (body: StoreUpdate) => request<OwnStore>('PATCH', '/v1/stores', { body }),
    checkSlug: (slug: string) =>
      request<SlugAvailability>('GET', '/v1/slugs/availability', { query: { slug } }),
    requestStoreUpload: (body: UploadRequest) =>
      request<UploadTicket>('POST', '/v1/me/store/uploads', { body }),
    followStore: (storeId: string) =>
      request<FollowState>('POST', `/v1/stores/${encodeURIComponent(storeId)}/follow`),
    unfollowStore: (storeId: string) =>
      request<FollowState>('DELETE', `/v1/stores/${encodeURIComponent(storeId)}/follow`),

    listProducts: (query: ListProductsQuery = {}, call: CallOptions = {}) =>
      request<ProductPage>('GET', '/v1/products', { query, ...call }),

    // Public web (F3)
    getPublicProduct: (storeSlug: string, productSlug: string) =>
      request<Product>(
        'GET',
        `/v1/stores/${encodeURIComponent(storeSlug)}/products/${encodeURIComponent(productSlug)}`,
      ),
    getPublicProfile: (username: string) =>
      request<PublicProfile>('GET', `/v1/users/${encodeURIComponent(username)}`),
    listSitemap: (query: { cursor?: string; limit?: number } = {}) =>
      request<SitemapPage>('GET', '/v1/sitemap', { query }),

    // Products (F4)
    listProductTypes: () => request<ProductTypePage>('GET', '/v1/product-types'),
    listTags: (q = '', limit = 10) =>
      request<{ data: Tag[]; nextCursor: string | null }>('GET', '/v1/tags', {
        query: { q: q || undefined, limit },
      }),
    previewFee: (priceKobo: number) =>
      request<FeePreview>('GET', '/v1/fees/preview', { query: { priceKobo } }),
    listMyProducts: (query: { state?: ProductState; cursor?: string; limit?: number } = {}) =>
      request<OwnProductPage>('GET', '/v1/products', { query: { owner: 'me', ...query } }),
    createProduct: (body: ProductCreate) => request<OwnProduct>('POST', '/v1/products', { body }),
    getOwnProduct: (id: string) =>
      request<OwnProduct>('GET', `/v1/products/${encodeURIComponent(id)}`),
    updateProduct: (id: string, body: ProductUpdate) =>
      request<OwnProduct>('PATCH', `/v1/products/${encodeURIComponent(id)}`, { body }),
    startProductUpload: (id: string, body: UploadStart) =>
      request<MultipartUpload>('POST', `/v1/products/${encodeURIComponent(id)}/uploads`, {
        body,
      }),
    completeProductUpload: (id: string, uploadId: string, parts: CompletedPart[]) =>
      request<ProductAsset>(
        'POST',
        `/v1/products/${encodeURIComponent(id)}/uploads/${encodeURIComponent(uploadId)}/complete`,
        { body: { parts } },
      ),
    abortProductUpload: (id: string, uploadId: string) =>
      request<void>(
        'DELETE',
        `/v1/products/${encodeURIComponent(id)}/uploads/${encodeURIComponent(uploadId)}`,
      ),
    publishProduct: (id: string, visibility: ProductVisibility) =>
      request<OwnProduct>('POST', `/v1/products/${encodeURIComponent(id)}/publish`, {
        body: { visibility },
      }),
    unpublishProduct: (id: string) =>
      request<OwnProduct>('POST', `/v1/products/${encodeURIComponent(id)}/unpublish`),
    republishProduct: (id: string) =>
      request<OwnProduct>('POST', `/v1/products/${encodeURIComponent(id)}/republish`),

    // Library (F5)
    listLibrary: (query: ListLibraryQuery = {}) =>
      request<LibraryPage>('GET', '/v1/library', { query }),
    getLibraryAccess: (entitlementId: string) =>
      request<ContentAccess>('GET', `/v1/library/${encodeURIComponent(entitlementId)}/access`),
    saveLibraryProgress: (entitlementId: string, body: ProgressUpdate) =>
      request<LibraryProgress>(
        'POST',
        `/v1/library/${encodeURIComponent(entitlementId)}/progress`,
        { body },
      ),
    requestLibraryDownload: (entitlementId: string, body: DownloadRequest = {}) =>
      request<DownloadTicket>(
        'POST',
        `/v1/library/${encodeURIComponent(entitlementId)}/downloads`,
        { body },
      ),
    listLibraryDevices: (entitlementId: string) =>
      request<DevicePage>('GET', `/v1/library/${encodeURIComponent(entitlementId)}/devices`),
    removeLibraryDevice: (entitlementId: string, deviceId: string) =>
      request<DevicePage>(
        'DELETE',
        `/v1/library/${encodeURIComponent(entitlementId)}/devices/${encodeURIComponent(deviceId)}`,
      ),
    createReport: (body: ReportCreate) => request<Report>('POST', '/v1/reports', { body }),

    // Step-up (F7, proposed): a fresh OTP for a security action while signed in.
    requestStepUpOtp: (channel: 'sms' | 'whatsapp' = 'sms') =>
      request<OtpChallenge>('POST', '/v1/auth/otp/request', {
        body: { purpose: 'step_up', channel },
      }),
    verifyStepUpOtp: (body: { challengeId: string; code: string; deviceId: string }) =>
      request<StepUpGrant>('POST', '/v1/auth/otp/verify', { body }),

    // Earnings and payouts (F7)
    getEarningsSummary: () => request<EarningsSummary>('GET', '/v1/earnings/summary'),
    listEarningsTransactions: (
      query: {
        type?: 'sale' | 'tip' | 'refund' | 'payout' | 'referral' | 'campaign' | 'ticket';
        cursor?: string;
        limit?: number;
      } = {},
    ) => request<EarningsTransactionPage>('GET', '/v1/earnings/transactions', { query }),
    createStatement: (body: StatementRequest) =>
      request<StatementFile>('POST', '/v1/earnings/statements', { body }),

    // Events and seller analytics (F11, all proposed)
    sendEvents: (body: EventBatch) => request<EventBatchResult>('POST', '/v1/events', { body }),
    listAnalyticsMetrics: () => request<MetricDefPage>('GET', '/v1/analytics/metrics'),
    getAnalyticsSummary: (metrics: string[], range: AnalyticsRangeQuery, call: CallOptions = {}) =>
      request<AnalyticsSummary>('GET', '/v1/analytics/summary', {
        query: { metrics: metrics.join(','), ...range },
        ...call,
      }),
    getAnalyticsTimeseries: (
      query: AnalyticsRangeQuery & {
        metric: string;
        bucket?: AnalyticsBucket;
        breakdown?: AnalyticsDimension;
      },
      call: CallOptions = {},
    ) => request<AnalyticsTimeseries>('GET', '/v1/analytics/timeseries', { query, ...call }),
    getAnalyticsBreakdown: (
      query: Omit<AnalyticsRangeQuery, 'compare'> & { metric: string; by: AnalyticsDimension },
      call: CallOptions = {},
    ) => request<AnalyticsBreakdown>('GET', '/v1/analytics/breakdown', { query, ...call }),
    listAnalyticsProducts: (query: AnalyticsProductsQuery, call: CallOptions = {}) =>
      request<AnalyticsProductPage>('GET', '/v1/analytics/products', { query, ...call }),
    getAnalyticsProduct: (id: string, range: AnalyticsRangeQuery, call: CallOptions = {}) =>
      request<AnalyticsProductDetail>('GET', `/v1/analytics/products/${encodeURIComponent(id)}`, {
        query: range,
        ...call,
      }),
    getAnalyticsCustomers: (
      range: AnalyticsRangeQuery & { scope?: AnalyticsScope },
      call: CallOptions = {},
    ) => request<AnalyticsCustomers>('GET', '/v1/analytics/customers', { query: range, ...call }),
    getAnalyticsFunnel: (
      range: AnalyticsRangeQuery & { productId?: string; funnel?: 'buy' | 'cart' },
      call: CallOptions = {},
    ) => request<AnalyticsFunnel>('GET', '/v1/analytics/funnel', { query: range, ...call }),
    getAnalyticsSources: (range: AnalyticsRangeQuery, call: CallOptions = {}) =>
      request<AnalyticsSources>('GET', '/v1/analytics/sources', { query: range, ...call }),
    getAnalyticsHeatmap: (
      range: AnalyticsRangeQuery & { metric?: 'orders' | 'gross_sales' },
      call: CallOptions = {},
    ) => request<AnalyticsHeatmap>('GET', '/v1/analytics/heatmap', { query: range, ...call }),
    listAnalyticsInsights: (
      range: AnalyticsRangeQuery & { section?: AnalyticsSection },
      call: CallOptions = {},
    ) => request<AnalyticsInsightPage>('GET', '/v1/analytics/insights', { query: range, ...call }),
    // R6 vendor analytics and attribution (proposed)
    /** Public (use `publicApi`): a tagged link opened; the clickId goes with the cart/order. */
    recordLinkClick: (body: LinkClickRequest) =>
      request<LinkClickResult>('POST', '/v1/links/clicks', { body }),
    getAnalyticsRestock: (call: CallOptions = {}) =>
      request<AnalyticsRestock>('GET', '/v1/analytics/restock', call),
    getAnalyticsAreas: (
      query: Omit<AnalyticsRangeQuery, 'compare'> & { state?: string },
      call: CallOptions = {},
    ) => request<AnalyticsAreas>('GET', '/v1/analytics/areas', { query, ...call }),
    getAnalyticsDelivery: (range: AnalyticsRangeQuery, call: CallOptions = {}) =>
      request<AnalyticsDelivery>('GET', '/v1/analytics/delivery', { query: range, ...call }),
    listTrackingLinks: (
      query: Omit<AnalyticsRangeQuery, 'compare'> & { archived?: boolean; cursor?: string },
      call: CallOptions = {},
    ) => request<TrackingLinkPage>('GET', '/v1/tracking-links', { query, ...call }),
    createTrackingLink: (body: TrackingLinkCreate) =>
      request<TrackingLink>('POST', '/v1/tracking-links', { body }),
    getTrackingLink: (
      id: string,
      range: Omit<AnalyticsRangeQuery, 'compare'>,
      call: CallOptions = {},
    ) =>
      request<TrackingLinkDetail>('GET', `/v1/tracking-links/${encodeURIComponent(id)}`, {
        query: range,
        ...call,
      }),
    archiveTrackingLink: (id: string) =>
      request<TrackingLink>('POST', `/v1/tracking-links/${encodeURIComponent(id)}/archive`),
    dismissAnalyticsInsight: (id: string) =>
      request<void>('POST', `/v1/analytics/insights/${encodeURIComponent(id)}/dismiss`),
    getAnalyticsDashboard: () => request<AnalyticsDashboard>('GET', '/v1/analytics/dashboard'),
    saveAnalyticsDashboard: (body: AnalyticsDashboardUpdate) =>
      request<AnalyticsDashboard>('PUT', '/v1/analytics/dashboard', { body }),
    createAnalyticsExport: (body: AnalyticsExportRequest) =>
      request<StatementFile>('POST', '/v1/analytics/exports', { body }),
    listBanks: () => request<BankPage>('GET', '/v1/banks'),
    resolvePayoutAccount: (body: { bankCode: string; accountNumber: string }) =>
      request<AccountResolution>('POST', '/v1/payout-account/resolve', { body }),
    getPayoutAccount: () => request<PayoutAccount>('GET', '/v1/payout-account'),
    putPayoutAccount: (body: PayoutAccountUpdate, stepUpToken?: string) =>
      request<PayoutAccount>('PUT', '/v1/payout-account', {
        body,
        headers: stepUpToken ? { 'X-Step-Up-Token': stepUpToken } : undefined,
      }),
    listPayouts: (query: { cursor?: string; limit?: number } = {}) =>
      request<PayoutPage>('GET', '/v1/payouts', { query }),
    getPayout: (id: string) =>
      request<PayoutDetail>('GET', `/v1/payouts/${encodeURIComponent(id)}`),

    // Checkout (F6). The webhooks are backend-only: no client methods on purpose.
    createOrder: (body: OrderCreate, idempotencyKey: string) =>
      request<Order>('POST', '/v1/orders', {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    payOrder: (id: string, method: PaymentMethod, idempotencyKey?: string) =>
      request<PaymentStart>('POST', `/v1/orders/${encodeURIComponent(id)}/pay`, {
        body: { method },
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      }),
    getOrder: (id: string) => request<Order>('GET', `/v1/orders/${encodeURIComponent(id)}`),
    listOrders: (
      query: {
        status?: OrderFilter;
        /** R9: Library → Services. */
        type?: 'service';
        state?: 'active' | 'past';
        cursor?: string;
        limit?: number;
      } = {},
    ) => request<OrderPage>('GET', '/v1/orders', { query }),
    resendReceiptEmail: (id: string) =>
      request<ReceiptEmailSent>('POST', `/v1/orders/${encodeURIComponent(id)}/receipt-email`),

    // R11 reviews and badges (proposed). Every average, count and badge is the server's.
    getReviewEligibility: (orderId: string) =>
      request<ReviewEligibility>(
        'GET',
        `/v1/orders/${encodeURIComponent(orderId)}/review-eligibility`,
      ),
    createReview: (body: ReviewCreate) => request<OwnReview>('POST', '/v1/reviews', { body }),
    updateReview: (id: string, body: ReviewUpdate) =>
      request<OwnReview>('PATCH', `/v1/reviews/${encodeURIComponent(id)}`, { body }),
    deleteReview: (id: string) => request<void>('DELETE', `/v1/reviews/${encodeURIComponent(id)}`),
    listMyReviews: (query: { cursor?: string; limit?: number } = {}) =>
      request<MyReviewPage>('GET', '/v1/me/reviews', { query }),
    listProductReviews: (
      productId: string,
      query: { sort?: ReviewSort; stars?: number; cursor?: string; limit?: number } = {},
    ) =>
      request<ReviewPage>('GET', `/v1/products/${encodeURIComponent(productId)}/reviews`, {
        query,
      }),
    listStoreReviews: (
      slug: string,
      query: { sort?: ReviewSort; stars?: number; cursor?: string; limit?: number } = {},
    ) => request<ReviewPage>('GET', `/v1/stores/${encodeURIComponent(slug)}/reviews`, { query }),
    replyToReview: (id: string, body: ReviewReplyUpsert) =>
      request<SellerReview>('PUT', `/v1/reviews/${encodeURIComponent(id)}/reply`, { body }),
    reportReview: (id: string, body: ReviewReportCreate) =>
      request<ReviewReportReceipt>('POST', `/v1/reviews/${encodeURIComponent(id)}/reports`, {
        body,
      }),
    listSellerReviews: (
      query: {
        filter?: 'all' | 'unreplied' | 'low';
        stars?: number;
        cursor?: string;
        limit?: number;
      } = {},
    ) => request<SellerReviewPage>('GET', '/v1/seller/reviews', { query }),
    getSellerReview: (id: string) =>
      request<SellerReview>('GET', `/v1/seller/reviews/${encodeURIComponent(id)}`),
    getStoreBadges: (slug: string) =>
      request<StoreBadges>('GET', `/v1/stores/${encodeURIComponent(slug)}/badges`),
    getMyBadges: () => request<MyBadges>('GET', '/v1/me/badges'),
    getReviewAnalytics: (query: { range?: '7d' | '30d' | '90d' | '12m' } = {}) =>
      request<ReviewAnalytics>('GET', '/v1/analytics/reviews', { query }),

    // R1 tips (proposed). A tip is an order: createOrder({ type: 'tip', … }), then payOrder.
    getStoreTipSettings: (slug: string) =>
      request<TipSettings>('GET', `/v1/stores/${encodeURIComponent(slug)}/tip-settings`),
    listTopSupporters: (
      slug: string,
      query: { month?: string; cursor?: string; limit?: number } = {},
    ) =>
      request<SupporterPage>('GET', `/v1/stores/${encodeURIComponent(slug)}/supporters`, { query }),
    getMyTipSettings: () => request<OwnTipSettings>('GET', '/v1/me/tip-settings'),
    updateMyTipSettings: (body: TipSettingsUpdate) =>
      request<OwnTipSettings>('PATCH', '/v1/me/tip-settings', { body }),
    getReceivedTip: (id: string) =>
      request<ReceivedTip>('GET', `/v1/me/tips/${encodeURIComponent(id)}`),

    // R1 bundles (proposed). Buying one is createOrder({ type: 'bundle', … }).
    listBundlesWithProduct: (productId: string) =>
      request<BundleSummaryPage>('GET', `/v1/products/${encodeURIComponent(productId)}/bundles`),
    listStoreBundles: (slug: string, query: { cursor?: string } = {}) =>
      request<BundleSummaryPage>('GET', `/v1/stores/${encodeURIComponent(slug)}/bundles`, {
        query,
      }),
    getPublicBundle: (storeSlug: string, bundleSlug: string) =>
      request<Bundle>(
        'GET',
        `/v1/stores/${encodeURIComponent(storeSlug)}/bundles/${encodeURIComponent(bundleSlug)}`,
      ),
    listMyBundles: (query: { cursor?: string } = {}) =>
      request<OwnBundlePage>('GET', '/v1/bundles', { query }),
    createBundle: (body: BundleUpdate = {}) => request<OwnBundle>('POST', '/v1/bundles', { body }),
    listBundleCandidates: (query: { q?: string; cursor?: string } = {}) =>
      request<BundleCandidatePage>('GET', '/v1/bundles/candidates', { query }),
    getOwnBundle: (id: string) =>
      request<OwnBundle>('GET', `/v1/bundles/${encodeURIComponent(id)}`),
    updateBundle: (id: string, body: BundleUpdate) =>
      request<OwnBundle>('PATCH', `/v1/bundles/${encodeURIComponent(id)}`, { body }),
    deleteBundle: (id: string) => request<void>('DELETE', `/v1/bundles/${encodeURIComponent(id)}`),
    publishBundle: (id: string) =>
      request<OwnBundle>('POST', `/v1/bundles/${encodeURIComponent(id)}/publish`),
    unpublishBundle: (id: string) =>
      request<OwnBundle>('POST', `/v1/bundles/${encodeURIComponent(id)}/unpublish`),

    // R2 imports (proposed): CSV only. The server parses files and prices and decides every
    // outcome; the app sends the file, the mapping and the seller's choices.
    listImportSources: (kind: ImportKind, query: { cursor?: string } = {}) =>
      request<ImportSourcePage>('GET', '/v1/imports/sources', { query: { kind, ...query } }),
    getImportTemplate: (kind: ImportKind) =>
      request<ImportFileLink>('GET', `/v1/imports/templates/${encodeURIComponent(kind)}`),
    getImportConsentText: (purpose: ImportConsentPurpose) =>
      request<ImportConsentText>('GET', '/v1/imports/consent-text', { query: { purpose } }),
    recordImportConsent: (body: ImportConsentRequest) =>
      request<ImportConsent>('POST', '/v1/imports/consents', { body }),
    requestImportUpload: (body: ImportUploadRequest) =>
      request<UploadTicket>('POST', '/v1/imports/uploads', { body }),
    listImports: (query: { cursor?: string } = {}) =>
      request<ImportPage>('GET', '/v1/imports', { query }),
    startImport: (body: ImportStartRequest, idempotencyKey: string) =>
      request<Import>('POST', '/v1/imports', {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    getImport: (id: string) => request<Import>('GET', `/v1/imports/${encodeURIComponent(id)}`),
    getImportPreview: (id: string) =>
      request<ImportPreview>('GET', `/v1/imports/${encodeURIComponent(id)}/preview`),
    saveImportMapping: (id: string, body: ImportMappingUpdate) =>
      request<ImportPreview>('PUT', `/v1/imports/${encodeURIComponent(id)}/mapping`, { body }),
    confirmImport: (id: string, expectedVersion: number, idempotencyKey: string) =>
      request<Import>('POST', `/v1/imports/${encodeURIComponent(id)}/confirm`, {
        body: { expectedVersion },
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    cancelImport: (id: string) =>
      request<Import>('POST', `/v1/imports/${encodeURIComponent(id)}/cancel`),
    listImportRows: (id: string, query: { outcome?: ImportOutcome; cursor?: string } = {}) =>
      request<ImportRowPage>('GET', `/v1/imports/${encodeURIComponent(id)}/rows`, { query }),
    createImportReportLink: (id: string) =>
      request<ImportFileLink>('POST', `/v1/imports/${encodeURIComponent(id)}/report-link`),
    getImportTodo: (id: string, query: { cursor?: string } = {}) =>
      request<ImportTodoPage>('GET', `/v1/imports/${encodeURIComponent(id)}/todo`, { query }),
    bulkUpdateImportDrafts: (id: string, body: ImportBulkUpdate) =>
      request<ImportItemResults>('POST', `/v1/imports/${encodeURIComponent(id)}/drafts/bulk`, {
        body,
      }),
    publishImportDrafts: (id: string, body: ImportPublishRequest, idempotencyKey: string) =>
      request<ImportItemResults>('POST', `/v1/imports/${encodeURIComponent(id)}/publish`, {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    getImportInvite: (id: string) =>
      request<ImportInvite>('GET', `/v1/imports/${encodeURIComponent(id)}/invite`),
    sendImportInvite: (id: string, body: ImportInviteSend, idempotencyKey: string) =>
      request<ImportInvite>('POST', `/v1/imports/${encodeURIComponent(id)}/invite`, {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    deleteImportContacts: (id: string) =>
      request<void>('DELETE', `/v1/imports/${encodeURIComponent(id)}/contacts`),
    unsubscribe: (token: string) =>
      request<UnsubscribeResult>('POST', `/v1/unsubscribe/${encodeURIComponent(token)}`),

    // R3 memberships (proposed). Every price, charge, date and state is the server's. Joining
    // and paying return an order of type `subscription`: pay it like any order (F6).
    listStoreTiers: (slug: string) =>
      request<StoreTiers>('GET', `/v1/stores/${encodeURIComponent(slug)}/tiers`),
    getStoreMembership: (slug: string) =>
      request<StoreMembershipViewer>('GET', `/v1/stores/${encodeURIComponent(slug)}/membership`),
    listMyTiers: () => request<OwnTierPage>('GET', '/v1/me/store/tiers'),
    createTier: (body: TierCreate) => request<OwnTier>('POST', '/v1/me/store/tiers', { body }),
    reorderTiers: (body: TierOrder) =>
      request<OwnTierPage>('PUT', '/v1/me/store/tiers/order', { body }),
    updateTier: (id: string, body: TierUpdate) =>
      request<OwnTier>('PATCH', `/v1/me/store/tiers/${encodeURIComponent(id)}`, { body }),
    archiveTier: (id: string, body: TierArchiveRequest) =>
      request<OwnTier>('POST', `/v1/me/store/tiers/${encodeURIComponent(id)}/archive`, { body }),
    subscribeToTier: (tierId: string, body: SubscribeRequest, idempotencyKey: string) =>
      request<SubscribeResult>('POST', `/v1/tiers/${encodeURIComponent(tierId)}/subscribe`, {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    listMySubscriptions: (query: { cursor?: string } = {}) =>
      request<SubscriptionPage>('GET', '/v1/me/subscriptions', { query }),
    listSubscriptionAlerts: () =>
      request<SubscriptionAlertPage>('GET', '/v1/me/subscriptions/alerts'),
    getMySubscription: (id: string) =>
      request<Subscription>('GET', `/v1/me/subscriptions/${encodeURIComponent(id)}`),
    cancelSubscription: (id: string) =>
      request<Subscription>('POST', `/v1/me/subscriptions/${encodeURIComponent(id)}/cancel`),
    resumeSubscription: (id: string) =>
      request<Subscription>('POST', `/v1/me/subscriptions/${encodeURIComponent(id)}/resume`),
    previewTierChange: (id: string, tierId: string) =>
      request<TierChangePreview>(
        'GET',
        `/v1/me/subscriptions/${encodeURIComponent(id)}/change-tier-preview`,
        { query: { tierId } },
      ),
    changeSubscriptionTier: (id: string, body: TierChangeRequest, idempotencyKey: string) =>
      request<TierChangeResult>(
        'POST',
        `/v1/me/subscriptions/${encodeURIComponent(id)}/change-tier`,
        { body, headers: { 'Idempotency-Key': idempotencyKey } },
      ),
    paySubscription: (id: string, idempotencyKey: string) =>
      request<SubscriptionPayResult>('POST', `/v1/me/subscriptions/${encodeURIComponent(id)}/pay`, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    updateSubscriptionCard: (id: string) =>
      request<CardUpdateStart>(
        'POST',
        `/v1/me/subscriptions/${encodeURIComponent(id)}/update-card`,
      ),
    listSubscriptionInvoices: (id: string, query: { cursor?: string } = {}) =>
      request<InvoicePage>('GET', `/v1/me/subscriptions/${encodeURIComponent(id)}/invoices`, {
        query,
      }),
    /** R9 retainers: each paid month is a service order. */
    listRetainerCycles: (id: string, query: { cursor?: string } = {}) =>
      request<RetainerCyclePage>('GET', `/v1/me/subscriptions/${encodeURIComponent(id)}/cycles`, {
        query,
      }),
    listMySubscribers: (
      query: { status?: SubscriberFilter; tierId?: string; cursor?: string } = {},
    ) => request<SubscriberPage>('GET', '/v1/me/store/subscribers', { query }),
    getSubscriberSummary: () =>
      request<SubscriberSummary>('GET', '/v1/me/store/subscribers/summary'),
    updateMembershipSettings: (body: MembershipSettings) =>
      request<MembershipSettings>('PATCH', '/v1/me/store/membership-settings', { body }),

    // R3 posts and drip (proposed). Locks and unlock dates are worked out by the server.
    listMyPosts: (query: { state?: PostState; cursor?: string } = {}) =>
      request<OwnPostPage>('GET', '/v1/me/store/posts', { query }),
    createPost: (body: PostUpdate) => request<OwnPost>('POST', '/v1/me/store/posts', { body }),
    getMyPost: (id: string) =>
      request<OwnPost>('GET', `/v1/me/store/posts/${encodeURIComponent(id)}`),
    updatePost: (id: string, body: PostUpdate) =>
      request<OwnPost>('PATCH', `/v1/me/store/posts/${encodeURIComponent(id)}`, { body }),
    deletePost: (id: string) =>
      request<void>('DELETE', `/v1/me/store/posts/${encodeURIComponent(id)}`),
    publishPost: (id: string) =>
      request<OwnPost>('POST', `/v1/me/store/posts/${encodeURIComponent(id)}/publish`),
    previewPost: (id: string, query: { as: string; memberDay?: number }) =>
      request<Post>('GET', `/v1/me/store/posts/${encodeURIComponent(id)}/preview`, { query }),
    startPostAttachment: (id: string, body: PostAttachmentStart) =>
      request<PostAttachmentTicket>(
        'POST',
        `/v1/me/store/posts/${encodeURIComponent(id)}/attachments`,
        { body },
      ),
    listStorePosts: (slug: string, query: { cursor?: string } = {}) =>
      request<PostPage>('GET', `/v1/stores/${encodeURIComponent(slug)}/posts`, { query }),
    getPost: (id: string) => request<Post>('GET', `/v1/posts/${encodeURIComponent(id)}`),
    getPostAttachmentAccess: (id: string, attachmentId: string) =>
      request<PostAttachmentAccess>(
        'GET',
        `/v1/posts/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}/access`,
      ),

    // R3 broadcast (proposed): one-way, read only for fans.
    listMyBroadcasts: (query: { cursor?: string } = {}) =>
      request<OwnBroadcastPage>('GET', '/v1/me/store/broadcasts', { query }),
    sendBroadcast: (body: BroadcastCreate, idempotencyKey: string) =>
      request<OwnBroadcast>('POST', '/v1/me/store/broadcasts', {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    previewBroadcastAudience: (query: { minTierId?: string } = {}) =>
      request<BroadcastAudience>('GET', '/v1/me/store/broadcasts/audience', { query }),
    listMyChannels: (query: { cursor?: string } = {}) =>
      request<ChannelPage>('GET', '/v1/me/channels', { query }),
    listChannelMessages: (slug: string, query: { cursor?: string } = {}) =>
      request<ChannelMessagePage>('GET', `/v1/channels/${encodeURIComponent(slug)}/messages`, {
        query,
      }),
    markChannelRead: (slug: string, body: ChannelReadRequest) =>
      request<Channel>('POST', `/v1/channels/${encodeURIComponent(slug)}/read`, { body }),

    // R4 physical listings and stock (proposed). Stock, availability and every price are the
    // server's; title and category suggestions come from the server's vision model.
    listPhysicalCategories: () => request<PhysicalCategoryPage>('GET', '/v1/physical-categories'),
    listDeliveryAreas: () => request<DeliveryAreaPage>('GET', '/v1/delivery-areas'),
    suggestFromPhoto: (productId: string, photoId: string) =>
      request<ListingSuggestion>(
        'POST',
        `/v1/products/${encodeURIComponent(productId)}/suggestions`,
        { body: { photoId } },
      ),
    arrangeProductPhotos: (productId: string, order: string[]) =>
      request<OwnProduct>('PUT', `/v1/products/${encodeURIComponent(productId)}/photos`, {
        body: { order },
      }),
    setProductVariants: (productId: string, body: VariantsRequest) =>
      request<OwnProduct>('PUT', `/v1/products/${encodeURIComponent(productId)}/variants`, {
        body,
      }),
    listInventory: (query: { filter?: 'all' | 'low' | 'out'; cursor?: string } = {}) =>
      request<InventoryPage>('GET', '/v1/me/inventory', { query }),
    adjustStock: (itemId: string, body: StockAdjustRequest, idempotencyKey: string) =>
      request<StockAdjustResult>('POST', `/v1/me/inventory/${encodeURIComponent(itemId)}/adjust`, {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    listStockMovements: (itemId: string, query: { cursor?: string } = {}) =>
      request<StockMovementPage>(
        'GET',
        `/v1/me/inventory/${encodeURIComponent(itemId)}/movements`,
        { query },
      ),
    getDeliveryDefaults: () => request<DeliverySettings>('GET', '/v1/me/store/delivery-defaults'),
    setDeliveryDefaults: (body: DeliverySettings) =>
      request<DeliverySettings>('PUT', '/v1/me/store/delivery-defaults', { body }),
    requestRestockAlert: (productId: string, variantId?: string) =>
      request<RestockAlert>(
        'POST',
        `/v1/products/${encodeURIComponent(productId)}/restock-alerts`,
        { body: variantId ? { variantId } : {} },
      ),
    cancelRestockAlert: (productId: string, variantId?: string) =>
      request<void>('DELETE', `/v1/products/${encodeURIComponent(productId)}/restock-alerts`, {
        query: variantId ? { variantId } : {},
      }),

    // R5 (proposed): cart (one seller), addresses, delivery quotes, physical orders.
    getCart: () => request<Cart>('GET', '/v1/cart'),
    clearCart: () => request<Cart>('DELETE', '/v1/cart'),
    addCartItem: (body: CartItemAdd) => request<Cart>('POST', '/v1/cart/items', { body }),
    updateCartItem: (lineId: string, body: CartItemUpdate) =>
      request<Cart>('PATCH', `/v1/cart/items/${encodeURIComponent(lineId)}`, { body }),
    removeCartItem: (lineId: string) =>
      request<Cart>('DELETE', `/v1/cart/items/${encodeURIComponent(lineId)}`),
    listAddresses: () => request<AddressPage>('GET', '/v1/me/addresses'),
    createAddress: (body: AddressInput) => request<Address>('POST', '/v1/me/addresses', { body }),
    updateAddress: (id: string, body: AddressInput) =>
      request<Address>('PATCH', `/v1/me/addresses/${encodeURIComponent(id)}`, { body }),
    deleteAddress: (id: string) =>
      request<void>('DELETE', `/v1/me/addresses/${encodeURIComponent(id)}`),
    quoteDelivery: (body: DeliveryQuoteRequest) =>
      request<DeliveryQuoteSet>('POST', '/v1/cart/delivery-quotes', { body }),
    createPhysicalOrder: (body: PhysicalCheckoutRequest, idempotencyKey: string) =>
      request<Order>('POST', '/v1/checkout/physical', {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    confirmReceived: (orderId: string) =>
      request<Order>('POST', `/v1/orders/${encodeURIComponent(orderId)}/confirm-received`),
    getReturn: (orderId: string) =>
      request<ReturnInfo>('GET', `/v1/orders/${encodeURIComponent(orderId)}/return`),
    requestReturn: (orderId: string, body: ReturnCreate) =>
      request<ReturnInfo>('POST', `/v1/orders/${encodeURIComponent(orderId)}/return`, { body }),
    escalateReturn: (orderId: string, body: ProblemNote = {}) =>
      request<ReturnInfo>('POST', `/v1/orders/${encodeURIComponent(orderId)}/return/escalate`, {
        body,
      }),
    reportPhysicalProblem: (orderId: string, body: PhysicalProblemCreate) =>
      request<Order>('POST', `/v1/orders/${encodeURIComponent(orderId)}/problem`, { body }),
    // ── R9: services and escrow (proposed) ──
    /** R9: the categories a service type may use (campus ones are for verified students, R7). */
    listServiceCategories: (query: { typeCode?: string } = {}) =>
      request<ServiceCategoryPage>('GET', '/v1/service-categories', { query }),
    createServiceOrder: (body: ServiceCheckoutRequest, idempotencyKey: string) =>
      request<Order>('POST', '/v1/checkout/service', {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    getServiceRequirements: (orderId: string) =>
      request<ServiceRequirements>('GET', `/v1/orders/${encodeURIComponent(orderId)}/requirements`),
    saveServiceRequirements: (orderId: string, body: ServiceRequirementsInput) =>
      request<Order>('PUT', `/v1/orders/${encodeURIComponent(orderId)}/requirements`, { body }),
    addServiceOrderNote: (orderId: string, body: ServiceNoteRequest) =>
      request<Order>('POST', `/v1/orders/${encodeURIComponent(orderId)}/notes`, { body }),
    approveServiceOrder: (orderId: string) =>
      request<Order>('POST', `/v1/orders/${encodeURIComponent(orderId)}/approve`),
    requestServiceRevision: (orderId: string, body: ServiceRevisionRequest) =>
      request<Order>('POST', `/v1/orders/${encodeURIComponent(orderId)}/revision`, { body }),
    cancelLateServiceOrder: (orderId: string) =>
      request<Order>('POST', `/v1/orders/${encodeURIComponent(orderId)}/cancel-late`),
    getServiceFileAccess: (orderId: string, fileId: string) =>
      request<ServiceFileAccess>(
        'GET',
        `/v1/orders/${encodeURIComponent(orderId)}/files/${encodeURIComponent(fileId)}/access`,
      ),
    requestServiceFileUpload: (body: ServiceFileUploadRequest) =>
      request<UploadTicket>('POST', '/v1/service-files/uploads', { body }),
    listServiceSales: (query: { tab?: ServiceSalesTab; cursor?: string } = {}) =>
      request<SellerServiceOrderPage>('GET', '/v1/me/sales/services', { query }),
    getServiceSale: (id: string) =>
      request<SellerServiceOrder>('GET', `/v1/me/sales/services/${encodeURIComponent(id)}`),
    deliverServiceOrder: (id: string, body: ServiceDeliveryRequest, idempotencyKey: string) =>
      request<SellerServiceOrder>(
        'POST',
        `/v1/me/sales/services/${encodeURIComponent(id)}/deliver`,
        {
          body,
          headers: { 'Idempotency-Key': idempotencyKey },
        },
      ),
    addServiceSaleNote: (id: string, body: ServiceNoteRequest) =>
      request<SellerServiceOrder>('POST', `/v1/me/sales/services/${encodeURIComponent(id)}/notes`, {
        body,
      }),
    declineServiceOrder: (id: string, body: ServiceDeclineRequest) =>
      request<SellerServiceOrder>(
        'POST',
        `/v1/me/sales/services/${encodeURIComponent(id)}/decline`,
        {
          body,
        },
      ),
    cancelServiceOrderNoBrief: (id: string) =>
      request<SellerServiceOrder>(
        'POST',
        `/v1/me/sales/services/${encodeURIComponent(id)}/cancel-no-brief`,
      ),
    listPhysicalSales: (query: { tab?: SellerOrderTab; cursor?: string } = {}) =>
      request<SellerOrderPage>('GET', '/v1/me/sales/physical', { query }),
    getPhysicalSale: (id: string) =>
      request<SellerOrder>('GET', `/v1/me/sales/physical/${encodeURIComponent(id)}`),
    acceptPhysicalSale: (id: string, idempotencyKey?: string) =>
      request<SellerOrder>('POST', `/v1/me/sales/physical/${encodeURIComponent(id)}/accept`, {
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      }),
    declinePhysicalSale: (id: string, body: DeclineRequest) =>
      request<SellerOrder>('POST', `/v1/me/sales/physical/${encodeURIComponent(id)}/decline`, {
        body,
      }),
    packPhysicalSale: (id: string) =>
      request<SellerOrder>('POST', `/v1/me/sales/physical/${encodeURIComponent(id)}/pack`),
    quoteCourierForSale: (id: string) =>
      request<DeliveryQuoteSet>(
        'POST',
        `/v1/me/sales/physical/${encodeURIComponent(id)}/courier-quotes`,
      ),
    dispatchPhysicalSale: (id: string, body: DispatchRequest, idempotencyKey?: string) =>
      request<SellerOrder>('POST', `/v1/me/sales/physical/${encodeURIComponent(id)}/dispatch`, {
        body,
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      }),
    addTrackingUpdate: (id: string, body: TrackingUpdateRequest) =>
      request<SellerOrder>(
        'POST',
        `/v1/me/sales/physical/${encodeURIComponent(id)}/tracking-updates`,
        { body },
      ),
    markPhysicalSaleDelivered: (id: string, body: MarkDeliveredRequest = {}) =>
      request<SellerOrder>(
        'POST',
        `/v1/me/sales/physical/${encodeURIComponent(id)}/mark-delivered`,
        { body },
      ),
    confirmPickup: (id: string, code: string) =>
      request<SellerOrder>(
        'POST',
        `/v1/me/sales/physical/${encodeURIComponent(id)}/confirm-pickup`,
        { body: { code } },
      ),
    actOnReturn: (
      id: string,
      action: 'approve' | 'decline' | 'received',
      body: ReturnAction = {},
    ) =>
      request<SellerOrder>(
        'POST',
        `/v1/me/sales/physical/${encodeURIComponent(id)}/return/${action}`,
        { body },
      ),
    getOrderUpdates: () => request<OrderUpdatesSetting>('GET', '/v1/me/order-updates'),
    setOrderUpdates: (body: OrderUpdatesSetting) =>
      request<OrderUpdatesSetting>('PUT', '/v1/me/order-updates', { body }),
    getStoreWhatsapp: () => request<StoreWhatsapp>('GET', '/v1/me/store/whatsapp'),
    startStoreWhatsapp: (phone: string | null) =>
      request<StoreWhatsapp>('PUT', '/v1/me/store/whatsapp', { body: { phone } }),
    verifyStoreWhatsapp: (challengeId: string, code: string) =>
      request<StoreWhatsapp>('POST', '/v1/me/store/whatsapp/verify', {
        body: { challengeId, code },
      }),

    // Earner (R12, proposed). The server works out volume, levels and progress.
    getMyEarner: () => request<MyEarner>('GET', '/v1/me/earner'),
    listMyLevelEvents: (query: { cursor?: string; limit?: number } = {}) =>
      request<LevelEventPage>('GET', '/v1/me/earner/history', { query }),
    markLevelUpSeen: (id: string) =>
      request<MyEarner>('POST', `/v1/me/earner/level-ups/${encodeURIComponent(id)}/seen`),
    getMyEarnerCard: (show: EarnerCardFigure['key'][] = []) =>
      request<EarnerCard>('GET', '/v1/me/earner/card', {
        query: { show: show.length ? show.join(',') : undefined },
      }),

    getLeaderboardHub: () => request<LeaderboardHub>('GET', '/v1/leaderboards'),
    listEarnerLeaderboard: (
      query: { month?: string; category?: string; cursor?: string; limit?: number } = {},
    ) => request<LeaderboardPage>('GET', '/v1/leaderboards/earners', { query }),
    getLeaderboardPrivacy: () => request<LeaderboardPrivacy>('GET', '/v1/me/leaderboard-privacy'),
    updateLeaderboardPrivacy: (body: LeaderboardPrivacyUpdate) =>
      request<LeaderboardPrivacy>('PUT', '/v1/me/leaderboard-privacy', { body }),
    listChallenges: (query: { status?: ChallengeStatus; cursor?: string; limit?: number } = {}) =>
      request<ChallengePage>('GET', '/v1/challenges', { query }),
    getChallenge: (id: string) =>
      request<Challenge>('GET', `/v1/challenges/${encodeURIComponent(id)}`),
    joinChallenge: (id: string) =>
      request<Challenge>('POST', `/v1/challenges/${encodeURIComponent(id)}/join`),
    listChallengeResults: (id: string, query: { cursor?: string; limit?: number } = {}) =>
      request<ChallengeResultsPage>('GET', `/v1/challenges/${encodeURIComponent(id)}/results`, {
        query,
      }),
    listMyRewards: (query: { cursor?: string; limit?: number } = {}) =>
      request<MyRewardPage>('GET', '/v1/me/rewards', { query }),
    getMyReward: (id: string) =>
      request<MyReward>('GET', `/v1/me/rewards/${encodeURIComponent(id)}`),
    claimReward: (id: string, body: RewardClaimRequest) =>
      request<MyReward>('POST', `/v1/me/rewards/${encodeURIComponent(id)}/claim`, { body }),
    listMyAirdrops: (query: { cursor?: string; limit?: number } = {}) =>
      request<MyAirdropPage>('GET', '/v1/me/airdrops', { query }),
    markAirdropSeen: (id: string) =>
      request<MyAirdrop>('POST', `/v1/me/airdrops/${encodeURIComponent(id)}/seen`),

    // Campaigns (R14, proposed). The server decides money, reach, deadlines and what is allowed.
    getCampaignOptions: () => request<CampaignOptions>('GET', '/v1/campaigns/options'),
    listCampaigns: (query: ListCampaignsQuery = {}) =>
      request<CampaignPage>('GET', '/v1/campaigns', { query }),
    getCampaign: (id: string) =>
      request<Campaign>('GET', `/v1/campaigns/${encodeURIComponent(id)}`),
    joinCampaign: (id: string, body: CampaignJoinRequest) =>
      request<Campaign>('POST', `/v1/campaigns/${encodeURIComponent(id)}/join`, { body }),
    listCampaignAssets: (id: string) =>
      request<CampaignAssetList>('GET', `/v1/campaigns/${encodeURIComponent(id)}/assets`),
    submitCampaignPost: (id: string, body: CampaignSubmissionCreate, idempotencyKey: string) =>
      request<CampaignSubmission>('POST', `/v1/campaigns/${encodeURIComponent(id)}/submissions`, {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    listMySubmissions: (
      query: {
        campaignId?: string;
        group?: 'active' | 'done';
        cursor?: string;
        limit?: number;
      } = {},
    ) => request<CampaignSubmissionPage>('GET', '/v1/me/submissions', { query }),
    getMySubmission: (id: string) =>
      request<CampaignSubmission>('GET', `/v1/me/submissions/${encodeURIComponent(id)}`),
    withdrawSubmission: (id: string) =>
      request<CampaignSubmission>('POST', `/v1/me/submissions/${encodeURIComponent(id)}/withdraw`),
    listSocialAccounts: () => request<SocialAccountList>('GET', '/v1/me/social-accounts'),
    addSocialAccount: (body: SocialAccountCreate) =>
      request<SocialAccount>('POST', '/v1/me/social-accounts', { body }),
    removeSocialAccount: (id: string) =>
      request<SocialAccountList>('DELETE', `/v1/me/social-accounts/${encodeURIComponent(id)}`),
    checkSocialAccount: (id: string) =>
      request<SocialAccount>('POST', `/v1/me/social-accounts/${encodeURIComponent(id)}/check`),
    renewSocialAccountCode: (id: string) =>
      request<SocialAccount>('POST', `/v1/me/social-accounts/${encodeURIComponent(id)}/code`),
    listMyCampaigns: (query: { cursor?: string; limit?: number } = {}) =>
      request<MyCampaignPage>('GET', '/v1/me/campaigns', { query }),
    createCampaign: (type: CampaignType) =>
      request<MyCampaign>('POST', '/v1/me/campaigns', { body: { type } }),
    estimateCampaign: (body: CampaignEstimateRequest) =>
      request<CampaignQuote>('POST', '/v1/me/campaigns/estimate', { body }),
    getMyCampaign: (id: string) =>
      request<MyCampaign>('GET', `/v1/me/campaigns/${encodeURIComponent(id)}`),
    updateCampaign: (id: string, body: CampaignUpdate) =>
      request<MyCampaign>('PATCH', `/v1/me/campaigns/${encodeURIComponent(id)}`, { body }),
    deleteCampaign: (id: string) =>
      request<void>('DELETE', `/v1/me/campaigns/${encodeURIComponent(id)}`),
    addCampaignAsset: (id: string, body: CampaignAssetCreate) =>
      request<CampaignAssetCreated>('POST', `/v1/me/campaigns/${encodeURIComponent(id)}/assets`, {
        body,
      }),
    removeCampaignAsset: (id: string, assetId: string) =>
      request<MyCampaign>(
        'DELETE',
        `/v1/me/campaigns/${encodeURIComponent(id)}/assets/${encodeURIComponent(assetId)}`,
      ),
    submitCampaign: (id: string, body: CampaignSubmitRequest) =>
      request<MyCampaign>('POST', `/v1/me/campaigns/${encodeURIComponent(id)}/submit`, { body }),
    fundCampaign: (id: string, expectedTotal: Money, idempotencyKey: string) =>
      request<Order>('POST', `/v1/me/campaigns/${encodeURIComponent(id)}/fund`, {
        body: { expectedTotal },
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    actOnCampaign: (id: string, action: 'pause' | 'resume' | 'end', expectedVersion: number) =>
      request<MyCampaign>('POST', `/v1/me/campaigns/${encodeURIComponent(id)}/${action}`, {
        body: { expectedVersion },
      }),
    getCampaignStatement: (id: string) =>
      request<CampaignStatement>('GET', `/v1/me/campaigns/${encodeURIComponent(id)}/statement`),
    addSubmissionInsights: (id: string, body: SubmissionInsightsCreate) =>
      request<SubmissionInsightsCreated>(
        'POST',
        `/v1/me/submissions/${encodeURIComponent(id)}/insights`,
        { body },
      ),
    disputeSubmission: (id: string, body: SubmissionDisputeRequest) =>
      request<CampaignSubmission>('POST', `/v1/me/submissions/${encodeURIComponent(id)}/dispute`, {
        body,
      }),
    getBrand: () => request<BrandAccount>('GET', '/v1/me/brand'),

    // R15 events and tickets (proposed, `events`; 404 while it is off). Not trackEvents (F11).
    getEventOptions: () => request<EventOptions>('GET', '/v1/ticketing/options'),
    getEventSections: (state?: string) =>
      request<EventSections>('GET', '/v1/ticketing/home', { query: { state } }),
    listEvents: (
      query: {
        q?: string;
        state?: string;
        category?: string;
        when?: string;
        kind?: EventKind;
        free?: boolean;
        minPriceKobo?: number;
        maxPriceKobo?: number;
        campus?: string;
        store?: string;
        cursor?: string;
        limit?: number;
      } = {},
    ) => request<HostedEventPage>('GET', '/v1/ticketing/events', { query }),
    getEvent: (id: string) =>
      request<HostedEvent>('GET', `/v1/ticketing/events/${encodeURIComponent(id)}`),
    quoteTickets: (id: string, body: TicketSelection) =>
      request<TicketQuote>('POST', `/v1/ticketing/events/${encodeURIComponent(id)}/quote`, {
        body,
      }),
    reserveTickets: (id: string, body: TicketReservationCreate, idempotencyKey: string) =>
      request<TicketReservation>(
        'POST',
        `/v1/ticketing/events/${encodeURIComponent(id)}/reservations`,
        { body, headers: { 'Idempotency-Key': idempotencyKey } },
      ),
    getTicketReservation: (id: string) =>
      request<TicketReservation>('GET', `/v1/ticketing/reservations/${encodeURIComponent(id)}`),
    releaseTicketReservation: (id: string) =>
      request<TicketReservation>('DELETE', `/v1/ticketing/reservations/${encodeURIComponent(id)}`),
    checkoutTickets: (id: string, body: TicketCheckout, idempotencyKey: string) =>
      request<TicketCheckoutResult>(
        'POST',
        `/v1/ticketing/reservations/${encodeURIComponent(id)}/checkout`,
        { body, headers: { 'Idempotency-Key': idempotencyKey } },
      ),
    listMyTickets: (
      query: {
        group?: 'upcoming' | 'past';
        orderId?: string;
        cursor?: string;
        limit?: number;
      } = {},
    ) => request<EventTicketPage>('GET', '/v1/me/tickets', { query }),
    getMyTicket: (id: string) =>
      request<EventTicket>('GET', `/v1/me/tickets/${encodeURIComponent(id)}`),
    transferTicket: (id: string, body: TicketTransferCreate) =>
      request<TicketTransfer>('POST', `/v1/me/tickets/${encodeURIComponent(id)}/transfer`, {
        body,
      }),
    listTicketTransfers: (query: { cursor?: string; limit?: number } = {}) =>
      request<TicketTransferPage>('GET', '/v1/ticketing/transfers', { query }),
    getTicketTransfer: (id: string) =>
      request<TicketTransfer>('GET', `/v1/ticketing/transfers/${encodeURIComponent(id)}`),
    acceptTicketTransfer: (id: string, body: TicketTransferAccept) =>
      request<EventTicket>('POST', `/v1/ticketing/transfers/${encodeURIComponent(id)}/accept`, {
        body,
      }),
    cancelTicketTransfer: (id: string) =>
      request<TicketTransfer>('POST', `/v1/ticketing/transfers/${encodeURIComponent(id)}/cancel`),
    listMyCampusGroups: () => request<CampusGroupPage>('GET', '/v1/me/campus-groups'),
    createCampusGroup: (body: CampusGroupCreate) =>
      request<CampusGroup>('POST', '/v1/me/campus-groups', { body }),
    listMyEvents: (query: { cursor?: string; limit?: number } = {}) =>
      request<MyEventPage>('GET', '/v1/me/events', { query }),
    createEvent: (body: EventCreate) => request<MyEvent>('POST', '/v1/me/events', { body }),
    getMyEvent: (id: string) => request<MyEvent>('GET', `/v1/me/events/${encodeURIComponent(id)}`),
    updateEvent: (id: string, body: EventUpdate) =>
      request<MyEvent>('PATCH', `/v1/me/events/${encodeURIComponent(id)}`, { body }),
    deleteEvent: (id: string) => request<void>('DELETE', `/v1/me/events/${encodeURIComponent(id)}`),
    addEventImage: (id: string, body: EventImageCreate) =>
      request<EventImageCreated>('POST', `/v1/me/events/${encodeURIComponent(id)}/images`, {
        body,
      }),
    removeEventImage: (id: string, imageId: string) =>
      request<MyEvent>(
        'DELETE',
        `/v1/me/events/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`,
      ),
    submitEvent: (id: string, body: EventSubmit) =>
      request<MyEvent>('POST', `/v1/me/events/${encodeURIComponent(id)}/submit`, { body }),
    setEventSales: (id: string, action: 'pause' | 'resume', expectedVersion: number) =>
      request<MyEvent>('POST', `/v1/me/events/${encodeURIComponent(id)}/${action}`, {
        body: { expectedVersion },
      }),
    listEventPromoCodes: (id: string) =>
      request<PromoCodePage>('GET', `/v1/me/events/${encodeURIComponent(id)}/promo-codes`),
    createEventPromoCode: (id: string, body: PromoCodeInput) =>
      request<PromoCode>('POST', `/v1/me/events/${encodeURIComponent(id)}/promo-codes`, { body }),
    updateEventPromoCode: (id: string, codeId: string, body: PromoCodeUpdate) =>
      request<PromoCode>(
        'PATCH',
        `/v1/me/events/${encodeURIComponent(id)}/promo-codes/${encodeURIComponent(codeId)}`,
        { body },
      ),
    // R15 Part B. The three that move money take their Idempotency-Key from KEYED_ACTIONS.
    joinOnlineEvent: (id: string) =>
      request<TicketJoin>('POST', `/v1/me/tickets/${encodeURIComponent(id)}/join`),
    refundTicketOrder: (id: string) =>
      request<EventTicket>('POST', `/v1/me/tickets/${encodeURIComponent(id)}/refund`),
    reviewEvent: (id: string, body: EventReviewCreate) =>
      request<EventReview>('PUT', `/v1/me/tickets/${encodeURIComponent(id)}/review`, { body }),
    listEventUpdates: (id: string, query: { cursor?: string; limit?: number } = {}) =>
      request<EventGuestUpdatePage>(
        'GET',
        `/v1/ticketing/events/${encodeURIComponent(id)}/updates`,
        { query },
      ),
    listEventReviews: (id: string, query: { cursor?: string; limit?: number } = {}) =>
      request<EventReviewPage>('GET', `/v1/ticketing/events/${encodeURIComponent(id)}/reviews`, {
        query,
      }),
    changeEventDetails: (id: string, body: EventDetailsChange) =>
      request<MyEvent>('POST', `/v1/me/events/${encodeURIComponent(id)}/details`, { body }),
    postponeEvent: (id: string, body: EventPostpone) =>
      request<MyEvent>('POST', `/v1/me/events/${encodeURIComponent(id)}/postpone`, { body }),
    cancelEvent: (id: string, body: EventCancel) =>
      request<MyEvent>('POST', `/v1/me/events/${encodeURIComponent(id)}/cancel`, { body }),
    listMyEventUpdates: (id: string, query: { cursor?: string; limit?: number } = {}) =>
      request<EventGuestUpdatePage>('GET', `/v1/me/events/${encodeURIComponent(id)}/updates`, {
        query,
      }),
    sendEventUpdate: (id: string, body: EventGuestUpdateCreate) =>
      request<EventGuestUpdate>('POST', `/v1/me/events/${encodeURIComponent(id)}/updates`, {
        body,
      }),
    listEventAttendees: (
      id: string,
      query: { q?: string; status?: 'all' | 'in' | 'out'; cursor?: string; limit?: number } = {},
    ) =>
      request<EventAttendeePage>('GET', `/v1/me/events/${encodeURIComponent(id)}/attendees`, {
        query,
      }),
    exportEventAttendees: (id: string) =>
      request<EventAttendeeExport>(
        'GET',
        `/v1/me/events/${encodeURIComponent(id)}/attendees/export`,
      ),
    listEventStaff: (id: string) =>
      request<EventStaffPage>('GET', `/v1/me/events/${encodeURIComponent(id)}/staff`),
    addEventStaff: (id: string, body: EventStaffCreate) =>
      request<EventStaffMember>('POST', `/v1/me/events/${encodeURIComponent(id)}/staff`, { body }),
    removeEventStaff: (id: string, staffId: string) =>
      request<void>(
        'DELETE',
        `/v1/me/events/${encodeURIComponent(id)}/staff/${encodeURIComponent(staffId)}`,
      ),
    getEventMoney: (id: string) =>
      request<EventMoney>('GET', `/v1/me/events/${encodeURIComponent(id)}/money`),
    requestEarlyPayout: (id: string, body: EventEarlyPayoutRequest) =>
      request<EventMoney>('POST', `/v1/me/events/${encodeURIComponent(id)}/early-payout`, { body }),
    listDoorEvents: (query: { cursor?: string; limit?: number } = {}) =>
      request<DoorEventPage>('GET', '/v1/ticketing/door', { query }),
    getDoorStatus: (id: string) =>
      request<DoorStatus>('GET', `/v1/ticketing/door/${encodeURIComponent(id)}`),
    getDoorPack: (id: string) =>
      request<DoorPack>('GET', `/v1/ticketing/door/${encodeURIComponent(id)}/pack`),
    syncDoorScans: (id: string, body: DoorSync) =>
      request<DoorSyncResult>('POST', `/v1/ticketing/door/${encodeURIComponent(id)}/scans`, {
        body,
      }),
    applyBrand: (body: BrandApplication) => request<BrandAccount>('PUT', '/v1/me/brand', { body }),
    listTopClippers: (query: { month?: string; cursor?: string; limit?: number } = {}) =>
      request<ClipperBoard>('GET', '/v1/leaderboards/clippers', { query }),
    setClipperPrivacy: (hidden: boolean) =>
      request<ClipperRank>('PUT', '/v1/leaderboards/clippers/me', { body: { hidden } }),
    listCampaignSubmissions: (
      id: string,
      query: {
        group?: 'waiting' | 'approved' | 'rejected' | 'with_nexa';
        cursor?: string;
        limit?: number;
      } = {},
    ) =>
      request<OwnerSubmissionPage>(
        'GET',
        `/v1/me/campaigns/${encodeURIComponent(id)}/submissions`,
        { query },
      ),
    approveSubmission: (campaignId: string, id: string, expectedVersion: number) =>
      request<OwnerSubmission>(
        'POST',
        `/v1/me/campaigns/${encodeURIComponent(campaignId)}/submissions/${encodeURIComponent(id)}/approve`,
        { body: { expectedVersion } },
      ),
    rejectSubmission: (campaignId: string, id: string, body: SubmissionRejectRequest) =>
      request<OwnerSubmission>(
        'POST',
        `/v1/me/campaigns/${encodeURIComponent(campaignId)}/submissions/${encodeURIComponent(id)}/reject`,
        { body },
      ),
    escalateSubmission: (campaignId: string, id: string, body: SubmissionEscalateRequest) =>
      request<OwnerSubmission>(
        'POST',
        `/v1/me/campaigns/${encodeURIComponent(campaignId)}/submissions/${encodeURIComponent(id)}/escalate`,
        { body },
      ),

    // Notifications (F9). The server's worker decides who is told and on which channel.
    listNotifications: (query: { cursor?: string; limit?: number } = {}) =>
      request<NotificationPage>('GET', '/v1/notifications', { query }),
    getUnreadNotificationCount: () => request<UnreadCount>('GET', '/v1/notifications/unread-count'),
    markNotificationRead: (id: string) =>
      request<UnreadCount>('POST', `/v1/notifications/${encodeURIComponent(id)}/read`),
    markAllNotificationsRead: () => request<UnreadCount>('POST', '/v1/notifications/read-all'),
    registerDevice: (body: DeviceRegistration) => request<Device>('POST', '/v1/devices', { body }),
    removeDevice: (id: string) => request<void>('DELETE', `/v1/devices/${encodeURIComponent(id)}`),
    getNotificationPreferences: () =>
      request<NotificationPreferences>('GET', '/v1/notification-preferences'),
    updateNotificationPreferences: (body: NotificationPreferencesUpdate) =>
      request<NotificationPreferences>('PATCH', '/v1/notification-preferences', { body }),

    // Chat (owner's addition; all proposed). The server decides who can message whom,
    // flags risky messages and enforces limits.
    listConversations: (
      query: { folder?: 'chats' | 'requests'; cursor?: string; limit?: number } = {},
    ) => request<ConversationPage>('GET', '/v1/conversations', { query }),
    openConversation: (body: ConversationCreate) =>
      request<Conversation>('POST', '/v1/conversations', { body }),
    getChatUnreadCount: () => request<ChatUnreadCount>('GET', '/v1/conversations/unread-count'),
    getConversation: (id: string) =>
      request<Conversation>('GET', `/v1/conversations/${encodeURIComponent(id)}`),
    updateConversation: (id: string, body: { muted?: boolean; hidden?: boolean }) =>
      request<Conversation>('PATCH', `/v1/conversations/${encodeURIComponent(id)}`, { body }),
    acceptConversation: (id: string) =>
      request<Conversation>('POST', `/v1/conversations/${encodeURIComponent(id)}/accept`),
    declineConversation: (id: string) =>
      request<void>('POST', `/v1/conversations/${encodeURIComponent(id)}/decline`),
    markConversationRead: (id: string, upToMessageId: string) =>
      request<ChatUnreadCount>('POST', `/v1/conversations/${encodeURIComponent(id)}/read`, {
        body: { upToMessageId },
      }),
    listMessages: (id: string, query: { cursor?: string; after?: string; limit?: number } = {}) =>
      request<MessagePage>('GET', `/v1/conversations/${encodeURIComponent(id)}/messages`, {
        query,
      }),
    sendMessage: (id: string, body: MessageCreate) =>
      request<ChatMessage>('POST', `/v1/conversations/${encodeURIComponent(id)}/messages`, {
        body,
      }),
    unsendMessage: (id: string) =>
      request<ChatMessage>('DELETE', `/v1/messages/${encodeURIComponent(id)}`),
    requestChatUpload: (body: EvidenceUploadRequest) =>
      request<UploadTicket>('POST', '/v1/chat/uploads', { body }),
    getChatSettings: () => request<ChatSettings>('GET', '/v1/chat/settings'),
    updateChatSettings: (body: ChatSettings) =>
      request<ChatSettings>('PATCH', '/v1/chat/settings', { body }),
    listBlocks: (query: { cursor?: string } = {}) =>
      request<BlockPage>('GET', '/v1/blocks', { query }),
    blockUser: (userId: string) => request<Block>('POST', '/v1/blocks', { body: { userId } }),
    unblockUser: (userId: string) =>
      request<void>('DELETE', `/v1/blocks/${encodeURIComponent(userId)}`),

    // Refunds and disputes (F8). The server decides eligibility, amounts and outcomes.
    getRefundEligibility: (orderId: string, reason?: RefundReason) =>
      request<RefundEligibility>(
        'GET',
        `/v1/orders/${encodeURIComponent(orderId)}/refund-eligibility`,
        { query: { reason } },
      ),
    createRefundRequest: (orderId: string, body: RefundRequestCreate, idempotencyKey?: string) =>
      request<Dispute>('POST', `/v1/orders/${encodeURIComponent(orderId)}/refund-request`, {
        body,
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      }),
    listDisputes: (query: {
      role: 'buyer' | 'seller';
      status?: DisputeListStatus;
      cursor?: string;
      limit?: number;
    }) => request<DisputePage>('GET', '/v1/disputes', { query }),
    getDispute: (id: string) => request<Dispute>('GET', `/v1/disputes/${encodeURIComponent(id)}`),
    listDisputeEvidence: (id: string) =>
      request<EvidencePage>('GET', `/v1/disputes/${encodeURIComponent(id)}/evidence`),
    addDisputeEvidence: (id: string, evidenceIds: string[]) =>
      request<Dispute>('POST', `/v1/disputes/${encodeURIComponent(id)}/evidence`, {
        body: { evidenceIds },
      }),
    respondToDispute: (id: string, body: DisputeResponse) =>
      request<Dispute>('POST', `/v1/disputes/${encodeURIComponent(id)}/respond`, { body }),
    addDisputeNote: (id: string, body: DisputeNoteCreate) =>
      request<Dispute>('POST', `/v1/disputes/${encodeURIComponent(id)}/notes`, { body }),
    escalateDispute: (id: string, body: DisputeNoteCreate = {}) =>
      request<Dispute>('POST', `/v1/disputes/${encodeURIComponent(id)}/escalate`, { body }),
    cancelDispute: (id: string) =>
      request<Dispute>('POST', `/v1/disputes/${encodeURIComponent(id)}/cancel`),
    requestEvidenceUpload: (body: EvidenceUploadRequest) =>
      request<UploadTicket>('POST', '/v1/evidence/uploads', { body }),
    // Referrals and ambassadors (R8, proposed). Every amount, rank and status is the server's.
    getMyReferrals: () => request<ReferralProgramme>('GET', '/v1/referrals/me'),
    setReferralCode: (body: ReferralCodeRequest) =>
      request<ReferralProgramme>('PUT', '/v1/referrals/me/code', { body }),
    lookupReferralCode: (code: string) =>
      request<ReferralCodeLookup>('GET', `/v1/referrals/codes/${encodeURIComponent(code)}`),
    attachReferral: (body: ReferralAttachRequest) =>
      request<ReferralAttachResult>('POST', '/v1/referrals/attach', { body }),
    listReferredPeople: (query: { cursor?: string; limit?: number } = {}) =>
      request<ReferredPersonPage>('GET', '/v1/referrals/referred', { query }),
    getReferredPerson: (id: string) =>
      request<ReferredPersonDetail>('GET', `/v1/referrals/referred/${encodeURIComponent(id)}`),
    listReferralEarnings: (query: { cursor?: string; limit?: number; referredId?: string } = {}) =>
      request<ReferralEarningPage>('GET', '/v1/referrals/earnings', { query }),
    updateReferralSettings: (body: ReferralSettingsUpdate) =>
      request<ReferralProgramme>('PATCH', '/v1/referrals/settings', { body }),
    getReferralLeaderboard: (query: { month?: string; cursor?: string; limit?: number } = {}) =>
      request<ReferralLeaderboard>('GET', '/v1/referrals/leaderboard', { query }),
    getAmbassador: () => request<AmbassadorDashboard>('GET', '/v1/ambassador/me'),
    listAmbassadorSignups: (query: { period?: string; cursor?: string; limit?: number } = {}) =>
      request<AmbassadorSignupPage>('GET', '/v1/ambassador/signups', { query }),
    listAmbassadorPeriods: (query: { cursor?: string } = {}) =>
      request<AmbassadorPeriodPage>('GET', '/v1/ambassador/periods', { query }),
    getAmbassadorPeriod: (id: string) =>
      request<AmbassadorPeriod>('GET', `/v1/ambassador/periods/${encodeURIComponent(id)}`),
    createAmbassadorStatement: (id: string, body: AmbassadorStatementRequest) =>
      request<StatementFile>('POST', `/v1/ambassador/periods/${encodeURIComponent(id)}/statement`, {
        body,
      }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
