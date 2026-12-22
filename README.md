# Nexa Hub

A Nigerian creator and seller marketplace for iOS and Android, from one Expo codebase.

- Spec: [`docs/NEXA_HUB_Build_Specification.pdf`](docs/NEXA_HUB_Build_Specification.pdf)
- Decisions: [`docs/decisions.md`](docs/decisions.md)
- Project rules (for people and AI tools): [`CLAUDE.md`](CLAUDE.md)

## Getting started

Needs Node 22 (`.nvmrc`), pnpm 10 (`corepack enable`) and the **Expo Go** app on your phone
([iPhone](https://apps.apple.com/app/expo-go/id982107779) or
[Android](https://play.google.com/store/apps/details?id=host.exp.exponent)).

```bash
pnpm install
pnpm dev          # development build of Nexa Hub (needed from F5: PDF reader, FLAG_SECURE)
pnpm dev:go       # Expo Go: scan the QR code (screens without the new native code)
                  # (phone and computer must be on the same Wi-Fi)
```

Since F5 the app uses native code Expo Go doesn't include (`react-native-pdf`,
`expo-screen-capture`, background audio). Install a development build once:
[`docs/dev-build.md`](docs/dev-build.md) (Android first). Expo Go still works for everything
else; the reader then says it needs the development build.

The app runs against a **mock API** by default (`apps/mobile/.env`). To see other states, create
`apps/mobile/.env.local`:

```bash
EXPO_PUBLIC_MOCK_DELAY_MS=3000      # slow network → loading skeletons
EXPO_PUBLIC_MOCK_FAILURE_RATE=1     # every request fails → error states
EXPO_PUBLIC_MOCK_SCENARIO=empty     # empty lists → empty states
```

Restart `pnpm dev` after changing env values (add `--clear` if they don't apply).

**Signing in with mocks:** the code is always `123456` (also printed in the dev server log).
Returning accounts: `0803 123 4567` (seller) and `0805 555 0000` (buyer); any other number
creates a new user. **Dev settings** (Welcome screen or Profile, development only) can make SMS
fail, rate-limit code requests, simulate being offline, expire the access token, and reset the
mock database. Set `EXPO_PUBLIC_MOCK_ACCESS_TOKEN_TTL_SEC=30` to watch silent refresh, and
`EXPO_PUBLIC_APP_LOCK_AFTER_SEC=0` to test the app lock quickly.

Profile → **Components** (development only) shows every component in every state.

Android SMS auto-read and Face ID only work in a development build (`pnpm dev:client`), not
Expo Go.

**Stores (F2) with mocks:** sign in as the buyer, tap Store → Become a seller → Set up my store
(about a minute). Fixture stores to open: `adaezeprints` (owned by the seller account),
`jollofacademy`, `kolacreates`, `lensbyemeka` (private), `adaezestudio` (old link that
redirects to `adaezeprints`). About 1 in 6 photo uploads fail on purpose so you can see Retry
(`EXPO_PUBLIC_MOCK_UPLOAD_FAILURE_RATE`; Dev settings can make every upload fail). Dev settings
also turns on the Services tab flag.

**Products (F4) with mocks:** sign in as the seller (`0803 123 4567`) → Store tab → Add
product. Any file works for uploads; it is sent in 5 MB parts with progress, then "checked
for viruses" and "processed" for a few seconds. About 1 in 20 parts drops and 1 in 10 files
is rejected (`EXPO_PUBLIC_MOCK_NETWORK_DROP_RATE`, `EXPO_PUBLIC_MOCK_FILE_REJECT_RATE`); Dev
settings can make every part drop or every file fail, and approve listings in review. Kill
the app mid-upload and reopen it: the upload carries on from the last finished part.

**Library (F5) with mocks:** sign in as the buyer (`0805 555 0000`) → Profile → Library (or
the "Your library" card on Home). The fixtures cover every mode and state: a PDF read to page 5,
a video with an expiry, an audio lesson, a Notion link, a ZIP with 3 downloads, a PDF already on
2 other devices (device limit), one with no downloads left, an unpublished product (still
opens), an expired item and a refunded one. Files are small samples in
`apps/mobile/assets/mock-content` (made by `node apps/mobile/scripts/make-mock-content.mjs`).
On any product page, **Simulate purchase (dev)** grants it and opens it. Dev settings → Library:
"4G (throttled)", "Signed URLs last 20 s", "Act as a new device", the Subscriptions flag, open
times (tap → first page/frame) and "Refund my newest purchase". A PDF's first open says
"Preparing your copy…" for `EXPO_PUBLIC_MOCK_WATERMARK_MS` (2 s); signed URLs last
`EXPO_PUBLIC_MOCK_SIGNED_URL_TTL_SEC` (300 s).

**Checkout (F6) with mocks:** sign in as the buyer, open a product (for example Discover →
"Shea Butter Skincare Guide") → **Buy** → choose card, bank transfer or USSD → **Pay**. A
clearly labelled MOCK CHECKOUT screen lets you pick what the payment provider does: card
success or failure, cancel, a transfer that confirms after 2 minutes (Dev settings: 15 s) or
never, success with the browser closed before the redirect, or a burst of duplicate events.
Leave the Pending screen and the item still arrives in the library by itself ("Your purchase
is ready"). Profile → **Orders** has the history, receipts (Share as PDF, email again). Dev
settings → Checkout: kill switch, fast transfers, and Simulate purchase (skips checkout).

**Earnings (F7) with mocks:** buy "Shea Butter Skincare Guide" as the buyer, then sign in as
**Amaka** (`0807 777 0000`, the seller): Store tab → Earnings shows the sale at once (gross →
fee → net, pending, the date it becomes available) and a first-sale card. Dev settings →
Earnings: advance the clock 3 days (pending → available), add a bank account (any 10 digits;
ending `1111` fails, `0000` warns, `9999` is blocked; the OTP is `123456`), then run the weekly
payout (paid, failed → retrying → paid, or frozen). Other sellers: **Tunde** (`0806 666 0000`,
one sale, no bank account) and **Adaeze** (five months of history). Statements: Earnings →
Statement (PDF or CSV through the share sheet).

**Refunds and disputes (F8) with mocks:** sign in as **Chidi** (`0805 555 0000`): Profile →
Orders has orders in every refund state (Adire Textile Mockups: inside the window; Kente
wallpapers: outside it; Aso-Ebi guide: 10 of 12 pages read; Fashion Business OS: refunded;
Gele tutorial: with Nexa; Bridal Party set: waiting for the seller). Open one → Report a
problem → reason → Send. Profile → My requests lists them. **Adaeze** (`0803 123 4567`) sees a
badge on the Store tab and "Needs your attention" on the dashboard: approve or decline there.
**Ngozi** (`0804 444 0000`) is over the refund limit (server-only, never shown) and has a bank
dispute on Adaeze's Ankara pack. Dev settings → Refunds and disputes: Nexa decides (refund / no
refund), chargeback won/lost, the next provider refund fails, retry. "Advance time" (Earnings)
also moves the 48-hour seller deadline and the 7-day window.

**Notifications (F9) with mocks:** buy something (or make a first sale and tap "Nice!") to see
the "turn on notifications" card; say yes and the phone's notification prompt follows. After
that, mock events (sales, payouts, refunds, new sign-ins) arrive as local notifications; tap one
to open its screen. The bell on Home (with the unread count) opens the inbox (Mark all as
read).

**Chat with mocks:** the Messages tab has Chats and Requests. As **Chidi** you'll find a chat
with Adaeze's store about his order (with a photo), Tunde and Ngozi, a message request from
Tolu, and a flagged "pay to my account" request from Quick Deals NG. Start a chat from a store
(Message), a product (Ask the seller), an order (Message seller) or a profile. Long-press a
message to copy, unsend (15 min) or report; ⓘ for mute, block and report. Profile → Privacy:
read receipts and blocked people. Dev settings → Chat: make the other side reply, receive a
request or a scam-style message, auto-reply. Profile →
Notifications = per-category switches (locked ones say why) and Hide amounts. Dev settings →
Notification log shows every event's channels (sent, or skipped and why) and "Send every event
to me". Real push (FCM/APNs) setup: `docs/push-setup.md`.

**Search and discovery (F10) with mocks:** the mock catalogue has **5,000 generated products
and 500 stores** (same seed every run; `EXPO_PUBLIC_MOCK_CATALOGUE_SIZE`, 0 = fixtures only) on
top of the hand-written ones. Home is a list of server sections (Trending, Categories, New,
Stores, plus "From stores you follow" when signed in; sellers get earnings, Quick add, Share
store and Requests first). Discover → search bar, category pills, Trending and New with See all.
Try `asoebi` (finds "aso ebi" and "aso-ebi"), `pikin`, `okrika`, `jollof recipie` (typo banner,
"Search instead for"), a single letter, nonsense, then Filters (type, category, price in naira
with quick picks, sort) and remove chips. Back returns to the same results; links work:
`nexahub://search?q=jollof&sort=newest`, `nexahub://category/fashion`. Dev settings → Search and
discovery: mock speed (default / fast 50 ms / 3G 450–750 ms / slow 2.5 s), Home featured and
unknown-section switches, the R7/R10/R12 flags, "Change the catalogue now" (paging stays free
of duplicates) and **List benchmark** (500 products, first-load times and scroll fps). See
`docs/performance-f10.md`.

**Seller analytics (F11) with mocks:** sign in as **Adaeze** (`0803 123 4567`, 12
months of sales) → Store tab → Analytics (also from Earnings and the "Today in Analytics" card
on Home). Change the range (today … all time, or Custom… in the calendar), switch compare,
tap a figure for its chart (previous period dashed, day/week/month, split by product, method
or source, ⓘ for what it means), Edit to add, remove or move figures (saved), the eye to hide
amounts, ⤓ to export a CSV. Sections: Revenue, Sales, Customers, Traffic & conversion (funnel,
where visitors come from, web links), Products (sort, search, tap one for its funnel and where
buyers stop reading), Content engagement and Timing (when you sell, Lagos time). Turn on a
release flag in Dev settings (e.g. Tips) and its section appears. Money matches the Earnings
screens to the kobo; views, taps and visitors are marked **Estimated**. **Amaka**
(`0807 777 0000`) shows the new-store state; Dev settings → "Analytics processing" shows the
"being prepared" state. Buy something as Chidi and it is in Adaeze's or Amaka's "Today" at once.

**Tips, pay what you want and bundles (R1) with mocks:** all three are off by default. In Dev
settings switch on `tips`, `payWhatYouWant` and `bundles` (each one shows only its own feature
and one announcement card for sellers). As **Chidi** open Adaeze Prints: Tip (presets, Other
amount, message, Public/Private, then the normal checkout and a thank-you), Top supporters,
"Adire colouring pages" (pay what you want from ₦500, suggested ₦1,500) and the Bundles section
("Fashion business kit": you own 2 of 3). Buying "Brand in a box" from Kola Creates puts 5 items
in the library as one group. As **Adaeze**: Store → Tips (switch on, thank-you note), Bundles
(New bundle: pick items, price, the server's worth and savings, publish), a product's price step
(Fixed / Pay what you want). Earnings has a Tips filter; analytics a Tips section. Web:
`MOCK_FLAGS=payWhatYouWant,bundles pnpm --filter @nexa/web dev`, then
`/bundle/adaezeprints/fashion-business-kit`. Admin: Moderation → Reported tip messages; Ledger →
kind Tip. Screenshots: `docs/screenshots/r1/`.

**Moving from another platform (R2) with mocks:** off by default. In Dev settings → Imports
switch on `imports` (and `importCustomers`, `importInvites` for the customer path). Sample CSVs
are the mock fixtures (`packages/mocks/src/imports/fixtures.ts`): save one as a `.csv` file. As
**Amaka** (`0807 777 0000`): Store → Move from another platform → Import products, choose the
file, check the matches and categories, Import. The report shows Imported / To fix / Skipped
with fix buttons and Download report; Finish your products lets you set one price or category
for many and Publish selected (each draft still needs its file). Import customers asks for
consent first; the invite shows the email, asks again and records what it would send (no real
email; Dev settings → "Invite emails sent"). "Slow job (60 s)" shows the running screen and
Cancel. Admin (support `bisi@nexahub.ng`): Imports → open `imp_fx_stuck` → Cancel import.
Screenshots: `docs/screenshots/r2/`.

**Memberships (R3 Part A) with mocks:** off by default. Dev settings → Memberships → switch on
`memberships`. **Chidi** (`0805 555 0000`) has a renewal that didn't go through with Adaeze
(banner on Home, the Library and her page: Pay now) and an active transfer membership with
Study Smart (cancel, resume). In the same panel set the next card outcome, Renew now (jump to
the next renewal, retry or lapse) or End grace (access ends; Re-join from Manage). As
**Amaka** (`0807 777 0000`): open `/store/adaezeprints` → Join → pay on the mock checkout →
Manage → Change tier (upgrade charges the server's amount, downgrade waits for the renewal).
As **Adaeze**: Store → Memberships to add, edit (a price change asks first), reorder and
archive tiers. Dev settings → Earnings → Advance time moves the renewal clock. Admin (support
`bisi@nexahub.ng`): Users → Chidi → Memberships → open one → Cancel at period end or End now.
Screenshots: `docs/screenshots/r3/`.

**Members-only posts and broadcast (R3 Part B) with mocks:** Dev settings → Memberships → switch
on `memberships` (and `broadcast` for channels). As **Adaeze**: Store → Memberships → Posts
(write a post for followers or a tier and up, drip after N days, attach a file, Preview as a
tier), Members, Broadcasts (pick an audience, the confirm shows the server's count). As
**Chidi** (in grace with Adaeze): `/store/adaezeprints?tab=posts` → open a post (Payment needed,
Pay now); a VIP post says Change tier; drip posts show the unlock date. Messages → Creators
shows Adaeze's read-only channel. Home shows "From creators you support". Dev settings → End
grace and every post locks at once. As a guest or **Amaka**, a locked post offers Sign in or
Join. Report a post from its ⋯; admin (moderator `kemi@nexahub.ng`): Reports → Kind "Members'
posts and broadcasts" → Remove it.

**Physical products (R4) with mocks:** off by default. Dev settings → **Flag: Physical items**.
As **Adaeze** (`0803 123 4567`): Store → Add product → Physical item (photos, Suggest a title
from my photo, details, delivery with her usual options, publish); open "Adire wrap dress" →
Sizes and colours; Store → Inventory (All / Low / Out) → an item → Change stock. As **Chidi**
(`0805 555 0000`): `/store/adaezeprints` shows From prices and stock badges; the wrap dress
(choose L · Indigo: sold out), the slippers (sold out: Notify me when back), the fabric (Only 2
left), and "Report this listing" under the store card; search "adire" → Filters → Physical items, In stock only, Delivers to. The web page:
`USE_MOCKS=true MOCK_FLAGS=physicalProducts pnpm --filter @nexa/web dev` →
`/adaezeprints/adire-wrap-dress`. Admin (moderator `kemi@nexahub.ng`, with the flag on in
Feature flags): a Counterfeit report → Remove and strike; the seller's page shows Strikes.
Screenshots: `docs/screenshots/r4/`; listing time: `docs/r4-listing-timing.md`.

**Reviews and badges (R11) with mocks:** off by default. Dev settings → Reviews and badges (R11)
→ **Flag: reviews** and **Flag: sellerBadges**. As **Chidi** (`0805 555 0000`): Profile → My
reviews → Aso-Ebi Colour Palette Guide → stars, a few words, Post review; the review of the
refunded order shows as Hidden. Open `/product/adaezeprints/adire-textile-mockups` for the
summary, See all, sorts, stars and Report; search → Filters → 4★ & up, sort Highest rated. As
**Adaeze** (`0803 123 4567`): Store → Reviews → Reply (editable) or Report; Store → Badges for
her progress; Analytics → Rating over time. Dev settings also refreshes averages now, sends
review requests, runs the badge job and simulates review bombing. Web:
`USE_MOCKS=true MOCK_FLAGS=reviews,sellerBadges pnpm --filter @nexa/web dev` →
`/adaezeprints/adire-textile-mockups` and `/kolacreates`. Admin (moderator `kemi@nexahub.ng`):
Reviews (keep, hide, remove, restore; Hide all on a burst) and Badges (approve Beats by Tobi);
criteria need the super-admin `ola@nexahub.ng`. Screenshots: `docs/screenshots/r11/`.

**Physical orders (R5 Part A) with mocks:** off by default. Dev settings → Physical orders
(R5) → **Flag: physicalOrders** (with Flag: Physical items). As **Chidi** (`0805 555 0000`):
`/product/adaezeprints/ankara-tote-bag` → Add to cart or Buy now → the bag (Home or product)
→ Check out → add an address (a Rivers address shows Lagos delivery as Not available) →
Continue → "Items held for you" → Pay (mock card success) → Order placed → Track your order.
Dev settings → **Add sample orders** makes one order per stage (Chidi buys from Adaeze);
`/orders/ord_px_delivered` → I've received it. Dev settings → **Expire hold** on an unpaid
order shows the hold-ended screen. As **Adaeze** (`0803 123 4567`): Store → Orders → To accept
→ Accept → Mark as packed → Send it (your rider, or pickup) → add updates → Mark as delivered;
a pickup order takes the buyer's 6-digit code. Earnings shows held sales with the release line;
Earnings → Advance time moves the accept window and auto-confirm. Screenshots:
`docs/screenshots/r5/`.

**R5 Part B (courier, returns, problems, WhatsApp) with mocks:** also turn on **Flag:
courierDelivery** and **Flag: whatsappOrderMessages**, then **Add sample orders** (adds a packed
courier order and a return waiting for the seller). As **Chidi**: checkout shows Mock Express
Standard/Express and the WhatsApp switch; "How buying things works" comes before the first
physical buy; `/orders/ord_px_delivered` → Return it (reason, photos, note) or Report a problem;
Profile → Notifications → Order updates. As **Adaeze**: `/seller/orders/ord_px_courier` → Send
it → Get courier prices → Book the courier (Dev settings → **Courier: fail the next booking**
shows the fallback to your own rider); `/seller/orders/ord_px_return` → Approve or Decline, then
"I've got it back" refunds the buyer in full; Store → WhatsApp number (code `123456`) adds
"Chat on WhatsApp" for buyers. Dev settings: courier down, next tracking step, return to
sender, WhatsApp down. Admin panel → Physical orders (support): "Needs a decision", Release to
the seller or Refund the buyer in full (the shared mock server needs the flags on).

**Services and escrow (R9) with mocks:** off by default. Dev settings → Services and escrow
(R9) → **Flag: services**, then **Add sample orders** (Chidi buys from Adaeze, one order per stage).
As **Chidi** (`0805 555 0000`): `/product/adaezeprints/custom-logo-design` → Compare packages →
Order → Pay (mock card success) → Send your brief (or save and finish later) → the order.
`/orders/ord_sv_delivered` shows the countdown, Ask for changes and Approve. As **Adaeze**
(`0803 123 4567`): Store → Service orders → In progress → Deliver the work; Add product → Services
opens the listing editor; Earnings shows "In escrow". Dev settings: buyer approves, stays silent for
72 hours, uses all changes; Earnings → Advance time moves the clock. Screenshots:
`docs/screenshots/r9/`.
Part B: **problems**, as Chidi `/orders/ord_sv_delivered` → Report a problem, then as Adaeze answer
it, and decide it in Dev settings → Refunds and disputes. **Late**: Dev settings → Make it late,
then `/orders/ord_sv_working` → Cancel for a refund. **Decline / no brief**: as Adaeze
`/seller/services/ord_sv_brief` (Dev settings → 7 days with no brief). **Retainers** (flags
`services`, `memberships` and `retainers`): `/product/adaezeprints/one-hour-business-coaching-call` →
Monthly coaching → Start monthly, then Dev settings → Memberships: Renew now, a failed card, End
grace. **Campus**: flag `studentMarketplace` with `services` off, then on:
`/product/bimpestitches/knotless-braids`. **Library → Services**. **Admin**: Service orders and
Disputes (support), on a shared mock server with the flags on.

**Student marketplace (R7) with mocks:** off by default. Dev settings → **Flag:
studentMarketplace** (add physicalProducts and physicalOrders for campus delivery). As **Temi**
(`0808 111 0000`, verified UNILAG student, store `temistudyhub`): list a campus service, or add
campus pickup and hostel delivery to an item. As **Chidi** (`0805 555 0000`): Discover → Student
Marketplace, choose UNILAG, buy an item and collect it at a pickup point with the code. As
**Dayo** (`0809 999 0000`, under 18): Earnings explains why payouts wait. Campus services are
listed with the same editor as every service (verified students only) and can be booked once
`services` (R9) is on too. Admin (`pnpm mock:server` and `pnpm --filter @nexa/admin dev`): turn the
flag on under Feature flags, then Student checks (support), Campuses (super-admin) and Lists →
Campus words. Screenshots: `docs/screenshots/r7/`.

**For You, leaderboards and collections (R10) with mocks:** off by default. Turn on
`forYouFeed`, `leaderboards` and `featuredCollections` in Dev settings, or start the app with
`EXPO_PUBLIC_MOCK_FLAGS=forYouFeed,leaderboards,featuredCollections`. As **Chidi**: scroll Home to
"Popular and new"; ⋯ on an item hides it or says why it is there. Profile → Your data choices →
Personalised recommendations changes the feed to "For You". Discover → Top and trending and
Featured collections. As **Adaeze**: Top and trending shows your rank and the opt-out switch. Dev
settings can make the feed slow or unavailable. Web: `/c/back-to-school`
(`MOCK_FLAGS=featuredCollections`). Admin panel → Discovery, and Featured → Placement: For You
feed. Screenshots: `docs/screenshots/r10/`.

**Vendor analytics (R6) with mocks:** off by default. Dev settings → Seller analytics → **Flag:
vendorAnalytics**, with physicalProducts, physicalOrders and courierDelivery on. As **Kemi**
(`0809 888 0000`): Store → Analytics → the seven "Physical orders" sections; Sources & links →
Tracking links → New tracking link. Share your store → each app's button copies or opens a tagged
link. Dev settings → **Forget the saved link** clears the link a buyer came from. Screenshots:
`docs/screenshots/r6/`.

**Identity, legal and privacy (F13) with mocks:** every legal document shows "DRAFT, pending
legal review" (the text comes from the server, never the app). Sign up with a new number: after
the code you tick the Terms and Privacy policy (never pre-ticked). Become a seller: the seller
agreement and prohibited items policy. Dev settings → Legal → **Publish v2** and the app asks
you to accept the new version before carrying on (Profile → Legal lists them all). As **Tunde**
(`0806 666 0000`, Tier 0): Earnings says what your tier allows → Verify your identity → Tier 1
with BVN or NIN and date of birth (any date): `22200000001` verified, `…002` name mismatch,
`…003` date-of-birth mismatch, `…004` not found, `…005` already used, `…006` service down (not
counted), `…007` manual review (decide it in the admin panel below, on the shared mock server); 3 failed tries a day.
Then Tier 2: take a photo or choose a file for your ID and proof of address (CAC optional),
Submit. **Adaeze** is Tier 1 with Tier 2 in review. Profile → Your data choices (marketing and
personalisation, both off), Export my data (ready after ~5 s, link valid 15 min) and
Delete account (blockers first; Adaeze has some, Amaka has none; type DELETE, then the code;
signing in again shows the Cancel deletion banner on Home). See `docs/launch-readiness.md`.

**Onboarding (Phase 2):** on Welcome tap **Look around first**: browse Home, Discover, search,
stores and products signed out; Buy or Follow opens a sign-up sheet and brings you back to the
same page with the action done. Sign up with a new number: after the terms, "What brings you to
Nexa?" (one tap), then name and username, then interests (buyers) or straight to the Store tab
(sellers). Home shows a welcome card with three things to try; each ticks itself off. Flags in
Dev settings: `studentMarketplace` shows the student chip, `referrals` the code field (a valid
code is any username or store slug, e.g. `jollofacademy`). Profile → What brings you to Nexa
changes the answer. See `docs/design/onboarding.md`.

**Onboarding (Phase 3):** sign up with a new number and pick **I want to sell** (or, as a buyer,
Store tab → Launch your store): "What will you sell first?" (or **Need ideas?**), accept the
seller agreement, then the one-screen store (prefilled), the first product (type and category
preset) and Share with tips. **Finish later** saves and goes Home, where the setup checklist
shows the next steps; items tick themselves (add a bank account, turn on sale alerts, verify,
share). Hide it with the ×, bring it back from Profile → Show setup guide. Mock sellers
(Adaeze, Amaka, Tunde) have it hidden: use Show setup guide to see it (Adaeze has none: it
ends for good after a seller's first payout).

**Onboarding (Phase 4):** sign up with a new number, pick **I want to buy** and tap Buy on any
product: "How buying works" shows once, then the buy sheet. Look for the **i** buttons
(Earnings, product price, order detail, verification, metric detail, reader). Tips show to new
people once per screen visit (at most 2 per session, 60 s apart); mock users have them dismissed,
so use **Profile → Help and tips → Replay tips** (or Dev settings → Reset tips on this phone)
to see them: Store tab with no products (spotlight on Add product), Earnings (spotlight on
pending; second visit: the eye), Library, a metric's Estimated badge, a search with 10+
results, the notifications inbox (3+ items), a second store page (Follow), the Share sheet
(inline card) and the Messages tab ("New" dot + card). Help has the guides and Contact
support (placeholder). Dev settings → flags `memberships`, `tips`, `leaderboards` and
`studentMarketplace` show one announcement card on Messages, the Store tab or Discover.
Identity documents → Take a photo shows our camera card before the phone's prompt. Dev settings
→ **Run nudges now** sends the draft and setup reminders to new sellers (Notifications).

**Onboarding (Phase 5):** Dev settings → **Onboarding**: Reset onboarding (cards, tips and
sheets come back; checklist ticks stay), jump to Welcome, the onboarding questions or Launch
your store, and switch to a new person, Amaka, Adaeze or Chidi. The **Guidance queue** says
why each tip on the last screen shows or waits; the **Funnel timer** lists the onboarding
events with seconds since the first (Clear, then sign up, to time the 90 s and 5-minute
targets). As Chidi, Library → ⋯ on a bought item → **Report a problem** opens that order's
report.

**Earner levels (R12 Part A) with mocks:** off by default. Dev settings → Earner (R12) → turn on
**earnerLevels**. As **Amaka** (`0807 777 0000`, no sales): **Add completed sale of ₦X** with
480000, go to Profile: the level-up moment shows once, then "₦20,000 to Gold". **Refund last sale**
lowers the total and keeps the level; add it again and nothing is celebrated twice. **Simulate
linked-account order** never counts. Profile → Earner → Share your Earner card: every figure is off
until you turn it on. In the panel, as Femi or Ola, **Earner levels** shows volume and events and has
the fraud reset. Saving the card to photos needs a new development build.

**Leaderboards, challenges, rewards and airdrops (R12 Part B) with mocks:** Dev settings → Earner
(R12) → turn on `earnerLeaderboards`, `challenges`, `rewards` or `airdrops`; each works alone.
Leaderboards: Discover → Leaderboards → What people see. Challenges: as Adaeze, Store → Challenges
(one running, one won with a hoodie to claim); "End my challenges" and "Move my reward on" play
Nexa's side. Airdrops: "Send me an airdrop", then Store → Earnings. In the admin panel (turn the
flags on there first): Challenges, Reward claims, Airdrops (propose as Femi, approve as Ifeoma or
Ola) and Leaderboards.

**Clipping and UGC campaigns (R14) with mocks:** Dev settings → Campaigns (R14) → turn on
`campaigns`. As **Chidi**: Discover → Get paid to post → join a campaign, submit a post; Profile has the
same entry. Accounts: add a handle, then "check" it in Dev settings. As **Adaeze**: Store → Campaigns has
one live (posts to review), one waiting for payment, one with changes asked, one in review and one
rejected; New campaign walks the seven steps. Dev settings plays Nexa: approve, ask for changes or
reject a campaign, decide posts sent to Nexa, check accounts, record views and pause. Part B: advance the time to lock views,
record them, and the pay shows in Earnings as "Campaign"; end a campaign early to see the statement and the
refund. Turn on `brandAccounts` and sign in as **Ngozi** for a brand without a store. In the admin panel,
**Campaigns** has the queues, the money held, brands and Nexa's own campaigns (two admins). **Keep `campaigns`
off for real users** until the money and legal reviews are done. With `studentMarketplace` on too: **Dayo** (`0809 999 0000`,
under 18) can join but is told the pay waits, and an owner can limit a campaign to campuses.

### Testing store links (deep links)

The app scheme is `nexahub`. With the app running on a simulator, emulator or USB device:

```bash
npx uri-scheme open "nexahub://store/jollofacademy" --ios       # iOS simulator
npx uri-scheme open "nexahub://store/jollofacademy" --android   # Android emulator/device
npx uri-scheme open "nexahub://store/adaezestudio" --ios        # old slug → replaced by adaezeprints
npx uri-scheme open "nexahub://jollofacademy" --android         # /{slug} form (future https links)
```

In **Expo Go** the scheme is Expo Go's own, so use the URL the dev server prints, e.g.
`npx uri-scheme open "exp://192.168.1.10:8081/--/store/jollofacademy" --ios`. Without
`uri-scheme`: `xcrun simctl openurl booted "nexahub://store/jollofacademy"` (iOS) or
`adb shell am start -W -a android.intent.action.VIEW -d "nexahub://store/jollofacademy"` (Android).
`https://nexahub.app/{slug}` links (universal / app links) are set up with the web pages in F3.

### Trying referrals and ambassadors (R8)

Dev settings → switch on `referrals`, `ambassadors` and `affiliateLeaderboard`.

- Adaeze (`0803 123 4567`): Profile → Refer and earn, with commission, reversals and held entries.
- Tolu (`0802 222 0000`): Profile → Campus ambassador (UNILAG). Halima (`0808 888 0000`): the same,
  with pay waiting for identity.
- A new number: add Adaeze's code `ADAEZE` at sign-up or in Refer and earn.
- Dev settings also approves every waiting referral and moves time on 30 days.
- Admin: `pnpm mock:server`, then the panel as `femi@nexahub.ng` → Referral reviews, Ambassadors.
  November needs a second approval from `ifeoma@nexahub.ng`.

Screenshots: `docs/screenshots/r8/`.

## Scripts (run from the repo root)

| Command             | What it does                                                   |
| ------------------- | -------------------------------------------------------------- |
| `pnpm dev`          | Start the Expo dev server                                      |
| `pnpm mock:server`  | Shared local mock server on :4010 (phone over LAN + admin)     |
| `pnpm lint`         | ESLint across all packages                                     |
| `pnpm typecheck`    | TypeScript across all packages                                 |
| `pnpm test`         | Jest and Vitest tests (app, web, admin, mocks)                 |
| `pnpm generate:api` | Regenerate API types from `packages/api-contract/openapi.yaml` |
| `pnpm format`       | Prettier                                                       |

## Layout

```
apps/mobile            Expo app (src/app = routes, src/components = the 15 core components,
                       src/features = screen code)
apps/web               Next.js public pages: /{store}, /{store}/{product}, /@{user} (F3)
apps/admin             Admin panel (F12): Vite + React, desktop-first, never indexed
apps/api               not started
packages/api-contract  openapi.yaml, generated types, typed client, shared rules
packages/mocks         mock backend: fixtures + fake API, used by the app, the web and tests
packages/ui            design tokens, Tailwind preset, formatKobo
packages/config        ESLint, Prettier, tsconfig, site.ts (domain, store IDs: placeholders)
docs/                  spec, decisions log, deep-links.md
```

## Public web pages (apps/web)

Read-only Next.js site: link previews for WhatsApp/Instagram/TikTok and a way into the app.
No sign-in and no buying on the web.

```bash
pnpm --filter @nexa/web dev          # http://localhost:3000/adaezeprints
pnpm --filter @nexa/web build && pnpm --filter @nexa/web start
pnpm --filter @nexa/web test         # Vitest unit tests (also run by pnpm test)
pnpm --filter @nexa/web test:smoke   # Playwright against the production build (build first)
```

`apps/web/.env`: `USE_MOCKS=true` reads the shared mock data; set `USE_MOCKS=false` and
`API_URL` for the real API. Try `/adaezeprints`, `/adaezestudio` (old slug → 308),
`/lensbyemeka` (private → 404), `/adaezeprints/ankara-print-pattern-pack-40-designs?ref=ADA25`,
`/@adaeze`, `/sitemap.xml`, `/.well-known/assetlinks.json`.

**Vercel previews:** vercel.com → Add New → Project → import this GitHub repo → **Root
Directory: `apps/web`** (framework Next.js, pnpm detected; keep "Include files outside the
root directory" on). Every push then gets a preview URL. To check a link preview, paste a
product URL from the preview into WhatsApp. Run PageSpeed Insights on the same URL.

Deep links (universal links / App Links), the real IDs to fill in, and testing on an Android
dev build: [`docs/deep-links.md`](docs/deep-links.md).

## Admin panel (apps/admin, F12 Parts A, B and C, F13 identity checks)

Internal web app, desktop-first. Runs against the shared local mock server.

```bash
pnpm mock:server                      # terminal 1: http://localhost:4010 (and your LAN IP)
pnpm --filter @nexa/admin dev         # terminal 2: http://localhost:5174
pnpm --filter @nexa/admin test        # Vitest (also run by pnpm test)
pnpm --filter @nexa/admin test:e2e    # Playwright: starts its own mock server and panel
```

Sign in with password `nexa-admin`, then the code `123456`:
`bisi@nexahub.ng` (support), `kemi@nexahub.ng` (moderator), `femi@nexahub.ng` and
`ifeoma@nexahub.ng` (finance), `ola@nexahub.ng` (super-admin). Try: switch Checkout off as
Femi, then try to buy on the phone; suspend `@adaeze` as Kemi (type `adaeze` to confirm);
reveal a phone number as Femi; read the audit log as Ola.

Part B: as Kemi, open **Moderation** and reject “WAEC 2026 Leaked Questions…” with a note for
the seller (Adaeze's phone shows "Not approved" and the note when the product is hers); report a
product from Chidi's phone, then as Bisi open **Reports** and send it to moderation; as Kemi add a
prohibited category or screening word under **Lists** (the placeholder lists say "Needs owner
approval"); as Bisi file a name claim and decide it as Kemi (not as Bisi); as Bisi open
**Disputes** and refund the escalated Gele case (type the order id). Screenshots:
`docs/screenshots/f12/b1–b5`. On the shared server, Dev settings' "Admin decides" points here.

F13: as Femi (finance) or Ola, **Identity checks** lists manual BVN/NIN cases and Tier 2
documents. Reveal a number or open a document (a reason, audited), approve, or reject with a note
the seller sees. A user's page shows their tier history, accepted documents, consents and any
scheduled deletion.

Part C: Home shows platform metrics (today, 7 days, 30 days, custom). As Femi, open **Payouts →
Needs attention**, open a scheduled payout and freeze it (type the seller's name), then unfreeze
it; the **Ledger** shows balanced totals, filter it by `usr_adaeze` and an account to see a
running balance. Under **Adjustments** propose a ₦2,500 credit to `usr_adaeze` as Femi: Femi
can't approve it, Ifeoma can, and Adaeze's Earnings shows an "Adjustment" line. As Kemi,
**Featured** adds or removes a product on Home (6 positions, 30 days). As Ola, **Admin users**
adds an admin, changes a role or disables one (never yourself). Screenshots:
`docs/screenshots/f12c/`.

**The phone on the same data:** start the app with
`EXPO_PUBLIC_MOCK_SERVER_URL=http://<your LAN IP>:4010` (the mock server prints it). Kill
switches, flags and suspensions made in the panel then reach the phone. Uploads, the pretend
checkout page and the Dev settings tools still need the in-process mock (leave the variable
unset). Reset everything: Dev settings → Reset, or `curl -X POST localhost:4010/__mock/reset`.
Mock server settings: `MOCK_PORT`, `MOCK_DELAY_MS`, `MOCK_FAILURE_RATE`, `MOCK_DROP_RATE`,
`MOCK_CATALOGUE_SIZE`, or `PUT /__mock/settings` while it runs.

## Builds (EAS, iOS and Android)

```bash
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest build --profile preview --platform all
```

Profiles in `apps/mobile/eas.json`:

| Profile                 | Android               | iOS                                             |
| ----------------------- | --------------------- | ----------------------------------------------- |
| `development`           | APK with dev tools    | Registered iPhones (ad hoc), with dev tools     |
| `development-simulator` | —                     | iOS Simulator on a Mac, with dev tools          |
| `preview`               | Installable APK       | Registered iPhones (ad hoc)                     |
| `preview-simulator`     | —                     | iOS Simulator on a Mac, no Apple account needed |
| `screenshots`           | APK with Dev settings | `screenshots-simulator`: iOS Simulator          |
| `production`            | Play Store app bundle | App Store / TestFlight                          |

Development and preview builds use the mock API; production points at the real API.

**iOS needs a paid Apple Developer account** (US$99/year) for any build that installs on a real
iPhone. For ad hoc builds, register each test iPhone first with `npx eas-cli@latest device:create`
(max 100 devices a year). TestFlight builds use the `production` profile plus
`npx eas-cli@latest submit -p ios`. Simulator builds need no Apple account.
