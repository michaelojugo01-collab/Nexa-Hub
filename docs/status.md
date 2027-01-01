# Status: what exists

Moved out of `CLAUDE.md` (2026-12-23). Newest facts win; every module's decisions are in
`docs/decisions.md`. Update this file when a module changes state.

**Backend Phase 0 done** (Part B awaits the owner's review): the plan in `docs/backend/` (`README.md` first) and `apps/api`, a frame
that runs with `docker compose up` and sample data. **No business logic, no money code, no provider.** Next: the engineer's step 1.
Every app has a mock/real switch per part of the API, and every part starts on the mock.

Front ends done against the mocks: **F0–F11, Chat** (chat is the owner's addition), **F13** (KYC,
legal screens, data protection; `docs/decisions.md` 2026-12-03, tracker `docs/launch-readiness.md`,
security review `docs/app-security-review.md`; **awaiting the owner's review**: verification and
money changes, tier limits, placeholder checkout hosts), and
**F12 Admin panel Parts A, B and C** (A: shared mock server, sign-in with 2 steps, roles, audit log,
users and sellers, flags, kill switches; B: moderation queue, reports, lists (prohibited
categories, screening words, reserved names, name claims), disputes console; C: payouts queue,
read-only ledger explorer, two-person adjustments, featured slots, metrics on Home, admin users;
`docs/decisions.md` 2026-12-03 and 2026-12-04). **Next: wait for the owner's review of Parts B
and C and F13** (the disputes console, payouts, adjustments and the ledger touch money: money
review before merging; the prohibited categories and screening words are placeholders).
**R1 (tips, pay what you want, bundles) built dark** behind `tips`, `payWhatYouWant`,
`bundles` (app, web, admin, mock; `docs/decisions.md` 2026-12-11, screenshots `docs/screenshots/r1/`);
**awaiting the owner's money review** before merging.
**R2 (moving from another platform, CSV only) built dark** behind `imports`, `importCustomers`,
`importInvites` (app, mock, admin Imports section; `docs/decisions.md` 2026-12-17, screenshots
`docs/screenshots/r2/`); prices are never converted silently (the seller sets the naira price);
customer emails need consent twice. **Merged to the default branch on the owner's word
(2026-12-17)**; still owed: the consent texts from the lawyer (DRAFT) and confirming the Selar,
Gumroad and Patreon presets; keep `importInvites` off until there is an email provider.
**R3 Part A (memberships: tiers, joining through F6, failure-first renewals with 5-day grace,
Pay now, lapse and re-join, Library Subscriptions, Manage, change tier, admin memberships)
built dark** behind `memberships` (`subscriptionsTab` retired; `broadcast` flag added for Part
B); `docs/decisions.md` 2026-12-19, screenshots `docs/screenshots/r3/`. **R3 Part B (posts,
drip, broadcast channels in Messages, subscribers list, Home "From creators you support", admin
post and broadcast reports) built dark** too (`docs/decisions.md` 2026-12-20, screenshots 31–55).
**Awaiting the owner's review of Parts A and B** (money review of A). **R4 (physical
products: listing, sizes and colours, inventory, buyer view, search/Home/web, admin Remove and
strike) built dark** behind `physicalProducts` (`docs/decisions.md` 2026-12-20 and 2026-12-21,
screenshots `docs/screenshots/r4/`, listing time `docs/r4-listing-timing.md`); **awaiting the
owner's review**; owed: timing on a real mid-range Android. **R3 (Parts A and B) and R4
merged to the default branch on the owner's word (2026-12-21)**, still dark behind their flags;
the money review of R3 Part A and the open R3/R4 questions in `docs/decisions.md` stand. **R5 Part A (physical orders: cart, checkout with delivery quotes and a 15-minute hold,
F6 pay, tracker, "I've received it", seller inbox and actions, money held until the buyer
confirms) built dark** behind `physicalOrders` (`courierDelivery` and `whatsappOrderMessages`
for Part B); `docs/decisions.md` 2026-12-21 (R5), screenshots `docs/screenshots/r5/`.
**R5 Part B (courier adapter "Mock Express", booking with failure fallback, tracking,
returns with photos, report a problem, Nexa decides in the admin panel, WhatsApp updates and the
store's verified number, physical trust sheet) built dark** behind `courierDelivery` and
`whatsappOrderMessages` (`docs/decisions.md` 2026-12-21, "Part B", screenshots 35–56 in
`docs/screenshots/r5/`). **R5 (Parts A and B) merged to the default branch on the owner's word
(2026-12-21)**, still dark behind its flags; the money review of Parts A and B stands; open:
who keeps the courier fee.
**R9 (services and escrow) built dark** behind `services` (`retainers`, which also needs
`memberships`). Part A (listing editor with packages and questions, service page, checkout, brief,
buyer tracker, seller inbox and Deliver, "In escrow" in Earnings): money path approved by the owner
(2026-12-22). Part B (F8 disputes, late cancel, decline, no-brief cancel, retainers with a monthly
order each, campus Book and safety tips, Library Services tab, F11 Services section, admin service
orders with force release and refund): approved by the owner (2026-12-22), 7 days to escalate a
declined problem (F8's rule). **Joined with R7 and merged to the default branch on the
owner's word (2026-12-22)**, still dark behind its flags: one service listing and editor (R9's) for
every service; campus services (type `E9`, campus categories, behind `studentMarketplace`) only for
verified students, everything else open to all sellers behind `services`. Referral
commission on services is posted when the money leaves escrow (money rule
approved by the owner, 2026-12-22). Open: reviews of service orders. Owed: a check on a real phone. App code in `features/services`, mock in
`packages/mocks/src/services/`, `docs/decisions.md` 2026-12-21 and 2026-12-22, screenshots
`docs/screenshots/r9/`. Service money sits in the
ledger's `escrow_hold` and moves to the seller only on approval, the 72-hour timer, a decided problem
(F8) or an audited force release.
**R10 (For You feed, leaderboards, featured collections, admin Discovery) built dark** behind
`forYouFeed`, `leaderboards`, `featuredCollections` (`docs/decisions.md` 2026-12-22, screenshots
`docs/screenshots/r10/`, web build). R10's boards are "Top and trending" at
`/discover/leaderboards` (code `features/discovery-leaderboards`); R12's earner boards are
`/leaderboards`; one "don't show me" choice covers both. **Merged to the default branch on the
owner's word (2026-12-22)**, still dark behind its flags; owed: the owner's review of the draft
copy and feed weights, a look on real phones, the open "Sponsored" decision.
**R6 (vendor analytics: seven physical sections inside F11 analytics, exact revenue by source
from tags stored on orders, tagged share sheet, tracking links with QR) built dark** behind
`vendorAnalytics` (`docs/decisions.md` 2026-12-21, "R6"; screenshots `docs/screenshots/r6/`;
`r6-consistency.test.ts` proves every exact figure against the R5 records and F7 entries);
**merged to the default branch on the owner's word (2026-12-22)**, still dark behind its flag;
the money review (the attribution rule and money figures) stands; owed: a check on a real Android
or iOS device. Demo seller: Kemi `0809 888 0000`.
**R11 (reviews and verification badges: app, web, admin, mock) built dark** behind `reviews` and
`sellerBadges` (`docs/decisions.md` 2026-12-21, R11; Verified seller replaces the public Tier 1
badge); **awaiting the owner's review**; owed: the app's screenshots on Expo's cloud simulators
(the owner must link the GitHub repository to the Expo project first; EAS profiles `screenshots`
and `screenshots-simulator`), `docs/screenshots/r11/` has the web and admin ones.
**R12 (Earner system) built dark**: Part A (levels, badges, level-up moment, Earner card, admin
Levels with fraud reset) behind `earnerLevels`; Part B (Discover → Leaderboards with privacy,
challenges, hoodie claims, airdrops, and their admin sections) behind `earnerLeaderboards`,
`challenges`, `rewards`, `airdrops`. `docs/decisions.md` 2026-12-22, screenshots
`docs/screenshots/r12/`. One server `reached` event per level drives everything; volume is private;
a hidden amount is never sent; airdrops need two admins, have caps and never count as sales.
**Merged to the default branch on the owner's word (2026-12-22)**, still dark behind its flags; the
money review stands. Needs a new development build (expo-media-library). Owed: the app screenshots on Android (no device reachable; `docs/screenshots/r12/README.md` has the list).
**R14 (clipping and UGC campaigns, not in the spec PDF; card `docs/r14-spec.md`) Part A built dark**
behind `campaigns` (`brandAccounts` and `campaignApiVerification` reserved for Part B): creation, Nexa
review (played by Dev settings), budget paid up front through F6 into `campaign_escrow`, discovery, social
accounts, posts, owner review queue. `docs/decisions.md` 2026-12-22 (R14); server in
`packages/mocks/src/campaigns/`, app in `features/campaigns/`. **Never switch Part A on alone**: it takes
money but can't pay out or refund. **Merged to the default branch on the owner's word (2026-12-22)**, still dark; **the money review stands**.
**R14 Part B (checked views, hold and pay, disputes, end early, statement and refund, brands, Top clippers,
admin Campaigns section) built dark** too, and joined with R7: under-18s can
post and earn but aren't paid out (`payNote`), campaigns can be limited to campuses. Keep `campaigns` off
until the money and legal reviews are done. Owed: the app screenshots on Android (`docs/screenshots/r14/README.md` has the list).
**R15 (events and tickets, not in the spec PDF; card `docs/r15-spec.md`) Parts A and B built dark** behind `events` (`eventTransfers` for
sending tickets, `eventEarlyPayouts` for money before the event). A: creating events, discovery, ticket types, promo codes, held places,
signed tickets that open offline, sending a ticket, campus groups. B: check-in with offline lists and sync, helpers, guests,
messages, refunds, moving and cancelling, early payouts with a reserve, settlement, reviews, public pages, admin. `docs/decisions.md`
2027-01-01 (R15); server in `packages/mocks/src/events/`, app in `features/events/`. **Money rules approved by the owner and merged on 2027-01-01, flags off.** Needs a new development build (expo-camera, expo-brightness, expo-keep-awake). Owed: a real Android phone: the
camera and torch, offline check-in on two phones, how fast a cheap phone checks a signature, and `docs/screenshots/r15/README.md`'s list.
**R7 (student marketplace: campuses, student verification by school email or ID, badge, campus
services, campus pickup and hostel delivery, under-18 payout block, admin student checks,
campuses and campus words) built dark** behind `studentMarketplace` (`docs/decisions.md`
2026-12-22, screenshots `docs/screenshots/r7/`); campus services are listed in
R9's editor (verified students only) and booked once `services` is on. **Merged to the default branch on the owner's word (2026-12-22)**, still dark;
**the money review stands** (payout block, campus delivery, order and bundle refusals); owed: confirmed
school email domains, the campus word list, the
adult-details flow (lawyer, F13o), a re-check when someone turns 18. A verified date of birth wins
over the student's own answer (sales and referral pay). Hostel and room go only to that order's seller, after accepting.
**UI/UX polish done** (owner's brief, 2026-12-03, four phases): brand black/white/chrome, Nexa
Bogle + Black Ops One via `AccentText`, light/dark tokens, Design tab, `docs/design/ui-audit.md`,
`useMotion`, `lib/haptics.ts`, 20 px edges, `Screen footer` thumb-zone actions, `StepProgress`,
`useEntrance`, Celebration/SuccessMark/PendingPulse, raw-value lint, every text through `Text`,
accessibility scans ("Design rules" below). Owed by the owner: the purchase/first-sale moments
on real phones.
**R8 referrals, ambassadors and leaderboard done** (`docs/decisions.md` 2026-12-22,
`docs/screenshots/r8/`); **merged to the default branch on the owner's word (2026-12-22)**, still
dark behind its flags; the money review stands (commission is on
product, bundle, membership, physical and, once released from escrow, service sales; never tips or delivery). Extra mock
logins: Tolu `0802 222 0000` (ambassador, UNILAG), Halima `0808 888 0000` (ambassador, buyer).
F11 phone measurements are still owed (`docs/performance-f11.md`).
**Onboarding redesign** (owner's brief, 2026-12-10, 5 phases): Phase 1 (audit) approved with
D1–D7; **Phase 2 done (first run: Welcome, guest browsing, intent, lighter sign-up, Home
welcome card), Phase 3 done (seller fast path `/seller/launch`, setup checklist), Phase 4
done (trust sheet, explainers, guidance tips, camera soft-ask, announcements, Help hub,
nudges) and Phase 5 done (funnel events through `track()` and `lib/events/funnel-log.ts`,
Dev settings → Onboarding: reset, jump, switch person, guidance queue, funnel timer; Library ⋯
→ Report a problem via the proposed `LibraryItem.orderId`; `docs/screenshots/onboarding-p5/`)**.
Phases 2–5 are on the default branch; **Phase 5 merged on the owner's word (2026-12-18)**; still
owed by the owner: timing the targets on a real phone, and the Library menu copy ("Report a
problem" / "Refund or help with this order").
**Final front-end pass** (audit, fixes, polish before the backend): read `docs/audit/progress.md`
first; all stages done (2026-12-23), see `docs/audit/final-report.md`. The boards of R8, R10, R12 and R14 are now tabs of
one Rankings page (`/leaderboards`, `features/leaderboards/RankingsScreen.tsx`).
No real backend yet (`apps/api` is an empty frame): everything runs
on `packages/mocks`. Work happens on Claude branches; the repo's default branch is
`claude/expo-react-native-setup-seo81t`. Every module's decisions, defaults ("not final") and
proposed endpoints are in `docs/decisions.md` (newest first); try-it notes per module in
`README.md`; screenshots in `docs/screenshots/` (F11: `f11/`, F13: `f13/`, F12 Part C: `f12c/`). Mock logins (OTP `123456`): Adaeze
`0803 123 4567` (busy seller), Chidi `0805 555 0000` (buyer with orders, refunds, chats), Amaka
`0807 777 0000` (seller, no sales), Tunde `0806 666 0000` (seller, one sale), Ngozi
`0804 444 0000` (buyer over the refund limit), Kemi `0809 888 0000` (busy physical seller).
