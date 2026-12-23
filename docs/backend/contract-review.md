# Contract review

`packages/api-contract/openapi.yaml`, v0.19.0, reviewed 2026-12-23. **536 operations** on 465 paths, 972 schemas.
384 are for the apps (`/v1`), 152 for the admin panel (`/admin/v1`).

**In short.** The contract is complete and consistent enough to build from. The mechanical faults are fixed. Fourteen
points would change behaviour, so they wait for the owner's yes (section 2). B3 and B6 should be settled before the
first endpoint is written and B1 before the money core; the rest can go with their module.

The contract stays the truth: change it first, run `pnpm generate:api`, then the code. `pnpm lint:api` checks it.

## 1. Fixed now (no behaviour change)

| What was wrong                                                        | Fixed                                               |
| --------------------------------------------------------------------- | --------------------------------------------------- |
| 44 admin operations asked for the app's sign-in                       | They ask for the panel's (`adminBearer`)            |
| 41 operations that need a sign-in didn't say what happens without one | 401 added                                           |
| Public endpoints were marked public in two ways                       | One way: `security: []`                             |
| The webhooks' 401 had its own shape                                   | The usual `{ code, message }`                       |
| `AdminCampusPage` left out `total`, which the server sends            | Added                                               |
| 84 faults in hand-written examples (missing fields, broken text)      | Corrected                                           |
| Most operations had no example                                        | 584 added, taken from real answers of the mock      |
| Several tags had no description, one had another tag's                | Written                                             |
| Requests weren't checked against the contract, only answers           | Both are, in every mock test                        |
| Some endpoints had never been called by a mock test                   | Every one is now, except the two webhooks (no mock) |

New check: `pnpm lint:api` (also in CI). Besides the usual OpenAPI rules it refuses: an admin path with the app's
sign-in, an error without `{ code, message }`, a missing 401, a list without `{ data, nextCursor }`, money that isn't
whole kobo, wrong name styles, a time that isn't a UTC date-time, and a money action without its key. Today's
exceptions are listed by name in `lint-rules.mjs`, so a new one can't slip in.

**Checked and found right:** path style, no duplicate operation names, no unused schemas, all money in kobo, all dates
ISO 8601 UTC, admin paths under `/admin/v1`, webhooks marked backend only and absent from the apps' client.

## 2. Waiting for the owner: these change behaviour

"Apps" says whether the finished apps need a change too.

| ID  | Problem                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Proposed fix                                                                                                                                                                                     | Apps                         | When                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- | --------------------- |
| B1  | 14 money actions have no `Idempotency-Key` header. **Eleven have only `expectedVersion`**: `adminPayoutAction`, `adminDecideAdjustment`, `adminDecideDispute`, `adminActOnPhysicalOrder`, `adminActOnServiceOrder`, `adminApproveAmbassadorMonth`, `adminDecideAirdrop`, `adminActOnCampaign`, `adminActOnCampaignPost`, `approveSubmission`, `endCampaign`. **Three carry the key in the body**: `adminProposeAdjustment`, `adminProposeAirdrop`, `adminProposeCampaign` | The header on all 14, and the body field removed. A version stops a second change but tells a retry "someone else changed this"; a key gives the first answer again                              | Admin, mobile                | Before the money core |
| B2  | Lists come in several shapes. `adminListAmbassadorCampuses` answers a bare array. 13 answers have `data` without `nextCursor`. 29 lists take a `cursor` but no `limit`. 18 have `nextCursor` but take no `cursor`. A few wrap the list in another name (`badges`, `items`, `providers`)                                                                                                                                                                                   | One shape, `{ data, nextCursor }`, and both parameters on every list that can grow. Short fixed lists answer `nextCursor: null`                                                                  | Small                        | Before each module    |
| B3  | Two codes for one thing: `STALE_VERSION` (69 operations) and `VERSION_CONFLICT` (35); `IDEMPOTENCY_CONFLICT` and the mock's `IDEMPOTENCY_KEY_REUSED`; `OTP_INVALID` and `CODE_INVALID`; `OTP_EXPIRED` and `CODE_EXPIRED`                                                                                                                                                                                                                                                  | Keep `STALE_VERSION`, `IDEMPOTENCY_CONFLICT`, `CODE_INVALID`, `CODE_EXPIRED`                                                                                                                     | Small                        | Before step 1         |
| B4  | 46 codes are listed with more than one HTTP status, for example `PRICE_TOO_LOW` (400, 409), `TIPS_DISABLED` (400, 404, 409), `ACCEPTANCE_REQUIRED` (403, 409). Many only because a module shares one long list of errors                                                                                                                                                                                                                                                  | One status per code: 400 bad input, 403 not allowed, 404 not there or off, 409 the state says no, 422 a provider refused, 503 switched off or down. Then each operation lists only its own codes | None: the apps read the code | With each module      |
| B5  | 41 endpoints that work signed out don't mention 429. The spec wants a rate limit on every public endpoint                                                                                                                                                                                                                                                                                                                                                                 | Add 429 `RATE_LIMITED` with `Retry-After`                                                                                                                                                        | None                         | With each module      |
| B6  | `Error.details.fields` has three shapes: a list of names, a list of problems, a map                                                                                                                                                                                                                                                                                                                                                                                       | One: a list of `{ field, message }`                                                                                                                                                              | Small                        | Before step 1         |
| B7  | Referral and ambassador endpoints answer while their flags are off                                                                                                                                                                                                                                                                                                                                                                                                        | 404 `FEATURE_OFF`, except the sign-up code (a refused code never blocks joining)                                                                                                                 | None                         | With R8               |
| B8  | Actions answer 200, 201, 202 or 204 without a pattern                                                                                                                                                                                                                                                                                                                                                                                                                     | Created something: 201. Started a job: 202. Nothing to say: 204. Else 200                                                                                                                        | None                         | With each module      |
| B9  | Two lists of people hidden from rankings: `/admin/v1/leaderboards/exclusions` (R10, a store) and `/admin/v1/leaderboard-exclusions` (R12, a person)                                                                                                                                                                                                                                                                                                                       | One list with a scope                                                                                                                                                                            | Admin                        | With R10 and R12      |
| B10 | Webhooks for couriers, WhatsApp, the identity vendor and the video service aren't in the contract                                                                                                                                                                                                                                                                                                                                                                         | Add them as backend only, once each provider is chosen                                                                                                                                           | None                         | With each provider    |
| B11 | No admin switch for maintenance or a forced update. Today it would need a direct change on the server                                                                                                                                                                                                                                                                                                                                                                     | Two endpoints and a card in the panel. This is a **new feature**                                                                                                                                 | Admin                        | Before beta           |
| B12 | Some names use other styles: `past_due` in `SubscriberSummary.byStatus` and action words in `AdminReport.can`                                                                                                                                                                                                                                                                                                                                                             | Leave: they are values used as names                                                                                                                                                             | None                         | Leave                 |
| B13 | Errors that the mock gives and the contract doesn't name: `STORE_REQUIRED`, `NOT_READY`, `UPLOAD_NOT_FINISHED`, `NO_RECIPIENTS`, `POST_REMOVED`, `CONTACTS_DELETED`, `IMPORT_STARTED`, `IMPORT_NOT_FINISHED`                                                                                                                                                                                                                                                              | Name each one, or answer an existing code                                                                                                                                                        | None                         | With each module      |
| B14 | All 471 "proposed" operations were taken as the starting contract on 2026-12-22 but still carry the mark                                                                                                                                                                                                                                                                                                                                                                  | Remove the mark when a module's real endpoints pass the contract tests                                                                                                                           | None                         | With each module      |

## 3. The same idea modelled twice

Nothing here is wrong on screen. The backend should have **one** table or service behind each group, whatever the shapes.

| Idea                      | Shapes today                                                                                                                         | Advice                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Orders                    | `Order` (with `physical`, `service`), `SellerOrder`, `SellerServiceOrder`, the admin views                                           | One `orders` table, one state machine per type. The shapes are views for different readers: keep       |
| Timelines                 | `TimelineEvent`, `ServiceTimelineEvent`, `ShipmentEvent`, `SubmissionEvent`, `AdminPayoutEvent`, `VerificationEvent`                 | One `order_events` table for orders. The others belong to other objects: keep                          |
| Money held                | `escrow_hold` (R9, chargebacks), `seller_pending` with no date (R5), `campaign_escrow` (R14), three copies of the state words        | One `holds` table and one release service. Whether R5 moves to escrow: `ledger-design.md`, question L2 |
| Rankings                  | Referral board, creators and products (R10), earners (R12), clippers (R14)                                                           | One job that writes snapshots, one opt-out rule. See B9                                                |
| Badges                    | `PublicBadge`, `StudentBadge`, `AffiliateBadge`, `LeaderboardBadge`                                                                  | One `badge_awards` table. Keep the shapes                                                              |
| Uploads                   | Store images, product files, evidence, identity documents, student ID, view screenshots, chat, service files                         | One upload service with a `purpose` that sets size, type, privacy and how long files are kept          |
| Reason-and-version bodies | `AdminReasonOnly`, `AdminReasonRequest`, `ImportVersionRequest`, `CampaignVersionRequest`, `DeclineRequest`, `ServiceDeclineRequest` | Merge names when touched; the content is the same                                                      |
| Notifications             | One catalogue, one inbox                                                                                                             | Already one                                                                                            |

## 4. Where the build differs from the spec

The later decision wins (approved with the Phase 0 plan).

| Spec PDF                                                  | Built                                                                                                 |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| "No buyer DMs"; Messages holds channels and notifications | Messages is one-to-one chat (owner's addition). Notifications sit behind the bell                     |
| Order-scoped chat for disputes (Part 9 #8)                | A dispute is a timeline with notes, not a chat                                                        |
| No content campaigns                                      | R14 campaigns (`docs/r14-spec.md`)                                                                    |
| Subscription states include `paused`                      | No pause. `lapsed` and `ended` stand for "expired"                                                    |
| Physical flow `fulfilments`, `shipping quotes` endpoints  | Cart, delivery quotes and one checkout per seller; an order's actions sit on the order                |
| `/admin/v1/grants` and the grant tables (R13)             | Not built, out of scope. Not in the contract                                                          |
| Services have their own order type and tracker            | They use `Order` with `type: service`, F8 for problems                                                |
| `ledger_entries`, no journal header                       | Entries belong to a posting (`ledger_transactions`), so "balanced" can be checked: `ledger-design.md` |
| R12's leaderboards cover every board                      | Split over R8, R10, R12 and R14; one Rankings page in the app                                         |

Six endpoints named in old decisions have since moved, and only the new ones exist: announcement dismissal and the seller
checklist are now `GET/PATCH /v1/me/onboarding`; `/v1/explainers/{key}` is `GET /v1/explainers`; hiding or keeping a tip
message is `/admin/v1/tip-messages/{id}/{action}`; acceptances are `/v1/legal/acceptances`; variants and stock sit under
`/v1/products/{id}` and `/v1/me/inventory`.

## 5. Carried over from the audit

| Audit point                                         | Now                                                                  |
| --------------------------------------------------- | -------------------------------------------------------------------- |
| Three shapes of `Error.details.fields`              | B6                                                                   |
| Referral endpoints answer with flags off            | B7                                                                   |
| No switch for maintenance or updates                | B11                                                                  |
| 470 operations still "proposed"                     | B14                                                                  |
| Nothing checked answers against the contract (C-03) | Done in the audit; requests are checked too since today              |
| Analytics event list for the backend (addition 6)   | Not approved yet. The 16 event types are `EventType` in the contract |

## 6. Every endpoint

"Repeat protection": **key** = `Idempotency-Key` header; **version** = `expectedVersion`; **message id** =
`clientMessageId`; empty = none, usually because a repeat does no harm. The rendered pages with shapes and examples:
`pnpm docs:api`.

| Domain                                          | Endpoints | In the spec | Proposed since |
| ----------------------------------------------- | --------- | ----------- | -------------- |
| Identity and account                            | 33        | 7           | 26             |
| Stores and public pages                         | 11        | 4           | 7              |
| Catalogue                                       | 14        | 6           | 8              |
| Content delivery                                | 7         | 3           | 4              |
| Checkout                                        | 23        | 5           | 18             |
| Earnings and payouts                            | 9         | 4           | 5              |
| Orders, refunds, disputes                       | 11        | 3           | 8              |
| Subscriptions, posts, broadcasts                | 38        | 0           | 38             |
| Services and escrow                             | 17        | 0           | 17             |
| Physical products and fulfilment                | 44        | 0           | 44             |
| Notifications                                   | 8         | 3           | 5              |
| Chat (owner’s addition, not in the spec)        | 17        | 0           | 17             |
| Search, feed and discovery                      | 12        | 4           | 8              |
| Analytics and events                            | 25        | 0           | 25             |
| Growth: referrals, levels, challenges, airdrops | 31        | 0           | 31             |
| Reviews and badges                              | 13        | 0           | 13             |
| Campus                                          | 12        | 0           | 12             |
| Imports                                         | 21        | 0           | 21             |
| Campaigns                                       | 38        | 0           | 38             |
| Admin                                           | 152       | 26          | 126            |

### Identity and account (33)

| Endpoint                                     | operationId                | Who                       | Repeat protection | From     |
| -------------------------------------------- | -------------------------- | ------------------------- | ----------------- | -------- |
| `POST /v1/auth/otp/request`                  | requestOtp                 | anyone                    |                   | spec     |
| `POST /v1/auth/otp/verify`                   | verifyOtp                  | anyone                    |                   | spec     |
| `POST /v1/auth/refresh`                      | refreshSession             | anyone                    |                   | spec     |
| `POST /v1/auth/logout`                       | logout                     | anyone                    |                   | spec     |
| `GET /v1/me`                                 | getMe                      | signed in                 |                   | spec     |
| `PATCH /v1/me`                               | updateMe                   | signed in                 |                   | spec     |
| `DELETE /v1/me`                              | deleteMe                   | signed in                 |                   | proposed |
| `POST /v1/me/seller`                         | becomeSeller               | signed in                 |                   | spec     |
| `POST /v1/me/email/verification`             | sendEmailVerification      | signed in                 |                   | proposed |
| `GET /v1/me/data-export`                     | getDataExport              | signed in                 |                   | proposed |
| `POST /v1/me/data-export`                    | requestDataExport          | signed in                 |                   | proposed |
| `GET /v1/legal/documents`                    | listLegalDocuments         | anyone, more if signed in |                   | proposed |
| `GET /v1/legal/documents/{id}`               | getLegalDocument           | anyone, more if signed in |                   | proposed |
| `GET /v1/legal/required`                     | getRequiredLegal           | signed in                 |                   | proposed |
| `GET /v1/legal/acceptances`                  | listMyLegalAcceptances     | signed in                 |                   | proposed |
| `POST /v1/legal/acceptances`                 | acceptLegalDocuments       | signed in                 |                   | proposed |
| `GET /v1/me/consents`                        | getConsents                | signed in                 |                   | proposed |
| `PATCH /v1/me/consents`                      | updateConsents             | signed in                 |                   | proposed |
| `GET /v1/me/onboarding`                      | getOnboarding              | signed in                 |                   | proposed |
| `PATCH /v1/me/onboarding`                    | updateOnboarding           | signed in                 |                   | proposed |
| `GET /v1/onboarding/product-ideas`           | listProductIdeas           | signed in                 |                   | proposed |
| `GET /v1/explainers`                         | getExplainers              | anyone                    |                   | proposed |
| `GET /v1/announcements`                      | listAnnouncements          | signed in                 |                   | proposed |
| `GET /v1/me/verification`                    | getVerification            | signed in                 |                   | proposed |
| `POST /v1/me/verification/tier1`             | startTier1Verification     | signed in                 |                   | proposed |
| `POST /v1/me/verification/documents/uploads` | requestVerificationUpload  | signed in                 |                   | proposed |
| `POST /v1/me/verification/documents`         | attachVerificationDocument | signed in                 |                   | proposed |
| `POST /v1/me/verification/tier2`             | submitTier2Verification    | signed in                 |                   | proposed |
| `GET /v1/me/deletion`                        | getDeletion                | signed in                 |                   | proposed |
| `POST /v1/me/deletion/cancel`                | cancelDeletion             | signed in                 |                   | proposed |
| `GET /v1/usernames/availability`             | checkUsername              | signed in                 |                   | proposed |
| `GET /v1/app-status`                         | getAppStatus               | anyone                    |                   | proposed |
| `GET /v1/flags`                              | getAppFlags                | anyone                    |                   | proposed |

### Stores and public pages (11)

| Endpoint                         | operationId               | Who                       | Repeat protection | From     |
| -------------------------------- | ------------------------- | ------------------------- | ----------------- | -------- |
| `POST /v1/stores`                | createStore               | signed in                 |                   | spec     |
| `PATCH /v1/stores`               | updateStore               | signed in                 |                   | spec     |
| `GET /v1/me/store`               | getMyStore                | signed in                 |                   | proposed |
| `POST /v1/me/store/uploads`      | requestStoreUpload        | signed in                 |                   | proposed |
| `GET /v1/slugs/availability`     | checkSlug                 | signed in                 |                   | proposed |
| `GET /v1/stores/{slug}`          | getStore                  | anyone, more if signed in |                   | spec     |
| `POST /v1/stores/{id}/follow`    | followStore               | signed in                 |                   | spec     |
| `DELETE /v1/stores/{id}/follow`  | unfollowStore             | signed in                 |                   | proposed |
| `GET /v1/users/{username}`       | getPublicProfile          | anyone, more if signed in |                   | proposed |
| `GET /v1/sitemap`                | listSitemap               | anyone                    |                   | proposed |
| `PATCH /v1/me/store/leaderboard` | updateLeaderboardSettings | signed in                 |                   | proposed |

### Catalogue (14)

| Endpoint                                             | operationId           | Who                       | Repeat protection | From     |
| ---------------------------------------------------- | --------------------- | ------------------------- | ----------------- | -------- |
| `GET /v1/products`                                   | listProducts          | anyone, more if signed in |                   | spec     |
| `POST /v1/products`                                  | createProduct         | signed in                 |                   | spec     |
| `GET /v1/products/{id}`                              | getOwnProduct         | signed in                 |                   | spec     |
| `PATCH /v1/products/{id}`                            | updateProduct         | signed in                 |                   | spec     |
| `POST /v1/products/{id}/uploads`                     | startProductUpload    | signed in                 |                   | spec     |
| `POST /v1/products/{id}/uploads/{uploadId}/complete` | completeProductUpload | signed in                 |                   | proposed |
| `DELETE /v1/products/{id}/uploads/{uploadId}`        | abortProductUpload    | signed in                 |                   | proposed |
| `POST /v1/products/{id}/publish`                     | publishProduct        | signed in                 |                   | spec     |
| `POST /v1/products/{id}/unpublish`                   | unpublishProduct      | signed in                 |                   | proposed |
| `POST /v1/products/{id}/republish`                   | republishProduct      | signed in                 |                   | proposed |
| `GET /v1/product-types`                              | listProductTypes      | anyone, more if signed in |                   | proposed |
| `GET /v1/tags`                                       | listTags              | anyone, more if signed in |                   | proposed |
| `GET /v1/fees/preview`                               | previewFee            | signed in                 |                   | proposed |
| `GET /v1/stores/{storeSlug}/products/{productSlug}`  | getPublicProduct      | anyone, more if signed in |                   | proposed |

### Content delivery (7)

| Endpoint                                                | operationId            | Who       | Repeat protection | From     |
| ------------------------------------------------------- | ---------------------- | --------- | ----------------- | -------- |
| `GET /v1/library`                                       | listLibrary            | signed in |                   | spec     |
| `GET /v1/library/{entitlementId}/access`                | getLibraryAccess       | signed in |                   | spec     |
| `POST /v1/library/{entitlementId}/progress`             | saveLibraryProgress    | signed in |                   | spec     |
| `POST /v1/library/{entitlementId}/downloads`            | requestLibraryDownload | signed in |                   | proposed |
| `GET /v1/library/{entitlementId}/devices`               | listLibraryDevices     | signed in |                   | proposed |
| `DELETE /v1/library/{entitlementId}/devices/{deviceId}` | removeLibraryDevice    | signed in |                   | proposed |
| `POST /v1/reports`                                      | createReport           | signed in |                   | proposed |

### Checkout (23)

| Endpoint                                          | operationId            | Who                       | Repeat protection | From     |
| ------------------------------------------------- | ---------------------- | ------------------------- | ----------------- | -------- |
| `POST /v1/orders`                                 | createOrder            | signed in                 | key               | spec     |
| `GET /v1/orders`                                  | listOrders             | signed in                 |                   | proposed |
| `GET /v1/orders/{id}`                             | getOrder               | signed in                 |                   | spec     |
| `POST /v1/orders/{id}/pay`                        | payOrder               | signed in                 | key               | spec     |
| `POST /v1/orders/{id}/receipt-email`              | resendReceiptEmail     | signed in                 |                   | proposed |
| `POST /v1/webhooks/flutterwave`                   | flutterwaveWebhook     | webhook                   |                   | spec     |
| `POST /v1/webhooks/paystack`                      | paystackWebhook        | webhook                   |                   | spec     |
| `GET /v1/stores/{slug}/tip-settings`              | getStoreTipSettings    | anyone, more if signed in |                   | proposed |
| `GET /v1/stores/{slug}/supporters`                | listTopSupporters      | anyone, more if signed in |                   | proposed |
| `GET /v1/me/tip-settings`                         | getMyTipSettings       | signed in                 |                   | proposed |
| `PATCH /v1/me/tip-settings`                       | updateMyTipSettings    | signed in                 |                   | proposed |
| `GET /v1/me/tips/{id}`                            | getReceivedTip         | signed in                 |                   | proposed |
| `GET /v1/products/{id}/bundles`                   | listBundlesWithProduct | anyone, more if signed in |                   | proposed |
| `GET /v1/stores/{slug}/bundles`                   | listStoreBundles       | anyone, more if signed in |                   | proposed |
| `GET /v1/stores/{storeSlug}/bundles/{bundleSlug}` | getPublicBundle        | anyone, more if signed in |                   | proposed |
| `GET /v1/bundles`                                 | listMyBundles          | signed in                 |                   | proposed |
| `POST /v1/bundles`                                | createBundle           | signed in                 |                   | proposed |
| `GET /v1/bundles/candidates`                      | listBundleCandidates   | signed in                 |                   | proposed |
| `GET /v1/bundles/{id}`                            | getOwnBundle           | signed in                 |                   | proposed |
| `PATCH /v1/bundles/{id}`                          | updateBundle           | signed in                 |                   | proposed |
| `DELETE /v1/bundles/{id}`                         | deleteBundle           | signed in                 |                   | proposed |
| `POST /v1/bundles/{id}/publish`                   | publishBundle          | signed in                 |                   | proposed |
| `POST /v1/bundles/{id}/unpublish`                 | unpublishBundle        | signed in                 |                   | proposed |

### Earnings and payouts (9)

| Endpoint                          | operationId              | Who       | Repeat protection | From     |
| --------------------------------- | ------------------------ | --------- | ----------------- | -------- |
| `GET /v1/earnings/summary`        | getEarningsSummary       | signed in |                   | spec     |
| `GET /v1/earnings/transactions`   | listEarningsTransactions | signed in |                   | spec     |
| `POST /v1/earnings/statements`    | createEarningsStatement  | signed in |                   | proposed |
| `GET /v1/banks`                   | listBanks                | signed in |                   | proposed |
| `POST /v1/payout-account/resolve` | resolvePayoutAccount     | signed in |                   | proposed |
| `GET /v1/payout-account`          | getPayoutAccount         | signed in |                   | proposed |
| `PUT /v1/payout-account`          | putPayoutAccount         | signed in | key               | spec     |
| `GET /v1/payouts`                 | listPayouts              | signed in |                   | spec     |
| `GET /v1/payouts/{id}`            | getPayout                | signed in |                   | proposed |

### Orders, refunds, disputes (11)

| Endpoint                                 | operationId           | Who       | Repeat protection | From     |
| ---------------------------------------- | --------------------- | --------- | ----------------- | -------- |
| `POST /v1/orders/{id}/refund-request`    | createRefundRequest   | signed in | key               | spec     |
| `GET /v1/orders/{id}/refund-eligibility` | getRefundEligibility  | signed in |                   | proposed |
| `GET /v1/disputes`                       | listDisputes          | signed in |                   | proposed |
| `GET /v1/disputes/{id}`                  | getDispute            | signed in |                   | proposed |
| `GET /v1/disputes/{id}/evidence`         | listDisputeEvidence   | signed in |                   | spec     |
| `POST /v1/disputes/{id}/evidence`        | addDisputeEvidence    | signed in | key               | spec     |
| `POST /v1/disputes/{id}/respond`         | respondToDispute      | signed in | key               | proposed |
| `POST /v1/disputes/{id}/notes`           | addDisputeNote        | signed in | key               | proposed |
| `POST /v1/disputes/{id}/escalate`        | escalateDispute       | signed in | key               | proposed |
| `POST /v1/disputes/{id}/cancel`          | cancelDispute         | signed in | key               | proposed |
| `POST /v1/evidence/uploads`              | requestEvidenceUpload | signed in |                   | proposed |

### Subscriptions, posts, broadcasts (38)

| Endpoint                                               | operationId              | Who       | Repeat protection | From     |
| ------------------------------------------------------ | ------------------------ | --------- | ----------------- | -------- |
| `GET /v1/stores/{slug}/tiers`                          | listStoreTiers           | anyone    |                   | proposed |
| `GET /v1/stores/{slug}/membership`                     | getStoreMembership       | signed in |                   | proposed |
| `GET /v1/me/store/tiers`                               | listMyTiers              | signed in |                   | proposed |
| `POST /v1/me/store/tiers`                              | createTier               | signed in |                   | proposed |
| `PUT /v1/me/store/tiers/order`                         | reorderTiers             | signed in |                   | proposed |
| `PATCH /v1/me/store/tiers/{id}`                        | updateTier               | signed in | version           | proposed |
| `POST /v1/me/store/tiers/{id}/archive`                 | archiveTier              | signed in | version           | proposed |
| `POST /v1/tiers/{id}/subscribe`                        | subscribeToTier          | signed in | key               | proposed |
| `GET /v1/me/subscriptions`                             | listMySubscriptions      | signed in |                   | proposed |
| `GET /v1/me/subscriptions/alerts`                      | listSubscriptionAlerts   | signed in |                   | proposed |
| `GET /v1/me/subscriptions/{id}`                        | getMySubscription        | signed in |                   | proposed |
| `POST /v1/me/subscriptions/{id}/cancel`                | cancelSubscription       | signed in | key               | proposed |
| `POST /v1/me/subscriptions/{id}/resume`                | resumeSubscription       | signed in | key               | proposed |
| `GET /v1/me/subscriptions/{id}/change-tier-preview`    | previewTierChange        | signed in |                   | proposed |
| `POST /v1/me/subscriptions/{id}/change-tier`           | changeSubscriptionTier   | signed in | key               | proposed |
| `POST /v1/me/subscriptions/{id}/pay`                   | paySubscription          | signed in | key               | proposed |
| `POST /v1/me/subscriptions/{id}/update-card`           | updateSubscriptionCard   | signed in | key               | proposed |
| `GET /v1/me/subscriptions/{id}/invoices`               | listSubscriptionInvoices | signed in |                   | proposed |
| `GET /v1/me/store/subscribers`                         | listMySubscribers        | signed in |                   | proposed |
| `GET /v1/me/store/subscribers/summary`                 | getSubscriberSummary     | signed in |                   | proposed |
| `PATCH /v1/me/store/membership-settings`               | updateMembershipSettings | signed in |                   | proposed |
| `GET /v1/me/store/posts`                               | listMyPosts              | signed in |                   | proposed |
| `POST /v1/me/store/posts`                              | createPost               | signed in | version           | proposed |
| `GET /v1/me/store/posts/{id}`                          | getMyPost                | signed in |                   | proposed |
| `PATCH /v1/me/store/posts/{id}`                        | updatePost               | signed in | version           | proposed |
| `DELETE /v1/me/store/posts/{id}`                       | deletePost               | signed in |                   | proposed |
| `POST /v1/me/store/posts/{id}/publish`                 | publishPost              | signed in |                   | proposed |
| `GET /v1/me/store/posts/{id}/preview`                  | previewPost              | signed in |                   | proposed |
| `POST /v1/me/store/posts/{id}/attachments`             | startPostAttachment      | signed in |                   | proposed |
| `GET /v1/stores/{slug}/posts`                          | listStorePosts           | signed in |                   | proposed |
| `GET /v1/posts/{id}`                                   | getPost                  | signed in |                   | proposed |
| `GET /v1/posts/{id}/attachments/{attachmentId}/access` | getPostAttachmentAccess  | signed in |                   | proposed |
| `GET /v1/me/store/broadcasts`                          | listMyBroadcasts         | signed in |                   | proposed |
| `POST /v1/me/store/broadcasts`                         | sendBroadcast            | signed in | key               | proposed |
| `GET /v1/me/store/broadcasts/audience`                 | previewBroadcastAudience | signed in |                   | proposed |
| `GET /v1/me/channels`                                  | listMyChannels           | signed in |                   | proposed |
| `GET /v1/channels/{slug}/messages`                     | listChannelMessages      | signed in |                   | proposed |
| `POST /v1/channels/{slug}/read`                        | markChannelRead          | signed in |                   | proposed |

### Services and escrow (17)

| Endpoint                                          | operationId               | Who                       | Repeat protection | From     |
| ------------------------------------------------- | ------------------------- | ------------------------- | ----------------- | -------- |
| `GET /v1/me/subscriptions/{id}/cycles`            | listRetainerCycles        | signed in                 |                   | proposed |
| `GET /v1/service-categories`                      | listServiceCategories     | anyone, more if signed in |                   | proposed |
| `POST /v1/checkout/service`                       | createServiceOrder        | signed in                 | key               | proposed |
| `GET /v1/orders/{id}/requirements`                | getServiceRequirements    | signed in                 |                   | proposed |
| `PUT /v1/orders/{id}/requirements`                | saveServiceRequirements   | signed in                 |                   | proposed |
| `POST /v1/orders/{id}/notes`                      | addServiceOrderNote       | signed in                 |                   | proposed |
| `POST /v1/orders/{id}/approve`                    | approveServiceOrder       | signed in                 | key               | proposed |
| `POST /v1/orders/{id}/revision`                   | requestServiceRevision    | signed in                 | key               | proposed |
| `POST /v1/orders/{id}/cancel-late`                | cancelLateServiceOrder    | signed in                 | key               | proposed |
| `GET /v1/orders/{id}/files/{fileId}/access`       | getServiceFileAccess      | signed in                 |                   | proposed |
| `POST /v1/service-files/uploads`                  | requestServiceFileUpload  | signed in                 |                   | proposed |
| `GET /v1/me/sales/services`                       | listServiceSales          | signed in                 |                   | proposed |
| `GET /v1/me/sales/services/{id}`                  | getServiceSale            | signed in                 |                   | proposed |
| `POST /v1/me/sales/services/{id}/deliver`         | deliverServiceOrder       | signed in                 | key               | proposed |
| `POST /v1/me/sales/services/{id}/notes`           | addServiceSaleNote        | signed in                 |                   | proposed |
| `POST /v1/me/sales/services/{id}/decline`         | declineServiceOrder       | signed in                 | key               | proposed |
| `POST /v1/me/sales/services/{id}/cancel-no-brief` | cancelServiceOrderNoBrief | signed in                 | key               | proposed |

### Physical products and fulfilment (44)

| Endpoint                                           | operationId               | Who                       | Repeat protection | From     |
| -------------------------------------------------- | ------------------------- | ------------------------- | ----------------- | -------- |
| `GET /v1/physical-categories`                      | listPhysicalCategories    | anyone, more if signed in |                   | proposed |
| `GET /v1/delivery-areas`                           | listDeliveryAreas         | anyone, more if signed in |                   | proposed |
| `POST /v1/products/{id}/suggestions`               | suggestFromPhoto          | signed in                 |                   | proposed |
| `PUT /v1/products/{id}/photos`                     | arrangeProductPhotos      | signed in                 |                   | proposed |
| `PUT /v1/products/{id}/variants`                   | setProductVariants        | signed in                 | version           | proposed |
| `GET /v1/me/inventory`                             | listInventory             | signed in                 |                   | proposed |
| `POST /v1/me/inventory/{id}/adjust`                | adjustStock               | signed in                 | key               | proposed |
| `GET /v1/me/inventory/{id}/movements`              | listStockMovements        | signed in                 |                   | proposed |
| `GET /v1/me/store/delivery-defaults`               | getDeliveryDefaults       | signed in                 |                   | proposed |
| `PUT /v1/me/store/delivery-defaults`               | setDeliveryDefaults       | signed in                 |                   | proposed |
| `POST /v1/products/{id}/restock-alerts`            | requestRestockAlert       | signed in                 |                   | proposed |
| `DELETE /v1/products/{id}/restock-alerts`          | cancelRestockAlert        | signed in                 |                   | proposed |
| `GET /v1/cart`                                     | getCart                   | signed in                 |                   | proposed |
| `DELETE /v1/cart`                                  | clearCart                 | signed in                 |                   | proposed |
| `POST /v1/cart/items`                              | addCartItem               | signed in                 |                   | proposed |
| `PATCH /v1/cart/items/{lineId}`                    | updateCartItem            | signed in                 |                   | proposed |
| `DELETE /v1/cart/items/{lineId}`                   | removeCartItem            | signed in                 |                   | proposed |
| `GET /v1/me/addresses`                             | listAddresses             | signed in                 |                   | proposed |
| `POST /v1/me/addresses`                            | createAddress             | signed in                 |                   | proposed |
| `PATCH /v1/me/addresses/{addressId}`               | updateAddress             | signed in                 |                   | proposed |
| `DELETE /v1/me/addresses/{addressId}`              | deleteAddress             | signed in                 |                   | proposed |
| `POST /v1/cart/delivery-quotes`                    | quoteDelivery             | signed in                 |                   | proposed |
| `POST /v1/checkout/physical`                       | createPhysicalOrder       | signed in                 | key               | proposed |
| `POST /v1/orders/{id}/confirm-received`            | confirmReceived           | signed in                 | key               | proposed |
| `GET /v1/orders/{id}/return`                       | getReturn                 | signed in                 |                   | proposed |
| `POST /v1/orders/{id}/return`                      | requestReturn             | signed in                 | key               | proposed |
| `POST /v1/orders/{id}/return/escalate`             | escalateReturn            | signed in                 | key               | proposed |
| `POST /v1/orders/{id}/problem`                     | reportPhysicalProblem     | signed in                 | key               | proposed |
| `GET /v1/me/sales/physical`                        | listPhysicalSales         | signed in                 |                   | proposed |
| `GET /v1/me/sales/physical/{id}`                   | getPhysicalSale           | signed in                 |                   | proposed |
| `POST /v1/me/sales/physical/{id}/accept`           | acceptPhysicalSale        | signed in                 | key               | proposed |
| `POST /v1/me/sales/physical/{id}/decline`          | declinePhysicalSale       | signed in                 | key               | proposed |
| `POST /v1/me/sales/physical/{id}/pack`             | packPhysicalSale          | signed in                 |                   | proposed |
| `POST /v1/me/sales/physical/{id}/courier-quotes`   | quoteCourierForSale       | signed in                 |                   | proposed |
| `POST /v1/me/sales/physical/{id}/dispatch`         | dispatchPhysicalSale      | signed in                 | key               | proposed |
| `POST /v1/me/sales/physical/{id}/tracking-updates` | addTrackingUpdate         | signed in                 |                   | proposed |
| `POST /v1/me/sales/physical/{id}/mark-delivered`   | markPhysicalSaleDelivered | signed in                 | key               | proposed |
| `POST /v1/me/sales/physical/{id}/confirm-pickup`   | confirmPickup             | signed in                 | key               | proposed |
| `POST /v1/me/sales/physical/{id}/return/{action}`  | actOnReturn               | signed in                 | key               | proposed |
| `GET /v1/me/order-updates`                         | getOrderUpdates           | signed in                 |                   | proposed |
| `PUT /v1/me/order-updates`                         | setOrderUpdates           | signed in                 |                   | proposed |
| `GET /v1/me/store/whatsapp`                        | getStoreWhatsapp          | signed in                 |                   | proposed |
| `PUT /v1/me/store/whatsapp`                        | startStoreWhatsapp        | signed in                 |                   | proposed |
| `POST /v1/me/store/whatsapp/verify`                | verifyStoreWhatsapp       | signed in                 |                   | proposed |

### Notifications (8)

| Endpoint                             | operationId                   | Who       | Repeat protection | From     |
| ------------------------------------ | ----------------------------- | --------- | ----------------- | -------- |
| `GET /v1/notifications`              | listNotifications             | signed in |                   | spec     |
| `GET /v1/notifications/unread-count` | getUnreadNotificationCount    | signed in |                   | proposed |
| `POST /v1/notifications/{id}/read`   | markNotificationRead          | signed in |                   | proposed |
| `POST /v1/notifications/read-all`    | markAllNotificationsRead      | signed in |                   | proposed |
| `POST /v1/devices`                   | registerDevice                | signed in |                   | spec     |
| `DELETE /v1/devices/{id}`            | removeDevice                  | signed in |                   | proposed |
| `GET /v1/notification-preferences`   | getNotificationPreferences    | signed in |                   | proposed |
| `PATCH /v1/notification-preferences` | updateNotificationPreferences | signed in |                   | spec     |

### Chat (owner’s addition, not in the spec) (17)

| Endpoint                               | operationId          | Who       | Repeat protection | From     |
| -------------------------------------- | -------------------- | --------- | ----------------- | -------- |
| `GET /v1/conversations`                | listConversations    | signed in |                   | proposed |
| `POST /v1/conversations`               | openConversation     | signed in |                   | proposed |
| `GET /v1/conversations/unread-count`   | getChatUnreadCount   | signed in |                   | proposed |
| `GET /v1/conversations/{id}`           | getConversation      | signed in |                   | proposed |
| `PATCH /v1/conversations/{id}`         | updateConversation   | signed in |                   | proposed |
| `POST /v1/conversations/{id}/accept`   | acceptConversation   | signed in |                   | proposed |
| `POST /v1/conversations/{id}/decline`  | declineConversation  | signed in |                   | proposed |
| `POST /v1/conversations/{id}/read`     | markConversationRead | signed in |                   | proposed |
| `GET /v1/conversations/{id}/messages`  | listMessages         | signed in |                   | proposed |
| `POST /v1/conversations/{id}/messages` | sendMessage          | signed in | message id        | proposed |
| `DELETE /v1/messages/{id}`             | unsendMessage        | signed in |                   | proposed |
| `POST /v1/chat/uploads`                | requestChatUpload    | signed in |                   | proposed |
| `GET /v1/chat/settings`                | getChatSettings      | signed in |                   | proposed |
| `PATCH /v1/chat/settings`              | updateChatSettings   | signed in |                   | proposed |
| `GET /v1/blocks`                       | listBlocks           | signed in |                   | proposed |
| `POST /v1/blocks`                      | blockUser            | signed in |                   | proposed |
| `DELETE /v1/blocks/{userId}`           | unblockUser          | signed in |                   | proposed |

### Search, feed and discovery (12)

| Endpoint                        | operationId                     | Who                       | Repeat protection | From     |
| ------------------------------- | ------------------------------- | ------------------------- | ----------------- | -------- |
| `GET /v1/discover/categories`   | listCategories                  | anyone, more if signed in |                   | spec     |
| `GET /v1/discover/home`         | getDiscoverHome                 | anyone, more if signed in |                   | spec     |
| `GET /v1/discover/trending`     | listTrending                    | anyone, more if signed in |                   | spec     |
| `GET /v1/search`                | search                          | anyone, more if signed in |                   | spec     |
| `GET /v1/search/suggestions`    | listSearchSuggestions           | anyone, more if signed in |                   | proposed |
| `GET /v1/feed`                  | getFeed                         | anyone, more if signed in |                   | proposed |
| `POST /v1/feed/feedback`        | sendFeedFeedback                | signed in                 |                   | proposed |
| `DELETE /v1/feed/feedback/{id}` | undoFeedFeedback                | signed in                 |                   | proposed |
| `GET /v1/leaderboards/creators` | listTopCreators                 | anyone, more if signed in |                   | proposed |
| `GET /v1/leaderboards/products` | listTrendingProductsLeaderboard | anyone, more if signed in |                   | proposed |
| `GET /v1/collections`           | listCollections                 | anyone, more if signed in |                   | proposed |
| `GET /v1/collections/{slug}`    | getCollection                   | anyone, more if signed in |                   | proposed |

### Analytics and events (25)

| Endpoint                                   | operationId             | Who                       | Repeat protection | From     |
| ------------------------------------------ | ----------------------- | ------------------------- | ----------------- | -------- |
| `POST /v1/events`                          | sendEvents              | anyone, more if signed in |                   | proposed |
| `GET /v1/analytics/metrics`                | listAnalyticsMetrics    | signed in                 |                   | proposed |
| `GET /v1/analytics/summary`                | getAnalyticsSummary     | signed in                 |                   | proposed |
| `GET /v1/analytics/timeseries`             | getAnalyticsTimeseries  | signed in                 |                   | proposed |
| `GET /v1/analytics/breakdown`              | getAnalyticsBreakdown   | signed in                 |                   | proposed |
| `GET /v1/analytics/products`               | listAnalyticsProducts   | signed in                 |                   | proposed |
| `GET /v1/analytics/products/{id}`          | getAnalyticsProduct     | signed in                 |                   | proposed |
| `GET /v1/analytics/customers`              | getAnalyticsCustomers   | signed in                 |                   | proposed |
| `GET /v1/analytics/funnel`                 | getAnalyticsFunnel      | signed in                 |                   | proposed |
| `GET /v1/analytics/sources`                | getAnalyticsSources     | signed in                 |                   | proposed |
| `GET /v1/analytics/heatmap`                | getAnalyticsHeatmap     | signed in                 |                   | proposed |
| `GET /v1/analytics/insights`               | listAnalyticsInsights   | signed in                 |                   | proposed |
| `POST /v1/analytics/insights/{id}/dismiss` | dismissAnalyticsInsight | signed in                 |                   | proposed |
| `GET /v1/analytics/dashboard`              | getAnalyticsDashboard   | signed in                 |                   | proposed |
| `PUT /v1/analytics/dashboard`              | saveAnalyticsDashboard  | signed in                 |                   | proposed |
| `POST /v1/analytics/exports`               | createAnalyticsExport   | signed in                 |                   | proposed |
| `GET /v1/analytics/restock`                | getAnalyticsRestock     | signed in                 |                   | proposed |
| `GET /v1/analytics/areas`                  | getAnalyticsAreas       | signed in                 |                   | proposed |
| `GET /v1/analytics/delivery`               | getAnalyticsDelivery    | signed in                 |                   | proposed |
| `GET /v1/tracking-links`                   | listTrackingLinks       | signed in                 |                   | proposed |
| `POST /v1/tracking-links`                  | createTrackingLink      | signed in                 |                   | proposed |
| `GET /v1/tracking-links/{id}`              | getTrackingLink         | signed in                 |                   | proposed |
| `POST /v1/tracking-links/{id}/archive`     | archiveTrackingLink     | signed in                 |                   | proposed |
| `POST /v1/links/clicks`                    | recordLinkClick         | anyone                    |                   | proposed |
| `GET /v1/analytics/reviews`                | getAnalyticsReviews     | signed in                 |                   | proposed |

### Growth: referrals, levels, challenges, airdrops (31)

| Endpoint                                     | operationId               | Who                       | Repeat protection | From     |
| -------------------------------------------- | ------------------------- | ------------------------- | ----------------- | -------- |
| `GET /v1/referrals/me`                       | getMyReferrals            | signed in                 |                   | proposed |
| `PUT /v1/referrals/me/code`                  | setReferralCode           | signed in                 |                   | proposed |
| `GET /v1/referrals/codes/{code}`             | lookupReferralCode        | anyone                    |                   | proposed |
| `POST /v1/referrals/attach`                  | attachReferral            | signed in                 |                   | proposed |
| `GET /v1/referrals/referred`                 | listReferredPeople        | signed in                 |                   | proposed |
| `GET /v1/referrals/referred/{id}`            | getReferredPerson         | signed in                 |                   | proposed |
| `GET /v1/referrals/earnings`                 | listReferralEarnings      | signed in                 |                   | proposed |
| `PATCH /v1/referrals/settings`               | updateReferralSettings    | signed in                 |                   | proposed |
| `GET /v1/referrals/leaderboard`              | getReferralLeaderboard    | signed in                 |                   | proposed |
| `GET /v1/ambassador/me`                      | getAmbassador             | signed in                 |                   | proposed |
| `GET /v1/ambassador/signups`                 | listAmbassadorSignups     | signed in                 |                   | proposed |
| `GET /v1/ambassador/periods`                 | listAmbassadorPeriods     | signed in                 |                   | proposed |
| `GET /v1/ambassador/periods/{id}`            | getAmbassadorPeriod       | signed in                 |                   | proposed |
| `POST /v1/ambassador/periods/{id}/statement` | createAmbassadorStatement | signed in                 |                   | proposed |
| `GET /v1/me/earner`                          | getMyEarner               | signed in                 |                   | proposed |
| `GET /v1/me/earner/history`                  | listMyLevelEvents         | signed in                 |                   | proposed |
| `POST /v1/me/earner/level-ups/{id}/seen`     | markLevelUpSeen           | signed in                 |                   | proposed |
| `GET /v1/me/earner/card`                     | getMyEarnerCard           | signed in                 |                   | proposed |
| `GET /v1/leaderboards`                       | getLeaderboardHub         | anyone, more if signed in |                   | proposed |
| `GET /v1/leaderboards/earners`               | listEarnerLeaderboard     | anyone, more if signed in |                   | proposed |
| `GET /v1/me/leaderboard-privacy`             | getLeaderboardPrivacy     | signed in                 |                   | proposed |
| `PUT /v1/me/leaderboard-privacy`             | updateLeaderboardPrivacy  | signed in                 |                   | proposed |
| `GET /v1/challenges`                         | listChallenges            | signed in                 |                   | proposed |
| `GET /v1/challenges/{id}`                    | getChallenge              | signed in                 |                   | proposed |
| `POST /v1/challenges/{id}/join`              | joinChallenge             | signed in                 |                   | proposed |
| `GET /v1/challenges/{id}/results`            | listChallengeResults      | signed in                 |                   | proposed |
| `GET /v1/me/rewards`                         | listMyRewards             | signed in                 |                   | proposed |
| `GET /v1/me/rewards/{id}`                    | getMyReward               | signed in                 |                   | proposed |
| `POST /v1/me/rewards/{id}/claim`             | claimReward               | signed in                 | key               | proposed |
| `GET /v1/me/airdrops`                        | listMyAirdrops            | signed in                 |                   | proposed |
| `POST /v1/me/airdrops/{id}/seen`             | markAirdropSeen           | signed in                 |                   | proposed |

### Reviews and badges (13)

| Endpoint                                 | operationId          | Who       | Repeat protection | From     |
| ---------------------------------------- | -------------------- | --------- | ----------------- | -------- |
| `GET /v1/orders/{id}/review-eligibility` | getReviewEligibility | signed in |                   | proposed |
| `POST /v1/reviews`                       | createReview         | signed in |                   | proposed |
| `PATCH /v1/reviews/{id}`                 | updateReview         | signed in |                   | proposed |
| `DELETE /v1/reviews/{id}`                | deleteReview         | signed in |                   | proposed |
| `GET /v1/me/reviews`                     | listMyReviews        | signed in |                   | proposed |
| `GET /v1/products/{id}/reviews`          | listProductReviews   | signed in |                   | proposed |
| `GET /v1/stores/{slug}/reviews`          | listStoreReviews     | signed in |                   | proposed |
| `PUT /v1/reviews/{id}/reply`             | replyToReview        | signed in |                   | proposed |
| `POST /v1/reviews/{id}/reports`          | reportReview         | signed in |                   | proposed |
| `GET /v1/seller/reviews`                 | listSellerReviews    | signed in |                   | proposed |
| `GET /v1/seller/reviews/{id}`            | getSellerReview      | signed in |                   | proposed |
| `GET /v1/stores/{slug}/badges`           | getStoreBadges       | signed in |                   | proposed |
| `GET /v1/me/badges`                      | getMyBadges          | signed in |                   | proposed |

### Campus (12)

| Endpoint                                                | operationId                   | Who                       | Repeat protection | From     |
| ------------------------------------------------------- | ----------------------------- | ------------------------- | ----------------- | -------- |
| `GET /v1/campuses`                                      | listCampuses                  | anyone, more if signed in |                   | proposed |
| `GET /v1/campuses/{campusId}`                           | getCampus                     | anyone, more if signed in |                   | proposed |
| `GET /v1/campuses/{campusId}/pickup-points`             | listPickupPoints              | anyone, more if signed in |                   | proposed |
| `POST /v1/campuses/{campusId}/pickup-point-suggestions` | suggestPickupPoint            | signed in                 |                   | proposed |
| `GET /v1/me/campus`                                     | getMyCampus                   | signed in                 |                   | proposed |
| `PUT /v1/me/campus`                                     | setMyCampus                   | signed in                 |                   | proposed |
| `GET /v1/me/student-verification`                       | getStudentVerification        | signed in                 |                   | proposed |
| `POST /v1/me/student-verification/email`                | startStudentEmailVerification | signed in                 |                   | proposed |
| `POST /v1/me/student-verification/email/verify`         | verifyStudentEmail            | signed in                 |                   | proposed |
| `POST /v1/me/student-verification/uploads`              | startStudentIdUpload          | signed in                 |                   | proposed |
| `POST /v1/me/student-verification/id`                   | submitStudentId               | signed in                 |                   | proposed |
| `GET /v1/student-marketplace`                           | getStudentMarketplace         | anyone, more if signed in |                   | proposed |

### Imports (21)

| Endpoint                            | operationId              | Who       | Repeat protection | From     |
| ----------------------------------- | ------------------------ | --------- | ----------------- | -------- |
| `GET /v1/imports/sources`           | listImportSources        | signed in |                   | proposed |
| `GET /v1/imports/templates/{kind}`  | getImportTemplate        | signed in |                   | proposed |
| `GET /v1/imports/consent-text`      | getImportConsentText     | signed in |                   | proposed |
| `POST /v1/imports/consents`         | recordImportConsent      | signed in |                   | proposed |
| `POST /v1/imports/uploads`          | requestImportUpload      | signed in |                   | proposed |
| `GET /v1/imports`                   | listImports              | signed in |                   | proposed |
| `POST /v1/imports`                  | startImport              | signed in | key               | proposed |
| `GET /v1/imports/{id}`              | getImport                | signed in |                   | proposed |
| `GET /v1/imports/{id}/preview`      | getImportPreview         | signed in |                   | proposed |
| `PUT /v1/imports/{id}/mapping`      | saveImportMapping        | signed in | version           | proposed |
| `POST /v1/imports/{id}/confirm`     | confirmImport            | signed in | key               | proposed |
| `POST /v1/imports/{id}/cancel`      | cancelImport             | signed in |                   | proposed |
| `GET /v1/imports/{id}/rows`         | listImportRows           | signed in |                   | proposed |
| `POST /v1/imports/{id}/report-link` | createImportReportLink   | signed in |                   | proposed |
| `GET /v1/imports/{id}/todo`         | getImportTodo            | signed in |                   | proposed |
| `POST /v1/imports/{id}/drafts/bulk` | bulkUpdateImportDrafts   | signed in |                   | proposed |
| `POST /v1/imports/{id}/publish`     | publishImportDrafts      | signed in | key               | proposed |
| `GET /v1/imports/{id}/invite`       | getImportInvite          | signed in |                   | proposed |
| `POST /v1/imports/{id}/invite`      | sendImportInvite         | signed in | key               | proposed |
| `DELETE /v1/imports/{id}/contacts`  | deleteImportContacts     | signed in |                   | proposed |
| `POST /v1/unsubscribe/{token}`      | unsubscribeImportInvites | anyone    |                   | proposed |

### Campaigns (38)

| Endpoint                                                         | operationId             | Who                       | Repeat protection | From     |
| ---------------------------------------------------------------- | ----------------------- | ------------------------- | ----------------- | -------- |
| `GET /v1/campaigns/options`                                      | getCampaignOptions      | anyone, more if signed in |                   | proposed |
| `GET /v1/campaigns`                                              | listCampaigns           | anyone, more if signed in |                   | proposed |
| `GET /v1/campaigns/{id}`                                         | getCampaign             | anyone, more if signed in |                   | proposed |
| `POST /v1/campaigns/{id}/join`                                   | joinCampaign            | signed in                 |                   | proposed |
| `GET /v1/campaigns/{id}/assets`                                  | listCampaignAssets      | signed in                 |                   | proposed |
| `POST /v1/campaigns/{id}/submissions`                            | submitCampaignPost      | signed in                 | key               | proposed |
| `GET /v1/me/submissions`                                         | listMySubmissions       | signed in                 |                   | proposed |
| `GET /v1/me/submissions/{id}`                                    | getMySubmission         | signed in                 |                   | proposed |
| `POST /v1/me/submissions/{id}/withdraw`                          | withdrawSubmission      | signed in                 |                   | proposed |
| `GET /v1/me/social-accounts`                                     | listSocialAccounts      | signed in                 |                   | proposed |
| `POST /v1/me/social-accounts`                                    | addSocialAccount        | signed in                 |                   | proposed |
| `DELETE /v1/me/social-accounts/{id}`                             | removeSocialAccount     | signed in                 |                   | proposed |
| `POST /v1/me/social-accounts/{id}/check`                         | checkSocialAccount      | signed in                 |                   | proposed |
| `POST /v1/me/social-accounts/{id}/code`                          | renewSocialAccountCode  | signed in                 |                   | proposed |
| `GET /v1/me/campaigns`                                           | listMyCampaigns         | signed in                 |                   | proposed |
| `POST /v1/me/campaigns`                                          | createCampaign          | signed in                 |                   | proposed |
| `POST /v1/me/campaigns/estimate`                                 | estimateCampaign        | signed in                 |                   | proposed |
| `GET /v1/me/campaigns/{id}`                                      | getMyCampaign           | signed in                 |                   | proposed |
| `PATCH /v1/me/campaigns/{id}`                                    | updateCampaign          | signed in                 | version           | proposed |
| `DELETE /v1/me/campaigns/{id}`                                   | deleteCampaign          | signed in                 |                   | proposed |
| `POST /v1/me/campaigns/{id}/assets`                              | addCampaignAsset        | signed in                 |                   | proposed |
| `DELETE /v1/me/campaigns/{id}/assets/{assetId}`                  | removeCampaignAsset     | signed in                 |                   | proposed |
| `POST /v1/me/campaigns/{id}/submit`                              | submitCampaign          | signed in                 | version           | proposed |
| `POST /v1/me/campaigns/{id}/fund`                                | fundCampaign            | signed in                 | key               | proposed |
| `POST /v1/me/campaigns/{id}/end`                                 | endCampaign             | signed in                 | version           | proposed |
| `GET /v1/me/campaigns/{id}/statement`                            | getCampaignStatement    | signed in                 |                   | proposed |
| `POST /v1/me/submissions/{id}/insights`                          | addSubmissionInsights   | signed in                 |                   | proposed |
| `POST /v1/me/submissions/{id}/dispute`                           | disputeSubmission       | signed in                 | key               | proposed |
| `GET /v1/me/brand`                                               | getBrand                | signed in                 |                   | proposed |
| `PUT /v1/me/brand`                                               | applyBrand              | signed in                 |                   | proposed |
| `GET /v1/leaderboards/clippers`                                  | listTopClippers         | signed in                 |                   | proposed |
| `PUT /v1/leaderboards/clippers/me`                               | setClipperPrivacy       | signed in                 |                   | proposed |
| `POST /v1/me/campaigns/{id}/pause`                               | pauseCampaign           | signed in                 | version           | proposed |
| `POST /v1/me/campaigns/{id}/resume`                              | resumeCampaign          | signed in                 | version           | proposed |
| `GET /v1/me/campaigns/{id}/submissions`                          | listCampaignSubmissions | signed in                 |                   | proposed |
| `POST /v1/me/campaigns/{id}/submissions/{submissionId}/approve`  | approveSubmission       | signed in                 | version           | proposed |
| `POST /v1/me/campaigns/{id}/submissions/{submissionId}/reject`   | rejectSubmission        | signed in                 | version           | proposed |
| `POST /v1/me/campaigns/{id}/submissions/{submissionId}/escalate` | escalateSubmission      | signed in                 | version           | proposed |

### Admin (152)

| Endpoint                                                               | operationId                    | Who    | Repeat protection | From     |
| ---------------------------------------------------------------------- | ------------------------------ | ------ | ----------------- | -------- |
| `POST /admin/v1/auth/sign-in`                                          | adminSignIn                    | anyone |                   | proposed |
| `POST /admin/v1/auth/two-step`                                         | adminTwoStep                   | anyone |                   | proposed |
| `POST /admin/v1/auth/sign-out`                                         | adminSignOut                   | admin  |                   | proposed |
| `GET /admin/v1/me`                                                     | getAdminMe                     | admin  |                   | proposed |
| `GET /admin/v1/search`                                                 | adminSearch                    | admin  |                   | proposed |
| `GET /admin/v1/users`                                                  | adminListUsers                 | admin  |                   | spec     |
| `GET /admin/v1/users/{id}`                                             | adminGetUser                   | admin  |                   | spec     |
| `POST /admin/v1/users/{id}/restrict`                                   | adminRestrictUser              | admin  | version           | spec     |
| `POST /admin/v1/users/{id}/suspend`                                    | adminSuspendUser               | admin  | version           | spec     |
| `POST /admin/v1/users/{id}/reinstate`                                  | adminReinstateUser             | admin  | version           | spec     |
| `POST /admin/v1/users/{id}/reveal`                                     | adminRevealUserField           | admin  |                   | proposed |
| `GET /admin/v1/flags`                                                  | adminListFlags                 | admin  |                   | spec     |
| `PATCH /admin/v1/flags/{key}`                                          | adminUpdateFlag                | admin  | version           | spec     |
| `GET /admin/v1/kill-switches`                                          | adminListKillSwitches          | admin  |                   | spec     |
| `PUT /admin/v1/kill-switches/{key}`                                    | adminSetKillSwitch             | admin  | version           | spec     |
| `GET /admin/v1/audit-log`                                              | adminListAuditLog              | admin  |                   | proposed |
| `POST /admin/v1/exports`                                               | adminCreateExport              | admin  |                   | proposed |
| `GET /admin/v1/moderation`                                             | adminListModeration            | admin  |                   | spec     |
| `GET /admin/v1/moderation/{id}`                                        | adminGetModerationItem         | admin  |                   | spec     |
| `POST /admin/v1/moderation/{id}/approve`                               | adminApproveListing            | admin  | version           | spec     |
| `POST /admin/v1/moderation/{id}/reject`                                | adminRejectListing             | admin  | version           | spec     |
| `GET /admin/v1/reports`                                                | adminListReports               | admin  |                   | proposed |
| `GET /admin/v1/reports/{id}`                                           | adminGetReport                 | admin  |                   | proposed |
| `POST /admin/v1/reports/{id}/resolve`                                  | adminResolveReport             | admin  | version           | proposed |
| `GET /admin/v1/lists/prohibited-categories`                            | adminListProhibitedCategories  | admin  |                   | proposed |
| `POST /admin/v1/lists/prohibited-categories`                           | adminAddProhibitedCategory     | admin  |                   | proposed |
| `PATCH /admin/v1/lists/prohibited-categories/{id}`                     | adminUpdateProhibitedCategory  | admin  | version           | proposed |
| `GET /admin/v1/lists/keywords`                                         | adminListKeywords              | admin  |                   | proposed |
| `POST /admin/v1/lists/keywords`                                        | adminAddKeyword                | admin  |                   | proposed |
| `PATCH /admin/v1/lists/keywords/{id}`                                  | adminUpdateKeyword             | admin  | version           | proposed |
| `GET /admin/v1/lists/reserved-names`                                   | adminListReservedNames         | admin  |                   | proposed |
| `POST /admin/v1/lists/reserved-names`                                  | adminAddReservedName           | admin  |                   | proposed |
| `DELETE /admin/v1/lists/reserved-names/{name}`                         | adminRemoveReservedName        | admin  |                   | proposed |
| `GET /admin/v1/name-claims`                                            | adminListNameClaims            | admin  |                   | proposed |
| `POST /admin/v1/name-claims`                                           | adminFileNameClaim             | admin  |                   | proposed |
| `POST /admin/v1/name-claims/{id}/decide`                               | adminDecideNameClaim           | admin  | version           | proposed |
| `GET /admin/v1/disputes`                                               | adminListDisputes              | admin  |                   | spec     |
| `GET /admin/v1/disputes/{id}`                                          | adminGetDispute                | admin  |                   | spec     |
| `POST /admin/v1/disputes/{id}/notes`                                   | adminAddDisputeNote            | admin  |                   | spec     |
| `GET /admin/v1/kyc`                                                    | adminListKyc                   | admin  |                   | proposed |
| `GET /admin/v1/kyc/{id}`                                               | adminGetKyc                    | admin  |                   | proposed |
| `POST /admin/v1/kyc/{id}/approve`                                      | adminApproveKyc                | admin  | version           | proposed |
| `POST /admin/v1/kyc/{id}/reject`                                       | adminRejectKyc                 | admin  | version           | proposed |
| `POST /admin/v1/kyc/{id}/documents/{documentId}/url`                   | adminKycDocumentUrl            | admin  |                   | proposed |
| `POST /admin/v1/kyc/{id}/reveal`                                       | adminKycReveal                 | admin  |                   | proposed |
| `POST /admin/v1/disputes/{id}/decide`                                  | adminDecideDispute             | admin  | version           | spec     |
| `GET /admin/v1/referral-reviews`                                       | adminListReferralReviews       | admin  |                   | proposed |
| `GET /admin/v1/referral-reviews/{id}`                                  | adminGetReferralReview         | admin  |                   | proposed |
| `POST /admin/v1/referral-reviews/{id}/decision`                        | adminDecideReferralReview      | admin  | key               | proposed |
| `GET /admin/v1/ambassadors`                                            | adminListAmbassadors           | admin  |                   | proposed |
| `PUT /admin/v1/users/{id}/ambassador`                                  | adminSetAmbassador             | admin  | version           | proposed |
| `DELETE /admin/v1/users/{id}/ambassador`                               | adminRemoveAmbassador          | admin  | version           | proposed |
| `GET /admin/v1/ambassador-months/{month}`                              | adminGetAmbassadorMonth        | admin  |                   | proposed |
| `POST /admin/v1/ambassador-months/{month}/approvals`                   | adminApproveAmbassadorMonth    | admin  | version           | proposed |
| `GET /admin/v1/ambassador-campuses`                                    | adminListAmbassadorCampuses    | admin  |                   | proposed |
| `GET /admin/v1/payouts`                                                | adminListPayouts               | admin  |                   | spec     |
| `GET /admin/v1/payouts/{id}`                                           | adminGetPayout                 | admin  |                   | spec     |
| `POST /admin/v1/payouts/{id}/{action}`                                 | adminPayoutAction              | admin  | version           | spec     |
| `GET /admin/v1/ledger/accounts`                                        | adminLedgerAccounts            | admin  |                   | spec     |
| `GET /admin/v1/ledger/entries`                                         | adminLedgerEntries             | admin  |                   | spec     |
| `GET /admin/v1/ledger/entries/{id}`                                    | adminLedgerEntry               | admin  |                   | spec     |
| `GET /admin/v1/adjustments`                                            | adminListAdjustments           | admin  |                   | proposed |
| `POST /admin/v1/adjustments`                                           | adminProposeAdjustment         | admin  | key in body       | proposed |
| `GET /admin/v1/adjustments/{id}`                                       | adminGetAdjustment             | admin  |                   | proposed |
| `POST /admin/v1/adjustments/{id}/{decision}`                           | adminDecideAdjustment          | admin  | version           | proposed |
| `GET /admin/v1/featured`                                               | adminListFeatured              | admin  |                   | spec     |
| `POST /admin/v1/featured`                                              | adminCreateFeatured            | admin  |                   | spec     |
| `DELETE /admin/v1/featured/{id}`                                       | adminRemoveFeatured            | admin  | version           | spec     |
| `GET /admin/v1/metrics`                                                | adminMetrics                   | admin  |                   | proposed |
| `GET /admin/v1/admin-users`                                            | adminListAdminUsers            | admin  |                   | proposed |
| `POST /admin/v1/admin-users`                                           | adminCreateAdminUser           | admin  |                   | proposed |
| `POST /admin/v1/admin-users/{id}/role`                                 | adminChangeAdminRole           | admin  | version           | proposed |
| `POST /admin/v1/admin-users/{id}/{action}`                             | adminAdminUserAction           | admin  | version           | proposed |
| `GET /admin/v1/tip-messages`                                           | adminListTipMessages           | admin  |                   | proposed |
| `POST /admin/v1/tip-messages/{id}/{action}`                            | adminDecideTipMessage          | admin  | version           | proposed |
| `GET /admin/v1/imports`                                                | adminListImports               | admin  |                   | proposed |
| `GET /admin/v1/imports/{id}`                                           | adminGetImport                 | admin  |                   | proposed |
| `POST /admin/v1/imports/{id}/cancel`                                   | adminCancelImport              | admin  | version           | proposed |
| `GET /admin/v1/users/{id}/memberships`                                 | adminGetUserMemberships        | admin  |                   | proposed |
| `GET /admin/v1/subscriptions/{id}`                                     | adminGetSubscription           | admin  |                   | proposed |
| `POST /admin/v1/subscriptions/{id}/cancel`                             | adminCancelSubscription        | admin  | key               | proposed |
| `GET /admin/v1/products/{id}/inventory`                                | adminGetProductInventory       | admin  |                   | proposed |
| `GET /admin/v1/physical-orders`                                        | adminListPhysicalOrders        | admin  |                   | proposed |
| `GET /admin/v1/physical-orders/{id}`                                   | adminGetPhysicalOrder          | admin  |                   | proposed |
| `POST /admin/v1/physical-orders/{id}/{action}`                         | adminActOnPhysicalOrder        | admin  | version           | proposed |
| `GET /admin/v1/service-orders`                                         | adminListServiceOrders         | admin  |                   | proposed |
| `GET /admin/v1/service-orders/{id}`                                    | adminGetServiceOrder           | admin  |                   | proposed |
| `POST /admin/v1/service-orders/{id}/{action}`                          | adminActOnServiceOrder         | admin  | version           | proposed |
| `POST /admin/v1/service-orders/{id}/files/{fileId}/access`             | adminOpenServiceFile           | admin  |                   | proposed |
| `GET /admin/v1/couriers`                                               | adminCourierStatus             | admin  |                   | proposed |
| `GET /admin/v1/whatsapp-messages`                                      | adminWhatsappLog               | admin  |                   | proposed |
| `GET /admin/v1/student-verifications`                                  | adminListStudentVerifications  | admin  |                   | proposed |
| `GET /admin/v1/student-verifications/{id}`                             | adminGetStudentVerification    | admin  |                   | proposed |
| `POST /admin/v1/student-verifications/{id}/documents/{documentId}/url` | adminStudentDocumentLink       | admin  |                   | proposed |
| `POST /admin/v1/student-verifications/{id}/approve`                    | adminApproveStudent            | admin  | version           | proposed |
| `POST /admin/v1/student-verifications/{id}/reject`                     | adminRejectStudent             | admin  | version           | proposed |
| `GET /admin/v1/collections`                                            | adminListCollections           | admin  |                   | proposed |
| `POST /admin/v1/collections`                                           | adminCreateCollection          | admin  |                   | proposed |
| `GET /admin/v1/collections/{id}`                                       | adminGetCollection             | admin  |                   | proposed |
| `PATCH /admin/v1/collections/{id}`                                     | adminUpdateCollection          | admin  | version           | proposed |
| `POST /admin/v1/collections/{id}/{action}`                             | adminPublishCollection         | admin  | version           | proposed |
| `GET /admin/v1/feed/weights`                                           | adminGetFeedWeights            | admin  |                   | proposed |
| `PUT /admin/v1/feed/weights`                                           | adminUpdateFeedWeights         | admin  | version           | proposed |
| `GET /admin/v1/feed/preview`                                           | adminPreviewFeed               | admin  |                   | proposed |
| `GET /admin/v1/leaderboards/exclusions`                                | adminListDiscoveryExclusions   | admin  |                   | proposed |
| `POST /admin/v1/leaderboards/exclusions`                               | adminCreateDiscoveryExclusion  | admin  |                   | proposed |
| `DELETE /admin/v1/leaderboards/exclusions/{id}`                        | adminRemoveDiscoveryExclusion  | admin  | version           | proposed |
| `GET /admin/v1/campuses`                                               | adminListCampuses              | admin  |                   | proposed |
| `POST /admin/v1/campuses`                                              | adminCreateCampus              | admin  |                   | proposed |
| `GET /admin/v1/campuses/{id}`                                          | adminGetCampus                 | admin  |                   | proposed |
| `PATCH /admin/v1/campuses/{id}`                                        | adminUpdateCampus              | admin  | version           | proposed |
| `GET /admin/v1/reviews`                                                | adminListReviews               | admin  |                   | proposed |
| `POST /admin/v1/reviews/{id}/{action}`                                 | adminActOnReview               | admin  | version           | proposed |
| `GET /admin/v1/review-alerts`                                          | adminListReviewAlerts          | admin  |                   | proposed |
| `POST /admin/v1/review-alerts/{id}/{action}`                           | adminActOnReviewAlert          | admin  | version           | proposed |
| `GET /admin/v1/badges`                                                 | adminListBadgeCandidates       | admin  |                   | proposed |
| `POST /admin/v1/badges/{id}/{action}`                                  | adminDecideBadge               | admin  | version           | proposed |
| `POST /admin/v1/badges/run`                                            | adminRunBadgeJob               | admin  | version           | proposed |
| `GET /admin/v1/badge-criteria`                                         | adminGetBadgeCriteria          | admin  |                   | proposed |
| `PUT /admin/v1/badge-criteria`                                         | adminUpdateBadgeCriteria       | admin  | version           | proposed |
| `GET /admin/v1/earners`                                                | adminListEarners               | admin  |                   | proposed |
| `GET /admin/v1/earners/{id}`                                           | adminGetEarner                 | admin  |                   | proposed |
| `POST /admin/v1/earners/{id}/fraud-reset`                              | adminFraudResetEarner          | admin  | version           | proposed |
| `GET /admin/v1/challenges`                                             | adminListChallenges            | admin  |                   | proposed |
| `POST /admin/v1/challenges`                                            | adminCreateChallenge           | admin  | version           | proposed |
| `GET /admin/v1/challenges/{id}`                                        | adminGetChallenge              | admin  |                   | proposed |
| `PATCH /admin/v1/challenges/{id}`                                      | adminUpdateChallenge           | admin  | version           | proposed |
| `POST /admin/v1/challenges/{id}/{action}`                              | adminActOnChallenge            | admin  | version           | proposed |
| `GET /admin/v1/reward-claims`                                          | adminListRewardClaims          | admin  |                   | proposed |
| `POST /admin/v1/reward-claims/{id}/{action}`                           | adminActOnRewardClaim          | admin  | version           | proposed |
| `GET /admin/v1/reward-stock`                                           | adminGetRewardStock            | admin  |                   | proposed |
| `PUT /admin/v1/reward-stock`                                           | adminUpdateRewardStock         | admin  | version           | proposed |
| `GET /admin/v1/campaigns`                                              | adminListCampaigns             | admin  |                   | proposed |
| `POST /admin/v1/campaigns`                                             | adminProposeCampaign           | admin  | key in body       | proposed |
| `GET /admin/v1/campaigns/{id}`                                         | adminGetCampaign               | admin  |                   | proposed |
| `POST /admin/v1/campaigns/{id}/{action}`                               | adminActOnCampaign             | admin  | version           | proposed |
| `GET /admin/v1/campaign-accounts`                                      | adminListSocialAccounts        | admin  |                   | proposed |
| `POST /admin/v1/campaign-accounts/{id}/{decision}`                     | adminDecideSocialAccount       | admin  | version           | proposed |
| `GET /admin/v1/campaign-posts`                                         | adminListCampaignPosts         | admin  |                   | proposed |
| `GET /admin/v1/campaign-posts/{id}`                                    | adminGetCampaignPost           | admin  |                   | proposed |
| `POST /admin/v1/campaign-posts/{id}/{action}`                          | adminActOnCampaignPost         | admin  | version           | proposed |
| `POST /admin/v1/campaign-people/{userId}/{action}`                     | adminBlockClipper              | admin  |                   | proposed |
| `PUT /admin/v1/campaign-limit`                                         | adminUpdateCampaignLimit       | admin  | version           | proposed |
| `GET /admin/v1/campaign-brands`                                        | adminListBrands                | admin  |                   | proposed |
| `POST /admin/v1/campaign-brands/{id}/{decision}`                       | adminDecideBrand               | admin  | version           | proposed |
| `GET /admin/v1/airdrops`                                               | adminListAirdrops              | admin  |                   | proposed |
| `POST /admin/v1/airdrops`                                              | adminProposeAirdrop            | admin  | key in body       | proposed |
| `GET /admin/v1/airdrops/{id}`                                          | adminGetAirdrop                | admin  |                   | proposed |
| `POST /admin/v1/airdrops/{id}/{decision}`                              | adminDecideAirdrop             | admin  | version           | proposed |
| `GET /admin/v1/leaderboard-exclusions`                                 | adminListLeaderboardExclusions | admin  |                   | proposed |
| `POST /admin/v1/leaderboard-exclusions`                                | adminExcludeFromLeaderboards   | admin  |                   | proposed |
| `POST /admin/v1/leaderboard-exclusions/{userId}/remove`                | adminIncludeInLeaderboards     | admin  | version           | proposed |
