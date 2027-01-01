# Decisions log

Newest first. Each entry: what was decided, why, and what would change it.

## 2027-01-01 — R15: events and tickets (new module, plan approved)

**R15 is not in the spec PDF** (it leaves event ticketing out; Part 9 #11 asked for a separate decision). The owner added it and
approved the plan. The module card is `docs/r15-spec.md`: state diagrams, the offline check-in design, rules E1–E22 (every number a
default, not final) and the lawyer's list. Built dark behind `events`, `eventEarlyPayouts` and `eventTransfers` (the brief's
`event_early_payouts` and `event_transfers`, written like every other flag here). All endpoints are **proposed** (tag `Events`).

- **Two parts.** A: creation to transfers. B: check-in, refunds, cancelling, postponing, payouts, web, admin. **Part A must not be
  switched on alone**: it takes ticket money but can't refund it or check anyone in.
- **The concert:** the spec wants ticketing by March 1. R15 is front end and mock only, so it can't sell real tickets by itself.
- **Nexa's fee is refunded when an event is cancelled** (E5), like every refund today.
- **The QR code doesn't refresh** (E12): buyers have poor network at venues too. A transferred ticket's screenshot is refused, and a
  copy of a good one works once.
- **Early payouts** are limited by a reserve of Nexa's own money, so a cancelled event can always refund everyone (E3).
- **Libraries approved:** `expo-camera`, `@noble/ed25519`, `expo-brightness`, `expo-keep-awake`. Encryption (`expo-crypto`) and sound
  (`expo-audio`) are already here; adding to a calendar needs no library.

**Part A as built (approved by the owner):**

- **Addresses:** `/v1/ticketing/…`, because `/v1/events` is already the behaviour events of F11. The organiser's side is `/v1/me/events`.
- **A place is held when the buyer continues** (15 minutes). Paid tickets are an order (type `ticket`); free ones are not. A failed
  payment gives the places back; "Pay again" takes them again only inside the same 15 minutes.
- **Ticket money waits in `event_proceeds`** ("Paid after the event"). It isn't in seller analytics, Earner levels or R8 pay.
- **Sending:** the sender's code stops at once. Taken back, declined or expired: they get a new code. Accepted: a new ticket.
- **A published event can only be paused or get promo codes.** Changing its date or place is Part B, with refunds.
- **Tickets are kept in the phone's secure storage** for a door without network, and removed on sign-out.
- **Times are short** ("6 pm to 10 pm") and the server writes the whole address (`fullAddress`) and whether a code still works (`usable`).
- **One shared fix:** a button that had just become usable could stay grey in the browser (`PressableScale`).
- **Tests that depend on today's date** (R8, R11, R12) run on a fixed December day: `@nexa/mocks/late-december`.

**Part B as built (owner: "Approved move on to part b"; its money rules approved and merged on 2027-01-01, flags off):**

- **Refunds** give back the whole order, once. A cancelled event refunds everyone, Nexa's fee too. An order with an open bank dispute
  is skipped: the bank decides it.
- **Only Nexa can cancel once an event has started.** A new date must be at least 48 hours away. A new name or place waits for Nexa, and
  a new place opens refunds.
- **Early payouts:** E2's limits, ₦1,000 at least, and only as far as Nexa's reserve covers everything paid early or still waiting. Above
  ₦200,000 two different admins approve, and the server checks the limits again at the second one.
- **Cancelled after an early payout:** money still held, then the organiser's other earnings, then the reserve. The reserve's part
  is their debt, taken from later earnings, and they can't sell paid tickets until it is cleared.
- **Settling** 48 hours after the end, unless a problem or a bank dispute is open. A paid in-person event with no check-ins waits
  for an admin.
- **At the door:** check-in opens 6 hours before doors; the guest list and syncing end 24 hours after the event. The earliest scan wins,
  also when it arrives later, and the other is shown to the organiser and Nexa. A code that isn't real never shows a guest's name.
- **Helpers** see names and tickets to check, never money, answers or contacts. Contacts show only where a guest ticked sharing.
- **Messages to guests:** 3 a day, and guests can't answer. The organiser's reviews come from checked-in guests, for 14 days.
- **The join link** is asked for with `POST …/join`, since joining counts as attending. Public answers, pages and the sitemap never
  hold it (tests check).
- **Web:** `/events/{slug}` and `/ticket-transfers/{id}`. The second names nobody.
- **Admin:** Events (to decide, early payouts, tickets let in twice, organisers), event problems in Disputes, Nexa's own events. The
  reserve is changed by a super-admin.

## 2026-12-23 — Backend Phase 0, Part B (owner: "Approved", after the Part A report)

The frame of the backend. No business logic, no money code, no provider.

1. **What "Approved" was taken to mean:** Part A as delivered; the contract changes B1 to B14 in principle (none is made yet, B3 and B6 come
   first, in step 1); ledger points L1 and L2 as the draft's answer, **which the accountant still has to confirm**; and browser screenshots for
   the app.
2. **SeaweedFS instead of MinIO** for files on a laptop: MinIO's image is no longer on Docker Hub. Both speak S3, as R2 does.
3. **Sign-in and repeat protection refuse (501) until they are built**, and production doesn't start while a stub is left.
4. **No migration yet.** `api:reset` makes the draft's tables directly; the engineer's first change makes the first migration.
5. **The mock/real switch has 18 parts**, all on the mock. It is not remembered when the app closes, so nobody tests against the wrong side by accident.
   File uploads stay pretend while a build has mocks in it.
6. **In the panel, sign-in takes every part with it:** the mock can't know a real admin.
7. **`X-Nexa-Dev-User`** names the sample person to an API on the same machine only. The API ignores it until step 2 reads it for `APP_ENV=local`.
8. **CI fails on serious known holes.** Three packages were moved up and two accepted, with the reason (`pnpm-workspace.yaml`).
9. **Hosting:** Render for staging; AWS behind Cloudflare for production. The region is chosen after measuring from Lagos. Nothing was opened.

## 2026-12-23 — Backend Phase 0, Part A (owner: "Approved")

Documents only; no backend code. All of it is in `docs/backend/`.

1. **Libraries approved** for `apps/api` (Part B): NestJS, Prisma, BullMQ, `@redocly/cli`, `ajv` + `ajv-formats`, `nestjs-pino`, `@sentry/nestjs`
   (a hook, nothing is sent).
2. **Modules switch from mock to real in linked groups**; checkout, orders, earnings and refunds only together.
3. **Sample data never has ledger entries or balances.** Those come only from the ledger, once it exists.
4. **"Never the mock" is for production builds.** Expo Go and preview builds keep it.
5. **Where the spec and a later decision differ, the later decision counts.** The differences are listed in `contract-review.md`.
6. **Prisma 7.10, not 8:** 8.0.1 came out the day before, with another command line and migration workflow.
7. **The API pages use our own copy of their script**, not Redocly's website: they work offline, and nobody else's server can change them.
8. The ledger design is a **draft**: no code before the engineer and an accountant have reviewed it.

## 2026-12-23 — Secure device ID (owner: "Yes, add expo-crypto for the device ID")

- S-09 is closed: the ID that refresh tokens are tied to is a random UUID from the phone's secure source (`expo-crypto`,
  the version bundled with SDK 58). A phone that already has an ID keeps it, so nobody is signed out.
- It is native code: an installed development build must be made again.
- Payment keys and message IDs keep the ordinary generator: they stop repeats and aren't secrets.

## 2026-12-23 — Final front-end pass, Stage 6 (owner: "Go ahead with stage 6")

- The pass is closed with one small finding open: B-08 (support contact). S-09 was closed the same day (above).
- The Part 8 budgets that need a phone (cold start, install size, 60 fps) are **not confirmed**. Browser figures are only
  used to compare before and after. Numbers and open points: `docs/audit/final-report.md`.

## 2026-12-23 — Final front-end pass, Stage 5 (owner: "Go ahead with stage 5")

1. **Maintenance and forced updates** (addition 3): one small public endpoint, `GET /v1/app-status` (proposed). The server
   compares versions and writes the words. During maintenance every other `/v1` endpoint answers 503 `MAINTENANCE`. A failed
   check or an unknown state never closes the app. The page covers the screens without closing them. The admin panel keeps
   working. No switch in the admin panel yet: that would be a new feature.
2. **Crash hooks** (addition 4): our own cleaned report, never the raw error, so a service can be connected in one line
   without personal data. Nothing is sent today.
3. **Contract check**: a small schema reader in the mock tests instead of a new library.
4. **Lazy start stays off** until it is measured on a phone: it changes the order in which the app starts.
5. **Capitals in web addresses** redirect permanently (308) and keep the query, so referral codes survive.
6. **QR logos in SVG are left out of the app** (unused, and they bring a CSS parser): `apps/mobile/svg-css-stub.js`.

## 2026-12-23 — Final front-end pass, Stage 4 (owner: "Go ahead with stage 4")

Every wording change is in `docs/audit/copy-changes.md`.

- **Store tab (section 7, O-02):** what needs the seller, then their products (three, "See all" opens the new
  `/seller/products`), then Sell, Fans, Grow and Money. A module's row shows with its flag; an empty group isn't
  drawn. The two count cards are gone: the same numbers are in the store card above them. Tracking links has a row
  (it was only reachable from Analytics).
- **Profile (section 7):** Buying, Earning, You, Settings, Help and legal, then Log out. Sellers get an Earnings row too.
- **One thing at a time (O-01, section 6):** Home shows a payment problem first, then the setup checklist, then the
  welcome card, an announcement, a tip. One new announcement a day across the app, remembered on the phone.
- **Failed membership payment (O-03):** full card on Home and Manage, one line in the Library and on the store page.
- **Discover (O-04):** Get paid to post and Rankings share one row.
- **Numbers in sentences (M-03, contract):** `Explainers.rules` and `AdminMe.rules` (`RuleLine`: id and the server's
  text). The app shows them with `RuleNote`/`useRule` and never types a limit, price, day or hour count; a test scans for it.
- **Role checks (M-04):** the screens that ask "is this a seller?" read `user.roles`, which is the server's answer. The
  leaderboard privacy screen asked the phone instead of the server: it now shows the server's refusal.
- **Bundles (B-10):** the draft is created when the seller presses Next with two or more products, not on opening the
  screen. Nothing empty is left behind.
- **Links (B-11, S-06):** a link that needs an account is remembered through sign-up. Outside links open only over
  https, through `lib/open-external.ts`.
- **Legal and Consents (U-10, mock):** the referral terms are listed while `referrals` or `ambassadors` is on, the
  personalisation consent while `forYouFeed` is on. Anyone who already accepted or agreed still sees them, so they
  can change their mind. Suggested for the backend.
- **First analytics dashboard (U-03, mock):** the physical layout only for sellers whose sales are mostly physical.
- **Modules switched on while the app is open (U-04):** saved answers are asked for again, so counts and badges agree.

## 2026-12-23 — Final front-end pass, Stage 3 (owner: "Go ahead with stage 3")

- **Rankings (D-01):** one page, `/leaderboards`, titled "Rankings". Tabs: Top creators, Trending products
  (`leaderboards`), Top earners, Top clippers (`earnerLeaderboards`), Top referrers
  (`affiliateLeaderboard`, with an account). Each tab keeps its module's flag, rules, data and privacy
  choice. The old addresses (`/discover/leaderboards`, `/account/leaderboard`) open their tab. Discover has
  one Rankings card instead of two. Top supporters stays on the store.
- **"Module is off" (C-02):** 404 `FEATURE_OFF` for every module whose release flag is off. It replaces
  `SERVICES_DISABLED`, `SERVICES_UNAVAILABLE`, `BROADCAST_DISABLED`, `IMPORTS_DISABLED`,
  `MEMBERSHIPS_UNAVAILABLE`, `STUDENT_MARKETPLACE_UNAVAILABLE`, `PHYSICAL_UNAVAILABLE`,
  `PHYSICAL_ORDERS_UNAVAILABLE`, `WHATSAPP_UNAVAILABLE`, `RETAINERS_UNAVAILABLE`,
  `VENDOR_ANALYTICS_UNAVAILABLE` and the plain
  `NOT_FOUND` some modules gave. Unchanged: kill switches (503, paused for now), a seller's own switch (409
  `TIPS_DISABLED`), and a row skipped by an import (`MEMBERSHIPS_UNAVAILABLE` as a reason).
- **Errors in the contract (C-01, C-04):** every error the mock's tests can produce is now in the contract, as a
  response or in `x-error-codes` on the operation. `GET /v1/products` names its two lists. No behaviour changed.
- **One domain (C-06):** the Earner card, its QR code and a demo message now use the shared placeholder domain
  (`site.domain`) like every other link. API and support addresses are unchanged.
- **Orders look the same everywhere (D-04):** one row and one set of status words (`features/orders/status.ts`) for
  digital, physical and service orders. "Being prepared" and "On the way" now use the "under way" colour.
- **Badges (D-02):** all kept. On a store: checks (Verified first), Earner level, Top referrer, student. Cards show
  only what the server sends, at most two.
- **Release builds (S-08):** the mocks, Dev settings and the pretend checkout are left out;
  `check:release-bundle` proves it.

## 2026-12-22 — Final front-end pass, Stage 2 (owner: "go with all your recommendations")

Findings and reasons are in `docs/audit/audit-report.md`; the plan and what waits for the owner in
`docs/audit/progress.md`.

- **Offline (B-01, B-02):** a request made while the phone is offline fails at once, for reading and
  for writing. Screens show their offline state or the saved data; a tap says it wasn't sent and is
  never sent later. Only the chat outbox and product uploads wait and retry.
- **App lock (S-01 to S-03):** signing out removes the lock and its PIN. The app reads the lock before
  the first screen shows. Sheets, previews and other pop-ups close while locked and come back after
  unlocking; messages (toasts) wait too. Text typed inside an open sheet may be lost when it locks.
- **Signing out (S-04):** everything a person leaves on the phone goes (drafts, uploads, statements,
  exports, imports, share images, waiting events, link tags). An unsent draft is lost: that is the
  price of leaving nothing behind. Only the display settings, the random install ids, "Hide amounts"
  and when we last asked about notifications stay.
- **Paying (M-01):** one key per payment attempt. Trying again after a lost answer returns the same
  payment; a new way to pay, or paying after a failed attempt, is a new one.
- **A part of the app that is closed (B-03):** one page, "This page isn’t available", that doesn't name
  the part. It replaces the redirect to Home used by R8.
- **Reserved store names (B-06):** every route of the app and the web, plus `earner` and `feed`.
- **Crash page (B-07):** an error while drawing a screen shows "Something went wrong" with Try again
  and Go to Home. Reporting crashes comes in Stage 5.
- **Updates (S-05):** `runtimeVersion` is `fingerprint`, so an update only reaches builds with the same
  native code. Publishing for Expo Go needs `EXPO_GO_UPDATE=true` (`docs/dev-build.md`).
- **Idempotency keys (M-02):** required on every action that moves money or stock. The list is
  `KEYED_ACTIONS` in `packages/api-contract/src/attempts.ts`; a test compares it with the contract. The
  client adds the key itself and keeps it until the server answers. The server does the action once and
  answers a repeat with the first answer; the same key with other details is 409
  `IDEMPOTENCY_CONFLICT`; no key is 400. What an action does hasn't changed. Admin actions that already
  send `expectedVersion` keep that instead.

## 2026-12-22 — Referrers earn on services (owner's answer)

"Referrers should earn money on services." **Money rule approved by the owner and merged to the
default branch (2026-12-22).**

- **Same rule as every other sale** (R8 decision 1): 25% of the 5% part of Nexa's fee, never of the
  ₦10. It comes out of Nexa's fee; the seller's share doesn't change. A ₦15,000 service pays the
  referrer ₦187.50.
- **When:** as the money leaves escrow, never before: the buyer approves, the 72-hour timer ends, a
  problem is decided for the seller, or an audited force release. Until then the referrer sees
  nothing, because the buyer can still get it all back. It is then available for the weekly payout.
- **Refunds:** a refund from escrow never earned anything. A bank chargeback after release takes the
  commission back, or recovers it later if it was already paid (decision 3).
- **Retainers:** each month is its own service order, so each released month earns.
- Buying from your own referred seller earns nothing and goes to review, as before. A service
  bought before its seller was referred earns nothing.
- The "Refer and earn" help guide mentions services while the `services` flag is on.

## 2026-12-22 — R14: clipping and UGC campaigns (new module, plan approved)

**R14 is not in the spec PDF**; the owner added it and approved the plan. The module card is
`docs/r14-spec.md`: state diagrams, timers, rules D1–D18 (every number a default, not final), blocked
topics and the lawyer's list. Built dark behind `campaigns`, `brandAccounts` and
`campaignApiVerification`. All endpoints are **proposed** (tag `Campaigns`).

- **Two parts.** A: creation to approval. B: locking, pay, settlement, brands, admin. **Part A must not
  be switched on alone**: it takes money but can't pay it out or refund it.
- R7 (campus, under 18), R8 and R9 are still on their own branches. Part A needs none of them; linked
  accounts use R12's `LinkedAccounts`. (R7 is merged since; see Part B.)
- Added to the owner's lists: campaign state `scheduled`; submission states `withdrawn` and
  `not_qualified`.
- **For the lawyer:** disclosure rules (#ad, paid partnership) and pay-per-view posting on each
  platform; ARCON approval of ads; under-18s; holding campaign money; rights to clips; the DRAFT
  "Campaign terms" and "UGC content licence".

**Part A as built** (contract, mock server, app; Dev settings plays Nexa)

- Funding is an F6 order of type `campaign`: budget plus fee, one order per approval. The budget goes to
  `campaign_escrow`; it never reaches Earnings, levels or analytics. A campaign is live only when the
  server confirms the payment.
- Approving a post keeps its highest possible pay aside. When a new post no longer fits, the campaign
  shows as "budget used" by itself, so it can never owe more than was paid.
- Money warnings, limits, reach, fee, reserves, deadlines and what is allowed are all served
  (`no-campaign-maths.test.ts` scans for sums).
- A clipper says when they posted with quick choices (`postedHoursAgo`), not a date picker. It is
  approximate; a person checks it in Part B.
- Owners pick a start (when paid, 3, 7 or 14 days) and a length (7 to 90 days): no date picker library.
- The editor saves the draft at every step. Problems show after a step has been left once.
- The review queue shows one post at a time with two large buttons, never a swipe.
- **Known gap:** a short link and the full link of the same post aren't recognised as one post. Short
  links are marked "Take a look" for the owner, and Part B's check by a person must catch the rest.
- **Not in the contract yet (Part B):** ending early, statement, insights, disputes, brand accounts and
  every admin endpoint.
- **For the owner's money review:** the escrow posting, the reserve on approval, the fee on top, and the
  card limit (D8).

**Part B as built** (contract, mock server, app, admin panel; the owner asked to start before R7)

- **R7's rules, added once R7 was merged (2026-12-22; money review).** Under-18s **can join, post and earn**;
  R7's payout block keeps the money until an adult's details are there or they turn 18. That is the brief
  ("payouts follow R7"), not a ban on joining. They read it before joining (`payNote`), and Earnings says
  "Campaign pay", never "keep selling". **The owner decided
  (2026-12-22): under-18s can accept the Campaign terms and the content licence.** The lawyer still reads the
  texts (DRAFT).
- **Campus eligibility (D14):** while `studentMarketplace` is on, an owner can limit a campaign to verified
  students of up to 5 campuses, and creators can filter by their campus. If R7 is switched off later, the
  limit stays: a student campaign never opens to everyone by itself.
- **The reserve is released when the count is checked**, not at the lock: the count is only known then.
- `verified` is skipped: the check goes straight to "on hold" (3 days) or "not qualified".
- **A rejection that can still be disputed keeps its money aside**, so a won dispute can always be paid.
- **Cancelling a post** (fraud, deleted) puts its pay back in the budget, but only until the hold ends. After
  that the money is the clipper's: use a two-person ledger adjustment.
- **Ending** stops new posts only. The refund goes out once every post is final; with no posts, at once. It
  is the unused budget plus its share of the fee, to the original payment method.
- **Nexa's own campaigns** come from the marketing budget, ₦1,000,000 a month to start (agreed by the owner,
  2026-12-22, who wants it adjustable: a super-admin changes it in Campaigns, `campaigns.limit`, with a reason,
  audited, at once; ₦0 stops new ones; at most ₦100,000,000 as a guard against typos). One admin
  proposes, a different one approves; no fee; what is left returns to the budget.
- **Brands (D15)** can apply without a CAC number, then verify the contact's identity. Nexa can't approve a
  brand until one of the two is there. A brand may draft campaigns while waiting, not send them.
- **Views** are checked by a person, once, in the admin panel. Signals (short links, account age, linked
  accounts, odd counts) are hints for the admins; clippers and owners never see them.
- Blocking someone stops joining and posting. Pay they already have isn't touched, and they are never told why.
- **Top clippers** (D18) ranks checked views only and never sends an amount. Opting out hides the name.
- Admin roles: support looks; moderators review campaigns, brands, accounts and views; finance also proposes
  and approves Nexa campaigns, cancels posts and blocks people.
- Copy that changed because buyers can now be paid: "Payouts start at 18", "What you’re paid through Nexa
  shows up here.", "Your pay, payouts and bank account".
- **For the owner's money review:** the check, hold and payout postings, the refund, cancelling a post, the
  marketing budget posting and its monthly cap.
- **Owed:** the app's screenshots on the Android emulator; the lawyer's texts; R7's adult-details flow.

## 2026-12-22 — R7 and R9 joined: one service listing

R7 (campus services) and R9 (services and escrow) were built at the same time, each with its own
service listing. The owner approved joining them: "Yes, join them, verified students only, then
merge R9".

- **One listing, one editor, one page: R9's**, for every service. R7's package editor, package
  cards and its `ServiceDetailsInput` are gone; `format` is files / live_online / in_person /
  ongoing, delivery is 1–30 days (R7's "same day" became 1 day), packages have revisions.
- **Campus services are for verified students only.** They have their own type (`E9`) and the
  seven campus categories, behind `studentMarketplace`. Every other service (`S1`, `S2`, general
  categories) is open to all sellers behind `services`. A campus category can't be used on
  another type. The server checks at create, at publish and when a buyer books.
- `GET /v1/service-categories?typeCode=` returns only the categories that type may use; the app
  shows what it gets.
- **R7's student rules stay**, now in R9's editor: the original-work tick, the blocked academic
  words (back to the first step with the server's note), the student badge and campus-first order.
- **While `services` is off**, verified students can already list; buyers see "Booking opens soon"
  and Follow in place of Book. Once it is on, R9's checkout and escrow take over (R7-5).
- **Default, not final:** when a seller's student check lapses or is refused, their campus
  services stay visible but take no new orders (409 `SERVICE_BOOKING_UNAVAILABLE`, "This seller
  isn’t taking bookings right now…") until they verify again. Orders already paid carry on.
- `ProductSummary.booking` and `ServiceDetails.booking` share one shape: `{ open, message }`.
- Samples: Adaeze's "Braids on campus" is removed (she isn't a student); Bimpe's "Knotless
  braids" takes its place in the tests and notes.
- **Still open:** referral commission on services (decided the same day, entry above); reviews of
  service orders (R11 doesn't cover them yet).

## 2026-12-22 — R9 Part B: problems, cancelling, retainers, campus, Library, analytics, admin

The owner approved Part A's money path on 2026-12-22. Part B is built dark behind `services`
(retainers also need `memberships` and `retainers`). It changes when money moves; **the owner
approved it on 2026-12-22 and asked for the merge to the default branch.** Screenshots 42–72 in `docs/screenshots/r9/`.

**Decided by the owner (2026-12-22): 7 days, not 3.** The plan's diagram said a buyer has 3 days to take a declined
problem to Nexa. F8's rule everywhere else is 7 days, and the brief says to reuse F8, so services
keep 7.

**With R6, R11 and R12 (found while merging).** A service sale counts towards Earner levels only
once its money leaves escrow, and a refund from escrow never counts: the sale and its refund now
settle at the same instant (`r9-with-earner.test.ts`). Service orders can't be reviewed yet (R11
knows digital and physical orders only), and they carry no R6 source.

**Problems are F8 disputes** (no new path). Only after a delivery and inside its 72 hours, once
per delivery. While one is open the order is `disputed`, the money stays in `escrow_hold`, and
every timer stops; approving, asking for changes and notes wait (notes go on the case). It ends
one of three ways: a full refund from escrow; "no refund", which confirms and releases; or the
buyer cancels the report and the timer carries on with exactly the time that was left. A seller's
refusal nobody takes to Nexa releases the money after the 7 days. A bank dispute pauses the order
the same way.

**Giving work back** (full refund from escrow, including the fee): the buyer cancels from 24 hours
after the due date until a delivery (D4); the seller declines within 24 hours of payment and before
delivering (D5); the seller cancels when no brief came in 7 days (D9). New notification
`service_cancelled` tells the other side.

**Retainers.** One monthly package per service, joined with the package's id through R3's
`POST /v1/tiers/{id}/subscribe`: no new join, renewal or cancel path. Each paid month is its own
service order with its own brief, delivery, 72 hours and escrow
(`GET /v1/me/subscriptions/{id}/cycles`, proposed). A failed renewal follows R3 (retries, 5-day
grace, lapse) and adds no month until it is paid. A retainer keeps the price, package and questions
it was joined with; it gives no members-only access and isn't counted as a member; the seller gets
the service-order notification, not "new member". Refunding the latest month ends it (R3-8). With
any of the three flags off nothing renews and the package is hidden. "From ₦" on a listing is the
cheapest one-off package.

**Campus.** With `studentMarketplace` on and `services` off, campus services can be opened but not
ordered (`booking.open` false, "Booking opens soon"); other services stay hidden. With `services`
on the button says Book. In-person services show the server's safety tips (`safetyTips`; words to
confirm). No student badge: R7 isn't built. No calendar.

**Library → Services** uses `GET /v1/orders?type=service&state=active|past` (new optional
filters): stage, what happens next, and the latest delivery's files.

**Analytics (F11).** Service income (the F7 entries, so it equals Earnings; includes escrow),
Bookings, Completed, Delivered on time (first deliveries).

**Admin.** Section `service_orders` for support, finance and super-admin. `GET
/admin/v1/service-orders` and `/{id}`; `POST /{id}/force-release` and `/force-refund`
(`disputes.decide`, reason, `expectedVersion`, typed order id, audited; only while the money is in
escrow); `POST /{id}/files/{fileId}/access` (reason, audited, 10-minute link). With a problem open,
forcing also decides the case the same way, so the two can't disagree. Not while a bank dispute is
open or a refund is on its way. Both sides see "Nexa released/refunded it", never the admin's
reason. Disputes shows the brief and the deliveries side by side. The detail shows how many orders
the seller has declined.

**R8 hook.** `release()` in the services mock marks where a referral commission would be worked
out. Nothing posted then; it posts since the owner's answer (entry at the top).

**New words to confirm.** `features/services/copy.ts` (Book, Booking opens soon, Meet safely, the
Library tab, decline and cancel sheets, retainer lines), `features/memberships/copy.ts` (`retainer`),
`SAFETY_TIPS` in `packages/mocks/src/services/listing.ts`.

## 2026-12-22 — R9 Part A: the app (services and escrow)

Steps 3–9 of Part A, still dark behind `services`. Screens live in `apps/mobile/src/features/services/`
(listing editor, service page, brief, buyer tracker, seller inbox, order and Deliver); all words are in
its `copy.ts`. Screenshots: `docs/screenshots/r9/`.

**The app decides nothing about money.** Buttons follow the server's `can` flags. Amounts, fees, due
dates, "revisions left", the escrow sentences and the release time are shown as sent. The countdown
only formats the time left until `autoReleaseAt`; at zero the app asks the server what happened.
Approve asks first. "You receive" in the editor shows only when the server has saved that exact price.

**Contract changes in this step (proposed).** Owner-only `ServiceDetails.gallery` (asset id and image
address) replaces `galleryAssetIds` in responses (`ServiceUpdate.galleryAssetIds` stays the input);
`GET /v1/products?kind=service` (the store's Services tab); explainers `service_escrow`,
`service_approval`, `service_revisions`; checklist item `first_service`; announcement `ann-services`.

**Defaults (not final).**

- The gallery reuses R4's photo manager over the listing's cover uploads; a picture joins the gallery
  once the server has checked it.
- An unfinished package or question stays on the phone until it is complete; everything else saves as
  the seller types.
- "Ongoing work" is hidden in the editor until `retainers` is on.
- A delivered file opens with a fresh 10-minute link, then the phone's share sheet; only the last
  opened file is kept, and signing out removes it.
- The seller's inbox opens on In progress.
- While in escrow the seller's line reads "Released when {buyer} approves, or 72 hours after you
  deliver", and names the date after delivery.

**Not in Part A.** No buttons yet for late cancel, seller decline, no-brief cancel or reporting a
problem (the mock endpoints for the first three exist). The Library's Services tab is still a
placeholder, and the public web page shows a service's price and description but not its packages.

**Also fixed.** Hairlines (`h-px`, `w-px`) had no size token, so dividers on receipts, sale details and
the ₦ field didn't draw; the F8/R5 order timeline had lost its circles and line for the same reason.

**To review (owner):** the money path (checkout, escrow, approve, 72-hour release, Earnings), the
words in `features/services/copy.ts` and the three explainers, and the defaults R9-D1 to D12.

## 2026-12-21 — R9: services and escrow (contract)

Owner's brief (E1, E2, E5, E6, E8), plan approved 2026-12-21: "Approved, go with all your
defaults and use the web build". Built dark behind `services` (it replaces the old
`servicesTab` placeholder, the way R3 retired `subscriptionsTab`) and `retainers` (needs
`services`). All endpoints are **proposed** (tag `Services`, contract v0.18.0). Money goes
through F6 (pay), F7 (ledger, earnings, release) and F8 (disputes, refunds); every amount, fee,
refund, due date, release time and countdown target comes from the server.

**Split.** Part A: contract; mock (service listings, the state machine, escrow postings and
"In escrow" in Earnings, 72-hour timers on the earnings clock, F9 events, Dev tools: buyer
approves, stays silent, asks for revisions until none are left); listing builder; service page
and the services Buyer Protection line; requirements form; seller inbox, detail and Deliver;
buyer tracker (approve, revise, countdown); onboarding cards and explainers; screenshots; then
stop for the owner's money review. Part B: F8 disputes for services (both sides, admin), late
cancel, seller decline, no-brief cancel, retainers (R3 engine, cycle tracker), campus services,
Library Services tab, F11 Services section, the R8 hook, admin service orders and force actions.

**Not built yet elsewhere.** R7 (campus, student badge) and R8 (referrals) don't exist. R9 adds
a Campus services category group (`GET /v1/service-categories`, `group: campus`) and safety tips
for in-person work; the student badge waits for R7's verification. R8 gets a marked spot where a
released service sale would post the commission (nothing posts; `referral_payable` stays unused).
R5 holds physical money in `seller_pending` with its own problem flow; R9 uses `escrow_hold` and
F8 as the brief asks. Moving R5 onto the escrow account is a separate change (not done).

**Listings reuse products.** `kind: service`, content mode `SERVICE`, service types in
`GET /v1/product-types` (`kind: service`, only while `services` is on), and `Product.service`
(format, 1–3 packages, requirement questions, meeting note, area, campus). Saved through the
existing product PATCH (`service` part) so drafts, autosave, moderation, search and store pages
work unchanged. The gallery uses R4's photos. The product's price is the lowest package price
with `priceFrom`. Packages carry `youReceive` (the server's fee preview) for the owner only.

**Proposed endpoints.** `GET /v1/service-categories`; `POST /v1/checkout/service`
(Idempotency-Key, `expectedPrice`); buyer `GET/PUT /v1/orders/{id}/requirements`,
`POST /v1/orders/{id}/notes`, `/approve`, `/revision`, `/cancel-late` (Part B),
`GET /v1/orders/{id}/files/{fileId}/access`; `POST /v1/service-files/uploads`; seller
`GET /v1/me/sales/services?tab` and `/{id}`, `/{id}/deliver` (Idempotency-Key), `/{id}/notes`,
`/{id}/decline` and `/{id}/cancel-no-brief` (Part B). Orders reuse `Order` with `type: service`
and `Order.service` (`ServiceOrderInfo`: package snapshot, stage, status line, requirements,
due date, late flag, timers, revisions, deliveries, timeline, money line, Buyer Protection,
wa.me link, `can` flags). Admin endpoints come with Part B. Error codes:
REQUIREMENTS_MISSING, ORDER_NOT_DELIVERABLE, NO_REVISIONS_LEFT, CONFIRM_WINDOW_CLOSED,
DISPUTE_WINDOW_CLOSED, ALREADY_RELEASED, SELLER_LATE (an early late-cancel; `details.cancelableAt`),
CANNOT_BUY_OWN_SERVICE (403), PACKAGE_UNAVAILABLE (`details.currentPrice` when the price moved),
SERVICES_DISABLED (503).

**State machine** (Part 5 states exactly, `OrderStatus` gains `pending_payment`,
`paid_in_escrow`, `released`): pending_payment → paid_in_escrow (the server verifies the
payment; fee to platform revenue, the seller's net to `escrow_hold`) → delivered (seller) →
confirmed (buyer approves, or 72 hours of silence) → released (escrow → seller available, same
step). delivered → paid_in_escrow (revision) → delivered. delivered → disputed (F8, within 72
hours) → refunded, or confirmed → released. paid_in_escrow → refunded (decline, late cancel, no
brief). The finer step is `service.stage` (needs_requirements, in_progress, revision, …).
**Money never releases before confirmation or the timer.** Earnings show `in_escrow` with the
server's `releaseLabel`; released service money is available at once (spec: "service after
confirmation"), paid in the next weekly payout.

**Decisions (approved defaults, not final):**

- R9-D1 A new delivery after a revision starts a fresh 72-hour timer.
- R9-D2 Delivered files can be downloaded in full as soon as they're delivered (signed URLs, 10
  minutes, never stored), not previewed only.
- R9-D3 No partial refunds for services (full refunds only, like F8 and R5).
- R9-D4 Late: past the due date the order shows "Late"; 24 hours later the buyer may cancel for a
  full refund until the seller delivers. The seller may still deliver late.
- R9-D5 The seller may decline within 24 hours of payment (full refund); counted for admin.
- R9-D6 0–5 revisions per package (never unlimited); a revision is due in 3 days, or the
  package's delivery time if shorter.
- R9-D7 Requirements after payment; the clock starts when they're submitted (at payment if the
  package has no questions).
- R9-D8 Disputes only after delivery, within 72 hours; before delivery: late cancel or decline.
- R9-D9 No brief 7 days after payment: the seller may cancel (full refund).
- R9-D10 Limits: ₦100–₦500,000 per package; 1–30 delivery days; 10 questions, 6 choices each;
  8 "what's included" lines; 10 files and 5 links per delivery; 50 MB per file; notes 1,000.
- R9-D11 Fee: 5% + ₦10, taken at payment, returned with a refund.
- R9-D12 One retainer package per service, monthly; each paid renewal makes one cycle (an order
  in `paid_in_escrow`), with a fresh short brief (questions copied).

**Notifications** (push and in-app; email where the buyer has to act): `service_order_new`,
`service_requirements_submitted`, `service_requirements_reminder`, `service_delivered`,
`service_revision_requested`, `service_auto_approve_soon`, `service_released`; target
`service_sale` (seller) or `order` (buyer). Disputes use F8's events.

**Mock (step 2, `packages/mocks/src/services/`)**: listings stay on the products mock
(`ProductRecord.service`; types S1 "Done-for-you service" and S2 "Coaching or consulting", only
listed while `services` is on; the product's `price` follows the lowest package, the cover the
first gallery image). `MockServiceServer` owns the order: F6 checkout by package (fixed price
check, one order per key), `onPaid` from the orders mock, then the brief, deliveries
(Idempotency-Key), revisions, notes, files (signed 10-minute links) and the timers on the earnings
clock. Earnings: a service sale is `inEscrow` (status `in_escrow`, bucket `held` → ledger
`escrow_hold`, its own `inEscrow` total in the summary, never pending or available);
`releaseService` (only from `delivered`: Approve, or 72 h after the latest delivery) makes it
available at once; `refundService` (decline, late cancel, no brief: full price and fee) settles
sale and refund together. Proposed contract additions in this step: `EarningsSummary.inEscrow`,
`ServiceDetails/ServiceUpdate.galleryAssetIds`, `productKind=service` in search, error codes
`NOT_DELIVERED`, `REQUIREMENTS_ALREADY_SENT`, `DECLINE_WINDOW_CLOSED`, `NO_BRIEF_NOT_YET`,
`USE_SERVICE_CHECKOUT` (F6 checkout refuses services). `reportProblem` stays false until Part B
(F8 for services). Fixtures: four services for Adaeze (logo design, CV rewrite, coaching call,
campus braids); `seedServiceOrders` makes five sample orders for Chidi through the real flow.
Dev tools: approve, stay silent (moves the clock to the automatic approval), use every revision.

## 2026-12-22 — R7: under-18 payouts closed, student ID notification (owner's answers)

- **A verified date of birth wins** (money review): while `studentMarketplace` is on, anyone whose
  verified BVN/NIN date of birth shows under 18 has payouts held, students or not, whatever they
  told us. A verified adult is paid even if they answered "under 18". With no verified date, the
  student's own answer counts, as before. Flag off: nothing changes.
- **Payouts already on their way:** a scheduled, failed or retrying payout is now held too (it used
  to go out). One the bank is already processing finishes. The payout says why it waits. Admins
  can't retry it (409 `PAYOUT_REQUIRES_ADULT`, proposed).
- **Buyers with referral pay** who are under 18 see "from age 18", not the seller's words.
- **"Verify your identity" is hidden for under-18 sellers** in Earnings (`tierLimit` is null), the
  setup checklist, Profile and the referral pages, until the adult-details flow exists (F13o). The
  screen itself still opens from a direct link.
- **`student_id_decided`** (new event, R7): push, in-app and email when a person approves or rejects
  a student ID; never SMS. It never carries the reason or the school email; a tap opens the student
  verification screen, which has them.
- **Confirmed:** sellers see the hostel and room only after accepting the order.
- **Still open:** only "18 or over: yes/no" is kept from an identity check, so nobody moves to "yes"
  on their 18th birthday by themselves. The real server must check again (or keep the date sealed)
  before launch; the same is true of R8's "we'll keep it until then".

## 2026-12-22 — R7 merged with R6, R11 and R12

- **Student badge and R11's badges:** R7 shows its own badge under the store name; R11's list has a
  place for `student` but the server doesn't fill it, so nothing shows twice. Joining the two (one
  badge row, R11's priority order) is a follow-up for the owner to decide.
- **Tests:** with every module on, Home has six product rails. Jest gives lists no size, so all of
  them drew at once and hit React's update limit; two R7 test files now use FlashList's own Jest
  setup. Checked in a browser with the flags on: no loop, no errors.
- **R8 (referrals) had its own `GET /admin/v1/campuses` and `Campus`**, a placeholder until R7. The
  path and type are now R7's; R8's picker uses `GET /admin/v1/ambassador-campuses` and
  `AmbassadorCampus`, so it still works with `studentMarketplace` off and for admins who can't see
  Campuses. Follow-up: one campus list for both.
- **Under-18 payouts and referral pay (money review):** R7's block is checked first, so it holds
  back **all** pay, referral pay included. The verified date of birth was not checked for sales:
  closed the same day, see the entry above.

## 2026-12-22 — R7 step 7: student checks, campuses and campus words (admin)

- **Student checks** (`/students`, permission `students.review`: support and super-admin): IDs
  waiting for a person first. Opening an ID image takes a reason, is audited, and uses a 5-minute
  link in a new tab. Rejecting takes a note the student reads **and** a separate audit reason.
  School emails are masked.
- **Campuses** (`/campuses`, `campuses.view` / `campuses.manage`: super-admin): add and edit
  campuses, confirm or remove email domains, approve or turn down sellers' pickup points. A new
  domain always starts as not confirmed. **All the listed domains are still unconfirmed** and need
  checking with each school before launch.
- **Lists → Campus words:** apart from the general screening words, each with Hold or Block. The
  starting list is a placeholder (R7-4), marked "Needs owner approval".
- **Moderation:** campus-word items explain themselves. Approving a refused listing publishes it.
- **Flag off:** both sections, the Campus words tab, the campus moderation sources and the campus
  words in `GET /admin/v1/lists/keywords` are gone; only the flag itself is listed.
- **Older ledger bug fixed (money review):** the mock read the clock twice when posting an
  adjustment or a refund. If a millisecond passed in between, the ledger got an extra
  pending → available posting. Amounts were never wrong. Now one reading, with a test.
- **Owner's question:** no notification is sent when a student ID is decided (the app shows it on
  the next visit). Add one to the catalogue?

## 2026-12-22 — R7 step 6: campus delivery, checkout, under-18 payouts, onboarding (app)

- **Seller setup** (item delivery step): verified students also get "Campus pickup point" and
  "Hostel delivery". Points come from the server's list; "Suggest a pickup point" sends a public
  place to the admin team. The seller can pick their own suggestion at once ("Waiting for
  approval"); buyers get it only after approval. Campus pickup is always free. Hostels are typed
  names, no rooms.
- **`GET …/pickup-points`** also returns the signed-in seller's own waiting suggestions
  (contract note). Nobody else sees them or can pick them (the mock let any student seller do so).
- **Checkout:** campus options need no address. Hostel delivery asks for one of the seller's
  hostels and a room, kept in memory until the order is made. Safety tips (the server's) show at
  checkout and on the buyer's order until it is handed over. Pickup uses R5's code.
- **Privacy change (default, for the owner):** the seller sees the hostel and room only **after
  accepting**, and not on a declined or finished order, like an address (R5-10). They were sent
  as soon as the order was paid.
- **Under-18 payouts** (R7-1, money review): Earnings and the bank account screen show the
  server's `payoutGuard`; there is no form, and the "Add your bank account" reminder is hidden.
  There is nothing to tap yet: the adult-details flow waits for the lawyer (F13o).
- **Campus choice:** "I'm a student" at sign-up opens the campus list next (one tap or skip, not
  counted as a step); Profile has "Your campus".
- **Open question for the owner:** an under-18 seller still sees the normal "Verify your
  identity" receiving-limit notice in Earnings. Should it stay until the adult-details flow exists?
- Copy: with `physicalOrders` on, the delivery step no longer says ordering arrives later.

## 2026-12-22 — R7 step 5: campus services and the student listing flow (app, web)

- **Listing a service** uses the same autosaving editor as digital products: details (only the
  campus service categories, no single price), **Packages** (in person / online / either; 1 to 3
  packages with name, price, what's included, days), cover, publish. An unfinished package stays on
  the phone and Next says what is missing. The listing price is the server's lowest package price.
- **Original-work tick** on the publish step of digital, physical and service listings, shown only
  when the server sends `originalWork.required`, with the server's words and an explainer.
- **Academic block:** the editor goes back to Details with the server's note.
- **Buyer page:** packages, "Booking opens soon" (the server's message), Ask the seller (in-app
  chat) and **Follow** in place of Buy. Same on the web page, whose JSON-LD offer is `OutOfStock`
  so search engines don't advertise it as buyable.
- **Gap closed (money review):** the mock still accepted `POST /v1/orders` for a service, and
  services or **physical items** could be put in a bundle and sold with no booking or delivery. Now
  409 `SERVICE_BOOKING_UNAVAILABLE` and `BUNDLE_ITEM_NOT_DIGITAL` (both proposed codes).
- Unverified people see "Are you a student?" on Add product while the flag is on.
- Not built: booking or paying for services (R9), whatever `servicesTab` says.

## 2026-12-22 — R7 step 4: student verification (app)

- **Screens:** `/account/student-verification` (status), `/email` (address, age question, code),
  `/id` (campus, front of the ID, optional admission letter, age question). Entry points: Profile,
  the setup checklist and a card in the Student marketplace. Every status, date and allowed action
  is the server's (`can.*`, `expectedBy`, `expiresAt`).
- **Privacy:** the school email lives only in the screen's state, is never logged or tracked, and
  isn't kept in the query or mutation caches (a test checks); afterwards only the masked address
  shows. ID files go straight to private storage like the KYC documents; camera copies are deleted.
- **Age question** (R7-1): yes or no, no date of birth. Answering "under 18" explains that payouts
  wait. The front of the ID is required; an admission letter alone isn't accepted (contract).
- **No notification** is sent when an ID is decided (no event in the catalogue yet), so the pending
  screen says "Come back here to see it". **Open question for the owner:** add one?
- The document picking code is shared with F13 (`use-document-pick.tsx`, `sendDocument`); the KYC
  screens behave as before.

## 2026-12-22 — R7 step 3: campus picker, Student marketplace, student badge (app)

Behind `studentMarketplace` (off: links say it isn't open yet; nothing else shows).

- **Routes:** `/student-marketplace` and `/student-marketplace/campus`, open to guests. A guest's
  campus is kept in memory only; signed-in people's is saved by `PUT /v1/me/campus`. A campus
  picked as a guest is used after signing in until the account has one.
- **See all** opens search with the server's `browse` filters. New search route keys: `campus`,
  `scope`, `students`, `cdelivery`. The app never filters or re-ranks.
- **Stores can't be filtered by campus** in the contract, so a campus-only search shows products
  without the Products/Stores tabs until the buyer types something.
- **Badge** ("UNILAG student", server's words): product cards, store header (with the
  explainer), store results and the seller row on product pages. The neutral badge, not chrome:
  chrome stays for Verified (identity), which is a different check.
- **Services** set `priceFrom` when their packages differ in price ("From ₦3,000").
- **Fixed on the way (R4):** removing the digital/physical, in-stock or delivery-area filter in
  search or a category left it in the route; every search key is now cleared (`clearedParams`).

## 2026-12-22 — R7 step 2: the mock server (campuses, verification, keywords, delivery, payout guard)

What the mock does now (all proposed, `studentMarketplace`; defaults, not final):

- **Campus mock** (`packages/mocks/src/campus/`): 31 campuses (every school email domain
  _unconfirmed_ until the admin team checks it), public pickup points (gates, faculties,
  libraries; never a hostel, hall, room or block), "my campus", verification by school email
  (code `123456`, 10 minutes, resend after 60 s) or student ID (2 working days, admin review),
  12 months then `expired`. Other mocks read its facts: badge, campus, minor, delivery context.
- **Badge** only while verified and the flag is on: product cards (`store.studentBadge`), store
  pages and store results. Pending, rejected and expired owners get none.
- **Campus-first order**: same campus, then same city (UNILAG, LASU, YABATECH and FCE Akoka
  count as Lagos), then other students, then everyone. Search takes `campus`, `campusScope`,
  `verifiedStudents`, `campusDelivery`; `category=campus-services` matches its seven
  sub-categories. Home gets "Student marketplace" after "From creators you support".
- **Campus keyword list** sits in the admin lists as `list: campus` with `action: block|flag`
  (PLACEHOLDER, decision R7-4). Block → 409 `LISTING_BLOCKED_ACADEMIC`, the draft stays a
  draft marked not approved, and a queue item `academic_block` is opened (approving it there
  publishes the listing; an edit to the title or description clears the block). Flag →
  `pending_review` with source `academic_flag`. Campus words apply only while the flag is on.
  `GET /admin/v1/lists/keywords` without `?list=` returns both lists, as the contract says.
- **Original-work rule**: every seller with a student record (any status) must tick it before
  publishing (`ORIGINAL_WORK_REQUIRED`); others are not asked.
- **Services** (type `E9`): only verified students create them (`NOT_A_STUDENT`); 1–3
  packages of ₦100 or more; the listing price is the server's lowest package price. While R9
  is off every service says "Booking opens soon" and has no way to pay.
- **Campus delivery** reuses the R5 methods, so no money path changes: one `pickup` quote per
  _approved_ point; hostel delivery is `seller_delivery` with the seller's fee and no address.
  Checkout needs `hostelDelivery` (`HOSTEL_REQUIRED`; the hostel must be on the seller's list,
  room up to 20 characters). The hostel and room go to the buyer and that order's seller only;
  the admin order view masks them (`•••`); public product pages leave hostel names out (buyers
  see them at checkout); notifications never carry them.
- **Under-18** (R7-1): `noPayoutReason: adult_details_required` with `payoutGuard`; no payout
  is scheduled and `PUT /v1/payout-account` answers 403 `PAYOUT_REQUIRES_ADULT`. Earnings keep
  accruing. With the flag off nothing changes for anyone. **Money review**: this guard touches
  payouts.
- **Admin**: `students.review` (support, super-admin) for the queue; ID photos open through a
  5-minute signed link with a reason, audited (`students.document_open`); approve/reject need a
  reason and `expectedVersion`; a rejection carries a 10–300 character message for the student.
  `campuses.view`/`campuses.manage` are super-admin only (create, rename, domains confirmed or
  not, pickup points and suggestions). The `students` and `campuses` sections show only while
  the flag is on. Audit targets `student_verification` and `campus` were added to the contract.
- Explainers `student_badge`, `original_work`, `campus_safety` and the optional checklist item
  `student_verify` appear only while the flag is on.
- Fixtures: Temi (`0808 111 0000`, verified UNILAG, adult) and Dayo (`0809 999 0000`, verified
  YABATECH, **under 18**); six more student stores (pending, rejected, expired among them) and
  18 listings `prd_c01`–`prd_c18`. Two more fixture users moved the admin user total to 147.

## 2026-12-21 — R7: student marketplace and campus services (contract)

Owner's brief (E9 campus services, H13 campus pickup), plan approved 2026-12-21: "Approved go
with your recommendations". Built dark behind the existing flag **`studentMarketplace`** (the
brief says `student_marketplace`; every flag key is camelCase and this one already exists in
the app and the admin flag list). Campus services are listed and browsable now; **booking and
paying for services is R9** (`servicesTab`): until then the server sends `booking.available:
false` ("Booking opens soon") and the app offers Follow, never a way to pay outside Nexa. All
endpoints and shapes are **proposed** (tag `Campus`, contract v0.18.0).

**Proposed endpoints.** `GET /v1/campuses?q&state&type` (public), `GET /v1/campuses/{id}`,
`GET /v1/campuses/{id}/pickup-points` (approved only), `POST
/v1/campuses/{id}/pickup-point-suggestions`; `GET/PUT /v1/me/campus` (the campus I browse,
recent, nearby by state); `GET /v1/me/student-verification`, `POST …/email`, `POST
…/email/verify`, `POST …/uploads`, `POST …/id`; `GET /v1/student-marketplace?campusId`. Admin:
`/admin/v1/student-verifications` (list, item, `documents/{documentId}/url`, `approve`,
`reject`), `/admin/v1/campuses` (list, create, item, edit with domains and pickup points),
`?list=campus` on `/admin/v1/lists/keywords`.

**Changed shapes.** `StoreSummary.studentBadge` and `ProductSummary.store.studentBadge` (only
while verified; the server removes it on rejection or expiry); `ProductSummary.campus`,
`.service` (packages, format) and `.booking`; `ProductKind` gains `service` and `ContentMode`
gains `SERVICE`; `OwnProduct.campusId` (server-set), `.originalWork`, `.service`;
`ProductUpdate.service` and `.originalWorkAccepted`; `Category.group` / `.description` and
`?group=` on categories (group `campus-services`); search `campus`, `campusScope`
(campus/nearby/everywhere), `verifiedStudents`, `campusDelivery`; Home section
`student_marketplace`; `DeliveryOptionKind` gains `campus_pickup` (`pickupPointIds`) and
`hostel_delivery` (`hostels` + fee); `DeliveryQuote.campus`; `PhysicalCheckoutRequest.hostelDelivery`;
`Fulfilment.campus`; `NoPayoutReason` gains `adult_details_required` with
`EarningsSummary.payoutGuard`; `ModerationSource` gains `academic_flag` / `academic_block`;
`ScreeningKeyword.list` (general/campus) and `.action` (flag/block). Error codes (with
examples): EMAIL_DOMAIN_NOT_RECOGNISED, CODE_INVALID, CODE_EXPIRED, VERIFICATION_PENDING,
VERIFICATION_REJECTED, CAMPUS_NOT_FOUND, NOT_A_STUDENT, ORIGINAL_WORK_REQUIRED,
LISTING_BLOCKED_ACADEMIC, PAYOUT_REQUIRES_ADULT, plus STUDENT_MARKETPLACE_UNAVAILABLE (flag off)
and HOSTEL_REQUIRED (hostel delivery without a hostel).

**Campus delivery reuses R5.** A campus pickup quote is method `pickup` (one quote per
approved point, the usual 6-digit pickup code); hostel delivery is method `seller_delivery`
with `hostelDelivery {hostel, room}` instead of an address. So the R5 state machine, timers,
release and refunds are unchanged (no new money paths). Only verified student sellers can
offer either (NOT_A_STUDENT).

**Decisions (owner approved the recommendations; defaults, not final):**

- **R7-1 Under-18 sellers.** The server marks a seller under 18 from the verified Tier 1 date of
  birth when there is one, otherwise from one yes/no question in student verification ("Are
  you 18 or older?"; no date of birth kept). Browsing and buying are open at any age. Payouts
  are **blocked until a verified adult (parent or guardian) adds their details** (their identity
  check and a payout account in their name); earnings keep building up and show as waiting
  (`noPayoutReason: adult_details_required`, `payoutGuard`, PAYOUT_REQUIRES_ADULT on the payout
  account). R7 builds the block and the explanation only; **the adult-details flow is owed** and
  waits for the lawyer's minimum-age answer (F13o).
- **R7-2 Verification expiry.** 12 months after verification; the re-check opens 30 days
  before (`renewFrom`); on expiry the badge goes and the status is `expired`; a quick re-check
  by school email code.
- **R7-3 Seller-suggested pickup points.** Yes: a public place only (gate, faculty, library,
  student centre, other public place), reviewed by the admin team, offered to buyers only once
  approved.
- **R7-4 Campus keyword list** (whole word or phrase, any case; PLACEHOLDER until the owner
  confirms the words). Block (refused at publish, recorded in the queue): ghostwriting, project
  writing, thesis writing, seminar writing, assignment writing, write your project, do your
  assignment, leaked questions, leaked paper, exam expo, expo questions, expo answers, waec expo,
  neco expo, jamb runs, post-utme expo, write exam for you, sorting. Flag (held for review):
  expo, runs, assignment help, project help, thesis help, proposal writing, chapter one, term
  paper, siwes report writing, it report writing, cbt answers, exam help. Past questions stay
  allowed. Campus keywords apply to every listing (ghostwriting isn't allowed anywhere); the
  general list keeps working as before.
- **R7-5 Service listings before R9.** Student sellers create campus service listings with 1–3
  packages (name, price in kobo, what's included, delivery days) and a format (in person,
  online, either) now; they are browsable with "Booking opens soon". Nothing can be bought
  until `servicesTab` is on, and then R9's flow takes over.

**Other defaults.** Verification by school email domain (a campus's listed domain or a
subdomain), code 123456 in the mock, valid 10 minutes, resend after 60 seconds; ID upload
(front, optional admission letter) reviewed in 2 working days, rejected with a reason the
student sees; ID files open only through audited 5-minute links and are deleted 90 days after
the decision. Every seed email domain is **unconfirmed** until checked. Campus-first ranking
(server): same campus, then campuses in the same city, then everyone. Privacy: hostel names
and rooms go only to that order's buyer and seller (masked for admins, never in notifications
or public pages); the school email is used only for verification and returned masked to its
owner. Safety tips for meetups come from the server. Admin: `students.review` (support,
super-admin) and `campuses.view` / `campuses.manage` (super-admin).

**Not built:** service booking or payment (R9), location tracking or permission, real email
sending, the ambassador dashboard (R8), the guardian payout flow beyond the block.

## 2026-12-22 — Merge: R10 beside R6, R11 and R12

R10 and R12 each built a "leaderboards" area. Both are kept, each behind its own flag.

- **Names.** R12's earner boards keep `/leaderboards` and the name "Leaderboards". R10's
  (`leaderboards` flag: top creators and trending products by sales count) become **"Top and
  trending"** at `/discover/leaderboards`, code in `features/discovery-leaderboards`. In the
  contract R10's admin schemas are `DiscoveryExclusion*`; R10's endpoints did not change.
- **One "don't show me" choice.** R12 promises "Nobody sees you on any leaderboard", so R10's
  switch and R12's privacy screen now change the same server setting.
- **Admin exclusions stay two lists**: Leaderboards (a person, R12) and Discovery (a store, R10).
  Excluding someone from one does not exclude them from the other.
- **R8's referral board** (`/account/leaderboard`, flag `affiliateLeaderboard`) is a third one,
  with its own opt-out. It keeps its own names and setting. R12's words "any leaderboard" don't
  cover it yet.
- **Open, for the owner:** which boards should launch, whether one choice should hide a person from
  all three, and whether the two exclusion lists
  should become one.

## 2026-12-22 — Design clean-up: missing sizes and dark mode switches

Owner's go-ahead. Tailwind silently drops a size class with no token, and 28 places used one.
Placeholders and icon circles moved to the nearest step of the scale (or `aspect-4/3`); no
steps were added. The four lists in sheets (legal text, states and LGAs, product ideas, delivery
areas) had no height limit at all: new tokens `max-h-sheet-list` (384) and `max-h-sheet-search`
(320). Switches: new colour `switchKnob`, light in both themes, for a switch that is off (it was
near-black on dark); "Your data choices" now uses the shared `Toggle`. Tests in
`design-rules.test.ts` refuse any size class without a token and any switch that isn't `Toggle`;
the contrast test covers the knob. Screenshots: `docs/screenshots/design-cleanup/`.

## 2026-12-22 — OPEN: paid ("Sponsored") placement

Not built and not decided. R10 only has **Featured** items, picked by the Nexa team for free.
The label's space on the card is kept so a "Sponsored" label could fit later. Before any paid
placement, the owner decides: whether to sell it, the price and refund rules, how it is
labelled, advertising rules that apply in Nigeria (lawyer), and whether it can ever touch
ranking. The explainer line "Nobody can pay to be in your feed without it being labelled" is
draft copy: change or drop it if the answer is "never sold".

## 2026-12-22 — R10: For You feed, leaderboards and featured collections

Plan approved: "Approved with all your recommendations, use Expo cloud simulators". Built dark
behind `forYouFeed`, `leaderboards` (moved from R12 to R10) and `featuredCollections`. All
endpoints are **proposed**. The server scores, orders, labels and explains; the app never ranks,
filters or counts (`app-tests/r10-no-ranking.test.ts` scans for it).

**Score (mock, `packages/mocks/src/discovery/config.ts`, not final):**
`(0.25 recency + 0.30 velocity + 0.10 rating + 0.15 trust + 0.20 match) × feedback`. Recency
halves every 14 days. Pages of 20, at most 2 items per seller per page (featured items don't
count). Rating is a neutral 0.5 for everyone until reviews exist (R11).

**Decisions:**

1. The feed comes after F10's Home sections; it does not replace them.
2. Personalisation stays **off by default** (F13 consent). Off means trending and new. An admin
   preview can force it off but never on against the person's choice.
3. Not interested hides an item for good; Show fewer from this seller (×0.5) and like this
   (×0.6) last 30 days. Undo removes the effect.
4. Featured slots reuse F12 Part C with `placement: home_row | feed`: feed positions 3, 12 and
   24, a product or a collection, always labelled.
5. Leaderboards show rank, movement and a Top 1/5/10% badge from sales counts, with at least 3
   sales in the period. Never earnings or counts. Sellers can opt out (`leaderboardOptOut`, for
   R8 to reuse); admins can exclude a store with a reason.
6. Collections: `/c/{slug}` on the web, shared with `src=collection`. An ended one is gone.
7. Left out until their modules exist: campus filter (R7), services (R9). Members-only post
   teasers stay out of the feed. Sold-out physical items are excluded; low stock shows.
8. Changing the weights is super-admin only, needs a reason, is audited, and must add up to 1.
9. `EXPO_PUBLIC_MOCK_FLAGS` switches flags on in a mock build (ignored without
   `EXPO_PUBLIC_USE_MOCKS=true`); the EAS profile `screenshots` uses it.
10. New token `w-rail` (224): the spacing scale stops at 160, so larger `w-*` classes do nothing.

**Card widths (owner's go-ahead, 2026-12-22):** the chat photo, product and order cards and the
post cards on Home used width classes that don't exist (`w-56`, `w-72`). They now use the tokens
`w-chat-card` (224) and `w-post-card` (288).

**Feed unavailable:** the server's note says "Here's what's trending", so the app now shows its
trending list under the note (it showed nothing before).

**Screenshots:** web build, accepted by the owner on 2026-12-22. Expo refused the cloud builds
("No repository found") until the GitHub repository is linked to the Expo project.

**Owed:** a look on real Android and iOS, and the owner's review of the draft copy
(`features/{feed,leaderboards,collections}/copy.ts`, the explainer) and of the weights.

## 2026-12-22 — R8: referrals, ambassadors and the leaderboard

Built, **awaiting the owner's review (it touches money)**. Flags `referrals`, `ambassadors` and
`affiliateLeaderboard`, all off by default; with all three off nothing shows. All endpoints are
**proposed**. The numbers below are defaults the owner approved, **not final**; they live only in
the mock server (`packages/mocks/src/referrals/rules.ts`).

1. **Commission**: 25% of the 5% part of the fee, never of the ₦10. Paid out of Nexa's fee.
2. **When**: pending with the sale, available when the sale completes (digital: the 3-day hold),
   then in the weekly payout.
3. **Refunds**: a reversal entry. After a payout, it is taken from later referral earnings only,
   never a debt and never from sales money.
4. **Ambassador pay**: ₦15,000 base only with 10 or more verified sign-ups in the month, plus ₦500
   for each. Ambassadors also earn the 25%.
5. No buyer-to-buyer rewards. Anyone can refer a seller.
6. The commission has no end date. Review 24 months after launch.
7. A code can be added within 7 days of joining. One referrer, never changed.
8. Custom codes: 4–20 letters and numbers, one change every 30 days, the old code works 90 days.
   Reserved names are refused. The web's `?ref=` rule now matches (it allowed 2–32 with - and _).
9. The first code is the username in capitals. A store's link name works too.
10. An ambassador's sign-up is verified once the person lists a product or completes a purchase,
    and counts in the month that happens.
11. **Leaderboard**: approved referred sellers this month; counts only, never amounts. "Top
    referrer" = top 10 of the last finished month. Opting out hides the name and the badge.
12. **Reviews**: the first 100 referrals of the programme, then only risky ones (5+ sign-ups in
    24 h from one code, several accounts on one device, buying from your own referred seller, the
    same bank across referred sellers). Commission is held meanwhile. The same phone, device or
    bank as the referrer is blocked, with a neutral message that never says which one matched.
13. **Approving ambassador pay**: one finance admin; two different admins when one ambassador is
    over ₦100,000 or the month over ₦1,000,000.
14. **18+**: R8 money needs Tier 1 with a date of birth showing 18 or over, else it waits. Sales
    money is not affected.
15. Campuses are a placeholder list of 10 until R7.
16. Share pictures are drawn with react-native-svg (no new library), always dark on light so the
    QR code scans.
17. Notifications: in-app and push, never SMS.
18. **A refused code never blocks joining**: "Continue without a code". A bad code from a link while
    the flag is off is dropped quietly.
19. **"Invite a seller"** in the setup guide is `optional`: not counted in the progress or steps left.

20. **Buyers who refer can verify and be paid** (owner, 2026-12-22). Earnings, payouts, the payout
    account and identity checks (`/v1/earnings/*`, `/v1/payouts*`, `/v1/payout-account*`,
    `/v1/me/verification*`) open to sellers **and to anyone with referral or ambassador pay**.
    Other buyers still get `NOT_SELLER`, so no BVN or NIN is collected without a need. The same
    rules apply as for sellers: Tier 1, 18+, one identity per account, account in their own name,
    the step-up code, tier limits, ₦1,000 minimum. They do not become sellers. New payout reasons
    `identity_required` and `age_required`; `payNoteAction` says when "Verify" can help.

21. **What earns commission** (owner, 2026-12-22): product, bundle, **membership and physical**
    sales. **Tips never do**. Services (R9) earn too since the
    owner's later answer, on release from escrow. Every paid membership month counts, not only the first. A physical
    order counts its items, never delivery; its commission has no date until the buyer confirms,
    then follows the seller's money, and a refund before that nets to zero. R8 pay never counts as sales, so not toward Earner levels, leaderboards or challenges.

Known gaps, for the owner to decide:

- If the flags are switched off later, entries already earned stay in Earnings (it is the person's
  money); only the filter goes.
- The programme terms are DRAFT until the lawyer delivers them.
- Exporting the share picture and opening WhatsApp have not been tried on a real phone.

Older bugs fixed on the way: disabled buttons never looked disabled; QR codes were inverted in dark
mode; some loading placeholders had no height.

## 2026-12-22 — R12: the Earner system (Part B: leaderboards, challenges, rewards, airdrops)

Built dark after Part A, on the owner's word. Four flags, each hiding only its own part:
`earnerLeaderboards`, `challenges`, `rewards`, `airdrops`. The older `leaderboards` flag stays with
R10 (now "Leaderboards (discovery)" in the panel). All endpoints are **proposed** (tag `Earner`).

**Endpoints.** App: `GET /v1/leaderboards`, `/v1/leaderboards/earners`; `GET/PUT
/v1/me/leaderboard-privacy`; `GET /v1/challenges(/{id}(/results))`, `POST
/v1/challenges/{id}/join`; `GET /v1/me/rewards(/{id})`, `POST /v1/me/rewards/{id}/claim`; `GET
/v1/me/airdrops`, `POST /v1/me/airdrops/{id}/seen`. Admin: `/admin/v1/challenges`,
`/reward-claims`, `/reward-stock`, `/airdrops`, `/leaderboard-exclusions`.

**Leaderboards**

- R12-14 Earnings are hidden by default; the rank, name and level show. A hidden amount is never
  sent, not even as "hidden". Privacy is applied when a page is read, so it covers past months.
- R12-15 Ranks close up when someone opts out or Nexa leaves them out: a gap would give it away.
- R12-16 Ranked by completed sales in a Lagos calendar month, by the level rules. A finished month
  is a snapshot, so later refunds don't rewrite it. The hub offers this month and three before.
- R12-17 The hub's tabs come from the server. Only Top earners exists; with one tab there is no
  tab bar. The R7, R8 and R10 tabs join when those modules do. Guests can look.

**Challenges and rewards**

- R12-18 Joining is a choice; sales count from the challenge's start, even for a late joiner.
  Everyone at the goal wins, unless the challenge has a winner limit (then the first to get there).
- R12-19 50% and 90% are each announced once. Winners are named once, when it ends; a refund after
  that doesn't undo a win.
- R12-20 Sellers hidden from leaderboards aren't shown in the winners list either.
- R12-21 The hoodie is a challenge reward only, not automatic at Gold. One claim per win; the size
  leaves the stock with the claim; the address comes from the R5 address book (which therefore
  also works with `rewards` on and `physicalOrders` off). After that the admin queue is by hand.
- R12-21b The claims queue shows the address (needed to send it) but only the last 4 digits of the
  phone, like the rest of the panel. **Open:** couriers usually need the full number; decide who may
  reveal it.
- R12-22 A featured slot reward is placed by hand in the panel's Featured section. A badge reward is
  shown on the challenge; it isn't added to the store page.
- R12-23 Campus eligibility is refused until R7 exists. Publishing needs the matching flag on. A
  published challenge can't be edited, only ended early. Saving a draft takes no reason (nobody
  sees it); publishing and ending do.

**Airdrops (money)**

- R12-24 One admin proposes, a **different** one approves; approving sends at once. Proposals
  expire after 7 days. 1–200 sellers each; for a challenge, only its winners.
- R12-25 Caps are **placeholders**: ₦50,000 each, ₦100,000 per seller a month, ₦1,000,000 a month
  in all. Checked when proposed and again just before sending.
- R12-26 One balanced posting per seller (marketing budget → seller available), idempotent on
  airdrop + seller. It is its own entry type, so it can't count toward levels, leaderboards or
  challenges. Undoing one is a ledger adjustment.
- R12-27 The moment on Earnings shows once, on any phone. "Hide amounts" leaves the figure out.

**Merged with R11 (reviews and badges).** R11's list puts the Earner level last; R12-9 puts it second.
On small cards the newer rule is used: with a level, one R11 badge (the server's first) plus the
level; without one, up to two R11 badges. The store page shows them all. Easy to switch.

**For the owner:** the money review of airdrops; the three caps; the wording of the notifications
and explainers; who holds the hoodie stock.

## 2026-12-22 — R12: the Earner system (Part A: levels)

Owner's brief (M1–M4), plan approved 2026-12-22: "Approved go with all your defaults start with
part a then once done start part b". Built dark: `earnerLevels` (Part A); `earnerLeaderboards`,
`challenges`, `rewards`, `airdrops` (Part B). The existing `leaderboards` flag stays with R10's
tabs. All endpoints are **proposed** (tag `Earner`). The server works out every volume, level,
progress figure and distance; the app only formats (`app-tests/no-earner-maths.test.ts`).

**Endpoints.** `GET /v1/me/earner`, `/history`, `/card?show=`, `POST
/v1/me/earner/level-ups/{id}/seen`; `StoreSummary.earnerLevel` (the level only, never the
volume); admin `GET /admin/v1/earners(/{id})`, `POST /admin/v1/earners/{id}/fraud-reset`.

**One trigger.** The first time a seller crosses a line, one `reached` event is written with a
fixed key (seller + level). History, badge, notification and the full-screen moment all read
that event, so a refund and re-cross, a retry or two sales at once can't make a second one. The
moment stays pending on the server until the app shows it, so it also shows after reopening. It
appears only on calm screens (tabs, Earner, Earnings), never over checkout, codes, identity
checks or uploads.

**Defaults (approved with the plan; the owner can change any):**

- R12-1 A sale is complete when its hold ends (digital, bundles, tips, memberships) or the buyer
  confirms, by hand or automatically (physical). Services: when R9 releases the money.
- R12-2 Volume is what buyers paid for the items: before our fee, without delivery. Airdrops,
  adjustments and referral earnings never count.
- R12-3 Refunds lower the volume, never the level. Only a fraud reset lowers a level; earning it
  back restores the badge with no second celebration.
- R12-4 One sale over several lines: all in the history, one moment and one notification for the
  highest.
- R12-5 When the flag is switched on, sellers get the levels they already earned without a push,
  and one moment the next time they open the app.
- R12-6 Sellers only (_Ways To Earn_ says "seller or buyer").
- R12-7 Linked accounts: same account, phone, device or bank account. Checked again on every
  order, so a link found later also removes older orders. R8 isn't merged; when it is, use its
  signals. In the app's mock every login shares one phone, so its device check is a Dev switch,
  off by default.
- R12-8 Badges are black and white: one to four chevrons and the level's name. No bronze, silver
  or gold colours. Chrome stays for Verified and Featured (and the big emblem and the card).
- R12-9 Badge order: Verified, Level, Student, 100+ sold; two at most on small cards.
- R12-10 The card is drawn on the phone (react-native-svg, 1080 × 1920 or 1080 × 1080). Every
  figure is off each time it opens, and the server sends only the figures asked for. Sharing uses
  the phone's share sheet (WhatsApp status, Instagram stories).
- R12-11 New library **expo-media-library** (approved), for "Save to photos": it asks only to add
  pictures. It has native code, so **a new development build is needed**; older builds show an
  error message on Save instead of crashing.
- R12-12 "Level-up" is the fifth approved place for Black Ops One.
- R12-13 Admin: support sees Earner levels; finance and super-admins can do a fraud reset (choose
  the orders, reason, typed store name, audited). There is no "set level".

**Not built:** a real backend, buyer levels, posting straight to Instagram.

## 2026-12-21 — R6: vendor analytics and order source attribution (contract)

Owner's brief (R6 "Vendor analytics"), plan approved 2026-12-21 with every recommended answer
("Approved, and yes you may": Expo cloud Android simulator for the screenshots). Built dark
behind **`vendorAnalytics`** (the app's camelCase key for the brief's `vendor_analytics`), off by
default. **Not a second dashboard:** new sections, metrics and widgets in the F11 catalogue,
range picker, compare toggle, charts and states. All endpoints are **proposed**.

**Who sees it.** The server lists the physical sections (`physical_sales`, `stock`, `areas`,
`sources_links`, `returns`, `delivery`, `cart`) only for stores with physical products, and
the app drops flagged metrics while `vendorAnalytics` is off (F11's mechanism). The old
`physical` section (R4's stock-outs) is retired; `stock_outs` became `px_stock_outs`.

**Money definitions (owner approved).** Physical orders are dated by payment time (Lagos).

- _Gross sales (physical)_ `px_gross_sales` = what buyers paid, **items + delivery**: the F7
  sale entries' gross (R5 records the total), so it equals Earnings to the kobo.
- _Item sales_ `px_item_sales` = items only. **AOV `px_aov` = item sales ÷ orders** (delivery
  excluded). Delivery fees are their own metric, split into "kept by you" (own delivery) and
  "paid to courier" (the open R5 question of who keeps the courier fee stands).
- Net sales / net earnings / refunded: the F7 entries of physical orders (net = after the
  fee; earnings = net minus refunds and reversals).
- Estimated metrics (clicks, conversion per source, add-to-cart, cart abandonment, the cart
  funnel, lost sales from stock-outs) carry the Estimated badge and are never added to exact
  totals. _Checkouts not paid_ is a record (R5 checkouts whose 15-minute hold ran out).

**Link tags (owner approved).** `?ref=` stays the referral code (D3, R8). Shared links carry
`utm_source` (whatsapp, instagram, tiktok, x, qr, copy_link, bio, other; `link` for tracking
links), `utm_medium` (share, qr, tracking_link) and `utm_campaign` (store, product), plus
`nxl=<6-character code>` for tracking links. No user, seller or buyer ids, phone numbers or
names in any link (the store and product slugs are already public).

**Share sheet (owner approved).** The OS share sheet can't tell which app was picked before
sharing, so the sheet has its own targets, each with its tag: WhatsApp (opens WhatsApp with
the tagged link), Instagram and TikTok (copy the tagged link for a bio or story; those apps
take no link from another app), X (opens X's post page), Copy link (copy_link), QR (qr),
More apps (OS sheet, other) and "Make a tracking link". Tagged links are the default.

**Attribution rule (proposed, logged here).**

1. A tagged link opening (web page or app) posts `POST /v1/links/clicks`; the server records
   the time and returns a `clickId` (expires after 7 days).
2. The app keeps the last `{clickId, tag, taggedAt}` in secure storage (survives a restart;
   a newer tagged click replaces it) and sends `attribution {clickId, tag, taggedAt, entry}`
   with cart adds, physical checkout and `POST /v1/orders`. `entry` = the in-app screen the
   buyer came from (search, home, discover, store_page, product_page, other).
3. The server decides at checkout: **the last tagged click within 7 days before the order**
   wins (the server's click time; `taggedAt` is used only when no click could be posted, and
   only if not in the future); otherwise **Direct / in-app**, split by `entry`. Orders from
   before R6 are "Not tracked". The result (`OrderAttribution`) is stored on the order and
   never changes. A click on a tracking link of another store does not count.
4. The app never chooses a source; it only sends what it kept.

**Proposed endpoints.** `POST /v1/links/clicks` (public); `GET/POST /v1/tracking-links`,
`GET /v1/tracking-links/{id}`, `POST /v1/tracking-links/{id}/archive` (50 active links, names
unique among active links; archived links keep working and counting);
`GET /v1/analytics/restock`, `GET /v1/analytics/areas?state=`, `GET /v1/analytics/delivery`;
`scope=physical` on `/v1/analytics/products` (rows gain `physical`: units, item sales, stock,
days left, return rate, sell-through, variants) and `/v1/analytics/customers`; `funnel=cart` on
`/v1/analytics/funnel`; `section` on `/v1/analytics/insights`; `/v1/analytics/sources` gains
`attributed` rows; new dimensions `variant`, `delivery_method`, `courier`,
`attributed_source`, `tracking_link`, `state`, `return_reason`, `buyer_type`; new unit
`decimal`; `MetricValue.label` (the top product's name); `attribution` on `CartItemAdd`,
`PhysicalCheckoutRequest`, `OrderCreate`; `SellerOrder.attribution`; events `add_to_cart`,
`cart_viewed`.

**Other definitions (defaults, not final).**

- Repeat buyer = bought a physical order from this store before the period started; repeat
  rate = repeat buyers ÷ buyers in the period.
- Return rate = returns requested in the period ÷ orders delivered in the period.
- Sell-through = units sold ÷ (stock at the period start + units added in the period), from
  R4 stock movements. Days of stock left = stock ÷ average daily units over the last 28 days.
- Delivery stages: accept = paid → accepted; dispatch = accepted → dispatched; deliver =
  dispatched → delivered; median and slowest 10% (90th percentile). On time = delivered by
  the end (Lagos) of the quoted ETA's last day, counted from dispatch (pickup excluded; R5
  orders now keep `etaDaysMax` and `confirmedBy`).
- Buyer areas: state and LGA of the delivery address only; pickup orders counted apart.
- Lost sales (estimated) = days sold out in the period × the item's average daily units in
  the 28 days before it sold out × its price.

**Mock.** A new busy physical seller, **Kemi Threads** (Kemi, `0809 888 0000`), with about 12
months of deterministic history generated straight into the same R5 order records, F6 orders,
F7 entries and R4 stock movements (rebuilt from the seed, not saved), so her R5 seller orders
and F7 Earnings show the same orders. Adaeze is unchanged: before "Add sample orders" she is
the empty state (physical products, no physical orders). A consistency test recomputes every
exact metric from the raw records for every range.

**Metrics (step 3).** 34 `px_*` metrics in the F11 catalogue (module R6, flag
`vendorAnalytics`), by section: Sales (physical) gross, item sales, net earnings, orders,
units, AOV, items per order, delivery fees, top seller (value + `label`); Products & stock
stock-outs, low on stock (a snapshot), sell-through, sales missed while sold out
(estimated); Customers & areas buyers, repeat buyers, repeat rate, top state; Sources &
links orders from your links, share from your links, link clicks (estimated), click to order
(estimated); Returns requested, return rate, refunded; Delivery time to dispatch (median),
on time, failed attempts, confirmed by buyers; Cart add to cart (estimated), carts not
checked out (estimated), checkouts not paid. Physical Overview default: gross, orders, units,
AOV, repeat rate, share from links, return rate, on time (only while the flag is on). CSV
export adds physical columns (estimated ones say so) while the flag is on.
`packages/mocks/src/__tests__/r6-consistency.test.ts` recomputes every exact metric from the
R5 records, F7 entries and stored attribution for today, yesterday, 7d, 30d, 90d, 12m, all and
two custom ranges, checks revenue by source adds up to gross, and checks a live order.

**App and web tags (step 4).** The app keeps the last tagged link (utm_* / `nxl`) in secure
storage (`features/attribution/attribution-store.ts`, survives a restart; a newer tag replaces
it), posts its click once with the public site path (`/store/x` → `/x`), and sends
`attribution` (click id, tag, time, entry screen) with cart adds, physical checkout and
POST /v1/orders. The public pages post the click themselves (platform `web`, only on tagged
store and product pages) and "Open in app" carries the tag and the web's click id (`nxc`), so
the app keeps it without counting the click twice. The web has no flag logic (the server
decides); with `vendorAnalytics` off the app ignores tags. The share sheet tags every target
(WhatsApp, Instagram, TikTok, X, copy, QR, Share link) and shows "Make a tracking link" only to
the store's owner. Tracking links: `/seller/links` (list, Archived tab, create sheet) and
`/seller/links/[id]` (copy, QR, server's numbers and chart summary, archive).

**Sections (step 5).** The seven sections live in the F11 `SectionScreen` (blocks in
`features/analytics/physical-blocks.tsx`), listed under "Physical orders" above "Whole store"
on the overview; stores without physical products keep one "Sections" list. Each has the
server's tips on top. "All products and variants" is the F11 products table with
`scope=physical` (stock and days left sort lowest first by default). Areas stop at local
government level. The 90th percentile is worded "9 in 10 within". Low stock is today's figure,
so its detail links to inventory instead of drawing a chart. A physical product's analytics
page shows stock and variants in place of "How buyers use it".

**Out of scope.** A separate dashboard, a map or any new library, real rollups or a backend,
a short-link domain, multi-touch or cross-device attribution, ad pixels, editing tracking
links, automatic restocking, admin views of attribution, physical sections for digital-only
sellers (their orders still get attribution stored).

## 2026-12-21 — R11: reviews and verification badges (contract)

Owner's brief (R11), plan approved 2026-12-21: "Approved, use your suggestions, Verified
replaces Tier 1, use Expo cloud simulators". Built dark behind `reviews` (already in the flag
list; it now covers the whole review feature, not only the notifications) and a new
`sellerBadges`. Both off. All endpoints are **proposed** (tags `Reviews`, `Badges`, `Admin`).

**Hard rules (spec R11 card).** Only verified purchasers review: one review per completed order;
a refunded order can't review. No incentives tied to rating: the app never offers anything for
a review, and every prompt is the server's neutral words ("How was it?"; a source scan forbids
reward or "5 stars" wording). Averages, counts and distributions are calculated and cached on
the server (recalculated within a minute of any change); the app never calculates them (a
source scan checks `features/reviews`). Sellers reply and report but never edit or delete a
buyer's review. Badges are awarded by the server only.

**Verified replaces Tier 1 (supersedes 2026-12-08).** With `sellerBadges` off, `verified` stays
the identity Tier 1 badge. With it on, `StoreSummary.verified` means the R11 **Verified seller**
badge: the nightly job finds sellers who meet the criteria, an admin approves. Identity tiers
are never a public badge on their own.

**Defaults (approved, not final; all server-side).**

- R1 "completed" for reviews: digital = the content was opened or the hold period ended
  (3 days), whichever first; physical = confirmed (by the buyer or auto-confirm); services (R9,
  not built) = released; a bundle = one review per bundle order. Tips and memberships aren't
  reviewable.
- R2 refunded after a review: hidden from the public and removed from the average; the author
  sees "Hidden because the order was refunded".
- R3 review window 60 days from completion; edit once within 7 days of posting; delete any time
  (the order can't be reviewed again).
- R4 text optional; when present 10–1000 characters, screened against the F12 screening words
  (a match holds it for a moderator: status `held`, not public). Replies 1–1000, screened
  (TEXT_NOT_ALLOWED).
- R5 up to 3 photos, physical orders only (uploaded through the uploader, `kind: evidence`).
- R6 the average shows from 3 reviews; below that "Not enough reviews yet" (cards: "New").
- R7 Verified criteria: identity Tier 1, at least 90 days on Nexa, at least 20 completed sales,
  dispute rate under 2% over 90 days, no strikes in 90 days; then an admin approves.
- R8 removal: automatic on a strike or an identity tier drop; a dispute rate of 5% or more sends
  the badge to an admin; an admin can revoke with a reason. The seller sees the server's notice,
  never the admin's reason.
- R9 "100+ sold": automatic while completed, non-refunded sales are 100 or more; removed below.
- R10 rate limits: 10 reviews per buyer per day; 5 reports per user per day. Bombing alert: 5 or
  more one-star reviews on one product within an hour from accounts younger than 14 days (admin
  can hide them all or dismiss).
- R11 sorts: recent, highest, lowest (no "most helpful", no helpful votes).
- R12 flags: `reviews` + `sellerBadges`.

**Badge priority (cards: at most two, the server picks).** Verified seller → Student · UNILAG
(R7, when merged) → 100+ sold → Affiliate (R8) → Earner level (R12). The store page shows all,
each with a tap explainer.

**Self-review (fake reviews).** The server blocks a buyer whose account is linked to the store
owner (same phone, a device id seen on both, or the same payout bank account): CANNOT_REVIEW_OWN.
The mock keeps these signals in `packages/mocks/src/reviews/signals.ts` so R8 (referrals,
not built) can reuse them.

**Proposed endpoints.** Buyer: `GET /v1/orders/{id}/review-eligibility`, `POST /v1/reviews`,
`PATCH/DELETE /v1/reviews/{id}`, `GET /v1/me/reviews` (with `waiting`). Public:
`GET /v1/products/{id}/reviews`, `GET /v1/stores/{slug}/reviews` (sort, stars, cursor; the
summary on every page). Seller: `PUT /v1/reviews/{id}/reply`, `GET /v1/seller/reviews`
(all/unreplied/low), `GET /v1/seller/reviews/{id}`. Anyone signed in:
`POST /v1/reviews/{id}/reports` (fake, offensive, off_topic, personal_information,
conflict_of_interest). Badges: `GET /v1/stores/{slug}/badges`, `GET /v1/me/badges`. Analytics:
`GET /v1/analytics/reviews` (record metric, not money). Admin: `/admin/v1/reviews` (+ keep, hide,
remove, restore), `/admin/v1/review-alerts` (+ hide-all, dismiss), `/admin/v1/badges` (+ approve,
reject, revoke), `POST /admin/v1/badges/run`, `GET/PUT /admin/v1/badge-criteria` (super-admin).
Fields: `rating` (RatingCompact) on ProductSummary and StoreSummary, `ratingSummary` on Product
and Store, `badges` (at most two) on StoreSummary. Search: `minRating` and sort `rating_desc`.
Error codes: NOT_A_VERIFIED_PURCHASE, ORDER_NOT_COMPLETED, ORDER_REFUNDED, ALREADY_REVIEWED,
REVIEW_WINDOW_CLOSED, EDIT_WINDOW_CLOSED, RATE_LIMITED, TEXT_NOT_ALLOWED, CANNOT_REVIEW_OWN,
ALREADY_REPORTED. Notification events: `review` (seller), `review_request` (buyer, at most one
reminder), `review_reply` (buyer), `badge_update` (seller); targets `review`, `my_review`,
`review_order`, `badges`. Explainers `reviews` and `verified_badge`. Admin sections `reviews`,
`badges`; permissions `reviews.view`, `reviews.moderate`, `badges.view`, `badges.decide`,
`badges.criteria`.

**Modules not built yet.** R10 For You: the rating fields are there for its scoring; nothing
else is built (the owner's reminder stands). R9 services: the "released" rule is recorded only.
R7 Student and R8 Affiliate badges: codes reserved, shown when those modules land.

**Not built.** Any review incentive, AI fake-review detection, a real nightly job (the mock runs
it from Dev settings, the admin panel and "Advance time"), helpful votes, reviews for tips or
memberships, turning the flags on.

**As built (2026-12-22).**

- Cards show a rating only once the server sends an `average`; below the minimum they show
  nothing (not "New"). Below the minimum the web shows the reviews but no average, and JSON-LD
  has no `aggregateRating` or `review`.
- The web shows the latest 5 reviews, read only. Writing, reporting and "see all" are in the app.
- The app's 1,000-character limits are a typing aid only; the server validates.
- The rating chart labels its first and last week; every week is in "View as table".
- Badge explainers carry no numbers, because a super-admin can change the criteria. The label
  "100+ sold" is fixed text: change it too if its threshold ever changes.
- Admin: moderators and super-admins act; support only views; finance has neither section.
  Only a super-admin changes the criteria. Nobody can edit a review.
- **Dev settings in release builds.** The EAS profiles `screenshots` and `screenshots-simulator`
  keep Dev settings (`EXPO_PUBLIC_DEV_TOOLS`), for screenshots on Expo's cloud simulators.
  `config.devTools` also needs mock mode, so a production build never has them, and
  `nexahub://dev/…` links from outside still open only in development builds.

## 2026-12-21 — R5: physical orders, WhatsApp updates and delivery (contract)

Owner's brief (H10–H12), plan approved 2026-12-21: "Approved, go with all your defaults and
start Part A". Built dark behind three flags: `physicalOrders` (cart, checkout, orders,
vendor inbox), `courierDelivery` (courier quotes and booking, Part B) and
`whatsappOrderMessages` (opt-in and templates, Part B). All endpoints are **proposed** (tag
`PhysicalOrders`). Money goes through the existing F6 (pay), F7 (earnings, release) and F8
(refunds) code; every amount (items, delivery fee, courier quote, total, refund) comes from the
server, and the app does no money, quote or stock maths.

**Split.** Part A: contract, mock (cart, addresses, quotes for pickup and seller delivery,
15-minute holds, the state machine, a manual provider, accept-window and auto-confirm timers,
release in F7, Dev settings), buyer cart → checkout → tracker → "I've received it", vendor
inbox and actions, notifications, screenshots; then stop for the owner's review. Part B:
courier adapter (mock provider), tracking events, booking-failure fallback, returns end to
end, disputes, WhatsApp (opt-in, vendor number with OTP, wa.me, template log), admin, the
physical trust sheet.

**Proposed endpoints.** Cart `GET/DELETE /v1/cart`, `POST /v1/cart/items`,
`PATCH/DELETE /v1/cart/items/{lineId}`; addresses `/v1/me/addresses(/{addressId})`;
`POST /v1/cart/delivery-quotes`; `POST /v1/checkout/physical` (Idempotency-Key); buyer
`POST /v1/orders/{id}/confirm-received`, `GET/POST /v1/orders/{id}/return`; vendor
`GET /v1/me/sales/physical?tab`, `/{id}` and `/accept`, `/decline`, `/pack`,
`/courier-quotes`, `/dispatch`, `/tracking-updates`, `/mark-delivered`, `/confirm-pickup`,
`/return/{action}`; WhatsApp `GET/PUT /v1/me/order-updates`, `GET/PUT /v1/me/store/whatsapp`,
`POST /v1/me/store/whatsapp/verify`; admin `/admin/v1/physical-orders(/{id}(/{action}))`,
`/admin/v1/couriers`, `/admin/v1/whatsapp-messages`. Orders reuse `Order` with
`type: physical` and `Order.physical` (stage, status line, release, `can` flags, Buyer
Protection, hold expiry); the vendor sees `SellerOrder` with its own `can` flags.

**State machine** (Part 5 states exactly): pending → paid (server verifies the payment);
pending stays pending and closes on a failed payment or when the 15-minute hold ends (stock
released). paid → refunded (declined, or not accepted in time). paid → accepted ("packed" is a
sub-step) → dispatched (courier, seller delivery or pickup) → delivered (courier event, or the
seller for their own delivery). Pickup: the 6-digit code makes it delivered and confirmed in
one step. delivered → confirmed (buyer, or automatically): **money is released only here**.
confirmed → returned → refunded; dispatched → returned (returned to sender) → refunded;
dispatched/delivered → disputed → confirmed or refunded (Nexa decides).

**Defaults (not final; the owner can change any):**

- R5-1 Courier delivery auto-confirms 3 days after the delivered event.
- R5-2 Seller delivery auto-confirms 5 days after the seller marks it delivered.
- R5-3 The seller has 24 h to accept (reminder at 12 h); then it is cancelled and fully refunded.
- R5-4 Returns: within 7 days of delivery, only wrong item, damaged, or not as described;
  the seller pays return delivery; a return after release posts a reversal in F7.
- R5-5 The delivery fee is refunded too when the seller is at fault.
- R5-6 Pickup is confirmed with a 6-digit code the buyer shows.
- R5-7 WhatsApp order updates are off by default; the phone number is prefilled.
- R5-8 The vendor's WhatsApp number must be verified with an OTP.
- R5-9 Delivery quotes expire after 15 minutes (`QUOTE_EXPIRED` returns fresh quotes); stock
  is held only when the order is created (15 minutes, then released).
- R5-10 Exactly three phone exposures: the seller's number in the wa.me link; the rider's
  phone shown to the buyer; the buyer's phone and full address shown to the seller after
  Accept. Chat scans keep forbidding numbers everywhere else.
- R5-11 R4's in-app "Message the seller" stays, plus WhatsApp; no order-scoped chat (the
  order timeline with notes, and wa.me).
- One seller per cart (`CART_DIFFERENT_SELLER` → the app asks to switch); buyers can't cancel
  after paying; no partial refunds, cash on delivery, campus pickup or labels.

**Mock (step 2, `packages/mocks/src/physical/orders.ts`).** Defaults, not final:

- The platform fee (the one rule in `orders/fees.ts`) is taken on the **items only**; the
  delivery fee goes to whoever delivers (the seller for seller delivery). The order's price is
  items + delivery; the seller's net is the price minus the fee.
- A paid physical order is a held sale in F7 (`pending`, `availableAt: null`,
  `releaseLabel`); it becomes available only at `confirmed`. A refund before release settles
  the sale and its refund together (they net to zero in Available). The ledger property test
  covers held, released and refunded physical sales.
- The accept window, reminder, hold expiry and auto-confirm run on the earnings clock (Dev
  "Advance time"). The R4 reservations now use the same clock.
- No physical order fixtures at reset (they would change existing Earnings and order-list
  figures). `seedPhysicalOrders()` makes five sample orders (Chidi buys from Adaeze, one per
  stage: `ord_px_paid`, `_packing`, `_dispatched`, `_delivered`, `_confirmed`) through the
  real flow, for Dev settings, the screenshots and the notification samples.
- Physical orders are hidden from `GET /v1/orders` while `physicalOrders` is off.
- Part A gives `COURIER_BOOKING_FAILED` for a courier dispatch; return, WhatsApp and admin
  endpoints come with Part B.

**App (steps 3–5, Part A).** Defaults, not final:

- Product page with the flag on: "Add to cart" in the content, "Buy now" in the thumb zone
  (adds, or reuses the line, then checkout). A product the server says can't be bought shows
  its `purchase.reason`. A cart from another store opens "Start a new cart?" (replace).
- Checkout is two steps (`StepProgress`): delivery (saved addresses or a new one, the server's
  quotes; an unavailable option stays visible with the server's reason), then pay with the
  hold countdown ("Items held for you: m:ss", from the server's `holdExpiresAt`). When it runs
  out the screen says nothing was charged and offers the cart. Paying is F6 (`payAndOpenCheckout`,
  the status screen); a paid physical order counts as ready (it is never `fulfilled`), and the
  app asks for the cart again.
- The buyer's tracker and the seller's order show the server's `stage` with words and an icon
  (`physical-checkout/stage.ts`); every action button comes from `can`.
- Seller: Store tab → Orders (`/seller/orders`, tabs with the server's counts) →
  the order (`/seller/orders/[id]`). Accept and dispatch send one idempotency key per attempt.
  Sheets show the server's refusal inside the sheet (a sheet covers the toasts).
- Earnings rows and the sale detail show the server's `releaseLabel` for held sales.
- Copy for all of this is proposed (`features/cart/copy.ts`, `physical-checkout/copy.ts`,
  `physical-sales/copy.ts`) for the owner to change.

**Part B, step 1: contract additions and mock (defaults, not final; owner's review owed).**

- Contract additions (proposed): `POST /v1/orders/{id}/return/escalate` (the buyer asks Nexa
  after a decline), `POST /v1/orders/{id}/problem` (`not_received`, `damaged_late`, `other`),
  `PhysicalOrderInfo.can.escalateReturn` and `problem`, timeline event `problem_reported`,
  `Explainers.physicalTrustSheet` ("How buying things works", null while off), admin section
  `physical_orders`, audit target `order`, and `AdminPhysicalOrder.problem/release/can`. Rule
  numbers in `rules.ts`: `RETURN_RESPOND_MS` (48 h), `RETURN_ESCALATE_DAYS` (3),
  `RETURN_PHOTOS_MAX` (5), `PROBLEM_WINDOW_DAYS` (30).
- **Courier adapter** (`packages/mocks/src/physical/courier.ts`): the orders mock talks only to
  `CourierProvider` (quote, book, tracking); one mock provider, "Mock Express" (Standard
  everywhere, ₦3,000 in the same state / ₦6,500 across states; Express same day ₦4,500, same
  state only). With `courierDelivery` on, courier quotes join pickup and seller delivery for any
  delivery address (the seller doesn't opt in yet). A provider that is down gives no courier
  quotes and records the error for the admin page.
- **Who gets the courier fee (money question).** The buyer pays it with the order; Nexa pays
  the courier, so it is kept out of the seller's net (`fee` = platform fee on the items +
  courier fee, so `sellerNet` = items − platform fee). Earnings show it inside the fee line for
  now; a separate "Courier" line needs a new earnings field. Owner to confirm.
- **Booking.** Courier orders can only be sent by courier (`can.dispatch: ['courier']`). The
  seller re-quotes (`courier-quotes`, the buyer's service first) and books with that quote. A
  failed booking (or the provider down) adds `courier_booking_failed` to the timeline and lets
  the seller use their own rider (`['courier', 'self']`); the money doesn't change (open
  question: should the seller get the courier fee then?). Seller-delivery orders stay
  self-delivery only.
- **Tracking.** The provider's steps arrive on the clock (picked up 2 h, in transit 6 h, out for
  delivery 20 h, delivered 26 h after booking; the real server polls or takes webhooks); the
  courier's "delivered" starts the 3-day auto-confirm (R5-1). Dev: next step, return to sender
  (full refund, stock back), provider down, next booking fails.
- **Returns.** Allowed while delivered or confirmed, within 7 days of delivery, once per order,
  with 1–5 photos (F8 evidence uploads, claimed for the return) and a note up to 500. Opening one
  pauses auto-confirm and keeps the money held. The seller has 48 hours: approve (the server's
  instructions; the seller pays the return delivery, R5-4) or decline with a reason (5–280); no
  answer escalates by itself. "I got it back" refunds the whole total (items + delivery, R5-5,
  no partial refunds) through F7: before release the sale and refund net to zero; after
  release the refund comes off earnings (`release: reversed`). No automatic restock (the
  seller adds stock if it can be sold again). After a decline the buyer has 3 days to ask
  Nexa; otherwise the return closes and the order confirms.
- **Report a problem.** F8's dispute reasons are about digital files and F8 only takes
  paid/fulfilled orders, so physical problems are their own small flow: while sent (not
  pickup) or delivered ("never arrived", "something else"), or 7–30 days after delivery
  ("damaged after the return window"). It pauses auto-confirm, keeps the money held, and puts
  the order in front of Nexa ("needs Nexa"). The order timeline carries the notes.
- **Nexa decides** in the admin panel (`disputes.view` to see; `disputes.decide` to act,
  support and super-admin): force-confirm (release, close the return or problem) or refund in
  full (stock back only if it never left the seller). Reason and `expectedVersion`, audited.
  The admin view has no address, phone or pickup code.
- **WhatsApp** (`whatsappOrderMessages`). The buyer's setting (`/v1/me/order-updates`) is off
  by default (R5-7); ticking it at checkout opts that order in and is kept for next time.
  Templates (order confirmation and payment receipt on payment, dispatch on sending) are logged
  for the admin page with the number masked; the mock marks them delivered, or failed when
  Dev "WhatsApp down" is on. The store's number: `PUT /v1/me/store/whatsapp` sends a code (mock
  `123456`, 5 tries), masked until verified; once verified it shows on the product
  (`PublicPhysical.sellerWhatsapp`) and the order for the wa.me link. The app never sends
  WhatsApp messages.
- Notifications: the seller gets `return_requested`; other return, problem and courier news uses
  `physical_order_update` (buyer or seller).

**Part B, steps 2–4: app and admin (defaults, not final; owner's review owed, including money).**

- **Buyer.** Checkout shows the courier options like any other (the server's price and ETA),
  a WhatsApp updates switch (off by default) and "How buying things works" (also before the
  first physical buy, once, like F6's trust sheet; `sheet:how-physical-buying-works` in
  `seen`). The order screen shows the courier and tracking number (Copy), the return card
  (status with icon and words, reason, note, photos never cached, the server's instructions,
  the decline reason, the refund), "Ask Nexa to decide" after a decline, "Report a problem"
  with the kinds the server allows now, and "Chat on WhatsApp" when the store has a verified
  number (also on the product page). "Return it" opens `/orders/[id]/return` (reason, 1–5
  photos through F8's evidence picker, note). Profile → Notifications → Order updates holds
  the WhatsApp setting.
- **Seller.** Send it → Book a courier asks the server for fresh prices and books the chosen
  one; a refusal shows the server's message and the order is asked again, so the own-rider
  option appears when the server allows it. Returns: Approve (footer), Decline (reason, in a
  sheet), "I've got it back" (sheet; the server refunds in full). `/seller/whatsapp`: the
  store's number with a code check (OTP boxes), change or remove; a Store dashboard link
  behind the flag. The status line for courier orders now asks to book the courier.
- **Dev settings.** Courier down, fail the next booking, the next tracking step and return to
  sender per order, WhatsApp down. "Add sample orders" also adds `ord_px_courier` (packed,
  needs `courierDelivery`) and `ord_px_return` (a return waiting for the seller).
- **Admin.** "Physical orders" (support, finance, super-admin): list (stage, needs Nexa, the
  money line in Nexa's own words), the "needs a decision" filter in the URL, order detail
  (problem, return with photos, timeline, audit link), Release to the seller / Refund the
  buyer in full through `ReasonDialog` (refund also asks for the typed order number) only when
  the server's `can` says so; the courier adapter's health and the WhatsApp log (masked).
- **Copy for the owner** (proposed, all in `copy.ts` files): "How buying things works" (four
  points, server text), the return and problem words, "Order updates on WhatsApp… Off unless
  you turn it on", the seller's return and WhatsApp-number words.
- **Still open (money):** who keeps the courier fee, and whether the seller gets it when they
  fall back to their own rider; a separate "Courier" line in earnings needs a new field.

**Couriers.** No real courier API in R5. Candidates for the adapter behind the server:
Shipbubble, Terminal Africa, Kwikpik (Kwik is out). Part B builds a mock provider only.

**Contract changes to existing types:** `OrderType` gains `physical`; `OrderStatus` gains
accepted, dispatched, delivered, confirmed, returned; 20 new timeline events (accepted,
declined, packed, dispatched, delivered, funds released, returns…); `Error.details` gains
`storeName` and `quotes`; `EarningsTransaction.releaseLabel`; `DeliveryArea.lgas`;
`PublicPhysical.purchase` and `sellerWhatsapp`; notification target `physical_sale`; five
notification events (`physical_order_new`, `physical_accept_reminder`,
`physical_funds_released`, `physical_order_update`, `return_requested`) in the catalogue.

## 2026-12-21 — R4: physical products (front ends, mock, admin)

Built dark behind `physicalProducts` (app, mock, web, admin; Dev settings → Flag: Physical
items). Steps 2–8 of the approved plan; screenshots `docs/screenshots/r4/`, listing time
`docs/r4-listing-timing.md`. Awaiting the owner's review.

- **Listing** (`features/physical`): four steps (Photos → Details → Delivery → Publish) with
  `StepProgress`, saved on every Next. Photos are shrunk on the phone (R4-8), uploaded through
  the `Uploader`, reordered with arrows and Make cover (no drag library); the camera asks with
  our card first. The suggestion card fills nothing until Use this. A publish error from the
  server sends the seller to the step that needs fixing (`COVER_REQUIRED` → Photos).
- **Sizes and colours** on their own screen (`/seller/products/[id]/variants`): presets, a row
  per pairing with stock and an optional price; `STALE_VERSION` shows a notice and Reload.
- **Inventory** (`/seller/inventory`, Store tab link): the server's filters and counts; one
  item's history; Change stock sends the expected count and one idempotency key per attempt
  (`STOCK_CHANGED` shows the server's current count). The `inventory` notification target
  opens the item.
- **Buyers**: photo gallery with zoom (gesture-handler and Reanimated, already installed),
  the server's availability badge, variant chips (sold-out pairings come from the server),
  "From ₦X", Notify me when back (guests get the new sign-up reason `restock`), delivery
  options and "Message the seller"; ordering is R5. Cards show From and stock badges. Search
  filters What kind / In stock only / Delivers to; Home draws `physical_new` and
  `physical_trending`.
- **Contract change:** the `product` notification target id is now `storeSlug/productSlug`
  (the app needs both to open a product; used by `back_in_stock`).
- **Web**: the product page shows photos, availability, options and delivery, and asks
  buyers to message the seller in the app; JSON-LD offers say InStock / LimitedAvailability /
  OutOfStock.
- **Report this listing** (owner, 2026-12-21: "Yes, add Report this listing"): a quiet button
  under the store card on a physical product page (the page has no ⋯ menu), hidden on your
  own listing; guests get the new sign-up reason `report`. The sheet sends `POST /v1/reports`
  with the product id and one of: fake or counterfeit, photos copied, looks like a scam, not
  allowed or offensive, something else (optional note). No new endpoint.
- **Admin**: reports for `counterfeit` and `copied_photos` offer Remove and strike (moderators;
  the listing goes back to unpublished with a note, the seller gets a strike, shown on the
  user page); the report shows the product's stock read only (moderation or reports view;
  finance cannot).
- **Owed / open:** the listing time on a real mid-range Android (estimate 45–75 s on the fast
  path). What strikes lead to (warning,
  suspension) is still the server's rule to decide. The mock suggestion is canned (it can
  suggest "Human hair wig" for a tote bag): the real vision model is server work.

## 2026-12-20 — R4: physical listings, variants and stock (contract)

Approved plan (owner, 2026-12-20: "Finish R3 Part B first, then R4 as recommended"). Spec R4
(H1–H9): a vendor turns a WhatsApp catalogue into a store in about two minutes. All endpoints
**proposed** (tag Physical), behind the existing `physicalProducts` flag; R5 (orders,
WhatsApp, delivery) will get its own `physicalOrders` flag. Not built: ordering, checkout,
delivery, WhatsApp, on-device AI, real stock locking (the mock fakes the 15-minute reservation).

- **One Product model.** `kind: physical` and a new content mode `PHYSICAL` (nothing to open in
  the Library). Physical types are data in `GET /v1/product-types` (`kind: physical`), listed
  only while the flag is on; screens never name a type.
- **Categories (R4-6)** from `GET /v1/physical-categories`: Fashion, Hair & wigs, Beauty &
  skincare (cosmetics only), Phones & accessories, Electronics accessories, Home & living, Books,
  Arts & crafts, Thrift, Kids & baby, Sports gear. Not allowed (the server's `notAllowed` words):
  food and drink, drugs/medicine/supplements, adult. The admin prohibited list also applies
  (`CATEGORY_NOT_ALLOWED`, `PROHIBITED_CATEGORY`).
- **Photos (R4-8)**: up to 5 (`TOO_MANY_PHOTOS`), uploaded with `kind: photo` after the app
  shrinks them (1600 px long edge, JPEG 80%, 10 MB before shrinking). Order and cover with
  `PUT /v1/products/{id}/photos` (arrows and "Make cover", no drag library).
- **Suggestions** `POST /v1/products/{id}/suggestions`: the server's vision model, never the
  app. Filled in only when the seller taps Use; `SUGGESTION_UNAVAILABLE` never blocks listing.
- **Variants (R4-1, R4-7)** `PUT /v1/products/{id}/variants`: 2 option types, 10 values each,
  50 combinations (`VARIANT_LIMIT`, `DUPLICATE_VARIANT`); a variant may override the price
  (at least the minimum, `PRICE_BELOW_MINIMUM`); `priceFrom` tells the app to show "From ₦X"
  (the lowest price, chosen by the server). `expectedVersion` guards two editors.
- **Stock is the server's truth.** `GET /v1/me/inventory` (filters all/low/out, server counts),
  `POST /v1/me/inventory/{id}/adjust` (set or delta, reason, `expectedStock`, Idempotency-Key;
  `STOCK_CHANGED` with `currentStock`, `STOCK_NEGATIVE`), `GET …/movements`. Low stock at or
  below the threshold, default 3 (R4-3). Unpublished products keep their stock (R4-4).
  `reserved` shows checkouts holding stock (15 minutes, released if payment fails).
- **Buyers (R4-2, R4-5)** see `availability` (in stock, "Only N left" at or below the
  threshold, sold out), never exact counts above it. Sold-out products stay visible with
  "Notify me when back" (`POST/DELETE /v1/products/{id}/restock-alerts`).
- **Delivery options** (pickup, local delivery, nationwide; areas, fee, days, note): store
  defaults `GET/PUT /v1/me/store/delivery-defaults`, per product `physical.delivery`. Shown
  only; buying and delivering is R5. `sizeClass` (small … bulky) is for R5.
- **Search and Home**: `productKind`, `inStock`, `deliveryArea` (search already uses `kind` for
  products/stores); Home section types `physical_new`, `physical_trending` (unknown types are
  skipped by older apps).
- **Notifications**: `low_stock`, `out_of_stock` (seller, target `inventory`), and
  `back_in_stock` (buyer, target `product`); push and in-app only, never SMS.
- **Admin**: report reasons `counterfeit`, `copied_photos`; action `remove_listing` takes the
  listing down and records a strike (`AdminUserDetail.strikes`; what strikes lead to is the
  server's rule, not final). `GET /admin/v1/products/{id}/inventory` is read only.
- Mock: a concurrency test (100 buyers, 10 in stock, never oversold) and a launch-readiness
  note that the real API must use transactions with row locks.

**Owner, please check (small additions to the approved list):** `GET /v1/delivery-areas` (the
states and the FCT, needed by delivery options and the area filter), the `back_in_stock`
notification (needed by "Notify me when back"), and paths under `/v1/products/{id}/…` rather
than `/v1/me/products/{id}/…` to match the existing product endpoints.

## 2026-12-20 — R3 Part B: posts, drip, broadcast, subscribers (front ends)

Built dark behind `memberships` (posts, members, Home section) and `broadcast` (composer,
channels; needs `memberships`). Awaiting the owner's review with Part A.

- **Locks come from the server.** A locked post or file is a 403 (`NOT_A_MEMBER`,
  `TIER_TOO_LOW`, `CONTENT_LOCKED_UNTIL`, `SUBSCRIPTION_LAPSED`) whose `details` now carry
  `storeSlug` and `action` (`join`, `follow`, `rejoin`, `pay_now`, `sign_in`). The app draws the
  button the server names; it never works out tiers, drip dates or grace.
- **Never cached after access ends.** Post, file and channel queries use `staleTime 0`,
  `gcTime 0`, refetch on every open, keyed by viewer. The Home "From creators you support"
  section is never written to or read from the saved Home copy (also a privacy fix).
- **Files are view only** (R3-6): signed URLs through the access query, `useSecureScreen`,
  PDFs copied into a temporary reader file deleted on close, watermark on PDFs.
- **Broadcast is read only for fans** (no replies, comments or chat). Reach = members with
  access, grace included (R3-13). The confirm shows the server's count; if it changed
  (`RECIPIENTS_CHANGED`) the new count is shown and Send needs a second tap; one idempotency
  key per send. Link only, no image upload yet (proposed later).
- **Subscribers list**: first name or username only, never phone or email.
- **Explainers** `membership_renewals`, `grace_period`, `drip_content` from the server with its
  numbers (grace days, retry days, reminder days). Optional checklist item
  `membership_tier` while `memberships` is on. Announcements: memberships on the Store tab,
  broadcast on Messages.
- **Admin**: post and broadcast reports in Reports (kind filter); a moderator removes them with a
  reason; the creator sees a removed note, never the admin's reason.
- Not built: scheduled posts (R3-7), comments, broadcast images, real push for channels.
- Owed: the PDF reader on a real phone (web build screenshots only). Copy question: the grace
  line "Payment needed… Pay now" repeats on every post card while in grace; keep or show once?

## 2026-12-19 — R3: memberships, members-only posts, drip and broadcast (contract)

Approved plan (owner, 2026-12-19: "go with all your recommendations"). Built in two parts:
**Part A** (contract for all of R3; tiers; join; Manage, cancel, resume, change tier; renewals
with failures, grace and lapse; past-due recovery; Library Subscriptions tab; earnings and
analytics; notifications; admin memberships), then a stop for the owner's review; **Part B**
(posts and drip, fan Posts tab, attachment access, broadcast and channels, subscribers list,
"From creators you support" on Home, admin moderation of posts and broadcasts, explainers,
checklist item, announcements). **Money review needed before merging.**

Failed renewals are the normal case: every renewal screen, notification and banner is designed
for failure first (what happened, what still works, the one thing to do, by when).

**Proposed endpoints** (all `x-status: proposed`, tags Memberships and Broadcast):
`GET /v1/stores/{slug}/tiers`, `GET /v1/stores/{slug}/membership`; `GET|POST /v1/me/store/tiers`,
`PUT /v1/me/store/tiers/order`, `PATCH /v1/me/store/tiers/{id}`, `POST …/{id}/archive`;
`POST /v1/tiers/{id}/subscribe` (Idempotency-Key, `expectedPrice`); `GET /v1/me/subscriptions`,
`GET …/alerts`, `GET …/{id}`, `POST …/{id}/cancel|resume|pay|update-card|change-tier`,
`GET …/{id}/change-tier-preview`, `GET …/{id}/invoices`; `GET /v1/me/store/subscribers`,
`GET …/summary`, `PATCH /v1/me/store/membership-settings`; posts
`GET|POST /v1/me/store/posts`, `GET|PATCH|DELETE …/{id}`, `POST …/{id}/publish`,
`GET …/{id}/preview?as=&memberDay=`, `POST …/{id}/attachments`, `GET /v1/stores/{slug}/posts`,
`GET /v1/posts/{id}`, `GET /v1/posts/{id}/attachments/{attachmentId}/access`; broadcast
`GET|POST /v1/me/store/broadcasts`, `GET …/audience`, `GET /v1/me/channels`,
`GET /v1/channels/{slug}/messages`, `POST /v1/channels/{slug}/read`; admin
`GET /admin/v1/users/{id}/memberships`, `GET /admin/v1/subscriptions/{id}`,
`POST /admin/v1/subscriptions/{id}/cancel` (reason, `expectedVersion`, `when: period_end|now`;
permissions `memberships.view`, `memberships.cancel` for support, finance and super-admin).
Also: `OrderType` + `subscription` (with `Order.subscription`), `EarningsEntryType` +
`subscription`, notification events `renewal_upcoming`, `renewal_failed`, `grace_ending`,
`membership_ended`, `new_member` (flag `memberships`) and `broadcast` (flag `broadcast`),
targets `subscription`, `channel`, `post`, report targets `post`, `broadcast`. Error codes with
examples: ALREADY_SUBSCRIBED, CANNOT_SUBSCRIBE_SELF, TIER_ARCHIVED, TIER_LIMIT_REACHED,
PRICE_BELOW_MINIMUM, SUBSCRIPTION_LAPSED, NOT_A_MEMBER, TIER_TOO_LOW, CONTENT_LOCKED_UNTIL
(`unlocksAt`), RENEWAL_FAILED, PAYMENT_METHOD_REQUIRED, BROADCAST_DISABLED, plus
MEMBERSHIPS_UNAVAILABLE, PRICE_CHANGED, TIER_PRICE_CHANGE_CONFIRM and TIER_ARCHIVE_CONFIRM
(with `impact`), RECIPIENTS_CHANGED (`recipients`).

**States** (R3-1). Subscription: `pending` (joined, first payment not done; no access) →
`active` → `renewing` (charge in progress) → `active`, or → `past_due` (grace) → `active` when
paid, or → `lapsed` (no access). Cancel: `active` → `cancelled_active` (access to the end of the
paid period; `resume` undoes it) → `ended`. Re-joining after `lapsed` or `ended` makes the
member `active` with `reactivatedAt` (not a stored state). Access (`canAccess`, the server's)
for active, renewing, past_due and cancelled_active. Spec Part 7 mapping: past_due = past_due,
cancelled = cancelled_active, expired = lapsed or ended; no `paused` in R3. Invoice:
`pending`, `paid`, `failed`, `retrying` (`nextRetryAt`), `void`; kinds `first`, `renewal`,
`upgrade`. Every invoice is paid through an order of type `subscription` (F6 checkout,
idempotency, status screens; F7 earnings; F8 refunds).

**Rules (defaults, not final; the owner decides):**

- R3-2 Monthly billing only (no yearly).
- R3-3 A price change applies to new joiners; existing members keep their price until they
  change tier (the server confirms the impact first: TIER_PRICE_CHANGE_CONFIRM).
- R3-4 Upgrade now with a server-calculated charge (`change-tier-preview` → `chargeNow`);
  downgrade at the next renewal (`pendingChange`).
- R3-5 **Grace 5 days (default, not final; one constant in the mock).** Card: the provider's
  token is charged on the renewal date (server only; the app never sees card details), retried
  on grace day 1 and day 3. Bank transfer and USSD: reminders 3 days before, on the day and on
  grace day 3, each with a pay-to-renew link. "Grace ending" on day 4. Lapse right after grace.
- R3-6 Members-only attachments are view only in the F5 viewers (no downloads), asked for on
  every open.
- R3-7 No scheduled posts.
- R3-8 Refunds of membership payments go through F8 like any order (same window, full invoice
  price). Refunding the latest invoice ends access and stops renewals.
- R3-9 Archived tiers: members keep them, nobody new joins, tiers are never deleted; up to 3
  live tiers (TIER_LIMIT_REACHED).
- R3-10 One membership per creator (ALREADY_SUBSCRIBED: change tier instead).
- R3-11 Same fee rule as sales, shown through `/v1/fees/preview`; minimum ₦100 a month.
- R3-12 "Followers" visibility means followers and members.
- R3-13 Broadcast reaches members with access, including those in grace.
- R3-14 The public member count is on by default; the creator can hide it.

**Access.** A lapsed or ended member loses members-only content immediately; the app asks the
server on every open (F5 pattern) and never shows cached members-only content once access
ends. Drip: unlock = the member's latest start + N days, worked out by the server at read time;
the app shows only `access.state` and `unlocksAt`.

**Privacy.** Subscriber lists, notifications and admin views show first name or username only,
never phone or email. No buyer-to-creator DMs; broadcast is read only (no replies, comments or
chat).

**Flags.** `memberships` covers tiers, joining, Manage, renewals, posts, drip and the Library
Subscriptions tab (it replaces `subscriptionsTab`, retired when the tab is built). New
`broadcast` (needs `memberships`). The memberships announcement goes on the Store tab, the
broadcast one on Messages. Both off: no trace.

**Mock (step 2, `packages/mocks/src/memberships/`).** Rules in `rules.ts` (grace, retry and
reminder days, 3 live tiers, ₦100–₦500,000, `upgradeChargeKobo`: the price difference for the
part of the period left, rounded to the kobo; default, not final). Invoices are orders made by
the server (`orders.createSubscriptionOrder`, no POST /v1/orders); renewals charge the
provider's saved card in the mock (`chargeSavedCard`; Dev outcomes success, insufficient
funds, declined, bank one-time code failed, slow bank). The engine runs on the earnings clock
(Dev "Advance time") and catches up before every mock request. A paid renewal is told as the
catalogue's `renewal` event (not "order paid"). Earnings: entry type `subscription` (ledger
posting kind `subscription`, contract enum extended). Analytics: new money metric
`membership_income` (from the F7 entries, equal to Earnings to the kobo); `mrr` is now a
_record_ metric (members' own prices at the end of the period, a run rate, not money
received); `active_members` and `churn_rate` come from access spans (the placeholders are
gone). Fixtures: Adaeze's three tiers (Supporter ₦500, Standard ₦1,500, VIP ₦5,000) with
members in every state; Chidi past due with Adaeze (card, bank code failed) and active with
Study Smart (transfer); Ngozi lapsed; Tunde cancelled with time left. Tests:
`src/__tests__/r3-memberships.test.ts`.

**App (steps 3–5).** Creator: `/seller/memberships` (tiers in the server's order, reorder,
archive with the server's member count, the public-count switch) and `/seller/memberships/tier`
(the server's fee preview, PRICE_BELOW_MINIMUM, TIER_PRICE_CHANGE_CONFIRM shows the server's
impact first); a Memberships entry on the store dashboard. Fan: the creator page's Membership
section; `JoinSheet` (subscribe with the price seen and the method, then the same hosted
checkout, keys and status screen as F6; `MembershipWelcome` on success); Library →
Subscriptions (the `subscriptionsTab` flag is retired, `memberships` drives it); Manage
`/memberships/[id]` (asked fresh on every open; the notice's action is the one primary
button; Pay now, change tier with the server's preview and `expectedChargeNow`, cancel and
resume, update card on the provider's hosted page, payments with receipts). Past-due and
ended banners (`GET /v1/me/subscriptions/alerts`) on Home, the Library and the creator page:
Pay now opens the payment straight away. Dev settings → Memberships: flags, next card
outcome, Renew now, End grace. `MethodChoice` is shared with the buy sheet; the hosted
checkout helper accepts the card page (same allow-list). Tests: `app-tests/r3-*.test.tsx`
(iOS and Android).

**Admin (step 6).** `GET /admin/v1/users/{id}/memberships`, `GET /admin/v1/subscriptions/{id}`,
`POST …/cancel` (`when`: period_end or now; reason and `expectedVersion`; audited with the new
audit target type `subscription`, actions `subscription.cancel` and `subscription.end`). The
panel: a Memberships card on the user page and `/subscriptions/:id`. Mock tests in
`r3-memberships.test.ts`, panel tests in `apps/admin/src/__tests__/r3-memberships.test.tsx`.

**For the owner's review (money):** the upgrade charge rounds to the kobo, so a mid-month
upgrade can read ₦3,499.99 (screenshot 25): keep, or round to the naira on the server?
The editor's fee line says "per sale" (the shared F4 fee preview) and the tier list says "per
payment": pick one. Grace 5 days, card retries on days 1 and 3, reminders and the ₦100
minimum are defaults, not final. Admin "End now" does not refund (refunds go through F8).
Screenshots: `docs/screenshots/r3/`.

**Not built:** real recurring charges, provider tokens or card storage, DMs, replies or
comments, yearly billing, pause, scheduled posts, downloads of members-only files, retainers
(R9), and any fee, price, proration or date maths in the app. Part B (posts, drip, broadcast,
subscribers list, Home "From creators you support", post moderation, explainers, checklist,
announcements) comes after the owner's review of Part A.

## 2026-12-17 — Onboarding Phase 5: measurements, Dev Onboarding panel, Library report shortcut

Approved plan (owner, 2026-12-17, including the Library shortcut, P1). Screenshots:
`docs/screenshots/onboarding-p5/`.

- **Funnel events** (`lib/analytics.ts`, app analytics only, not `POST /v1/events`; the
  `EventType` enum is unchanged): `onboarding_step_viewed` (`welcome`, `phone`, `code`, `terms`,
  `intent`, `name`, `interests`, `launch_pick`, `launch_1`–`launch_3`), `account_verified`
  (`newAccount`), `onboarding_finished` (`next`: launch or home), `product_published`
  (`inLaunch`), `explainer_opened` (the deferred Phase 4 event: id and route pattern, never
  ids in the path), `tip_shown`, `tip_dismissed`, `report_problem_started` /
  `report_problem_sent` (`orderId`, `entry`: order, library_menu, other). Step ids and times
  only, no personal data (a test checks the phone, name and username never appear). The
  server works out durations; the app never judges a target. **Event names are a draft**
  until the analytics consent question is answered and there is a provider.
- A screen's "done" is the next screen's `step_viewed` (no separate `step_done` events), plus
  the milestones above.
- **Funnel log** (`lib/events/funnel-log.ts`): the last 60 funnel events, in memory only, for
  Dev settings. Never sent or used to decide anything.
- **Dev settings → Onboarding** (mock mode only, `features/dev/OnboardingDevTools.tsx`):
  - Reset onboarding: `MockOnboardingServer.resetUser(userId)` (no intent, answers, dismissals
    or seen sheets, nudges sendable again) plus this phone's tips. Checklist ticks stay: they
    come from store, product and payout state.
  - Jump to a step: Welcome (signs out), What brings you, Name and username, Interests (the
    auth store's `onboarding` flag on, then the route), Launch your store.
  - Switch person: a new person (random `+234 809…`, documents accepted like the sign-up
    step, lands on the first question), Amaka, Adaeze, Chidi.
  - Guidance queue: tips this session (of 2), cooldown left, what holds tips back, and the
    last screen's triggered tips with the first rule holding each back (`lib/guidance/debug.ts`,
    written by `GuidanceHost` in mock mode only; the rules are unchanged).
  - Funnel timer: the funnel log with seconds since the first event; Clear.
- **Library ⋯ → Report a problem** (proposed `LibraryItem.orderId`, null when no order granted
  the item): opens `/orders/[id]/report?from=library`. The server still decides eligibility.
  Taps from the Library: ⋯, Report a problem, a reason, Send = **4** (5 from Profile: Orders,
  the order, Report a problem, a reason, Send). The spec's "3 taps" counts from the order's
  Report button and still holds there; from the Library it is one tap more.
- **How to time the targets on a phone**: Dev settings → Onboarding → Clear the timer, then
  **Welcome (signs out)**, sign up with a new number and come back to the timer. Welcome to
  "Account verified (new)" is the 90 s target; for a seller, Welcome to "First product
  published (launch)" is the 5-minute one. **Still owed by the owner on a real phone.**

**Copy for the owner** (app words): "Report a problem" / "Refund or help with this order" in the
Library menu. The Dev panel's words are for testers only.

## 2026-12-17 — R2 front ends: app import flow, customers, invite, admin

Built dark against the mocks (steps 3–6). With every R2 flag off the app, the Store tab, the
fast path and the checklist look exactly as before. Screenshots: `docs/screenshots/r2/`.

- **App flow** (`features/imports`, routes under `/seller/imports`): start → upload (pre-signed
  PUT; the app never parses the file) → match columns and categories (first rows from the
  server) → the server's counts → run (poll every second; leave or cancel) → report. Every
  count, reason, summary, outcome and price text is the server's.
- **Report tabs** are labelled "Imported / To fix / Skipped": "Needs attention" did not fit a
  third of a 360 dp screen. The row badges still say "Needs attention". _Copy for the owner._
- **Finish your products** (`/seller/imports/[id]/finish`): the server's "X of Y ready to
  publish", what each draft misses (each opens the F4 editor at the server's step), select
  drafts, one price or category for many (`drafts/bulk`), Publish selected (`publish`, one
  idempotency key per tap) through the normal F4 checks. A suggested naira price is applied
  only when the seller taps "Use ₦…" (D7). The typed bulk price is read into kobo with
  `parseNairaToKobo` (the seller's input, as in the editor); the server checks the minimum.
- **Customers**: consent (the server's versioned words, DRAFT banner) comes first; asking for a
  customer upload without a consent goes to the consent screen. The report shows the seller's
  own list ("Only you can see this list") and Delete this customer list (confirm sheet).
- **Invite** (`/seller/imports/[id]/invite`, `importInvites`): the server's preview (sender
  "<Store> (via Nexa)", subject, body, unsubscribe line, recipient count) → a second consent in
  a sheet → send with `expectedRecipients` (the count the seller saw) → the server's result.
  It can be sent once; nothing is sent by the mock.
- **Entry points** (only while `imports` is on): Store tab card "Move from another platform";
  "Moving from another platform? Import a CSV" on the fast path's first screen, **for sellers
  who already have a store** (an import needs a store; a buyer starting the fast path makes
  the store first); optional checklist item `import_products` (contract enum + mock, done once
  a product import finishes, never counted in progress); notification target `import` opens
  the report.
- **Admin** (`/imports`, support and super-admin): list (status, kind, store or id in the URL),
  detail with counts and reason counts only, Cancel import through `ReasonDialog`
  (expectedVersion, audited `import.cancel`). The panel stays light only.
- Dev settings → Imports (R2): the three flags, a slow job (60 s) and what the mock "sent".

## 2026-12-17 — R2: moving from another platform, CSV only (contract)

Owner's brief and approval, 2026-12-17. Built dark behind `imports` (off), with sub-flags
`importCustomers` and `importInvites` (both off). Endpoints are all **proposed** (tag Imports;
the spec only names "imports" as an endpoint group).

- **Scope: CSV import only.** No connections to other platforms' APIs, no OAuth, no sign-in to
  other services, no file transfer from them. "Where is this file from?" only picks a column
  preset. Selar, Gumroad and Patreon presets are **unconfirmed** (`confirmed: false`, labelled in
  the app) until the owner supplies real export files; the Nexa template and detection always
  work. Would change: confirmed exports, then the spec's adapters (one per platform) behind the
  same interface.
- **Honest wording**: "Your listings in about a minute. Files you re-upload." Product files can't
  come across in a CSV; nothing promises a whole store in 60 seconds (spec R2 "Watch out for").
- **Always drafts**: every imported product lands as a draft and goes through the normal F4
  publish checks (prohibited category refused, screening words → review, rights declaration,
  asset ready, naira price ≥ ₦100), including "Publish selected" on the to-do list.
- **Money**: prices are parsed by the server only ("₦5,000", "N5,000", "5000", "$12.99", …). A
  non-naira price is never converted silently: the draft keeps `imported.originalPrice` and has
  no naira price until the seller sets one; the server may add a `suggestedPrice` labelled
  "Suggested from a recent rate. Check it." (fixed rates in the mock, never applied by itself).
- **Customers (NDPA)**: the seller confirms explicitly (versioned text, DRAFT until the lawyer
  approves, lawful basis recorded) before any customer CSV is uploaded, and again before invites
  are sent (`POST /v1/imports/consents`, single use, 30 minutes). Invites go in the seller's name
  with an unsubscribe line, always. Contact details are visible only to that seller (admins see
  counts, never contacts).
- **Endpoints (proposed)**: sources (presets + help), templates, consent text and consents,
  pre-signed CSV upload, start, get, preview, mapping, confirm, cancel, rows (preview before
  confirm, report after), report link (15 minutes), to-do list, bulk price/category, publish
  selected, invite (preview, send, result), public unsubscribe; admin list, detail, cancel
  (`imports.view`, `imports.cancel`; support and super-admin). `OwnProduct.imported` on imported
  drafts. Error codes: FILE_NOT_CSV, FILE_TOO_LARGE, TOO_MANY_ROWS, ENCODING_UNSUPPORTED,
  REQUIRED_COLUMN_MISSING, IMPORTS_DISABLED, IMPORT_IN_PROGRESS, CONSENT_REQUIRED. Added with
  the mock: `DELETE /v1/imports/{id}/contacts` (default 4: the seller deletes the list any time;
  counts stay, unsubscribes are kept so the people can't be emailed again).
- **Notifications**: `import_finished` ("Your import is ready: 47 drafts, 3 skipped") and
  `import_failed` (push + in-app, module R2, flag `imports`); target type `import`.

Approved defaults (owner, 2026-12-17; not final until the backend):

1. **Duplicates on re-import**: a row matching one of the seller's live products (same title,
   ignoring case and spaces) is skipped ("Already in your store"); one matching a draft from an
   earlier import updates that draft ("Updated the draft from your last import"); a second copy
   is never created.
2. **Cover images**: the server fetches public https image URLs (images only, 5 MB, no private
   addresses); a failure is "needs attention: add a cover". The app never fetches them.
3. **Past customers** get nothing automatic on Nexa: no access to products, only the optional
   invite email.
4. **Unused customer data** is deleted 90 days after the import; the seller can delete it any
   time.
5. **Membership-tier rows** are skipped ("Memberships aren't available yet") while R3 is off.
6. **Limits**: 500 product rows and 5,000 customer rows per file, 5 MB, one open import per
   kind per seller.
7. **Suggested naira price**: allowed, clearly labelled, never applied by itself; the app never
   calculates it.
8. **Unsubscribe**: a mock endpoint only; the public page waits for the email provider.

Mock server rules (step 2, `packages/mocks/src/imports/`; not final, for the owner to check):

- **Reading the file**: UTF-8 with or without a BOM, or Windows-1252 (Excel on Windows);
  UTF-16 → ENCODING_UNSUPPORTED; a spreadsheet (zip/xls bytes, whatever its name) →
  FILE_NOT_CSV. Comma, semicolon or tab, whichever the header row uses. Quoted fields may hold
  separators, quotes and line breaks. Empty rows are dropped; row numbers stay the
  spreadsheet's. Extra columns are ignored. Header words are matched by synonyms (after the
  source preset); the seller can change every match.
- **Prices**: ₦, N, NGN, naira, $, USD, £, €, a currency column, thousands commas, "5k";
  a semicolon file reads "5.000,00" the European way. Unreadable → skipped. Mock suggestion
  rates (not real): USD ₦1,600, GBP ₦2,000, EUR ₦1,750, rounded to ₦100, none if under ₦100.
- **Rows**: no type → guessed from the title, else "Ebooks and guides"; no category → the
  type's default; a category the server can't match → needs attention (the seller can choose
  one on the mapping screen, per value). A cover link that isn't public https is skipped
  (INVALID_URL, the brief's skip reason); one that can't be copied is needs attention. Titles
  over 80 and descriptions over 500 are shortened (needs attention). Every draft still needs
  its file ("Files you re-upload").
- **To-do list**: "ready" means only flagged words are left; flagged listings can be published
  and go to review, like any F4 publish.
- **Job**: an import waiting for review expires after 24 hours; cancel keeps the drafts already
  made. The app's mock runs a job over a few seconds so progress shows.

`importInvites` should stay **off at first launch** (no email provider; the consent text is a
draft).

## 2026-12-11 — R1 merged with Onboarding: one guidance system

Onboarding Phase 4 (on the default branch) and R1 both added announcements, explainers and a
seller checklist, with the same endpoint and schema names. Merged into **one system, the
Onboarding one**; R1's separate guidance endpoints are dropped:
`GET /v1/announcements?placement=`, `POST /v1/announcements/{id}/dismiss`,
`GET /v1/me/seller-checklist`, `GET /v1/explainers/{key}` (and their schemas, the Guidance
tag and the guidance mock server).

- **Announcements**: R1's cards are entries in Onboarding's list (`ann-tips` on the Store tab,
  now pointing at Tips settings; `ann-bundles` on My bundles; `ann-pwyw` in the product
  editor's price step), shown only while their flag is on and dismissed through
  `PATCH /v1/me/onboarding`.
- **Explainers**: `pay_what_you_want`, `bundles` and `tips_and_fees` join `GET /v1/explainers`
  only while their flag is on (the document's `version` changes with them). The worked example
  is now one server-written sentence ("For someone paying ₦1,500, our fee is ₦85 and you
  receive ₦1,415") instead of a table.
- **Checklist**: `tips`, `pay_what_you_want` and `bundles` are optional items in Onboarding's
  seller checklist, added only while their flag is on, marked `optional: true` and left out of
  the progress and "steps left" (proposed).
- The product editor keeps both: Onboarding's server minimum and fee "i" button, and R1's
  Fixed / Pay what you want choice.

## 2026-12-11 — R1 front ends: app, public web, admin panel

Built on the R1 contract and mock server below, still dark behind `tips`, `payWhatYouWant` and
`bundles`. Screenshots: `docs/screenshots/r1/` (README has captions). **Money change: the owner
reviews before merging.**

- **No trace with the flags off**: announcement cards, the seller checklist card and the Tips /
  Bundles links on the store dashboard only render while at least one R1 flag is on. The web
  shows only what the server returns (pricing labels, bundles), so it needs no flag logic.
- **Tip button only on the store page**: the user profile screen is still a placeholder, so the
  "creator profile" Tip button waits until profiles exist.
- **Bundle cover upload deferred**: there is no upload endpoint for bundle covers yet, so the
  builder shows the server's collage only ("Made from the covers of the first four items you
  picked"). The contract keeps `cover.mode: upload` for later.
- **Bundle links**: the web bundle page is `/bundle/{store}/{bundle}`, the same path as the app
  route, so universal links open the app. `bundle` and `supporters` are now reserved store names
  and app link routes.
- **Web mock flags**: in mock mode `MOCK_FLAGS=payWhatYouWant,bundles` turns flags on for the
  web's pretend server (read per request). The real server decides flags itself.
- **JSON-LD**: a pay-what-you-want offer uses the server's minimum as `price` plus a
  `PriceSpecification` with `minPrice`; a bundle is a `ProductCollection` with one offer and its
  items as `includesObject`.
- **Admin**: reported tip messages are a page linked from Moderation (`/moderation/tip-messages`),
  Hide / Keep with a reason and `expectedVersion`; hiding never changes the tip's money.
  Proposed: `LedgerPosting.order` (`LedgerOrderRef`: type, title, store, a bundle's items) so the
  ledger shows tip and bundle orders. The mock ledger filter now accepts the `tip` kind.
- **Fixes found while photographing**: disabled buttons now fade everywhere (the press
  animation's inline opacity overrode `opacity-40`); two PWYW fixture descriptions no longer
  say "Pay what you want" in seller text (it showed with the flag off).
- **Screenshots** were taken from the react-native-web build with Playwright (owner's choice,
  2026-12-10); a mock-only `window.__nexaNavigate` / `__nexaSetFlag` hook
  (`apps/mobile/src/mocks/web-navigate.ts`, web + mock mode only) drives them.

## 2026-12-11 — R1: tips, pay what you want and bundles (contract + mock server)

Release module R1 (A13, A14, K1, K2) is built **dark** behind three flags, all off by default:
`tips`, `payWhatYouWant`, `bundles` (app `defaultFlags` = admin flag catalogue). No real backend:
everything runs on `packages/mocks`. **Money change: the owner reviews before merging.**

Proposed endpoints (all `x-status: proposed` in `openapi.yaml`, tags Tips, Bundles, Guidance):
`GET /v1/stores/{slug}/tip-settings`, `GET /v1/stores/{slug}/supporters?month=YYYY-MM`,
`GET|PATCH /v1/me/tip-settings`, `GET /v1/me/tips/{id}`, `GET /v1/products/{id}/bundles`,
`GET /v1/stores/{slug}/bundles`, `GET /v1/stores/{storeSlug}/bundles/{bundleSlug}`,
`GET|POST /v1/bundles`, `GET /v1/bundles/candidates`, `GET|PATCH|DELETE /v1/bundles/{id}`,
`POST /v1/bundles/{id}/publish|unpublish`, `GET /v1/announcements?placement=`,
`POST /v1/announcements/{id}/dismiss`, `GET /v1/me/seller-checklist`, `GET /v1/explainers/{key}`,
`GET /admin/v1/tip-messages`, `POST /admin/v1/tip-messages/{id}/hide|keep`.
Changed: `POST /v1/orders` takes `type` (product | bundle | tip), `bundleId`, `amount` (PWYW and
tips) and `tip {storeSlug, message, visibility}`; `Order.item` is null for tips; products carry
`pricing` (fixed | pwyw with minimum, suggested, quick picks and the server's label).
New error codes: AMOUNT_BELOW_MINIMUM, AMOUNT_TOO_HIGH, TIPS_DISABLED, CANNOT_TIP_SELF,
MESSAGE_NOT_ALLOWED, BUNDLE_TOO_FEW_ITEMS, BUNDLE_ITEM_NOT_OWNED_BY_SELLER, BUNDLE_ITEM_NOT_LIVE,
BUNDLE_CANNOT_CONTAIN_BUNDLE, ALREADY_OWN_ALL (plus PRODUCT_IN_BUNDLE when a product in a bundle
is switched to pay what you want).

How it reuses what exists: a tip is an **order of type tip with no product**, paid through the
same F6 checkout (idempotency keys, hosted checkout, status screen). Paid tips post an earnings
entry of type `tip` (F7) and a `tip` ledger posting (F12 Part C), send `tip_received` (F9) and
fill F11's Tips received / Tippers metrics. A bundle order grants one entitlement per item
(grouped in the library); refunding it revokes every one (F8). PWYW charges the chosen amount
and the fee is worked out on that amount, in `orders/fees.ts` only.

Defaults (not final; owner to decide):

1. **Tip fee** = Part 9 #9 default, 5% + ₦10 on the creator's side (`tipFeeKobo`, the same rule
   as sales). Default, not final.
2. **Minimum** ₦100 for tips and PWYW (and PWYW minimum prices). **Cap** ₦500,000 per tip or
   PWYW payment (AMOUNT_TOO_HIGH), proposed against fraud and typos.
3. **Tip presets** ₦500, ₦1,000, ₦2,000, ₦5,000 (server's, same for every store for now).
   Tips are **off by default** for sellers; they switch them on in Tips settings.
4. **Tip refunds**: not by request in the app (a tip has nothing to be "substantially used").
   A double charge goes through Get help and the team; chargebacks follow F7 as usual.
5. **Tip messages** (≤280) go through the F12 screening words (MESSAGE_NOT_ALLOWED); a reported
   message lands in the admin moderation queue (Tip messages page) where it can be hidden.
6. **Top Supporters**: public tips only, ranks and names (first name or username) only, **no
   amounts**, per calendar month in Lagos time. Private tips never appear.
7. **Partly-owned bundle**: same price; the page says "You own 2 of 5" and that items already
   owned aren't charged separately; buying grants only the missing items. Owning all → ALREADY_OWN_ALL.
8. **Bundle item unpublished later**: past buyers keep it; a live bundle that drops below 2 live
   items is unpublished automatically (the seller sees why).
9. **PWYW products can't go in a bundle** (and a product in a bundle can't switch to PWYW).
10. **Bundle rules**: 2–20 of the seller's own live products, no bundles inside bundles; the
    server works out worth and "Save Y%". Cover: an auto-collage of up to 4 item covers by
    default, or an uploaded image.
11. **Flags off**: bundles 404, tip settings read disabled, PWYW products sell as fixed at their
    suggested price (so a switched-off flag never strands a listing).
12. **Guidance**: one announcement card per flag (sellers only, dismissible), optional seller
    checklist items ("Add a tip button", "Try pay what you want", "Make your first bundle")
    only while the flag is on, explainers with server-worked examples.

## 2026-12-11 — Onboarding Phase 4: buyer trust, tips and help

Built (awaiting the owner's review). All endpoints are **proposed** (`x-status: proposed`):
`GET /v1/explainers` (public), `GET /v1/announcements`, and the existing
`GET/PATCH /v1/me/onboarding`. No others.

1. **"How buying works" sheet** before a person's first Buy (also when they come back from
   sign-up with `?buy=1`). The text and the refund window come from `/v1/explainers`
   (`trustSheet`). "Got it, continue" goes straight to the buy sheet. Seen state is
   `seen: ['sheet:how-buying-works']` on the server, so a new phone doesn't repeat it. It can
   be read again from Help.
2. **Concept explainers**: one `InfoButton` ("i") opens one `ExplainerSheet` with the server's
   words and numbers. There are 8 explainers: fee, pending and available, payouts, refunds,
   tiers, Estimated, visibility, watermark. They sit on Earnings (3), the product editor
   (fee, who can see it), order detail, the verification hub, a metric's detail, the PDF
   reader and a file item.
3. **Guidance system** (`lib/guidance/rules.ts` decides, `lib/guidance/store.ts` holds the
   state, and `features/guidance` draws it), with no library:
   - Kinds: tooltip, spotlight, inline card and dot. The tips are server data (id, screen,
     target, trigger, kind, audience, flag, text).
   - Limits: 1 tip per screen visit and 2 per session. **Proposed: 60 s between tips.**
     A tip waits 600 ms for the screen to settle.
   - A floating tip never covers a sheet, toast or keyboard. No tip of any kind shows during
     sign-in, OTP, onboarding questions, checkout, payment status or identity verification.
   - Dismissed means never again: saved on the server, cached on the phone.
   - Any touch closes a tooltip. A spotlight dims the rest of the screen until "Got it".
   - Accessibility: the tip is announced, focus moves to it and back to its target, and it
     has a dismiss button. Reduce Motion gets a fade only, and the text grows with the
     phone's text size.
   - Sheets register themselves (`blockGuidance`).
   - Spotlight is used for 2 moments only: the first product and pending money.
4. **The 10 tips** of `docs/design/onboarding.md` §4c, with three changes:
   - `share-whatsapp-status` is an **inline card** inside the Share sheet. A floating tip may
     never cover a sheet.
   - The library tip no longer promises offline reading.
   - The pending tip says "Tap the i to see how it works" instead of opening the explainer
     for the person.

   People in the fixtures have every tip dismissed and the buying sheet seen (they are "past
   onboarding"). Help → Replay tips brings the tips back.

5. **Permission soft-asks**:
   - **Camera (identity documents):** our card first ("Use your camera … Your phone will ask
     next"), and the OS prompt only after Continue. Once the OS won't ask again: Open
     Settings, or "Choose a file instead". The component is `PermissionPrimer`, the same
     pattern as F9's push card.
   - **Photos: no soft-ask.** Store images, covers and the avatar use the system photo picker
     (iOS 14+, Android's photo picker), which asks for **no permission**. A card would only
     add a tap. This would change if we ever read the whole photo library.
   - Push is unchanged (F9).
6. **Empty states**: Library, Earnings, Orders, Analytics and Search already said what will
   appear and gave one next action. Messages gains one: "Find a store" → Discover.
   **Following has no screen of its own.** It is a Home section that the server leaves out
   when it's empty, so there was nothing to change.
7. **Announcements**: `AnnouncementCard` shows at most one card per screen. It shows only
   while the announcement's flag is on, and closing it is saved as `announcement:<id>`.
   Mock list:
   - tips (Store tab);
   - memberships (Messages);
   - leaderboards and the student marketplace (Discover).

   No carousels.

8. **Help and tips** (Profile → Help and tips, `/account/help`):
   - the 5 guides from the server (How buying works opens the trust sheet with "Close");
   - Replay tips;
   - Show setup guide (when it was hidden);
   - Contact support (**placeholder**, disabled, "Coming soon").
9. **Coming back**:
   - The checklist card shows the server's `leftLabel` ("2 steps left", null when done). The
     app never counts.
   - Two lifecycle events are in the F9 catalogue (mocked):
     - `draft_waiting` (push + inbox, at most twice: "Your draft is almost ready", then "Your
       store is one step from selling");
     - `setup_left` (inbox only, a seller with no store).
   - Both are in category "updates", which people can switch off. Never SMS. They are
     notification target `setup`.
   - The real worker runs them on day 1/3 and day 2. In the mock they run from Dev settings
     → "Run nudges now".
   - `PATCH restore` now also clears seen sheets (Dev settings → "Reset tips on this phone").

Deferred: the `explainer_opened` event (Phase 5, with the other measurements).

**Copy for the owner to approve** (app-owned words; all policy text comes from the server):

- Messages empty: "Your chats with sellers and buyers show up here. Start one from a store, a
  product or someone's profile." with the action "Find a store".
- Camera card: "Use your camera" / "To take a clear photo of your document. Nexa uses the
  camera only when you tap Take a photo. Your phone will ask next." Blocked: "Camera is off
  for Nexa" / "Turn on camera access in Settings to take a photo, or choose a photo or PDF
  from your files."
- Help: "Help and tips", "Replay tips: See the short tips again as you use the app",
  "Contact support: Coming soon. For now, report a problem from the order."
- Tip and explainer texts: `packages/mocks/src/onboarding/explainers.ts` (server data).

**Test note (not new in Phase 4).** A Jest file whose test has rendered Home doesn't exit on
its own. It was checked on the commit before Phase 4. The Phase 4 tests run with
`--forceExit`, one file per process. This is worth fixing separately: it slows the parallel
runs.

## 2026-12-11 — Onboarding Phase 3: seller fast path and setup checklist

Built (awaiting the owner's review):

1. **"Launch your store in 5 minutes"** (`/seller/launch`): one question, "What will you sell
   first?", with the product types as tiles (grouped as F4 groups them) and **Need ideas?**.
   A buyer who picks a tile accepts the seller agreement in the same sheet (F13), then carries
   on. Answers go to `PATCH /v1/me/onboarding` (`answers.firstProductType`, `answers.category`).
2. **One progress header** (`LaunchHeader`, `StepProgress`): Step 1 of 3 Your store → Step 2
   Your first product → Step 3 Share, with **Finish later** on steps 1–2 (the F4 draft is
   flushed first; lands on Home, where the checklist shows the next step).
3. **Store setup is one screen (D2)**: name prefilled from the person's name, link from the
   name, category from what they'll sell; bio optional; photos moved to Edit store and the
   checklist. Outside the fast path the same screen publishes and shows the F2 success.
4. **First product preset**: the draft is created with the chosen type and category, and the
   editor opens on Details (type picker skipped).
5. **Product ideas** come from `GET /v1/onboarding/product-ideas` (16 Nigerian examples in the
   mock: past questions, recipe ebooks, beat packs, CV and business templates, Lightroom
   presets, short video courses…); tapping one presets the type and category.
6. **After publishing**: the existing `SuccessMark` moment, then Step 3 Share with the
   server's `shareTips` ("Post it on your WhatsApp status…") and **Done** → Home.
7. **Setup checklist card** (`SetupChecklist`) at the top of Home, on the Store tab (with or
   without a store) and back via Profile → **Show setup guide**. Eight items from the server
   (`checklist.items`), already 1 of 8 (the account), the server's `progressLabel` and
   `progressPercent` in a `ProgressRing` (primary arc, 3:1 on the card), the next three steps with one line of why and
   one button each ("Show all steps" for the rest), a single chrome sweep when progress grows
   (none with Reduce Motion). Items tick themselves from server state, never by tapping.
   Sale alerts uses the F9 soft ask (our card, then the OS prompt only after Yes); Verify shows
   the server's next limit. The card shows "Your store is all set" when complete; after the first payout the
   server returns no checklist at all (card and Profile row gone for good). Hide sends `dismiss: ['card:checklist']`; Profile
   sends `restore`. When the checklist shows, the welcome card doesn't (one card at a time).
8. **Become a seller** (Store tab, Profile → Start selling, the username step for sellers) now
   opens the same fast path; the old standalone sheet is only the agreement step inside it.
9. **D6 done**: the fee line and the minimum price come from `GET /v1/product-types`
   (`pricing.feeLabel`, `pricing.minPrice`); the app's constant is only a fallback while loading.

Taps (counted by the screenshot script on web, not timed on a phone): Welcome → step 2 (the
editor, type and category preset) is 13 taps, plus typing the number, the code and the name.
The rest is the product itself (title, price, file) and Publish, about 6–8 more: ≈ 20 in all,
as estimated in Phase 1 (target: sign-up to first published product under 5 minutes; still to
be timed on real phones). Screenshots: `docs/screenshots/onboarding-p3/`.

Deviation from the brief: the store is created (and public) at step 1 rather than going live
together with the first product, because F2 publishes a store on create. An empty store shows
the existing empty state. Changing this needs a "draft store" state on the server.

Endpoints and fields (**proposed**): `GET /v1/onboarding/product-ideas` (`category`, cursor);
`Onboarding.checklist` (`SellerChecklist`: `show`, `complete`, `progressPercent`,
`progressLabel`, `items[{ id, done, limit }]`), `Onboarding.shareTips`,
`OnboardingUpdate.restore`; `ProductTypePage.pricing` (`minPrice`, `feeLabel`). Mock rules
(placeholders until the backend): store = the seller owns one; product = a live product;
share = a `share_tapped` event; bank = a payout account; alerts = a registered device;
verify = tier ≥ 1; first sale = any sale; `checklist: null` after the first paid payout. Fixture sellers
have the checklist dismissed.

Copy for the owner (all in `features/launch/copy.ts`, change freely): "Launch your store in 5
minutes"; "What will you sell first?" / "Pick the closest one. You can sell other things
later."; "Need ideas?"; "Finish later" / "Saved. Pick up where you stopped from the setup guide
on Home."; checklist whys: "Your shop window and your link.", "Something to sell.", "Most first
sales come from your own contacts.", "So we can pay out what you earn.", "Know the moment you
sell.", "Raise your payout limit above {limit}.", "Share again: it's the fastest way.";
"Your store is all set" / "Everything's done. Your first payout is next."

## 2026-12-10 — Onboarding Phase 2: first run (signed out → signed in)

The owner approved D1–D7. Built:

1. **Welcome**: three actions: Get started, I already have an account, **Look around first**.
2. **Guest browsing (D1)**: signed out, the tabs open (Home, Discover, search, stores,
   products). Store, Messages and Profile show a gate ("Create an account" / "I already have
   an account"). Buy and Follow open a sign-up sheet over the page; after sign-in (or after
   onboarding for a new account) the person is back on the same page and the action finishes
   (`?buy=1` opens the buy sheet, `?follow=1` follows). Home shows "Sign in" instead of the
   bell. Guest state is memory only.
3. **"What brings you to Nexa?"** right after the terms: I want to buy / I want to sell /
   Both, one tap. "I'm a student" chip behind `studentMarketplace`. "Have a referral or invite
   code?" behind `referrals`; a `?ref=` code from a link is kept in memory and sent even while
   the flag is off (D3). Changeable later: Profile → "What brings you to Nexa".
4. **Lighter sign-up (D4)**: intent → name and username → interests (buy/both). Email and
   photo screens are gone from the flow (deleted; Profile keeps Email and Edit profile's photo).
   Sellers go straight to the Store tab until Phase 3 builds the fast path. "Both" gets
   interests and Home, like buyers, and the Store tab is one tap away.
5. **Home welcome card**: inline, not a pop-up: search, follow a store, open a trending product.
   The server ticks items from what happened (a search, a followed store, a product view from
   Home or Discover) and decides whether it shows; the close button sends
   `dismiss: ['card:welcome']`. Existing mock users have it dismissed.
6. **Bug**: Profile showed "Your name" and a "Y" avatar after onboarding: the username and
   interests screens updated the auth store but not the `/v1/me` cache seeded at sign-in. Both
   now use `applyMe()`.

Endpoints (**proposed**, `x-status: proposed` in `openapi.yaml`): `GET /v1/me/onboarding`,
`PATCH /v1/me/onboarding` (`intent`, `student`, `referralCode`, `answers`, `dismiss`, `see`;
error `REFERRAL_CODE_INVALID`). The mock accepts a referral code that is a username or store
slug (placeholder rule until R8). `intent` is a new reserved store slug.

Estimates (not measured on a phone): new buyer Welcome → Home is 9 taps with two interests (was 10: email and
photo skips gone, one intent tap added), ≈ 30 s; new seller Welcome → Store tab 6 taps.

## 2026-12-10 — Onboarding redesign, Phase 1 (approved: D1–D7)

Audit, flow maps (today and proposed, with taps and seconds), the list of screens, the
checklist, tips and explainers, and the proposed endpoints are in `docs/design/onboarding.md`.
Open decisions D1–D7 are listed there; nothing is built until the owner approves.
Proposed endpoints: `GET/PATCH /v1/me/onboarding`, `GET /v1/onboarding/product-ideas`,
`GET /v1/announcements`, `GET /v1/explainers`.

## 2026-12-10 — Chat bubbles: rounded, with a tail

Chat bubbles were square: they used `rounded-2xl`, which isn't in our radius tokens (the preset
replaces Tailwind's scale), so the class did nothing. Same for the message box. Now bubbles are
`rounded-xl` with a small corner on the sender's side (`rounded-br-sm` mine, `rounded-bl-sm`
theirs) on the last message of a run from one person; back-to-back messages sit closer
together. Cards and photos inside use `rounded-lg`. A design-rules test now fails on any
`rounded-*` class that isn't a radius token.

## 2026-12-10 — Whole-app UI pass (after Phase 4)

The owner asked for a pass over every screen. Screens were checked as a buyer (Chidi) and a
seller (Adaeze), light and dark. Changes:

1. **One look for "Refunded".** Orders, order detail and Library now show it the same way: a
   neutral badge with an undo icon (Library showed it as an error, Orders had no icon). "Not
   paid" gets an icon too: a status is never colour alone. Refund _requests_ keep green
   "Refunded" (the request succeeded).
2. **Library rows of removed items** dim only the picture; the title and badge keep full
   contrast (the whole row was at 50% and failed 4.5:1).
3. **Order list dates** are "8 Dec" (year only when it isn't this year): the full date and time
   wrapped onto two lines. Order detail keeps date and time.
4. **Readable date ranges**: Statement ("1 Dec – 10 Dec 2026") and Analytics' "compared with"
   line used raw `2026-10-12`. `lib/dates.ts dayRangeWords` only formats the server's days.
5. **Trend charts** squeezed every label into one point's width ("W", "S.", "T."): the first
   and last of the server's labels now sit in a row under the chart.
6. **Type picker**: each card repeated a full delivery sentence; now "Delivery: File" (the
   editor still explains it in full).
7. **Profile**: the "Become a seller" switch (which could never be turned off) is a row:
   "Start selling" opens the same sheet; sellers see "Your store" and go to it.
8. **Multi-line fields** (descriptions, notes, bios, reasons) start four lines tall instead of
   one, so people see they can write more.
9. **Seller refund request**: "from Chidi" floated between cards; now an overline "Request from
   Chidi".
10. **Sale detail**: the raw order id was labelled "See the order" (not a link); now "Order ID
    (for support)" and selectable.
11. Sign-in back button uses the same arrow as every other screen.

Seen but not changed: web-only dev toasts (native APIs), the phone field's focus outline on
web (browser outline, not on phones), placeholder for images that fail to load (needs a
phone check first).

## 2026-12-08 — Verified badge only after the seller verifies

**Superseded by R11 (2026-12-21) when `sellerBadges` is on:** Verified means the R11 Verified seller badge.

The owner decided: a store shows **Verified** only once its seller has verified their identity
(Tier 1 or above, F13). The server decides it: the mock compliance server tells the stores mock
after every tier change (BVN/NIN check, admin approval), new stores start from the owner's
tier, and stores saved before this are corrected on start. The app keeps showing the server's
`verified` flag and decides nothing. Fixtures now match: Adaeze (Tier 1) has the badge; Tunde,
Amaka and Ngozi's store (Tier 0) don't; Kola Creates (not a sign-in account) keeps it.
Would change if the owner wants the badge only at Tier 2.

## 2026-12-04 — F12 Admin panel Part C (payouts, ledger, adjustments, featured, metrics, admin users)

The owner approved the plan ("Approved"). **Stop for review:** this touches payouts and the
ledger, so it needs the owner's own money review before merging. Defaults are **not final**.

1. **Contract v0.17.0** (all proposed, tag Admin): `/admin/v1/payouts` (+ `/{id}`,
   `/{id}/{pause|resume|retry|freeze|unfreeze}`), `/admin/v1/ledger/accounts`,
   `/ledger/entries` (+ `/{id}`), `/admin/v1/adjustments` (+ `/{id}`, `/{id}/{approve|reject}`),
   `/admin/v1/featured` (+ `DELETE /{id}`), `/admin/v1/metrics`, `/admin/v1/admin-users`
   (+ `/{id}/role`, `/{id}/{disable|enable|reset-two-step}`). New errors:
   SELF_APPROVAL_NOT_ALLOWED, SELF_CHANGE_NOT_ALLOWED, ADJUSTMENT_NOT_ALLOWED,
   INSUFFICIENT_BALANCE, PAYOUTS_DISABLED. `Payout.notice` and `nextPayout.notice` for the seller.
2. **Permissions (server enforced):** support: view payouts, metrics. Moderator: featured,
   metrics. Finance: payouts (view, act, freeze), ledger, adjustments, metrics. Super-admin: all,
   plus admin users.
3. **Ledger in the mock** (`packages/mocks/src/earnings/ledger.ts`): an append-only,
   double-entry journal **projected from the earnings mock** (every state change becomes a
   balanced posting with an idempotency key; posting the same key again does nothing). Accounts:
   payments clearing, seller pending, seller available, escrow hold, platform revenue, payouts
   clearing, marketing budget, plus processor fees, refunds and referral payable (shown "Not
   used yet"). Identities checked by a seeded property test: seller pending = Earnings pending;
   seller available + payouts clearing = Earnings available; escrow hold = on hold; payouts paid
   = paid to date, **to the kobo**. The real ledger (backend) is its own reviewed module; this
   only lets the panel be built and tested. **Never edited from the panel.**
4. **Payouts:** All / Needs attention (failed, retrying, frozen) / Paused. Pause and resume
   (scheduled only); retry (failed, retrying, or frozen after failed attempts; refused with
   PAYOUTS_DISABLED while the kill switch is off; in the mock a manual retry pays at once);
   freeze (anything not paid, **type the seller's name**) and unfreeze (only an admin freeze; it
   returns to where it was). The seller sees the server's notice ("We're checking this payout…"),
   **never the admin's reason**. Seller-wide freezes: out of scope.
5. **Adjustments (two-person):** a finance admin proposes from → to, amount (kobo), seller, the
   line the seller sees, reason, optional order/payout; one idempotency key per proposal.
   A **different** finance admin or super-admin approves (SELF_APPROVAL_NOT_ALLOWED); **above
   ₦500,000 a super-admin**; proposals **expire after 7 days**. Only seller available and
   platform accounts (marketing budget, platform revenue, payments clearing, processor fees,
   refunds) can be adjusted; seller-to-seller is two adjustments. Approval posts once; a debit
   that would take a seller below zero is refused (INSUFFICIENT_BALANCE). The seller's Earnings
   shows an "Adjustment" line with the note, available at once.
6. **Featured:** **6 positions, at most 30 days** per schedule, remove early with a reason.
   Only public, live products from active sellers; a suspended seller or unpublished product
   drops out of Home by itself (the panel shows why). Home's Featured section now comes from the
   live slots (still behind the Dev "Featured" switch); the 4 fixture products are seeded as
   slots. **Products only, not stores** (Home has no labelled featured stores yet): differs from
   the plan's "product or store". For You / R10 scoring: not built.
7. **Metrics on Home** (every role with metrics.view): today, 7 days, 30 days, custom (Lagos
   days, up to a year), compared with the period before. Money (GMV, platform revenue, refunded,
   paid to sellers) comes **from the ledger postings**; orders, refunds and refund rate; open and
   escalated disputes, payouts by status (now); new buyers and sellers; **sellers with a live
   product against the launch target of 1,000** (go/no-go #11). The panel shows the server's
   text and adds nothing up.
8. **Admin users** (super-admin): add (two-step set up at first sign-in), change role, reset
   two-step, disable (type the name) and enable. A change signs the person out. **Nobody can
   change their own access** (SELF_CHANGE_NOT_ALLOWED); Nexa keeps **at least one active
   super-admin**.
9. **App:** the Earnings next-payout card and the payout page show the server's notice; an
   adjustment row shows the seller's note. Tests on iOS and Android.
10. **Out of scope:** the real backend and reconciliation, R10 scoring, airdrops and grants, AI
    moderation, seller-wide payout freezes.

## 2026-12-04 — Copy proposals from Phase 3: what was applied

The owner asked to apply the proposals that read better or are likely to convert more.

Applied:

1. Dispute status line: "Nexa is reviewing your request" (no full stop, like the other one-line
   statuses).
2. First-sale card button: "Nice!" → "Got it" (says what the tap does).
3. Product page delivery line, buyer side only: "Open or download it in the app, up to 5 times."
   (also "Watch or listen in the app." and "You get the link right after you pay."). Seller
   screens (type picker, editor) keep the "Buyers …" wording, which explains the mode to the
   seller. Words in `modeWords[mode].you`.
4. Published screens: "Your store is live" / "Your product is live" as the title, with the name
   under it (long names no longer break the headline).
5. Empty inbox: "Sales, orders and replies show up here." (tells people what to expect).

Not applied:

- "vs previous 30 days" → "this period": the comparison label is the server's text
  (`compareLabel`); the app must not rewrite it. Pass to the backend when F11 is built for real.
- "Become a seller" switch → "Start selling" row: a behaviour change (a switch that can't be
  turned off is the issue), not copy. Worth doing in a later screen pass; needs the owner's yes.

## 2026-12-03 — F13 KYC, legal screens, data protection (front end against the mocks)

The owner approved the plan ("Approved"). **Stop for review:** verification and money-related
changes (tier limits in payouts, account deletion, the checkout allow-list) need the owner's own
review before merging. Defaults are **not final**. Tracker: `docs/launch-readiness.md`; security
review: `docs/app-security-review.md`.

1. **Contract v0.16.0** (all proposed): `/v1/legal/documents` (+ `/{id}`, `/required`),
   `/v1/legal/acceptances`, `/v1/me/legal-acceptances`, `/v1/me/consents`, `/v1/me/verification`
   (+ `/tier1`, `/documents/uploads`, `/documents`, `/tier2`), `/v1/me/deletion` (+ `/cancel`),
   the data export lifecycle, `DELETE /v1/me` with `X-Step-Up-Token`; admin `/admin/v1/kyc`
   (list, case, approve, reject, document link, reveal). `Me.deletesAt`; `AdminUserDetail.compliance`.
2. **Legal text only from the server, with a version.** Until the lawyer delivers, every
   document is a v1 **DRAFT** and the app shows "DRAFT, pending legal review". Sign-up: after the
   OTP the server answers 409 ACCEPTANCE_REQUIRED with `details.documents`; the challenge stays
   valid and the app shows the tick-boxes (never pre-ticked), then verifies again with the
   acceptances. Becoming a seller needs the seller agreement and prohibited items policy. A new
   version covers the app (re-acceptance gate) until accepted or signed out; **offline, the gate
   fails open** (the server refuses actions that need a document). Dev settings → Legal →
   Publish v2 shows it.
3. **Tiers (server decides; defaults):** Tier 0 phone and email, **₦50,000 in total**; Tier 1
   BVN or NIN verified, **₦5,000,000 per calendar month** (Lagos time); Tier 2 government ID +
   proof of address (CAC certificate optional), reviewed by a person, **no Nexa limit**. The
   earnings notice says which. Fixtures: Adaeze Tier 1 (her Tier 2 documents are with a
   reviewer), Tunde and Amaka Tier 0. Tier 0 earnings above the limit are held, then included
   once verified.
4. **One `IdentityVerifier` interface on the server** (`packages/mocks/src/compliance/identity-verifier.ts`);
   the vendor is not chosen and the app has no vendor code. Mock test numbers (any 11 digits
   after these prefixes are invalid): `22200000001` verified, `…002` name mismatch (against the
   payout account name, else the profile), `…003` date-of-birth mismatch, `…004` not found,
   `…005` already linked to another account, `…006` vendor down (not an attempt), `…007`
   manual review. **3 failed attempts per day** (Lagos), then KYC_ATTEMPTS_EXCEEDED with
   `retryAt`.
5. **BVN / NIN in the app:** screen state only, cleared on blur, background and send; masked
   after; never logged, tracked, cached (no TanStack mutation) or stored; Android FLAG_SECURE and
   an iOS notice. The mock keeps the full number only in memory for manual review (admin reveal,
   audited without the value, 60 s) and a one-way hash to spot reuse.
6. **Tier 2 documents:** camera (expo-image-picker, permission asked only when tapped; the
   camera permission text is now set) or a file (expo-document-picker); JPEG, PNG or PDF up to
   10 MB; the single-PUT upload pattern; camera copies deleted after upload. Liveness is a
   placeholder (vendor SDK later; ask first).
7. **Consents:** marketing and personalisation, **both off by default**, changed one at a time.
   **Analytics consent is a lawyer question** (not built).
8. **Data export:** pending (~5 s in the mock) → ready (link valid **15 minutes**) → expired;
   the app downloads into the cache, opens the share sheet and deletes the copy.
9. **Deletion (changes the F1 behaviour):** blockers first (open orders, open disputes, unpaid
   earnings, pending payout; each with a link), then type DELETE, then an **OTP step-up**; the
   account is deactivated, signed out everywhere and deleted after **30 days**. **Signing in no
   longer cancels it**: Home shows a banner with Cancel deletion (`POST /v1/me/deletion/cancel`).
10. **Admin:** Identity checks (finance and super-admin): manual BVN/NIN cases and Tier 2
    documents; documents open through audited 5-minute links; reject needs a note the seller
    sees. User detail shows tier history, accepted documents (version, date, app, device),
    consents and any scheduled deletion.
11. **Security review quick fixes:** hosted checkout only on allowed https hosts
    (`site.paymentCheckoutHosts`, **placeholder** Paystack/Flutterwave until the provider is
    chosen) with our return link; `/dev` links open Home in release builds. **Before launch:**
    keep the mock backend out of release bundles. **Owner:** Android `allowBackup`.
12. **StepUpOtp** moved to `features/auth` (shared by the payout account change and deletion).

Open questions for the owner/lawyer: the identity vendor, NDPA registration, the minimum age,
analytics consent, liveness, Android backups, the store-listing privacy URL (needs the domain).

## 2026-12-03 — F12 Admin panel, Part B (front end against the mocks)

The owner approved the plan ("go with your picks"). **Stop for review before Part C.** The
disputes console touches refunds: **money review before merging.** Defaults are **not final**.

1. **Contract v0.15.0** (all proposed): `/admin/v1/moderation` (list, item, approve, reject),
   `/reports` (list, item, resolve), `/lists/prohibited-categories`, `/lists/keywords`,
   `/lists/reserved-names`, `/name-claims` (file, decide), `/disputes` (list, case, notes,
   decide). `OwnProduct.review` (`in_review` / `not_approved` + note). Search results say where
   they open (`opens.section`, users / moderation / disputes) and now find products and orders.
2. **Rejected listing:** goes back to **unpublished** with the moderator's note for the seller
   (10–300 characters); no new product state. The seller fixes it and publishes again (screened
   again). Approve: live, review cleared. A listing in a prohibited category can't be approved.
3. **New prohibited category:** sellers can't pick it (PROHIBITED_CATEGORY, 400 on create/update,
   409 on publish). Live listings in it go to the moderation queue (source `category_change`);
   **nothing is taken down automatically**. Retiring a category frees it again.
4. **Placeholder lists (need the owner's approval, marked in the panel):** prohibited categories
   adult content, `food-items` (“Food items (to eat)”: physical food; the existing `food` slug is
   the allowed Food & cooking category, so a different slug), drugs and medicines, weapons,
   betting tips, counterfeit or pirated goods, leaked exam papers and answers, hacked accounts and
   hacking tools, “money doubling” schemes. Screening words: leak, leaked, leaks, expo, cheat,
   cheating, answers to / … answers for JAMB, WAEC, NECO, double your money. Whole word or phrase,
   any case; only new and republished listings are screened.
5. **Reports:** product (F5) and chat reports in one list, open first and oldest first. Support
   can dismiss or send to moderation (`reports.triage`); moderators can also unpublish the
   listing or restrict the user (`reports.act`). Sending to moderation keeps the listing live;
   the moderator's decision closes the report (the reporter sees "reviewing", then "resolved").
   Phone numbers and emails in reported messages and details are hidden in the panel.
6. **Reserved names:** the admin list replaces the fixed username/store-link lists (seeded from
   them). A claim is filed by support or a moderator with the evidence (`name_claims.file`) and
   decided by a moderator or super-admin who did **not** file it (SELF_APPROVAL_NOT_ALLOWED);
   an approved claim holds the name for that one user. No in-app claim screen (out of scope).
7. **Disputes console:** everyone can read; support and super-admin decide (as in the approved
   matrix); finance reads only. **Nexa decides escalated cases only** (the seller answers first,
   the buyer escalates). Refund needs the order id typed; the decision note (10–500) is what
   buyer and seller see; the server refunds the full price, removes access and adjusts the
   seller's earnings (F8 rules unchanged). Notes are admin-only or on the timeline; **the note
   is its own reason** in the audit log. Amounts are only formatted in the panel, never computed.
   Chargebacks stay a Dev tool.
8. **Roles (added to the matrix):** support: reports.view/triage, lists.view, name_claims.file,
   disputes.view/note/decide. Moderator: moderation.view/decide, reports.view/triage/act,
   lists.view/edit, name_claims.file/decide, disputes.view. Finance: disputes.view.
   Super-admin: all. Sections follow (support doesn't see Moderation; finance sees Disputes).
9. **Phone:** the editor sends PROHIBITED_CATEGORY back to Details with the server's message;
   seller rows show "Not approved" with the note, the editor "In review" or "Not approved: …".
   Dev settings' "Admin decides" stays on the in-process mock; on the shared mock server it
   says to decide in the panel.
10. **Out of scope:** AI moderation, an in-app claim screen, seller appeals, chargeback
    decisions in the panel, Part C (payout queue, ledger, adjustments, featured, metrics, admin
    users).

Tests: mocks (matrix per role, moderation, screening, reports, lists, claims, disputes, search,
exports), panel (Vitest, 12 new), phone (iOS + Android), Playwright: a buyer reports a listing,
support sends it to moderation, a moderator rejects it, the seller sees the note.

## 2026-12-03 — F12 Admin panel, Part A (front end against the mocks)

The owner approved the plan ("go with whichever you think is best" for the open choices).
Part A only; **stop for review before Part B.** Defaults below are **not final**.

1. **Where:** `apps/admin`, a separate web app (Vite + React + TypeScript strict + React
   Router), desktop-first, not Next.js: nothing is public, so server rendering buys nothing.
   Libraries added (approved): react-router, @tanstack/react-table v9, @tanstack/react-query,
   react-hook-form + zod + @hookform/resolvers, Radix primitives (dialog, dropdown-menu,
   switch, checkbox, label, slot) with shadcn-style components written in the repo,
   class-variance-authority, clsx, tailwind-merge, lucide-react; dev: vite, vitest, jsdom,
   Testing Library, Playwright 1.63.0. `jiti` (packages/mocks, dev) runs the mock server.
   Same colour tokens and Tailwind preset as the app (`@nexa/ui`).
2. **Shared local mock server:** `pnpm mock:server` (port 4010, all interfaces) serves the
   same handlers as the in-process mock (`createMockBackend()`, used by the app, the server
   and tests). `POST /__mock/reset`, `GET/PUT /__mock/settings` (delay, failure rate, dropped
   connections, the Dev settings switches). The phone uses it with
   `EXPO_PUBLIC_MOCK_SERVER_URL=http://<LAN IP>:4010`; the panel with `VITE_API_URL`.
   **Limits in shared mode:** file uploads, the pretend checkout page and the Dev settings
   tools still need the in-process mock (they talk to the pretend servers directly). State is
   in memory: restart or reset to go back to the fixtures.
3. **Contract (v0.14.0):** `/admin/v1` under the `Admin` tag, its own `adminBearer` scheme.
   Spec endpoints: users (list, detail, restrict, suspend, reinstate), flags, kill switches.
   **Proposed:** sign-in, two-step, sign-out, `me`, global search, reveal, audit log,
   exports, and the app's `GET /v1/flags`. Error codes with examples: FORBIDDEN_ROLE,
   REASON_REQUIRED, SELF_APPROVAL_NOT_ALLOWED (used in Part C), ALREADY_DECIDED,
   STALE_VERSION, SESSION_EXPIRED, TWO_STEP_REQUIRED, plus INVALID_CREDENTIALS,
   TWO_STEP_INVALID, TWO_STEP_EXPIRED, INVALID_STATE. App errors added: ACCOUNT_SUSPENDED and
   SIGNUPS_DISABLED (sign-in), ACCOUNT_RESTRICTED, PUBLISHING_DISABLED, UPLOADS_DISABLED.
4. **Permission matrix (proposal approved; the server enforces it, the panel only hides):**

   | Permission                      | Support | Moderator | Finance | Super-admin |
   | ------------------------------- | :-----: | :-------: | :-----: | :---------: |
   | View users and sellers (masked) |    ✓    |     ✓     |    ✓    |      ✓      |
   | Restrict                        |    ✓    |     ✓     |         |      ✓      |
   | Suspend                         |         |     ✓     |         |      ✓      |
   | Reveal phone / email            |         |           |    ✓    |      ✓      |
   | Reveal bank account             |         |           |    ✓    |      ✓      |
   | View flags / kill switches      |    ✓    |     ✓     |    ✓    |      ✓      |
   | Change flags                    |         |           |         |      ✓      |
   | Checkout and payouts switches   |         |           |    ✓    |      ✓      |
   | Publishing and uploads switches |         |     ✓     |         |      ✓      |
   | Sign-ups switch                 |         |           |         |      ✓      |
   | Audit log                       |   own   |    own    |   own   |     all     |
   | CSV export (audited)            |    ✓    |     ✓     |    ✓    |      ✓      |

   Reinstating needs the permission that set the status (restrict or suspend).

5. **Every change** needs a reason (10–500 characters after trimming) and the record's
   `expectedVersion` (STALE_VERSION otherwise; the dialog offers Reload). Every action writes
   an audit entry (who, role, action, target, before → after, reason, time); sign-ins, reveals
   and exports too. Revealed values are never written to the audit log. Suspending a user and
   switching a kill switch off also need the name typed (username / switch name).
6. **Personal data** is masked (`+234 ••• ••• 4567`, `a•••@example.com`, `•••• 6789`). A
   reveal needs a reason, is audited and is shown for 60 seconds. Support can't reveal.
   Exports mask personal data and defuse spreadsheet formulas; at most 10,000 rows.
7. **Sessions (mock, not final):** password then a 6-digit code (always two steps; mock code
   `123456`). Idle sign-out after **15 minutes** with a warning 60 seconds before (only "Stay
   signed in" keeps the session once warned); the server also expires idle sessions, and ends
   any session after 12 hours. 5 wrong passwords lock the email for 15 minutes. The token is
   kept in memory and this tab's sessionStorage (mock only; production: an httpOnly cookie).
   Never localStorage (a test scans for it).
8. **Never indexed:** `<meta name="robots" content="noindex…">`, `robots.txt` Disallow all,
   `X-Robots-Tag` from the dev/preview server and the mock server. Hosting must send the
   header too.
9. **Kill switches:** checkout and payouts (spec), sign-ups, publishing and uploads
   (**proposed**, marked in the panel). They reach the app through the server: F6 shows
   CHECKOUT_DISABLED and F7 PAYOUTS_DISABLED (checked, unchanged); F1 now shows
   SIGNUPS_DISABLED to new numbers only (existing users still sign in); F4 shows
   PUBLISHING_DISABLED and UPLOADS_DISABLED. Payouts uses the earnings server's existing
   switch, so the Dev settings switch and the panel agree.
10. **Flags:** the app now asks `GET /v1/flags` (every 5 minutes and on start). Order: a Dev
    settings override, then the server, then the built-in defaults. 11 flags, the same keys as
    `defaultFlags`.
11. **Tables:** server paging (cursor + total), sort, filters, page and hidden columns in the
    URL, a column picker, audited CSV export; loading, empty, no-match (Clear filters), error
    and offline states. Users: 140 extra directory-only people (mock) plus the five logins.
12. **Mock gaps (Part A):** suspending doesn't yet hide the user's store or products from
    the public lists; restricting blocks publishing and uploads only (chat later). The Dev
    settings checkout switch and the admin one are OR'ed. Global search covers users and
    stores only (orders and products come with Parts B/C).
13. **Not in Part A:** moderation, reports, lists, disputes console (Part B); payout queue,
    ledger explorer, adjustments, featured, metrics, admin users (Part C). Home shows the
    sections only (metrics in Part C).

## 2026-12-03 — UI/UX polish, Phase 4: quality checks and design rules

1. **Raw-value lint** (`packages/config/eslint-design.js`, now on the app and the web pages):
   no raw colours (`#…`, `rgb(…)`), no raw numbers for size, spacing, radius or type in style
   objects, no arbitrary Tailwind values. A test lints small samples so a broken selector
   can't silently pass (`app-tests/design-rules.test.ts`). The few shapes screens needed became
   tokens in the shared preset (`aspect-4/3`, `aspect-3/1`, `max-w-4/5`); chat and evidence
   photos are sized by token classes. Pixel sizes that are data (cover export 1200 × 900, Open
   Graph 1200 × 630) carry a one-line exception with the reason. Tests and the image-resize
   maths are exempt.
2. **Every text goes through `Text`** (144 files switched; lint blocks React Native's `Text`
   elsewhere). Without a `variant` it adds nothing, so screens look exactly as before, but it
   caps the phone's text-size setting by the size class (titles ×1.3, headings ×1.4, labels
   ×1.5, body ×2, captions ×1.8), so very large type can't break a layout.
3. **Accessibility scans** (`app-tests/a11y-rules.test.ts`): everything pressable has a role,
   a name and a 48-point touch area. Fixed on the way: chat attachment and order-link buttons,
   media player skip buttons, chat send/photo (48 with hitSlop), item headers (heading role,
   `IconButton`s). Celebration drawings are hidden from screen readers (the headline says what
   happened). Contrast was already tested for every pair in both themes.
4. **Performance:** Android bundle 9.1 → 8.8 MB and assets 1.7 → 0.8 MB by not bundling
   expo-router's unused optional peers (`expo-symbols`, `@expo/ui`, with a 975 KB font). All
   motion is on the UI thread; lists never animate while scrolling. Found and left for the
   owner: the mock server ships in every build (fix when `apps/api` arrives), `inlineRequires`
   (measure cold start before and after on a phone), `css-tree` via the QR library, zod size.
   Details and the phone checklist: `docs/performance-f11.md`. **Frame rate, cold start and
   install size are not measured yet: they need a phone.**
5. **"Design rules"** section added to `CLAUDE.md`: brand and type, tokens, layout, motion and
   haptics, accessibility, copy.

## 2026-12-03 — UI/UX polish, Phase 3: screens, special moments, web pages

1. **Layout rules applied everywhere:** 20 px screen edges (`Screen` pads `px-5`; every
   screen-edge `px-4`/`mx-4`/`p-4` moved to 20); two-column grids pad by column
   (`lib/grid.ts`: outer side 20, inner 4, so cards line up with headers and sit 8 apart);
   horizontal rails start at 20 (`spacing[4]` + item padding). Headings are Nexa Bogle by
   size and case (title / heading / subheading / label / overline), never bold.
2. **One main action in the thumb zone:** `Screen footer` (new) pins it to the bottom, above
   the keyboard (`BottomBar`, also used on its own). Used on: product page (price + Buy, always
   visible), onboarding steps, product editor (Next / Publish), store and product published,
   order detail (Open in library / Check status / Pay again), report a problem (Send).
   Secondary actions stay in the content as secondary or ghost buttons.
3. **Shared pieces instead of one-offs:** `StepProgress` (segmented bar + "STEP 2 OF 5 ·
   DETAILS") in onboarding, store setup, type picker and editor; `IconButton` for back/close;
   `SelectionMark` for report-a-problem reasons; `Chip` (as a checkbox) for interests,
   categories and tags (`InterestChip` is now a thin wrapper).
4. **List entrance:** the first 6 items fade up 30 ms apart (`Appear index`), on Home,
   product grids, store products, Library, Orders, Messages and Inbox, **only when the list
   first shows** (`useEntrance(ready)`: a 600 ms window that starts when data arrives), so a
   recycled cell never animates while scrolling. Reduce Motion: no movement.
5. **Special moments** (Reanimated + react-native-svg, no Lottie):
   - Welcome: `AccentWordmark` (Black Ops One, chrome fill on dark) with one slow chrome sweep;
     headline in Black Ops One.
   - Sign-in code accepted: boxes flash chrome for 350 ms before Home (skipped with Reduce
     Motion).
   - Purchase success and first sale: `Celebration`: chrome confetti (28 pieces, decorative
     only), drawn check (`SuccessMark`), success haptic once, one Black Ops One headline
     ("You own it", "You made your first sale!"). Nothing waits for the animation: buttons
     work at once. The first-sale card sits above an **animated Available balance**
     (odometer, server figure only).
   - Store/product published: the smaller moment: `SuccessMark` (drawn check + success haptic)
     without confetti; "Sent for review" gets the calm `PendingPulse` instead.
   - Payment processing/pending: `PendingPulse` (a slow breathing chrome ring).
6. **Smaller fixes:** order detail no longer shows the raw order id under the title (the
   payment reference is in the facts); analytics widget names wrap to two lines with the
   Estimated badge under them; dispute rows give the status badge its own line; count badges
   (requests, bell, seller strip) are primary contrast, not red; "Ask the seller" is a quiet
   secondary pill; the web preview skips the cold-start push check (web has no pushes).
7. **Web pages (F3):** Nexa Bogle and Black Ops One load with `next/font/local` straight from
   `packages/ui/fonts` (one copy of the files; OFL licences there). Headings, labels, prices
   and buttons use the shared type scale; the temporary weight classes are gone (the preset
   has none). The wordmark is Black Ops One at 24 px. Colours follow the phone's light/dark
   setting with plain CSS (`prefers-color-scheme`), so pages stay cacheable. 20 px edges, pill
   buttons. Admin panel: not built yet, nothing to restyle.
8. **Taps and seconds per flow** (taps counted from the code paths, not counting typing;
   seconds are what Phase 3 adds or removes, **not phone measurements**, which the owner
   still owes with the F11 ones):

   | Flow                                        | Taps before → after | Scrolls before → after                          | Time added by motion                                         |
   | ------------------------------------------- | ------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
   | 1. Sign up → first purchase                 | 11 → 11             | 1 (find Buy on a long product page) → 0         | +0.35 s (code accepted flash); success moment does not block |
   | 2. Seller sign-up → first published product | unchanged           | 0 → 0                                           | 0 (published check does not block)                           |
   | 3. First sale → first payout                | unchanged           | 0 → 0                                           | 0                                                            |
   | 4. Problem → resolution (report)            | 6 → 5               | 1 (Send below the form, under the keyboard) → 0 | 0                                                            |

   Flow 1 taps: Get started, Send code, Skip email, Continue, Skip photo, an interest +
   Finish, a product, Buy, Pay in the sheet, Pay on the hosted page. Flow 4: Orders, the
   order, Report a problem, a reason, (dismiss keyboard, before only), Send.

9. **Copy changes proposed, not applied** (owner to approve; no legal text touched):
   - Dispute status title "Nexa is reviewing your request." → "Nexa is reviewing your
     request" (no full stop in titles, like the other statuses).
   - First-sale button "Nice!" → "Got it".
   - Product page mode line "Buyers open or download the file in the app (up to 5
     downloads)." → "Open or download it in the app, up to 5 times."
   - Analytics change "New vs previous 30 days" → "New this period".
   - Profile "Become a seller · Open a store in one tap" (a switch) → a row "Start selling"
     that opens store setup (a switch reads as a setting, not a step).
   - Published screens "Adaeze Prints is live!" → "Your store is live" with the name under it
     (long names wrap badly in the title size).
   - Notifications empty "We’ll let you know when something happens." → "Sales, orders and
     replies show up here."

## 2026-12-03 — UI/UX polish, Phase 2: motion, haptics and components

1. **Motion:** Reanimated 4.7 on the UI thread, transform and opacity only (the Input focus
   ring is an overlay that fades, not a border-colour animation; the segmented indicator's
   width is set once from layout, only its position moves). One helper,
   `lib/motion/use-motion.ts` (`useMotion()`): timings, springs, enter/exit builders, list
   stagger (first 6 items, 30 ms apart). Every animation passes `reduceMotion: Never` so that
   **we** decide: with Reduce Motion on there is no scaling, sliding, shaking, sheen or
   shimmer, only quick crossfades. Components screen has a Phone / Reduced / Full preview.
   State changes use shared values + `withTiming`/`withSpring` (Reanimated's CSS transitions
   were not needed).
2. **Haptics** (`expo-haptics`, approved): only through `lib/haptics.ts`: tap (primary
   button), selection (tab, segment, toggle, chip, copy), success, error (a new field error,
   a wrong code). Never on scroll. **Profile → Vibration** turns it off (saved on the phone,
   `display-prefs.json`). Success haptics for payment success, publish and first sale are
   wired with those moments in Phase 3.
3. **Components** (all states on the Components screen, light and dark):
   - Button: pill, 40/48/56 tall (sm gets a 48 touch area via hitSlop), Nexa Bogle capitals
     with spacing, press scale 0.97 on the snappy spring, chrome sheen on primary, loading
     keeps the width, `success` check; new `destructive` variant (error colour, for delete
     and irreversible actions only).
   - Input: label style, chrome focus ring (150 ms), helper/error fade in, shake + buzz on a
     new error, `kind` presets (keyboard, autofill, capitalisation), clear button, password
     show/hide. OTP boxes: pop per digit, row shake on error, chrome flash on `success`.
   - Card/ProductCard press scale; product images fade in over the muted surface (no
     blurhash: the API has none).
   - Sheet: own build on Reanimated + Gesture Handler (no new library needed): spring in,
     drag the top bar to close, optional snap points, keyboard-aware, backdrop fades (the
     Modal's own fade, also the exit).
   - Toast: drops in from the top, swipe up/sideways to dismiss, auto-hide, **queued** (max
     3 waiting, no repeats of the same text).
   - Skeleton: chrome shimmer from **one shared clock** for all blocks on screen (still under
     Reduce Motion), plus presets (text, product card, list row) and `Appear` for the
     crossfade to content. Screens already draw shaped skeletons; Phase 3 tidies each.
   - New core components (the brief asked for them): Toggle (the platform switch, themed:
     "on" is the primary contrast colour, never Android's teal), SegmentedControl (sliding
     chrome indicator), Chip, SelectionMark (radio/checkbox mark), IconButton (48 × 48),
     CopyButton (icon → check + "Copied" for 2 s), FollowButton (check pops in),
     RefreshControl (chrome spinner), AnimatedAmount.
   - **AnimatedAmount does no maths on money:** instead of counting through numbers, the
     characters of the server's formatted figure roll into place (odometer), so every frame
     shows the old or the new server figure. Respects Hide amounts and Reduce Motion.
     `features/earnings/Amount.tsx` takes `animated` (used on hero figures in Phase 3).
   - Status badges always show a drawn mark (✓ clock ! i) with the words; marks are SVG so
     no stray characters end up in the badge's text. Count badges on tabs are primary
     contrast, not red. Tab icons fill and grow slightly when selected.
   - EmptyState/ErrorState: our own SVG drawings (box, search, messages, bell, books, receipt,
     offline cloud, torn page; any other icon on a raised card), monochrome with one chrome
     stroke and sparkle; titles in `heading`, one action.
4. **Swapped in across screens now** (no behaviour change): every Switch → Toggle, every
   RefreshControl → ours, StoreHeader and store search rows → FollowButton, order reference
   and "Copy link" → CopyButton, analytics range chips → Chip. Other ad-hoc radios, chips and
   icon buttons move to the shared ones screen by screen in Phase 3.
5. Root layout is wrapped in `GestureHandlerRootView` (toast swipe). Jest loads Gesture
   Handler's own mocks (`jest.config.js`) and stubs its UI-runtime install
   (`jest.setup.ts`); `expo-haptics` is mocked and recorded.
6. Screenshots: `docs/design/phase2/` (web build of the Components screen, dark and light).
   **Owed by the owner, on a phone:** press feel (scale, sheen, haptics), the Sheet drag,
   toast swipe, and the shimmer's cost on a low-end Android (Phase 4 measures it).

## 2026-12-03 — UI/UX polish, Phase 1: brand, fonts and design tokens (owner's brief)

A visual and interaction pass in four phases, each stopping for review (1 audit and
foundation, 2 motion, haptics and components, 3 screen by screen, 4 quality check). No
business logic, API, money rule or navigation changes. F12 (admin panel) is paused.

1. **Brand: BLACK, WHITE and CHROME** (replaces the spec's "red, black, gold, white" brand
   kit). The F0 tokens were already black/white/chrome with no red or gold brand colours;
   the only red is the error status colour. Status colours (success, warning, error, and
   now **info**) are muted, used only for status, always with an icon and text.
2. **Fonts (SIL Open Font License, files and licences in `packages/ui/fonts/`):**
   - **BBH Bogle turned out to be capitals-only** (lowercase drawn as capitals) and lacked
     ₦ and every accented letter. **Owner's choice:** Nexa Bogle for interface text
     (titles, labels, buttons, tabs, prices, numbers) and **the phone's own font for long
     and user-written text** (descriptions, chat, helper and error lines, legal text).
     BBH Hegarty was not used (heavy and wide, same missing characters).
   - **Owner's choice C: "Nexa Bogle"**, our modified BBH Bogle (renamed; the licence has
     no Reserved Font Name): ₦ (N with two bars), accented capitals for Yoruba, Igbo, Hausa
     and common French names, combining marks, ready-made tone stacks (Ọ̀ Ẹ́ Ị̄ M̀ … via a
     `ccmp` ligature, because FreeType renderers dropped separate stacked marks), tabular
     digits (all 444 units) with digit kerning removed. 20 KB. Built by
     `packages/ui/fonts/build/build_fonts.py`; proof sheet `docs/design/fonts/fonts-proof.png`.
     The accent shapes are our simple drawings, not the type designers'.
   - **Black Ops One**, subset to Latin + Yoruba/Igbo letters, unhinted: 78 KB (was 164).
     Only through `AccentText`, 24 px and up, in **4 approved places**: the wordmark, the
     welcome headline, purchase success, first sale (plus the dev-only Design tab).
   - **No font weights anywhere** (Android can silently swap a custom font for the system
     font when asked for a weight it lacks). The Tailwind preset has no weight classes;
     lint (`@nexa/config/eslint-design`) and a source scan block `fontWeight`,
     `font-semibold` etc. and stray uses of the accent font. The 228 old weight classes were
     mapped to `font-display` (Nexa Bogle): a mechanical first step, refined per screen in
     Phase 3.
   - Embedded at build time by the **expo-font config plugin** (no flash of the system
     font); loaded at runtime only on web. **Expo Go shows the system font** (it can't
     embed fonts). Needs a new development build.
3. **Light and dark (owner: dark-first).** Both themes complete; the app follows the
   phone's setting, falls back to dark, and Profile → **Appearance** offers Same as my
   phone / Dark / Light (saved on the phone in `display-prefs.json`, not secret).
   `userInterfaceStyle: automatic`. Contrast: every text pair ≥ 4.5:1 and non-text UI
   ≥ 3:1 in both themes (`docs/design/contrast.md`, checked by `app-tests/contrast.test.ts`).
   New roles: `surfaceRaised`, `accentText`, `onChrome` (always dark text on chrome),
   `info`/`infoBg`.
4. **Tokens (`packages/ui`, one source of truth):** spacing scale 4–64 with layout rules
   (screen padding 20, sections 32, related items 8–12, tap targets ≥ 48); radius sm 8,
   md 12, lg 16, xl 24, pill; type scale hero/display/title/heading/subheading/label/
   overline (Nexa Bogle, letter spacing grows as size drops) and bodyLg/body/bodySm/caption
   (system), each with a cap on the phone's text-size multiplier; elevation (3 soft shadows
   on light; surface steps, hairline and inner highlight on dark; React Native's built-in
   `boxShadow`); gradients chrome, sheen and premium surface (via the approved
   `expo-linear-gradient`: React Native's built-in gradient is still experimental);
   motion durations 0/120/150/200/300/400 ms, easings out/in/inOut, springs snappy
   (400/30/1) and gentle (170/26/1). Defaults, **not final**: tune on a real phone.
5. **Components:** `Text` (variant + tone, no weights) and `AccentText` (place-typed) join
   the core components (owner's brief). The Components screen opens on a **Design** tab.
6. **Libraries:** `expo-haptics` approved (installed in Phase 2). Already installed and
   used: react-native-reanimated 4.7 (worklets 0.13), gesture-handler 3.3, expo-font,
   expo-linear-gradient. Dev-only, not shipped: fonttools and pillow (Python) for the font
   build. Nothing else added.
7. **Audit:** `docs/design/ui-audit.md` with screenshots from the web build (no Android
   emulator in the cloud container). **Owed by the owner:** the Design tab's legibility
   block and key screens on a low-end Android phone, dark and light.
8. **Web pages (F3)** keep their weight classes through a temporary Tailwind extension
   until their Phase 3 font pass. The admin panel doesn't exist yet: it starts on these
   tokens and fonts.

## 2026-12-03 — Status: F10 and F11 published to the default branch; F12 not started

1. **Published (owner's request):** F10 (search and discovery), the F7 sale-lookup fix, the
   rate-limited retry test fix, and F11 (seller analytics, sessions A and B, with screenshots
   in `docs/screenshots/f11/`) were moved to the default branch
   (`claude/expo-react-native-setup-seo81t`). F11 shows money figures (equal to Earnings to
   the kobo): the owner's review is still expected before anything goes live.
2. **Front ends done against the mocks:** F0–F11 and Chat. No real backend yet.
3. **F12 (Admin panel) is NOT built.** The owner's brief (2026-12-03) is: a separate web app
   `apps/admin`, built in three parts (A: shared local mock server, shell, sign-in, roles,
   audit log, users and sellers, flags and kill switches; B: moderation, reports, disputes
   console; C: payout queue, ledger explorer and two-person adjustments, featured, metrics,
   admin users), each stopping for review. Next step: show the plan (permission matrix,
   screens and states, endpoints, proposed endpoints, libraries to add, what's out of scope)
   and wait for approval before writing code.
4. **Still owed:** F11 measurements on a mid-range Android phone (`docs/performance-f11.md`);
   the For You feed (R10) when the owner chooses it.

## 2026-12-03 — F11 Seller analytics, session B (front end)

Builds the rest of the F11 split on the session A contract (v0.13) and mock; no contract change.
**Money-related: owner review before merging.**

1. **Traffic & conversion:** store views chart, the traffic figures, the funnel (views → buy
   taps → checkouts → paid; bar lengths are the server's `percentOfTop`, the rate under each
   step its `rateFromPrevious`, the step in `biggestDropOff` marked "most people leave here"),
   where visitors come from (views estimated; sales and revenue from orders) and the web-link
   card (visited, opened the app, left, the server's rate). Breakdowns: product views by
   product, web visitors by platform.
2. **Timing:** a 7 × 24 heatmap in Lagos hours, orders or gross sales. Shades are the server's
   `level` (0–4) mapped to existing colour tokens (surface-muted → accent-muted → accent →
   text-muted → primary), not new colours. The best-time sentence and legend are the server's.
3. **Products:** a table of every product (gross, sales, views and conversion estimated,
   refund rate, the server's tags Best seller / Rising / Needs attention and its reason). Sort
   (tap again to flip) and search are sent to the server, rows shown in its order, 20 per page.
   **Product analytics** (`/seller/analytics/product/[id]`): its figures, its funnel and "How
   buyers use it" (opened by, completion, typical time, downloads used of the limit, the
   server's drop-off sentence and bars). Another store's product → "Product not found".
4. **Content engagement:** content opens and average completion (estimated), opens by product,
   and the server's best sellers listed to open their drop-off.
5. **Flagged sections** (Subscriptions, Tips, Referrals, Physical products, Services) are
   built from their catalogue figures and listed only when their flag is on; opened by link
   with the flag off they say "Not available yet". Products and Timing are always listed.
6. **Performance:** see `docs/performance-f11.md`. Stand-ins only (no phone here): the mock's
   slowest analytics call 72 ms, repeats p95 ≤ 13 ms (Node); bundles 8.92 MB Android, 8.74 MB
   iOS. Not yet measured on a mid-range Android phone.
7. **Not built:** real rollups and reconciliation, pre-computed product rankings, a web
   analytics dashboard, drag-and-drop, per-product heatmaps, cohort charts.

## 2026-12-02 — F11 Seller analytics, session A (front end)

**Scope change (owner's decision):** a detailed dashboard well beyond the spec's "v1" (total
earnings, earnings by product, sales count, upcoming payout, simple charts). It also takes the
digital-product parts of R6 "Vendor analytics" (average order value, repeat buyers, traffic
sources) without a flag; R6's physical parts (returns, delivery) stay behind flags. Split in
two sessions: **A (this one)** = contract, events, mock, overview, sections Revenue / Sales /
Customers, metric detail, export, Home headlines; **B (next)** = Traffic & conversion
(funnel, sources, web-link opens), Products table and product analytics, Content engagement
(drop-off), Timing heatmap, flagged sections, performance numbers. The contract and the mock
for B are already done. **Money-related: owner review before merging.**

1. **Hard rules in code:** every value, change ("+12% vs previous 7 days"), rate, share,
   heat level and chart point comes from the server; the app only formats (`format.ts`) and
   draws. A source scan (`app-tests/no-analytics-maths.test.ts`) forbids sums, divisions,
   percentages and rounding in `features/analytics` and `lib/events`. Kobo→naira for axes and
   seconds→"12 min" go through `@nexa/ui` (`koboToNairaInput`, new `formatDuration`).
2. **Money vs estimated:** each metric has a `kind`: **money** (built only from the F7
   earnings entries; equals Earnings to the kobo), **record** (counted orders, payments,
   buyers, follows) or **estimated** (behaviour events; "Estimated" badge, never mixed into
   money totals). `net_sales` = F7 "today" figure (sales only); `net_earnings` = sales minus
   refunds and reversals = the statement and transactions for the same dates. Pending,
   available and next payout are F7's own figures (not tied to the range).
3. **Proposed endpoints** (contract v0.13, all `x-status: proposed`): `POST /v1/events`;
   `GET /v1/analytics/metrics | summary | timeseries | breakdown | products | products/{id} |
customers | funnel | sources | heatmap | insights`, `POST /v1/analytics/insights/{id}/dismiss`,
   `GET/PUT /v1/analytics/dashboard`, `POST /v1/analytics/exports` (CSV, F7 statement pattern).
   Ranges `today | yesterday | 7d | 30d | 90d | 12m | all | custom` in Africa/Lagos, compare
   on/off (previous period of the same length; today → yesterday up to the same time).
   Buckets chosen by the server (≤ 2 days hour, ≤ 90 days day, ≤ 12 months week, else month),
   ≤ 100 points. Errors `RANGE_TOO_LARGE` (custom > 2 years, or a bucket with > 100 points),
   `METRIC_NOT_AVAILABLE`, `DATA_NOT_READY` (409 + `retryAfterSec`; the app shows "being
   prepared" and asks again). `summary.hasActivity` (server decides the new-seller state) and
   per-metric `errors` (one widget fails alone). Added beyond the brief: `breakdown`,
   `funnel`, `sources`, insight dismiss.
4. **Events:** `store_view, product_view, buy_tapped, checkout_started, payment_succeeded,
content_opened, share_tapped, follow, unfollow, open_in_app, search`, with `source`
   (search, home, discover, store_page, product_page, library, web_link, qr, notification,
   ref_code, other) and `webPlatform` (WhatsApp, Instagram, TikTok, X, Facebook, other). App:
   queued in a JSON file (500 max), batches of 50 every 30 s / at 20 / on background / on
   reconnect; random anonymous id per install. Web: `sendBeacon` in live mode. Free text is
   scrubbed of digit runs and email-like text on the phone. **For the backend:** remove the
   seller's own visits and bots, count "paid" from real payments, drop personal data. External
   links get `src=web_link` (or `ref_code`), the store QR `src=qr`, notification taps
   `src=notification`.
5. **Buyer privacy (NDPA):** first name + masked reference (`••7Q2`) only; no phone, email or
   surname anywhere in analytics (tests check). **For the lawyer:** whether even first names
   should be shown for small stores where a first name could identify someone.
6. **Mock:** Adaeze's F7 history is now **12 months** (salary days, weekends, Christmas,
   Sallah, quiet January, Friday-evening peak, growth) with stable buyer ids (a third return).
   Analytics money is computed from the same entries; a Vitest test proves money equals the F7
   transactions for every range. Failed/cancelled/unfinished payments and behaviour are
   generated to fit (views ≥ taps ≥ checkouts ≥ paid). F6 purchases count at once. Amaka = no
   data; Dev switch "analytics processing" = DATA_NOT_READY. Insights are mock rules.
7. **Hide amounts** masks money figures (F7 #7: masked, not blurred; no `expo-blur`).
8. **Dashboard layout** saved on the server; default: net earnings, gross sales, orders,
   store views, conversion rate, new buyers, average order value, refund rate. Edit with
   move up/down (no drag-and-drop library). Flagged metrics appear only when their flag is on
   (`memberships`, `tips`, `referrals`, `servicesTab`, new `physicalProducts`).
9. **Offline:** last loaded figures (this session) with their time; not saved on the phone
   (seller money figures stay off disk except what F7 already keeps).
10. **Library (approved):** `react-native-gifted-charts` ~1.4.83 (+ `gifted-charts-core`),
    with react-native-svg and expo-linear-gradient. Jest uses a stand-in (its timers outlive
    test files); the chart tests use the real library. Custom dates: an in-house calendar.
11. **Accessibility:** every chart has the server's one-sentence summary and "View as table".
12. **Not built (session A):** the screens listed for session B, real rollups or reconciliation,
    an AI insights engine, buyer contact details, a web analytics dashboard, drag-and-drop.

## 2026-11-29 — F10 Search and basic discovery (front end)

1. **Home is server-driven** (`GET /v1/discover/home` → `{ sections: [{ id, type, title, items }] }`,
   contract v0.12, replaces F0's fixed `featuredStores / trendingProducts / newProducts`). The
   app renders the types it knows **in the server's order** and quietly skips unknown types and
   empty sections, so a campaign can change Home without an app release. Each section ≤ 10 items
   (F0 #8 still holds: Home is not paginated).

   | Type                     | Shows                                                                                 | Module / flag        |
   | ------------------------ | ------------------------------------------------------------------------------------- | -------------------- |
   | `featured`               | Featured products, labelled; only when sent                                           | R10 (server decides) |
   | `trending`               | Most sales in the last 7 days; See all                                                | F10                  |
   | `from_stores_you_follow` | Newest from followed stores (signed in, follows)                                      | F2 + F10             |
   | `categories`             | Category tiles → category screen                                                      | F10                  |
   | `new_arrivals`           | Newest live products; See all = `GET /v1/products`                                    | F10                  |
   | `stores`                 | Stores to explore (**proposed**, replaces `featuredStores`; the web prerenders these) | F10                  |

2. **Home layout (approved).** Buyer: search bar, library shortcut when they own something (F5),
   sections. Seller: today's earnings (F7), Quick add (F4), Share store (F2), Requests with the
   server's needs-attention count (F8), then "Shop" and the same sections.
3. **Endpoints.** From the spec: `GET /v1/search`, `/v1/discover/home`, `/v1/discover/trending`,
   `/v1/discover/categories`. **Proposed:** `GET /v1/search/suggestions?q=` (≤ 8, page shape
   with `nextCursor: null`), the sort options `relevance | newest | price_asc | price_desc`
   (stores: relevance and newest only), `exact=true` ("Search instead for …"), the `stores`
   section type, `ProductSummary.image` (small/medium/large, like store avatars), `StoreResult`
   (category, avatar, product count, isFollowing). New arrivals has no endpoint of its own.
   Errors: `QUERY_TOO_SHORT` (< 2 letters, unless browsing a category or type), `INVALID_FILTER`
   (unknown type/category/sort, min > max, price sort for stores), `RATE_LIMITED`.
4. **Search response:** `query`, `correctedQuery`, `total` (may be an estimate), both tabs'
   `counts`, and `facets` (types, categories, price ranges, each with a count; each facet counts
   with the other filters applied). **Price quick picks are server-chosen** (Under ₦2,000,
   ₦2,000–₦5,000, ₦5,000–₦10,000, Over ₦10,000 in the mock). The buyer types naira, the app
   sends kobo (`parseNairaToKobo`); the app never filters, ranks or reorders.
5. **Stable cursors:** the mock freezes the order of every matching id in a snapshot on the
   first page; later pages read from it (search, trending and `GET /v1/products`). Added or
   re-priced products never cause duplicates or gaps; a product that stops being public while
   someone pages is dropped, never shown. **The real backend needs the same guarantee** (keyset
   on fields that don't change plus an "as of" time, or the engine's point-in-time snapshots).
   An expired snapshot (30 min, 200 kept) starts a new one and may repeat items.
6. **Route parameters (approved):** `/search?q=&kind=&type=&category=&min=&max=&sort=&exact=`
   (prices in kobo), `/category/{slug}?type=&min=&max=&sort=`. The scroll position is kept in
   memory per search (not in the route). `search` and `category` are reserved store slugs and
   accepted app links.
7. **Typing:** the query goes to the route 300 ms after the last key press; each query has its
   own TanStack key and AbortSignal, so an older, slower answer is cancelled and can never
   replace a newer one; old results stay on screen ("updating…"). The client takes a `signal`
   per call (`ABORTED` error code).
8. **On the phone, no new library (approved):** recent searches (last 10, cleared on sign-out)
   and the last Home (per user, shown at once and offline, deleted on sign-out) are small JSON
   files via `expo-file-system` (`lib/json-file.ts`). Never secure storage or AsyncStorage.
9. **Mock catalogue:** 5,000 products and 500 stores from a fixed seed (`search/catalogue.ts`),
   built on the first request, served under the fixtures by the products and stores mocks
   (copy on write; nothing generated is saved). It includes private stores and unlisted, draft,
   pending-review and unpublished products on purpose (tests prove they never show).
   `EXPO_PUBLIC_MOCK_CATALOGUE_SIZE` (default 5000; 0 in tests unless a test opts in).
10. **Synonyms (proposed, 32 groups)** in `packages/mocks/src/search/synonyms.ts`: aso ebi /
    asoebi / aso-ebi, waec / wassce / neco / jamb / utme / past questions, naija / nigeria / 9ja,
    ileya / sallah / eid, pikin / children / kids, okrika / thrift / bend down select, owambe /
    party, ankara, adire, agbada, gele, jollof, suya, cv / resume, nysc / corper, skincare,
    braids, afrobeats, beat / instrumental, small chops, puff puff, akara, lagos / eko, abuja /
    fct, port harcourt / ph, side hustle, pos, spreadsheet / excel, lesson note / plan, trad /
    traditional wedding, ebook / e-book, wig / frontal. **Typo tolerance** in the mock: one
    edit for words of 4–7 letters, two for 8+, only when nothing matched (like pg_trgm).
11. **Trending** = sales in the last 7 days: F6 paid orders and F7 earnings sales (deduplicated
    by order, refunds and reversals excluded) plus the generated catalogue's sales. A purchase
    made in the app moves its product up.
12. **Release modules on Discover:** `leaderboards` (R12), `featuredCollections` (R10),
    `studentMarketplace` (R7), off by default; when on they show only a "coming soon" card.
13. **Analytics** (`lib/analytics.ts`): `search_performed` (query, kind, result count, filters in
    kobo), `search_no_results`, `filter_applied`, `result_tapped` (kind, position),
    `home_section_tapped` (section type, position), `category_opened`.
14. **Performance:** see `docs/performance-f10.md`. Not yet measured on a mid-range Android
    phone (no device here). Stand-ins: mock search p95 16 ms on 5,000 products (Node);
    throttled browser (4× CPU, Fast 3G, 800 ms mock latency) 1.7–2.7 s from app ready to first
    results, and scrolling 499 results averaged 52.6 fps (p95 frame 33 ms) on React Native Web.
    The List benchmark (Dev settings, or `nexahub://dev/list-benchmark` in mock builds) gives
    the real numbers on a phone.
15. **F7 fix (owner asked, 2026-11-30):** the earnings mock's `recordSale` looked products up
    in the hand-written fixtures only, so sales of products created in the app (or generated
    ones) never reached Earnings. Fulfilment now passes the store the order was placed with
    (`FulfilledOrder.storeSlug`, from the order's item) and the seller is that store's owner.
    Tests: `packages/mocks/src/__tests__/earnings-sale-recording.test.ts` (both fail without
    the fix). Money-related: **owner review before merging**.
16. **Retry buttons don't return the refetch promise** (`onRetry={() => void query.refetch()}`,
    also in Profile, Data export and Interests). The test library awaits a press handler's
    return value inside `act()`, where fake timers can't advance, so a retry that was backing
    off (429, network) never finished in tests. On phones `Pressable` ignores the value. The
    "offline → Retry while rate limited → server message" search test is back.
17. **For You is next on the owner's list (reminder, 2026-11-30):** R10's For You feed is not
    built. It fits the server-driven Home: a new section type the server can start sending.
18. **Not built:** a recommendation engine or For You feed, a real search engine, leaderboards,
    featured-slot content and scheduling, the student marketplace, server-side search history.

## 2026-11-29 — Status: F5–F9 and Chat published to the default branch

1. **Published (owner's request):** the work of F5 (library), F6 (checkout), F7 (earnings),
   F8 (refunds and disputes), F9 (notifications) and Chat was moved to the repository's
   default branch (`claude/expo-react-native-setup-seo81t`) so new sessions start from it.
   F6–F8 touch money (checkout, earnings, refunds): the owner asked for this push; their
   review of those changes is still expected before anything goes live.
2. **Where things are:** module rules in `CLAUDE.md` (with a Status section and testing
   gotchas), every module's decisions below (newest first), try-it notes in `README.md`,
   screenshots in `docs/screenshots/` (`f5-f9/`, `chat/`), real push setup in
   `docs/push-setup.md`, the contract in `packages/api-contract/openapi.yaml` (v0.11; endpoints
   not in the spec are marked `x-status: proposed`).
3. **Defaults still "not final"** (each is one constant in a mock server): 3-day earnings hold,
   ₦1,000 minimum payout, ₦50,000 Tier 0 limit, Monday payouts (F7); 7-day refund window,
   > 30% used, 48 h seller answer, 7 days to ask Nexa (F8); 3-hour sales batching, hide amounts
   > on, soft ask every 30 days at most twice (F9); 3 messages per request, 15-minute unsend,
   > read receipts on (Chat).
4. **Open:** Part 9 decision #1 (how funds are held: no "wallet" wording until then); the real
   backend (`apps/api`), admin panel, moderation queue (F12), WebSocket chat, real FCM/APNs,
   email and SMS sending. Small follow-up: the attached-product label in chat says "View
   product"; it should name the product.
5. **Next module:** F10 (search and discovery).

## 2026-11-29 — Chat (owner's addition to the spec; front end)

Approved with the proposed defaults. Not in the spec: every endpoint is **proposed**.

1. **Contract v0.11 (all proposed):** `GET/POST /v1/conversations` (chats or requests;
   open-or-create per pair; `to` is a userId, a username from a public profile, or a store
   slug; optional product/order context), `GET /v1/conversations/unread-count`,
   `GET/PATCH /v1/conversations/{id}` (mute, delete for me), `…/accept`, `…/decline`,
   `…/read`, `GET/POST /v1/conversations/{id}/messages` (newest first; `cursor` for older,
   `after` for newer; `clientMessageId` so a retry never sends twice), `DELETE
/v1/messages/{id}` (unsend), `POST /v1/chat/uploads`, `GET/PATCH /v1/chat/settings` (read
   receipts), `GET/POST /v1/blocks`, `DELETE /v1/blocks/{userId}`, and chat reports through
   the existing `POST /v1/reports` with a `target` (message, conversation, user; product
   reports unchanged). Errors: `RECIPIENT_UNAVAILABLE`, `CANNOT_MESSAGE_SELF`,
   `MESSAGE_TOO_LONG`, `REQUEST_LIMIT_REACHED`, `CHAT_RATE_LIMITED`, `UNSEND_WINDOW_PASSED`,
   `ATTACHMENT_TOO_LARGE`, `ATTACHMENT_TYPE_NOT_ALLOWED`, `ORDER_NOT_IN_CONVERSATION`.
2. **Who can message whom (approved):** anyone signed in, one-to-one. A buyer writing to a
   **store** lands in the seller's Chats; any other first contact is a **message request**
   (Accept / Delete / Block). The sender can send 3 messages until it's accepted; replying
   accepts it. No "Seen" on requests.
3. **Content:** text (1,000 characters), photos (JPEG/PNG/WebP, 10 MB, 4 per message),
   product cards, order cards (only between that order's buyer and seller). No voice notes,
   files, payments or offers in chat.
4. **Read receipts (approved): on**, with Profile → Privacy to turn them off (then you don't
   see others' either). **Unsend (approved):** 15 minutes, both sides see "Message removed";
   no editing.
5. **Scam warnings (approved): server-side.** The server flags risky messages (account
   numbers, "pay to my account", leaving the app, phone/WhatsApp numbers, unknown links) and
   both sides see its warning, with Report. The app has no rules of its own (a scan checks).
   Rate limits (new chats per day, messages per minute) are server-only.
6. **Block:** both ways, never revealed (`RECIPIENT_UNAVAILABLE` with a neutral message); the
   chat disappears for the blocker; Profile → Privacy → Blocked people to unblock.
7. **Privacy:** no phone numbers or emails in chat (a scan checks); name, username, avatar,
   and the store name when chatting with a store.
8. **Real time:** until the backend has WebSocket/SSE, the open chat polls every 3 s and the
   lists every 15 s (and on focus). The outbox keeps unsent messages and sends them when the
   phone is back online; a failed one says "Not sent. Tap to retry."
9. **Notifications (F9):** a new **Messages** category and Android channel; `message_received`
   is **push only** (chat isn't in the notifications inbox, never SMS); "hide amounts" now
   also hides message previews (on by default: "Sent you a message."); several messages from
   one person: "Chidi sent 3 messages."; muted chats get no push; a push opens the chat; no
   toast for the chat on screen. The Messages tab badge = unread chats + requests.
10. **Refund disputes stay out of chat (F8):** an order card in chat links to the order and
    to "Report a problem"; a dispute is still an order timeline.
11. **Creator broadcast channels (R3):** a third "Channels" tab in Messages behind the
    off-by-default `memberships` flag (approved; built with R3).
12. **Mock:** `MockChatServer`; fixtures for Chidi (with Adaeze's store about his order, with
    Tunde, with Ngozi, a request from Tolu, a flagged request from "Quick Deals NG") and
    Adaeze with Amaka. Dev settings → Chat: reply in my newest chat, receive a request, a
    scam-style message, auto-reply.
13. **Fixed on the way:** `/chat` added to the app's link routes and reserved store links.
14. **Not built:** groups, calls, voice notes, files, typing indicators, payments in chat,
    search, editing, end-to-end encryption (incompatible with server-side scam checks and
    moderation; encrypted in transit and at rest instead), the real WebSocket server, the
    moderation queue (F12), chat on the web.

## 2026-11-29 — Messages tab is for chat; notifications move to a bell (owner's change)

**Changes the spec.** Part 1's navigation map says the Messages tab holds "creator broadcast
channels, members-only posts, notification inbox. No buyer DMs." The owner decided the Messages
tab is for **chat**: buyers with sellers, buyers with buyers, sellers with sellers.

1. **Notifications moved** out of the Messages tab to their own screen, `/notifications`, opened
   from a **bell with the unread count** on the Home header. The Messages tab no longer has a
   badge. Taps on notifications with no known target open `/notifications`.
2. **Messages tab today:** an empty state ("Chats with buyers and sellers will show up here").
   **Chat itself is not built:** it is a new module (not in the spec's endpoint list) and needs
   its own plan and approval: endpoints, real-time delivery, blocking and reporting,
   moderation, abuse and fraud controls (off-platform payment scams), media, and privacy.
3. **Still true:** a refund dispute stays an order timeline with notes, not a chat (F8).
   Notifications are alerts, not messages.
4. **Open:** where creator broadcast channels and members-only posts (R3) go, now that Messages
   is chat. They are behind the off-by-default `memberships` flag; the placeholder card was
   removed from the inbox.
5. **Fixed on the way:** `/disputes` and `/notifications` (and `/orders`) were missing from the
   app's deep-link route list and the reserved store links, so a link to them could have been
   read as a store.

## 2026-11-29 — F9 Notifications (front end)

1. **Contract v0.10.** From the spec: `GET /v1/notifications` (cursor; `id, event, category,
title, body, target {type, id}, createdAt, read, groupCount`), `POST /v1/devices` (Expo push
   token, platform, app version), `PATCH /v1/notification-preferences` (per category and
   channel, plus `hideAmounts`). **Proposed:** `GET /v1/notification-preferences`,
   `POST /v1/notifications/{id}/read`, `POST /v1/notifications/read-all`,
   `GET /v1/notifications/unread-count`, `DELETE /v1/devices/{id}` (sign-out). Errors
   `DEVICE_TOKEN_INVALID` (400), `PREFERENCE_LOCKED` (409).
2. **Event catalogue** (spec F9 + security): `NotificationEvent` with `x-catalogue` (category,
   allowed channels, locked channels, module, flag), mirrored in `NOTIFICATION_CATALOGUE`
   (`rules.ts`); a test keeps them equal. Release modules stay off behind new flags: tips (R1),
   memberships (R3: renewal, drop, broadcast channels), referrals (R8), reviews (R11),
   earnerLevels (R12). The app never uses the catalogue (a scan checks); only the mock worker
   and the Dev log do.
3. **Locked (approved):** the inbox for every category; SMS for security and payouts (SMS is
   only allowed there); email for receipts (`order_paid`) and completed refunds. A category's
   channel shows a lock when every visible event in it locks that channel (Orders email,
   Security/Payouts SMS and inbox); otherwise a mandatory event is still sent (logged
   "mandatory"). Email defaults off for Sales and Updates, on elsewhere.
4. **Batching (approved):** sales within 3 hours on the same Lagos day become one item ("3
   sales today", the server's net total), tap → Earnings.
5. **Hide amounts in notifications (approved): on by default**, a server preference so lock
   screens never show figures. The F7 eye toggle stays a separate, in-app setting.
6. **Permission in context (approved):** our own card after a successful purchase (F6 status
   screen) or when the first-sale card is dismissed (F7), never on first launch; the OS prompt
   only after Yes. "Not now" → no card for 30 days, at most twice; OS denial → never again,
   Preferences shows "Turn on notifications" (system settings). Android channels are created
   before any prompt (Android 13+).
7. **Devices:** registered after permission and on token changes (the old registration is
   removed); removed on sign-out through a new `onBeforeSignOut` hook that runs while the
   session is still valid (`logout()` runs it before the server logout). Registering a token
   another account had moves it (one phone, one person).
8. **Taps:** order, dispute, earnings, sale, payout, library item, store; unknown → inbox.
   Closed (last response on start), background and open all route the same way and mark the
   item read; an order also re-checks through `handleOrderUpdate` (F6). While the app is open:
   no system banner, a toast you can tap (the toast store gained an optional `onPress`).
9. **Mock bus:** F1 sign-in on a new phone (an account that has signed in elsewhere before),
   F6 purchase paid (also late transfers), F7 sale / payout paid, failed, frozen / bank account
   added or changed (new `MockEarningsServer.onEvent`), F8 dispute notifications (now awaited
   before saving). Email and SMS are only logged. Dev settings → Notification log shows every
   channel decision and why; "Send every event to me" covers the catalogue.
10. **Libraries:** `expo-notifications`, `expo-device` (approved). Installed with
    `EXPO_OFFLINE=1 npx expo install` (the proxy blocks Expo's version API; offline uses the
    SDK's bundled versions). Real push setup: `docs/push-setup.md`.
11. **Not built:** real FCM/APNs sending, email and SMS sending, WhatsApp (R5), broadcast
    channels and members-only posts (R3, a placeholder behind the flag), DMs, quiet hours,
    digests, template editing.

## 2026-11-29 — F8 Orders, refunds and disputes (front end)

**Money-related: needs your review before merging.** The mock is a pretend server: the real
refund goes through the provider and reverses the ledger.

1. **Contract v0.9.** From the spec: `POST /v1/orders/{id}/refund-request` (reason, details,
   evidence ids; optional Idempotency-Key), `GET` and `POST /v1/disputes/{id}/evidence`. The
   order response gains `timeline` (every state change: `actor` buyer/seller/admin/system,
   `type`, `at`, optional `note` and evidence) and `dispute` (the latest case). **Proposed:**
   `GET /v1/orders/{id}/refund-eligibility?reason=` (allowed or not, code, message, deadline),
   `GET /v1/disputes?role=buyer|seller&status=open|escalated|closed` (cursor, plus a server
   `needsAttention` count for the badge), `GET /v1/disputes/{id}`, `POST …/respond`
   (approve / decline with a reason and photos), `POST …/notes`, `POST …/escalate`,
   `POST …/cancel`, `POST /v1/evidence/uploads` (pre-signed PUT, like store images). Error
   codes: `REFUND_WINDOW_CLOSED`, `CONTENT_SUBSTANTIALLY_USED`, `REFUND_ALREADY_REQUESTED`,
   `REFUND_NOT_ALLOWED`, `ORDER_NOT_ELIGIBLE` (409), `EVIDENCE_TOO_LARGE`,
   `EVIDENCE_TYPE_NOT_ALLOWED`, `EVIDENCE_LIMIT_REACHED` (400), `RESPONSE_DEADLINE_PASSED`,
   `DISPUTE_NOT_OPEN` (409). F7 gains an `on_hold` entry status and `summary.onHold`.
2. **States (approved):** requested → seller_approved | seller_declined | escalated (no answer);
   seller_declined → escalated (buyer asks Nexa) | closed (not asked in time); escalated →
   decided_refund | decided_no_refund (final); approved/decided_refund → refunding → refunded |
   refund_failed (retried); requested/seller_declined/escalated → cancelled (buyer);
   chargeback_open → refunded (lost) | closed (won). Order (Part 5): escalated and
   chargeback_open → `disputed`; refunded → `refunded`; closed, cancelled and
   decided_no_refund put the order back.
3. **Defaults, NOT final:** 7-day window from payment (decision #5); "substantially used" =
   more than 30% of pages or minutes, or any download, or a link that was opened (not applied
   to "Didn't get access" or "Charged twice"); seller has 48 hours, then it goes to Nexa
   automatically; 7 days to ask Nexa after a decline; a failed provider refund retries after
   an hour; evidence images only (JPEG/PNG/WebP), 10 MB each, 5 per side per case. All in
   `packages/mocks/src/disputes/server.ts`; the app never uses them (a source scan checks).
4. **Full refunds only.** The amount is the order price, from the server. A completed refund
   does everything once: order refunded, entitlement revoked (F5 "You were refunded"), one
   negative earnings entry for the seller (a refund of a sale still pending nets out inside
   pending), timeline events, notifications for both sides (`MockDisputeServer.onNotify`, the
   F9 hook). Repeating it adds nothing (tests).
5. **Abuse limit:** server-only. One mock buyer (Ngozi) gets `REFUND_NOT_ALLOWED` with a
   neutral message; no thresholds, rates or counts anywhere in the app (a scan checks).
6. **Not a chat:** notes are timeline entries for Nexa and the other side to read; no
   replies, no messaging endpoints or routes (a scan checks).
7. **Chargebacks** are a separate case kind, clearly marked "The buyer's bank opened a
   dispute"; the sale is held (`on_hold`) if not yet paid out; lost → a reversal entry, won →
   the hold is released.
8. **Admin = Dev settings** (no admin panel yet): Nexa decides refund / no refund with a note,
   chargeback won/lost, the next provider refund fails, retry. "Advance time" (F7) moves the
   deadlines and the window.
9. **Fixtures** (relative to now, shared by the orders, library, earnings and disputes mocks):
   Chidi has orders inside the window, outside it, heavily used, refunded, with Nexa and
   waiting for Adaeze; new login **Ngozi Eze** (`0804 444 0000`). Older F5/F6 mock tests skip
   these fixture orders. Fixed on the way: F7's seeded refunds were overwriting their own sales.
10. **Not built:** chat, partial refunds, the admin panel, real provider refunds and chargeback
    webhooks, physical/service orders, push (F9), reviews and the reports moderation queue.

## 2026-11-28 — F7 Earnings and payouts (front end)

**Money-related: needs your review before merging.** There is **no ledger** here: the mock is a
pretend server that keeps entries and works out every figure itself.

1. **Contract v0.8.** From the spec: `GET /v1/earnings/summary` (pending + `nextAvailableAt`,
   available, paid to date, `nextPayout {date, amount}` or `noPayoutReason` + message, minimum
   payout, `tierLimit`, `today {salesCount, net}`, `firstSale`, `feeLabel`),
   `GET /v1/earnings/transactions?type=` (sale, refund, reversal, payout, adjustment; gross,
   fee, net in kobo; status pending/available/paid; `availableAt`; `payoutId`; buyer first
   name only), `PUT /v1/payout-account`, `GET /v1/payouts`. Payout states exactly Part 5
   (`scheduled, processing, paid, failed, retrying, frozen`) with a `reason`. **Proposed:**
   `GET /v1/banks`, `POST /v1/payout-account/resolve` (server-side name check `ok | warning |
blocked`, `resolveId`), `GET /v1/payout-account` (masked, 404 when none), `GET
/v1/payouts/{id}` (entries it covers), `POST /v1/earnings/statements` (date range + CSV/PDF →
   short-lived signed URL). Error codes: `ACCOUNT_RESOLVE_FAILED` 422, `ACCOUNT_NAME_MISMATCH`
   422, `INVALID_ACCOUNT_NUMBER` 400, `BANK_NOT_SUPPORTED` 422, `STEP_UP_REQUIRED` 403,
   `PAYOUT_ACCOUNT_LOCKED` 423, `PAYOUTS_DISABLED` 503, `TIER_LIMIT_REACHED` 409.
2. **OTP step-up (approved, proposed in the contract):** no new endpoint. `POST
/v1/auth/otp/request {purpose: step_up, channel}` (signed in; the server sends to the
   user's own phone) and `/verify` returns `{ stepUpToken, expiresAt }` (5 minutes, single use)
   instead of a session; `PUT /v1/payout-account` takes `X-Step-Up-Token`, else 403
   STEP_UP_REQUIRED. The screen reuses the F1 pieces (`OtpInput`, countdown, Android SMS
   auto-read), not `VerifyScreen` (tied to sign-in).
3. **Safety hold after a change (approved, proposed):** changing an existing account holds
   payouts for **24 hours** (`payoutsHeldUntil`, reason `account_change_hold`). The first
   account has no hold. More than 3 changes in 30 days → `PAYOUT_ACCOUNT_LOCKED` (mock).
4. **Defaults, NOT final (Part 9):** digital hold **3 days** (#5), minimum payout **₦1,000**
   with smaller amounts carried over (#6), Tier 0 payout limit **₦50,000 cumulative** (#12).
   One constant each in `packages/mocks/src/earnings/server.ts`. Payout day (approved
   proposal): **Mondays 10:00 Lagos time**, covering what is available by then. Payouts cover
   whole entries, oldest first, up to the tier limit; when the limit holds entries back and
   what fits is below the minimum, the reason is `tier_limit`.
5. **Decision #1 is open:** no "wallet" or "we hold your money" anywhere; neutral words
   ("Earnings", "Available for payout", "Pending", "Paid to date"). **All F7 text is in
   `apps/mobile/src/features/earnings/copy.ts`**; a test checks the wording and that the
   earnings screens have no inline text.
6. **No maths in the app:** every figure is the server's, formatted with `formatKobo` through
   one `Amount` component (which also does "Hide amounts"). The source scan from F6 covers the
   new code; tests compare what's on screen with the API response.
7. **Hide amounts (approved):** figures are masked (`₦ ••••`), not blurred (a blur needs
   `expo-blur`). Remembered in secure storage. The fee rule label "5% + ₦10" stays visible (a
   label, not an amount).
8. **Bank details:** the full account number exists only in the setup screen's memory and on
   the confirm step; everywhere else (API responses, payouts, history) it is masked
   `•••• 1234`. Never logged or stored by the app (tests check the files and the keychain).
   Name mismatch: the app shows the server's `nameCheck` and message: a warning needs the
   seller's tick, a block can't be saved.
9. **First-sale moment:** the summary's `firstSale`; the card shows once (remembered on the
   phone by its transaction id).
10. **F6 → F7:** the mock checkout's fulfilment now tells the earnings mock
    (`MockOrderServer.onFulfilled`), which records a pending sale for the product's seller with
    the order's snapshot (gross, fee, net). Buy as Chidi (`0805 555 0000`) the "Shea Butter
    Skincare Guide", sign in as Amaka (`0807 777 0000`) and it is there.
11. **New mock logins:** Amaka Obi (`0807 777 0000`, amakaskincare, no sales), Tunde Bakare
    (`0806 666 0000`, studysmartabuja, one first sale, no bank account). Adaeze has five months
    of history, two refunds, one reversal and a payout that was paid on the retry (Tier 1, so no
    limit). **Test account numbers:** ending `1111` → not found; `0000` → name warning; `9999`
    → name blocked; the "Test MFB" bank → not supported.
12. **Dev settings → Earnings:** advance the mock clock by N days; run the weekly payout (paid ·
    failed → retrying → paid · failed twice → frozen); payouts kill switch.
13. **Statements:** the app gets the signed URL, saves the file in the app's cache and opens the
    share sheet (expo-file-system, expo-sharing). In mock mode the PDF is made from the mock's
    HTML with expo-print (the real backend sends the PDF).
14. **Mock consistency test** in `packages/mocks` (Vitest, the same version as the web; the mock
    package now has a `test` script): a seeded random walk of sales, refunds, time jumps and
    payout runs; pending + available + paid to date always equals the entries' total, and paid
    to date equals the paid payouts.
15. **Replaced:** the F2 payouts placeholder (`/seller/payouts`) and its reminder link →
    `/seller/bank-account`; the reminder hides once there is an account. Home shows sellers a
    "Today" card; the Store tab dashboard links to Earnings.
16. **Not built:** the ledger, payout batching, Flutterwave Transfers, real bank resolve, KYC
    (placeholder screen), refunds and reversals being created (F8), support (placeholder), push.

## 2026-11-28 — F6 Checkout and payments (front end)

**Money-related: every line here needs your review before merging** (spec Part 7).

1. **Contract v0.7.** From the spec: `POST /v1/orders` (one product, one seller,
   `Idempotency-Key` required; body `{ productId, expectedPrice }`; returns the snapshot
   `price`, `fee`, `sellerNet` in kobo), `POST /v1/orders/{id}/pay` (`{ method: card |
bank_transfer | ussd }`, optional `Idempotency-Key`; returns `checkoutUrl`, `reference`,
   `returnUrl`, `expiresAt`), `GET /v1/orders/{id}`. Order states exactly as Part 5 (`pending,
paid, fulfilled, completed, refunded, disputed`); payment states `initiated, pending,
successful, failed, cancelled, expired`. `/v1/webhooks/flutterwave` and `/paystack` are
   listed as backend-only (`x-internal`), with no client method. **Proposed:** `GET
/v1/orders?status=&cursor=` (history; only orders with at least one payment attempt),
   `POST /v1/orders/{id}/receipt-email` (approved), a `viewer` field on the public product
   read (`owned`, `entitlementId`, `isOwnProduct`; signed-in only, so web pages stay
   cacheable), an optional `details` on errors (`PRICE_CHANGED` → `currentPrice`,
   `ALREADY_OWNED` → `entitlementId`; `ApiError.details` in the client), `slug` on the order
   item, and the receipt facts on the order (no separate receipt endpoint). Error codes:
   `ALREADY_OWNED` 409, `OWN_PRODUCT` 409, `PRODUCT_UNAVAILABLE` 410, `PRICE_CHANGED` 409,
   `IDEMPOTENCY_CONFLICT` 409, `PAYMENT_EXPIRED` 409, `CHECKOUT_DISABLED` 503,
   `RATE_LIMITED` 429, plus `ORDER_ALREADY_PAID`, `ORDER_NOT_PAID`, `EMAIL_REQUIRED` 409.
2. **The buyer pays the clean price;** the fee (5% rounded + ₦10) comes out of the seller's
   share. The rule exists only in `packages/mocks/src/orders/fees.ts` (the F4 fee preview now
   uses it too). A test scans the app's source for kobo arithmetic, the fee rule and the mock's
   fee function (`app-tests/no-money-maths.test.ts`).
3. **Two taps:** Buy opens the sheet and creates the order (the sheet shows the server's
   snapshot price); Pay starts the payment. **Idempotency:** one key per buy attempt and
   expected price, kept while the app runs (reopening the sheet or retrying returns the same
   order); one key per Pay tap (a double tap or retry returns the same attempt). The mock
   server also serialises concurrent requests with one key (the real one: a unique
   constraint). PRICE_CHANGED → "Continue at ₦X" starts a new attempt (new key).
4. **Pay again (your choice):** a new attempt on the same order while it is `pending`, at the
   snapshot price. If the product's price changed since, `/pay` says PRICE_CHANGED and the
   app offers the product page with the new price; if it is gone, PRODUCT_UNAVAILABLE. Part 5
   has no expired order state, so an unpaid order simply stays `pending`.
5. **Never trust the redirect.** After the hosted checkout, whatever the browser says
   (redirect with `status=successful`, cancel, closed), the app goes to `/orders/[id]/status`
   and asks `GET /v1/orders/{id}`: backoff 0, 1, 1.5, 2, 3, then every 5 s, for up to 60 s;
   still `initiated` after 10 s → "You didn’t finish paying"; still pending → the Pending
   screen, which asks every 10 s while it is open. Polling stops when the screen closes.
6. **Hosted checkout:** `expo-web-browser` `openAuthSessionAsync(checkoutUrl, returnUrl)`
   (ephemeral session). In mock mode, a **MOCK CHECKOUT screen** (approved): in-app browsers
   only open web addresses, so a local page can't load there. Both sit behind
   `features/checkout/payment-browser.ts`. `nexahub://checkout/return?order=…` also works as a
   link (→ status screen). Outcomes: card success, card failed (insufficient funds),
   cancelled, transfer/USSD confirmed after `EXPO_PUBLIC_MOCK_TRANSFER_CONFIRM_SEC` (120; Dev
   settings: 15), never confirms (expires after 30 min), success then the browser closes,
   duplicate and out-of-order events, × (closed without paying).
7. **Mock webhook stand-in:** every provider event goes through `MockOrderServer.handleEvent`:
   an event id is handled once, the status is taken from the provider's "verify" (not the
   event), final states never change, and fulfilment happens once (it calls
   `library.grantForOrder`, idempotent per order). A second successful attempt on a paid order
   only logs "refund due" (backend). Transfers confirm by the clock, so they confirm while the
   app is closed. Tests: 100 duplicate/out-of-order events → one fulfilment, one entitlement.
8. **Never lose an order:** the ids of orders whose payment isn't settled are kept in secure
   storage from the Pay tap; they are checked on start, on return to the foreground and every
   30 s while the app is open (`OrderWatcher`). When one is paid: the library, product pages
   and order lists refresh and a toast says "Your purchase is ready". **Push (F9) hook:**
   `handleOrderUpdate(orderId)` in `features/checkout/open-orders.ts`. The open order's status
   screen polls it itself (the watcher leaves it alone). Sign-out forgets the ids.
9. **Product page:** `viewer.owned` → "Open in library"; `viewer.isOwnProduct` → "This is
   your product" (no Buy). Signed out → sign in → back to the page with the buy sheet open
   (`?buy=1`). The F4 checkout placeholder is gone. **Simulate purchase** moved from the
   product page to Dev settings (product id field).
10. **Last payment method** is remembered in secure storage (a preference). Dev settings: the
    checkout kill switch (CHECKOUT_DISABLED), "Transfers confirm in 15 s"; the existing "rate
    limited" switch now also applies to checkout.
11. **Receipts:** in-app receipt view; **Share as PDF** with `expo-print` (approved) and the
    existing `expo-sharing`; colours from the design tokens. No receipt image
    (`react-native-view-shot` declined for now). Resend receipt email (proposed endpoint) needs
    a verified email.
12. **Analytics:** `src/lib/analytics.ts`, the same shape as the web's: `buy_tapped`,
    `checkout_opened`, `payment_succeeded`, `payment_failed` (reason), `payment_pending`,
    `pay_again_tapped`. Console only in mock mode.
13. **Testing notes:** the "app killed and reopened" test leaves the order screen, wipes memory
    and remounts the start-up check (`OrderWatcher`), because a second full router render in
    one Jest test doesn't come up. Check the real thing on a device: start a transfer, swipe
    the app away, wait, reopen.
14. **Not built:** cart, multi-seller or multi-item orders, web checkout, real Flutterwave or
    Paystack calls (they need the backend to start transactions; no provider keys anywhere in
    the app), webhook handling, reconciliation, refunds and disputes (F8), push (F9), seller
    earnings (F7).

## 2026-11-28 — F5 Content delivery and buyer library (front end)

1. **Development build first.** `react-native-pdf` 7.0.5 + `react-native-blob-util` 1.2.0
   (its required peer) and `expo-screen-capture` (approved). `pnpm dev` now targets the
   development build; `pnpm dev:go` keeps Expo Go (the reader shows "Needs the development
   build" there). Steps and the on-device checklist: `docs/dev-build.md`. **Not compiled yet:**
   this container has no Expo account or Android SDK, so the first EAS build (owner) is the
   first native compile of these libraries on React Native 0.88, and of `modules/sms-retriever`.
   `expo prebuild` and both JavaScript bundles (iOS and Android) were checked here.
2. **Contract v0.6.** From the spec: `GET /v1/library` (`tab`, `q`, cursor), `GET
/v1/library/{entitlementId}/access`, `POST /v1/library/{id}/progress` (latest
   `clientUpdatedAt` wins). **Proposed** (`x-status: proposed`): `POST /v1/library/{id}/downloads`
   (counts a download, signed URL; resend `downloadId` within 24 h to resume uncounted), `GET
/v1/library/{id}/devices`, `DELETE /v1/library/{id}/devices/{deviceId}` (one removal per
   entitlement every 30 days, `DEVICE_REMOVAL_LIMITED`), `POST /v1/reports` (reason, optional
   detail; status shows on the library item as `report`). Proposed fields: `firstPageUrl` (a
   small signed picture of page 1, so the reader shows something before the whole PDF arrives)
   and `watermark.label` (the server builds "name · +234 805 *** 0000 · date"). Error codes:
   `ENTITLEMENT_NOT_FOUND` 404 (also for someone else's item), `ENTITLEMENT_REVOKED` 410,
   `ENTITLEMENT_EXPIRED` 403, `DEVICE_LIMIT_REACHED` 409, `DOWNLOAD_LIMIT_REACHED` 409,
   `WATERMARK_PENDING` 409 (retry), `SIGNED_URL_EXPIRED` 403 and `SIGNED_URL_INVALID` 403 (file
   gateway), plus `NOT_DOWNLOADABLE` 409 and `DEVICE_REMOVAL_LIMITED` 409.
3. **The device is the session's** (refresh tokens are device-bound, F1); the app sends no
   device header. A device is registered on the first access; the mock reads it from its token.
4. **Signed URLs** stay in memory only (TanStack Query, stale 30 s before expiry, refreshed at
   ~80% of their life while a screen is open, removed when it closes and on sign-out). Never
   written to disk or logged. react-native-pdf never sees one (it would cache it, and it trusts
   all certificates by default: `trustAllCerts={false}`): the app fetches the file into a
   private reader folder (`cache/nexa-reader/`, deleted on close) or opens the downloaded copy.
5. **Mid-play expiry:** the player keeps the URL it loaded; when it stops working (a real
   stream's next segment fails → player error; in mock mode the gateway is checked every 5 s
   as a stand-in) it takes the already-refreshed URL and reloads at the same position. When
   the bytes are the same (mock sample) it doesn't reload at all, so nothing is visible. On a
   real HLS stream a reload may re-buffer briefly: check on device.
6. **Watermark:** stamping starts at purchase (new entitlements) or at the first open (older
   ones), and the reader says "Preparing your copy…" meanwhile (retried every 0.3 s). The app
   also draws the server's label over the reader and the video. Offline, the label from the
   last online open is used (it is a name, not a URL).
7. **Anti-capture, honestly:** FLAG_SECURE (via `expo-screen-capture`) on the reader, the
   players and the file screen; on iOS the same call hides content in recordings where iOS
   allows, and a screenshot shows a gentle notice. The UI never says capture is impossible.
8. **Downloads (your choices):** saved only in the app's documents folder
   (`library/<entitlement>/`), **not encrypted on top of the OS** (iOS Data Protection /
   Android file-based encryption protect it while locked; app encryption would need a new
   library and react-native-pdf needs a plain file anyway). **Deleting doesn't give a download
   back** (said before deleting). Cancel also doesn't. Pause/resume continues the same
   download; after expiry or a restart the app asks for a fresh URL with the same
   `downloadId` (real transfers then restart from 0). Files the app can't show (ZIP, XLSX) go
   to other apps through the share sheet, with a note that that copy is outside Nexa Hub's
   protection. Refunded or expired items lose their file when the library next loads.
   Sign-out deletes downloads, the progress queue and signed URLs. **Known gap:** on iOS the
   documents folder is included in iCloud backups (excluding it needs native code).
9. **Offline:** the library shows downloaded items only (a snapshot without URLs in
   `nexa-downloads-v1.json`). Opening a downloaded item offline uses the file without asking
   the server (it can't be asked); online, the server is always asked first.
10. **Progress:** saved on the phone at once (`nexa-library-progress-v1.json`), sent 1.5 s
    after the reader stops (players: every 5 s of playback and on pause); queued offline and
    sent on reconnect or the next start. The reader opens at the newer of the phone's and the
    server's page.
11. **Prefetch:** when the library loads, access for the first 3 active, non-link items is
    fetched (this registers this phone on them, as opening would). LINK access is fetched only
    on Reveal and never cached (`gcTime: 0`).
12. **Flags:** Subscriptions tab = new `subscriptionsTab` (R3); Services tab reuses
    `servicesTab` (R9, also the store page tab). Both off, simple empty state when on.
13. **Mock:** `MockLibraryServer` in `packages/mocks` (signed URLs with expiry and device,
    stamping, devices, downloads, progress, reports, Simulate purchase, refund/expire
    controls); the app-side gateway in `features/library/content.ts`. Signed URL lifetime
    `EXPO_PUBLIC_MOCK_SIGNED_URL_TTL_SEC` (300, Dev settings: 20), stamping
    `EXPO_PUBLIC_MOCK_WATERMARK_MS` (2000). Sample files (≈260 KB: 12-page PDF, 20 s audio,
    10 s video, page-1 JPEG, tiny ZIP) in `apps/mobile/assets/mock-content`, made by
    `scripts/make-mock-content.mjs` (Node + ffmpeg), served through `expo-asset` (part of the
    `expo` package; not a new dependency, mock mode only). One new fixture product: an A4
    audio lesson (`prd_039`). More reserved slugs: `library`, `downloads`, `seller`, `checkout`.
14. **Speed (Jest, simulated clock, "4G (throttled)": 170 ms per request, 4 Mbps):** Simulate
    purchase → first page on screen **2,540 ms**, of which 2,000 ms is the mock's watermark
    stamping (the rest: purchase request, access, retries every 0.3 s, page-1 picture). Without
    stamping (an item already stamped) it is **660 ms**. The whole 14 MB PDF would take ~28 s
    on that link, which is why page 1 comes first. **Not measured on a real phone yet** (needs
    the dev build): Dev settings lists the real tap → first page/frame times; record them here.
    If real stamping takes longer than ~2 s, the server should stamp page 1 first.
15. **Not built:** checkout and refunds (F6; Dev settings can refund), real stamping, the
    signed URL service, Cloudflare Stream/HLS, access logs for sharing, an admin reports queue,
    a reports list, subscriptions/services content, ePub, casting.

## 2026-11-28 — F4 Digital product catalogue (front end)

1. **One Product model with a content mode** (`STREAM_ONLY`, `DOWNLOAD_LIMITED`, `LINK`), not
   13 product types. The 13 types (Ways To Earn A1–A12 and I4, `docs/NEXA_HUB_Ways_To_Earn.pdf`)
   are data from **`GET /v1/product-types`** (proposed, approved): name, group, default
   category, allowed modes (first = default), file rules, rights requirement, preview kind.
   Screens never name a type (a test checks).

   | Code | Type                               | Default category      | Modes                  | Rights | Files (max)                                   |
   | ---- | ---------------------------------- | --------------------- | ---------------------- | ------ | --------------------------------------------- |
   | A1   | Ebooks and guides                  | Books & writing       | DOWNLOAD_LIMITED       | –      | PDF (200 MB)                                  |
   | A2   | Templates                          | Business & money      | DOWNLOAD_LIMITED, LINK | –      | PDF, DOCX, XLSX, PPTX, ZIP (200 MB)           |
   | A3   | Design assets                      | Design & branding     | DOWNLOAD_LIMITED       | –      | ZIP, PNG, JPG, SVG, XMP, CUBE, TTF/OTF (1 GB) |
   | A4   | Music and audio                    | Music & beats         | DOWNLOAD_LIMITED       | yes    | MP3, WAV, ZIP (1 GB)                          |
   | A5   | Stock media                        | Photography & video   | DOWNLOAD_LIMITED       | yes    | JPG, PNG, MP4, MOV, ZIP (2 GB)                |
   | A6   | Video lessons and masterclasses    | Exam prep & education | STREAM_ONLY            | yes    | MP4, MOV (4 GB)                               |
   | A7   | Spreadsheets and trackers          | Business & money      | DOWNLOAD_LIMITED, LINK | –      | XLSX, CSV, ODS, PDF (100 MB)                  |
   | A8   | Code and developer assets          | Tech & coding         | DOWNLOAD_LIMITED       | –      | ZIP (500 MB)                                  |
   | A9   | Prompt packs and AI workflows      | Tech & coding         | DOWNLOAD_LIMITED, LINK | –      | PDF, TXT, JSON, ZIP (100 MB)                  |
   | A10  | Study guides and original notes    | Exam prep & education | DOWNLOAD_LIMITED       | –      | PDF (200 MB)                                  |
   | A11  | Printables and worksheets          | Books & writing       | DOWNLOAD_LIMITED       | –      | PDF, PNG, ZIP (200 MB)                        |
   | A12  | Link-based products                | Business & money      | LINK                   | –      | –                                             |
   | I4   | Notion, Airtable and Excel systems | Business & money      | LINK, DOWNLOAD_LIMITED | –      | XLSX, CSV (100 MB)                            |

   **File size limits are PROPOSED** (decided here at your request). Covers: JPEG/PNG/WebP up to
   10 MB, cropped 4:3 and shrunk to 1200×900 on the phone. Preview clips: video up to 200 MB
   (≈1 minute), audio up to 50 MB (≈30 s). PDF only, no ePub (spec). Default download limit 5
   (enforced in F5).

2. **States:** `draft → live` (or `pending_review` when keyword screening flags it) `⇄
unpublished`; never deleted. **Visibility** of a live product: `public` or `unlisted`
   ("Draft" in the publish step means "keep as draft"). Unlisted: opens by link, never listed,
   searched or in the sitemap, `noindex` on the web. Unpublished: gone from every public list;
   the public read returns **410 `PRODUCT_UNPUBLISHED`** ("No longer available" in the app, 404
   on the web); past buyers keep access (F5).
3. **Proposed endpoints:** `POST /v1/products/{id}/uploads/{uploadId}/complete`,
   `DELETE /v1/products/{id}/uploads/{uploadId}`, `POST /v1/products/{id}/unpublish`,
   `POST /v1/products/{id}/republish`, `GET /v1/product-types`, `GET /v1/tags?q=`,
   `GET /v1/fees/preview?priceKobo=`. Also on the spec's endpoints: `GET /v1/products?owner=me&
state=` for the seller's list (state=live includes pending_review), `GET/PATCH
/v1/products/{id}`; a resume is `POST .../uploads` again with `uploadId` (fresh URLs for the
   missing parts only). New error codes besides the requested ones: `COVER_REQUIRED`,
   `MODE_NOT_ALLOWED`, `PRODUCT_UNPUBLISHED`, `STORE_REQUIRED`.
4. **Security:** public product responses carry only the cover, preview pages, preview clip and
   facts (type, file kind, pages, length, size). Never the link or any file URL (contract
   test over every fixture, list, home and sitemap).
5. **Publish rules (server):** title, category, price ≥ ₦100, content ready (file asset
   `ready`, or a valid https link), cover set, and the rights declaration for A4, A5, A6. The
   server stores the declaration time; the app only sends the tick.
6. **Fee preview:** the server computes 5% + ₦10 (`GET /v1/fees/preview`); the app shows
   "You'll receive about ₦X per sale" and never calculates it.
7. **Replacing the main file of a live product (decided, your choice):** everyone who bought
   it gets the new file as an update; the old file stays available to them for 30 days
   (`previousMainAssetId`). The content mode can't change once published. The app warns
   before replacing.
8. **Uploader:** one `Uploader` interface (start, pause, resume, cancel, progress, restore).
   Today: S3-style multipart with 5 MB parts, ETags saved on the phone after every part,
   automatic retries, resume from the last finished part (also after a restart or when the
   phone is back online). **Open choice: S3 multipart or tus** for the real backend; screens
   don't change either way. Files are copied into the app's documents folder so a resume
   reads the same bytes. Warning before uploads over 20 MB on mobile data.
9. **Autosave:** every change goes to a JSON file on the phone at once and to the API 1.5 s
   after typing stops (only fields that are valid). A newer phone copy wins on open. Status:
   "Saving…", "Saved", "Offline, saved on this phone". Starting a product needs a connection
   once (the server draft gives it an id).
10. **Fixtures cleaned up (approved):** services and physical items turned into digital
    products; "past questions" packs renamed as original study guides; one "leaked
    questions" listing kept as the `pending_review` example (Ways To Earn Part 4: academic
    dishonesty). Prohibited category in the mock: `betting-tips` (never listed, refused).
11. **Store product counts** now come from the live, public products (was a fixed number).
12. **Libraries (approved):** `expo-document-picker`, `expo-video`, `expo-audio` (playback
    only: microphone and background playback turned off in their config plugins). Preview
    pages are images from the mock; real PDF rendering is F5.
13. **Not built:** checkout (F6, Buy goes to a placeholder), the library and secure viewer
    (F5), real scanning/transcoding, bundles/PWYW/free (A13–A15), A4 licence choice (basic or
    exclusive), admin review queue (Dev settings can approve), update notifications (I4).

## 2026-11-28 — F3 Public web pages and deep links

1. **Proposed endpoints** (`x-status: proposed` in `openapi.yaml`, contract v0.4):
   - `slug` on products (`ProductSlug`, 3–60 characters, unique within a store, made from the
     title).
   - `GET /v1/stores/{storeSlug}/products/{productSlug}` → `Product` (summary + `description`,
     `images`, `storeInfo`, `publishedAt`, `redirectTo`). 404 for unpublished products and
     private stores; an old store slug returns the product with `redirectTo`.
   - `GET /v1/users/{username}` → `PublicProfile` (username, display name, avatar, bio, public
     store or null, member since). Never phone, email or interests.
   - `GET /v1/sitemap?cursor=&limit=` → `{ data: [{ type, path, updatedAt }], nextCursor }`,
     public stores and live products of public stores only.
2. **No web checkout, sign-in or buying** (Part 9 decision #3: not in the first build). The
   product page's main button is "Buy in the app".
3. **Private stores are 404 on the web** (not "This store is private" as in the app), with
   `noindex`, like unpublished products and unknown slugs. Old store slugs are a 308.
4. **"Open in app" on iOS (approved, option A):** tries `nexahub://{path}` and goes to the App
   Store after 1.5 s; iOS Safari also shows the Smart App Banner (`apple-itunes-app`). Reason:
   iOS doesn't open universal links for taps within the same site. Android: `intent://` with
   `scheme=https` and the Play Store as `browser_fallback_url`. Desktop: both store links.
5. **Referral codes:** `?ref=CODE` is read in the browser (pages stay cached), shown with
   Copy, kept on links, and sent to Google Play as `referrer=ref=CODE`. No Branch. The
   spec's fallback (ask for the code in onboarding) is an app change for later.
6. **Caching:** classic ISR (not Next 16 Cache Components, which would stream and could turn
   404/308 into 200s). Data reads go through `unstable_cache` with `site.revalidateSeconds`
   (60), which sets every page's revalidation; featured stores are prerendered at build.
7. **One placeholders file:** `packages/config/site.ts` (domain `nexahub.app`, App Store ID,
   Team ID, bundle ID, Play package, SHA-256 fingerprints, 60 s). The web, the app's store
   links and `apps/mobile/app.config.ts` import it. How to get real values:
   `docs/deep-links.md`.
8. **Shared code:** mock backend moved to `packages/mocks` (app and web read the same data);
   slug/upload/store rules to `@nexa/api-contract` (`rules.ts`); `formatKobo` to `@nexa/ui`.
9. **Web stack (approved):** Next.js 16.4.6 (App Router), Tailwind 3 with the same preset as
   NativeWind (colour variables written from `@nexa/ui` tokens), Vitest 5 for unit tests,
   `@playwright/test` 1.63.0 for a smoke test against the production build. System fonts
   (no web font download). Lighthouse is run with `npx`, not installed.
10. **Analytics:** `track()` in `apps/web/src/lib/analytics.ts` with `page_view`,
    `open_in_app_click`, `get_app_click`, `ref_code_copied`; logs to the console in mock mode
    (`NEXT_PUBLIC_ANALYTICS=mock`). PostHog later behind the same function (ask first).
11. **App side:** `+native-intent` maps web links to routes; placeholder product screen (F4
    replaces it) and public profile screen; web route names added to the reserved slugs.
12. **Known limits:** Android App Links claim every path on the domain; an old store link with
    `?ref=` loses the code on the 308; client JavaScript is ~136 KB, almost all Next.js's own
    runtime (our islands: banner, buttons, ref box, page view). Once, in the smoke test, a
    redirect served while two requests rendered it at the same moment carried a duplicated
    (identical) `Location` header; not reproducible since — watch on Vercel.

## 2026-11-28 — F2 Stores and profiles (front end)

1. **Proposed endpoints** (not in the spec's list; `x-status: proposed` in `openapi.yaml`):
   - `DELETE /v1/stores/{id}/follow` → `{ storeId, following, followerCount }` (unfollow; the
     spec lists follow and unfollow but only `POST`). Follow and unfollow are idempotent.
   - `GET /v1/slugs/availability?slug=` → `{ slug, available, reason }`, reason
     `taken | reserved | invalid`. Advisory; `POST`/`PATCH /v1/stores` re-check. Kept off
     `/v1/stores/...` so it can't clash with a store slug.
   - `GET /v1/me/store` → the seller's own store with owner-only fields
     (`slugChangesRemaining`, `previousSlug`), private stores included; 404 = no store yet.
     The Store tab uses it to choose setup vs dashboard.
   - `POST /v1/me/store/uploads` `{ kind: avatar|banner, contentType, sizeBytes }` → a
     pre-signed `PUT` (`uploadId, uploadUrl, method, headers, expiresAt, maxBytes`). The app
     uploads straight to storage, then sends `avatarUploadId` / `bannerUploadId` (null removes)
     with `POST`/`PATCH /v1/stores`. The server returns the resized images on the store as
     `avatar` / `banner` `{ small, medium, large }`; there is no separate "processing" endpoint.
2. **Upload limits (proposed):** JPEG, PNG or WebP; avatar **5 MB**, banner **10 MB**
   (`FILE_TYPE_NOT_ALLOWED`, `FILE_TOO_LARGE`). The app also crops, shrinks (avatar 800×800,
   banner 1500×500) and re-encodes as JPEG (quality 0.8) on the phone first, so a typical
   upload is a few hundred KB; HEIC photos from iPhones work because they are re-encoded.
3. **Contract additions to `Store`:** `category`, `avatar`, `banner`, `visibility`,
   `isOwner` (server decides ownership), `redirectTo` (set when an old slug was requested; the
   app replaces the route). `avatarUrl`/`coverUrl` stay for F0 screens. New error codes:
   `SLUG_TAKEN`, `SLUG_RESERVED`, `SLUG_INVALID`, `SLUG_CHANGE_USED`, `STORE_EXISTS`,
   `FILE_TOO_LARGE`, `FILE_TYPE_NOT_ALLOWED`, plus `STORE_PRIVATE` (403, so the page can say
   "This store is private" instead of "not found"), `NOT_SELLER` (403) and
   `CANNOT_FOLLOW_OWN_STORE` (409).
4. **Slug rules:** 3–30 characters, `a–z`, `0–9` and single hyphens, starting and ending with
   a letter or number (the contract's `Slug` pattern was tightened from 32 to 30). Changed
   once; the old slug keeps redirecting and stays taken. The reserved list lives on the server;
   the mock's list includes platform words, every top-level app route (store links share the
   URL space: `nexahub.app/{slug}`), and a few well-known Nigerian creators and brands to stand
   in for the impersonation list. The admin claim process is not built (backend + F12).
5. **Link domain is a placeholder:** `nexahub.app`, in one constant
   (`apps/mobile/src/lib/store-links.ts`). Change it there when the domain is decided.
6. **Deep links:** `nexahub://store/{slug}` opens `/store/[slug]`; a root `[slug]` route
   redirects `/{slug}` to the same screen, ready for https links in F3. Store pages are open
   to signed-out visitors (not during onboarding). Follow while signed out → sign in → back to
   the store (after onboarding for new accounts).
7. **Libraries (approved):** `react-native-qrcode-svg` + `react-native-svg` (QR code, exported
   as PNG and shared through the OS sheet, which also offers "Save image"), `expo-clipboard`,
   `expo-sharing`, `expo-file-system` (PNG file for sharing, size check, upload with progress
   via `File.upload`), `expo-image-manipulator`. **Banner crop:** our own crop screen (pinch and
   drag in a 1:1 or 3:1 frame, gesture-handler + reanimated) instead of
   `react-native-image-crop-picker`: same on iOS and Android, works in Expo Go, no extra
   native dependency. No rotation or free-form crop. `expo-media-library` ("Save to Photos")
   was declined.
8. **Feature flags:** `useFeatureFlag(key)` reads local defaults in `src/lib/flags.ts`, with
   Dev settings overrides; shaped to swap for PostHog. `servicesTab` (off) is the first flag.
9. **Payout reminder** dismissal is remembered on the device (secure storage, cleared on
   sign-out). Payouts (F7) and adding products (F4) are placeholder screens.
10. **Store setup draft is in memory only:** closing the app mid-setup starts again.
11. **Mock behaviour:** stores and follows persist under their own mock-only secure-store key;
    uploads are simulated with progress (3× the mock delay) and fail about 1 in 6 times
    (`EXPO_PUBLIC_MOCK_UPLOAD_FAILURE_RATE`); the "processed" variants all point at the
    seller's own compressed file so they see their photo.

## 2026-11-28 — F1 Accounts and authentication (front end)

1. **Proposed endpoints** (not in the spec's list; marked `x-status: proposed` in
   `openapi.yaml`, backend to confirm):
   - `GET /v1/usernames/availability?username=` → `{ username, available, reason }`,
     reason `taken | reserved | invalid`. Advisory; `PATCH /v1/me` re-checks.
   - `POST /v1/me/email/verification` → 202 `{ sentTo }` (re-send the link).
   - `DELETE /v1/me` with `{ confirmation: "DELETE" }` → 202 `{ deactivatedAt, deletesAt }`.
   - `POST` and `GET /v1/me/data-export` → `{ status: none|requested|ready, requestedAt }`.
2. **Account deletion (approved):** deactivate and sign out everywhere now, delete
   permanently after 30 days, signing in within 30 days cancels; records the law requires
   (orders, ledger) are kept. Final wording needs a lawyer (F13).
3. **Interest tags come from `GET /v1/discover/categories`** (approved; already in the spec's
   discovery group). `Me.interests` holds up to 3 category slugs.
4. **OTP shape:** `/otp/request` returns a `challengeId` (plus masked `sentTo`, `expiresAt`,
   `resendAvailableAt`); `/otp/verify` takes `{ challengeId, code, deviceId }`. Requesting a
   new code invalidates the old one; the 60-second cooldown is per destination, so switching
   SMS → WhatsApp also waits for it. Remaining attempts are in the error `message` (the error
   object stays `{ code, message }`).
5. **Tokens:** 401 `ACCESS_TOKEN_EXPIRED` triggers one shared refresh and one retry; any
   refused refresh signs out; a refresh that fails for network reasons keeps the session.
   Refresh tokens are device-bound (random per-install `deviceId` in secure storage) and
   rotate; reusing an old one revokes all sessions.
6. **Storage:** tokens, cached `/v1/me`, device ID, lock settings and the PIN live in
   `expo-secure-store` behind `lib/auth/keychain.ts` (in-memory only on web previews; never
   AsyncStorage/localStorage). The cached profile lets the app open signed-in and offline.
   **Known iOS behaviour:** the Keychain survives uninstall, so a reinstalled app can come back
   signed in. Fix later with a first-launch marker once we have non-secure storage.
7. **Mock backend persistence:** the mock server saves its users and sessions under a
   separate mock-only secure-store key so "restart keeps me signed in" works in mock mode.
8. **Onboarding:** required step is name + username; email, photo and interests are
   skippable. The onboarding flag is UI flow state only; access is decided by the session.
   A skipped email shows a reminder card on Profile (no push reminder yet).
9. **Profile photo is local only** (expo-image-picker, square crop, no permission prompt
   needed for the library); upload arrives with media uploads. Camera and microphone
   permissions are disabled in the config plugin.
10. **App lock:** optional biometric (OS passcode fallback) or 4-digit PIN stored in secure
    storage. Locks on cold start and after > 5 minutes in the background
    (`EXPO_PUBLIC_APP_LOCK_AFTER_SEC`). 5 wrong PINs sign out; the counter survives restarts.
    Face ID needs a development build (Expo Go falls back to the passcode).
11. **Android SMS auto-read (approved): local Expo module `modules/sms-retriever`** wrapping
    Google's SMS Retriever API (zero-tap, no SMS permission). The backend must end each OTP
    SMS with the app's 11-character hash (shown in Dev settings on an Android development
    build). Uses `play-services-auth-api-phone` 18.1.0 and `androidx.core` 1.13.1 — versions
    not re-checked (Google Maven was unreachable) and **the Kotlin has not been compiled yet**:
    the first Android development build is its first compile. iOS uses the OS one-time-code
    autofill.
12. **Library added (approved): `@hookform/resolvers`** for react-hook-form + zod.
13. **Testing:** `expo-router/testing-library` drives the full new-user flow through the real
    router; Jest maps CSS to a stub and transforms `standard-navigation`.
14. **Platform fee copy** ("5% + ₦10 per sale") appears in the Become a seller sheet as
    information only; it must come from the server once a fees endpoint exists.

## 2026-11-28 — expo-dev-client added

1. **`expo-dev-client` installed** (approved) so the `development` and `development-simulator`
   EAS profiles produce development builds on iOS and Android.
2. **`pnpm dev` stays on Expo Go** (`expo start --go`); `pnpm dev:client` targets development
   builds. (Superseded in F5: `pnpm dev` is now the development build, `pnpm dev:go` Expo Go.) With expo-dev-client installed, plain `expo start` would default to development
   builds, which nobody has installed yet. Switch `pnpm dev` to development builds once we add
   a native library Expo Go doesn't include (e.g. react-native-pdf from the spec).

## 2026-11-28 — Build for iOS and Android equally

1. **iOS and Android are both first-class from now on** (replaces "Android first" in the spec's
   F0 card). Every change is checked on both: Jest runs each test under `jest-expo/ios` and
   `jest-expo/android`, and both bundles must build.
2. **EAS profiles:** added `development-simulator` and `preview-simulator` (iOS Simulator
   builds need no Apple account). `development` and `preview` produce ad hoc iOS builds for
   registered iPhones. TestFlight uses `production` + `eas submit`. A shared `base` profile
   holds the mock env.
3. **iPhone only for now** (`ios.supportsTablet: false`, Expo's default). Supporting iPad
   means designing tablet layouts; revisit after launch.
4. **`ios.config.usesNonExemptEncryption: false`.** The app only uses standard HTTPS, which
   is exempt, so TestFlight/App Store uploads skip the export-compliance question. Revisit if
   we add custom encryption.
5. **Needs from the owner before real iOS builds:** an Apple Developer Program membership,
   the final bundle ID (placeholder `ng.nexahub.app`), and test iPhones registered with
   `eas device:create`.

## 2026-11-28 — F0 front-end foundation

1. **pnpm workspaces with `node-linker=hoisted`.** Expo/Metro expects a flat `node_modules`.
   Metro needed no custom monorepo config with Expo SDK 58.
2. **Brand is black and white with chrome accents** (replaces the spec's red, black, gold).
   Chrome is a cool silver scale; the metallic shine uses `expo-linear-gradient` (approved)
   on chrome badges, verified-avatar rings and default store covers.
3. **Muted status colours** (green, amber, red) are kept for success, warning and error, for
   clarity and accessibility. Approved.
4. **Font: system font** (San Francisco / Roboto) until a brand font is chosen (owner will pick one soon). TODO in
   `packages/ui/src/typography.ts`.
5. **NativeWind v4 (4.2.x, latest stable)** rather than Tamagui. The `@nexa/ui` Tailwind preset
   _replaces_ Tailwind's default colours, spacing, radius and font sizes, so only token classes
   exist. Semantic colours are CSS variables set by `ThemeProvider`, so dark mode is a second
   palette, not a rewrite. Limitation: opacity modifiers like `bg-primary/50` don't work with
   these variables; add a token instead.
6. **Mock layer = injected `fetch` in the typed client**, not MSW or Prism. MSW needs polyfills
   in React Native and Prism needs a separate server; an injected fetch runs everywhere
   (device, web, Jest) and still exercises the real client and generated types. Revisit if we
   need contract validation of responses (Prism) for the backend.
7. **Typed client is hand-written** over the `openapi-typescript` types (one method per
   operation) rather than adding `openapi-fetch` or Orval. Revisit when the contract grows
   past ~20 operations.
8. **`GET /v1/discover/home` is not paginated.** It returns fixed sections capped at 10 items;
   "see all" uses paginated endpoints. Documented exception to "every list is paginated".
9. **Offline detection: `expo-network`** (approved), wired into TanStack Query's
   `onlineManager`. Queries retry only retryable errors (network, timeout, 5xx, 429), max 2.
10. **Icons: `@expo/vector-icons` (Ionicons)**, part of the Expo SDK.
11. **Sheet and Toast are built in-house** (React Native `Modal`; Zustand store) to avoid
    extra libraries. Swap for a gesture-driven sheet only if a screen needs drag-to-resize.
12. **Testing: Jest (`jest-expo`) + React Native Testing Library 14.** RNTL 14 needs its peer
    `test-renderer`. Reanimated's own Jest resolver is used.
13. **App identifiers `ng.nexahub.app`** (Android package and iOS bundle ID) are placeholders.
    **Confirm before the first store build**; they cannot change after publishing.
14. **Expo template extras removed** (`@expo/ui`, `expo-glass-effect`, `expo-symbols`,
    `expo-web-browser`, `expo-device`). Web export is a single-page app (`web.output: single`).
15. **The spec PDF is committed** to the repository at the owner's request, although it is
    marked confidential and the repository is public.
16. **EAS profiles** (superseded by the iOS entry above): development and preview use mocks (no backend yet); production points at
    `https://api.nexahub.ng` with mocks off. The development profile needs `expo-dev-client`,
    which is not installed yet (needs approval).
