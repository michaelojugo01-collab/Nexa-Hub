# Backend architecture and build order

2026-12-23, for one senior engineer working with Claude Code. Written before any code: Part B of Phase 0 builds the empty frame
(modules with a health check, the local environment, checks), the engineer builds the rest.

## 1. The shape

```
 app · public web · admin panel
            │  HTTPS, openapi.yaml
      Cloudflare (firewall, cache)
            │
   ┌────────┴─────────┐        ┌──────────────────┐
   │ API   (NestJS)   │──jobs──│ Worker (NestJS)  │── payments, SMS, email, push, WhatsApp,
   └───┬──────────┬───┘        └───┬──────────────┘   identity, couriers, video, views
       │          │                │
   Postgres     Redis          Files (R2) and video
 truth, ledger  queues, limits
```

- **One codebase, two programs:** the API answers requests; the worker does everything slow, timed or repeated. Same modules.
- **One database.** Modules own their tables. Another module asks through the owner's service; it never reads or writes the tables.
- **Redis can be lost.** Everything that must happen is in Postgres first (`outbox_events`, dates on the rows); queues are filled
  from there.
- **Contract first.** Types come from `openapi.yaml`; requests and answers are checked against it. No second set of types by hand.
- **Not now:** microservices, Kubernetes, event streaming, GraphQL. One engineer has to run all of this.

**Every request:** request ID → rate limit → sign-in → is the module's flag on (404 `FEATURE_OFF`) → may this person do this → valid
against the contract → idempotency key → the module → an answer in the contract's shape. Errors are always `{ code, message }`.

## 2. Modules

One NestJS module for each row; the tables of each are in `data-model.md`. **Money** = review rules of section 7 apply.

| Module          | Does                                                                                                | Contract tags                 | From       |
| --------------- | --------------------------------------------------------------------------------------------------- | ----------------------------- | ---------- |
| `identity`      | Sign-in, sessions, profile, identity checks, legal, consents, deletion. **Money** rules for sign-in | Auth, Me, Legal, Verification | F1, F13    |
| `stores`        | Stores, links, follows, public pages                                                                | Stores, Public web            | F2, F3     |
| `catalogue`     | Products, uploads, categories, bundles, variants, stock                                             | Products, Bundles, Physical   | F4, R1, R4 |
| `content`       | Library, signed links, stamping, downloads, progress                                                | Library                       | F5         |
| `orders`        | Orders, payments, provider messages, tips. **Money**                                                | Checkout, Tips, Webhooks      | F6, R1     |
| `ledger`        | Postings, earnings, holds, payouts, corrections, reconciliation. **Money**                          | Earnings                      | F7         |
| `trust`         | Refunds, disputes, reviews, badges, reports, moderation. **Money** for refunds                      | Refunds, Reviews, Badges      | F8, R11    |
| `subscriptions` | Tiers, renewals, posts, broadcasts. **Money**                                                       | Memberships, Broadcast        | R3         |
| `services`      | Briefs, deliveries, escrow timers, retainers. **Money**                                             | Services                      | R9         |
| `fulfilment`    | Cart, addresses, delivery prices, couriers, returns. **Money**                                      | PhysicalOrders                | R5         |
| `notifications` | Events, inbox, push, email, SMS, WhatsApp                                                           | Notifications                 | F9         |
| `chat`          | Conversations, requests, warnings, blocks                                                           | Chat                          | Owner      |
| `discovery`     | Search, Home, feed, collections, rankings, featured                                                 | Discovery                     | F10, R10   |
| `analytics`     | Events, daily totals, seller figures, tracking links                                                | Analytics                     | F11, R6    |
| `growth`        | Referrals, ambassadors, levels, challenges, rewards, airdrops. **Money**                            | Referrals, Earner             | R8, R12    |
| `campus`        | Schools, student checks, pickup points                                                              | Campus                        | R7         |
| `imports`       | CSV files, drafts, customer lists                                                                   | Imports                       | R2         |
| `campaigns`     | Campaigns, posts, linked accounts, view checks, brands. **Money**                                   | Campaigns                     | R14        |
| `platform`      | Admin sign-in and roles, audit log, flags, kill switches, app status, lists                         | Admin                         | F0, F12    |

Admin endpoints live in the module they act on, under `/admin/v1`, behind one shared guard for role, reason, `expectedVersion` and
audit. `platform` owns only what belongs to no other module.

**Who asks whom.** `ledger` asks nobody. `orders`, `trust`, `subscriptions`, `services`, `fulfilment`, `growth` and `campaigns` ask the
ledger to record things. `notifications`, `analytics` and `discovery` only listen to events. No circles: a check in CI can hold this.

## 3. Jobs and queues (BullMQ)

Each job can run twice without harm, tries again with growing pauses, and ends in a "failed" list that raises an alarm. **Timers are dates in
Postgres**: a job looks every minute for rows that are due and locks them (`FOR UPDATE SKIP LOCKED`), so a lost queue or a restart loses
nothing. The queues only carry the work.

| Queue           | Jobs                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `webhooks`      | Handle provider messages. Ask about payments and payouts that wait too long                                                                                                          |
| `money-timers`  | End of holds; service release after 72 h; physical confirmation after 3 or 5 days; 24 h to accept; 48 h and 7-day answers to refunds and returns; expiry of corrections and airdrops |
| `payouts`       | The weekly run, one at a time; sending; asking for the result; trying again                                                                                                          |
| `refunds`       | Send, ask, try again                                                                                                                                                                 |
| `renewals`      | Charge or remind; tries on days 1 and 3; end of grace; monthly retainer orders                                                                                                       |
| `campaigns`     | Start and end; 48 h for the owner (reminder at 36 h); lock at 7 days; hold of 3 days; 3 days to dispute; settlement                                                                  |
| `stock`         | Release items after 15 minutes                                                                                                                                                       |
| `content`       | Virus check, video, page pictures, the buyer's stamped copy                                                                                                                          |
| `notifications` | From the outbox to each channel; groups sales within 3 h; drip unlocks                                                                                                               |
| `imports`       | Read, check, make drafts, copy covers, invites, delete contacts after 90 days                                                                                                        |
| `search`        | Update a listing's row; feed scores every 15 minutes; rankings every hour                                                                                                            |
| `nightly`       | Reconciliation, analytics totals, badges, expiring student checks, account deletion after 30 days, old keys and events, ambassador months                                            |

`money-timers`, `payouts`, `refunds` and `renewals` run in the worker with one job for each person or order at a time, and each has its own off
switch.

## 4. Outside services

Each sits behind one interface with a **pretend version** (for tests and local work) and a real one. Module code never sees a
provider's words. All have a time limit, a pause after repeated failures, and no secret or personal data in the logs.

| Interface          | For                                                          | First choice (spec)                                       | If it is down                      |
| ------------------ | ------------------------------------------------------------ | --------------------------------------------------------- | ---------------------------------- |
| `PaymentProvider`  | Pay, ask, refund, transfer, bank name, saved card, statement | Flutterwave, then Paystack                                | Checkout says so; payouts wait     |
| `SmsProvider`      | Codes, security, payouts                                     | Termii or Africa's Talking                                | The other one, then WhatsApp       |
| `WhatsAppProvider` | Codes, order updates                                         | Meta Cloud API                                            | SMS for codes; updates are skipped |
| `EmailProvider`    | Receipts, security, invites                                  | Resend or SES                                             | Tried again for a day              |
| `PushProvider`     | Push                                                         | Expo, over FCM and APNs                                   | The inbox still has it             |
| `IdentityVerifier` | BVN, NIN, papers                                             | Smile ID, Dojah or Prembly                                | A person checks                    |
| `CourierProvider`  | Price, booking, tracking                                     | Open (D-64)                                               | Seller delivery and pickup stay    |
| `FileStorage`      | Uploads, private links                                       | Cloudflare R2 (MinIO on a laptop)                         | Uploads pause                      |
| `VideoProvider`    | Video and audio streaming                                    | Cloudflare Stream or Mux                                  | "Being prepared"                   |
| `ListingSuggester` | Suggestions from a photo                                     | Open (D-68)                                               | The seller types; it never blocks  |
| `ViewVerifier`     | Campaign view counts                                         | **By a person first**; then TikTok, YouTube, Instagram, X | Back to a person. Never scrape     |

## 5. Flags, switches, limits

- **Feature flags:** one row for each of the app's flags, all off, read on every request (kept 30 s in memory). Off means 404 `FEATURE_OFF`, and
  its jobs don't start new work. What people already bought or earned stays.
- **Kill switches:** checkout, payouts, sign-ups, publishing, uploads. They stop new work, never half-done work.
- **Rate limits** in Redis, by person, by device and by address. Starting points, to be tuned in beta:

| What                    | Limit                                                                 |
| ----------------------- | --------------------------------------------------------------------- |
| Ask for a code          | 1 a minute (built); 5 an hour for a number; 20 an hour for an address |
| Try a code              | 5 for each code (built)                                               |
| Identity check          | 3 failed a day (built)                                                |
| Checkout and pay        | 10 a minute for a person                                              |
| Search and public pages | 60 a minute for an address                                            |
| Everything else         | 120 a minute for a person                                             |
| Chat, reviews, reports  | The limits already in the mock                                        |

If Redis is down, public reading goes on and codes, payments and identity checks stop: safe before convenient.

**Speed goals (spec Part 8, 95 of 100 requests):** reads under 400 ms, creating a checkout under 800 ms, search under 300 ms with 50,000
products, the feed under 400 ms.

## 6. Build order

One line of work, one person. **Weeks** are for 35 working hours: the spec's own backend estimates, without F0's share done in Phase 0 and
without R13, plus my estimates for what the spec doesn't have: chat (45 to 60 h) and R14 (110 to 150 h). The spec calls its own numbers "± 50%".
Compare real hours with these after step 2.

| Step                      | What                                                                                                                                                 | Hours       | Weeks     | From mock to real afterwards                            | Risk                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | --------- | ------------------------------------------------------- | ------------------------------------------------------- |
| **1. Setup**              | Test server, pipeline, first migration, contract points B3 and B6                                                                                    | 10–20       | ½–1       | Nothing. App status and flags answer                    | Low                                                     |
| **2. Foundations**        | F1 sign-in, F2 stores, F3 pages, F13 identity and legal. Early parts of F9 (sending codes and emails) and F12 (admin sign-in, audit, flags)          | 113–152     | 3–4½      | Sign-in, profile, stores, public pages, legal, identity | **High**: sign-in                                       |
| **3. Catalogue, content** | F4 products and uploads, F5 library, R2 imports                                                                                                      | 145–200     | 4–6       | Products, uploads, library, imports                     | Medium: large files on slow networks                    |
| **4. Money core**         | F6 checkout, F7 ledger and payouts, F8 refunds. With the admin pages for payouts, ledger and disputes. **Only after decision D-01 and checkpoint 1** | 200–265     | 6–8       | Checkout, orders, earnings, payouts, refunds, together  | **Highest**                                             |
| **5. Money, more**        | R1 tips and bundles, R3 memberships, R8 referrals, R9 services, R14 funding, pay and settlement                                                      | 250–340     | 7–10      | One module at a time                                    | **High**: renewals, escrow, campaign budgets            |
| **6. Physical**           | R4 variants and stock, R5 cart, delivery, returns, WhatsApp                                                                                          | 130–180     | 4–5       | Cart, physical orders, seller orders                    | **High**: stock under load, couriers                    |
| **7. Trust and growth**   | The rest of F9 and F12, F10 search, F11 analytics, R6, R7, R10, R11, R12, chat, R14 creation and view checks                                         | 390–530     | 11–15     | Everything that is left                                 | Medium. **High** for R12 airdrops and R7's payout block |
| **8. Hardening**          | Load test, break-in test by professionals, restore drill, private beta, fixes                                                                        | –           | 4–6       | All. Flags go on one by one                             | Medium                                                  |
| **Together**              |                                                                                                                                                      | 1,238–1,687 | **40–55** |                                                         |                                                         |

**That is 9 to 13 months for one person, before holidays, illness and waiting for providers.** Ways to shorten it, for the owner:

- Release the core first (steps 1 to 4, then search, notifications, admin and analytics from step 7) and add modules monthly. The flags
  were made for this. It could bring real users in about 5 to 7 months, but it changes "everything together".
- A second engineer from step 5 on: steps 6 and 7 hardly touch step 5.
- Leave R2, R10 and R14 for after launch.

**Inside a step,** for each module: contract → tests from the mock's own tests → migration → code → contract tests → switch the app's module to
"real" on the test server → try it on a phone → review.

**Small parts that must come early.** Receipts and payout messages (F9) with step 4. Prohibited categories and screening words (F12) with step 3.
R7's rule "no payouts under 18" with step 4, even while its flag is off. In step 5, R14's money is built and tested with test campaigns only; the
flag stays off until step 7 and its legal and money reviews are done.

**The switch.** Modules go from mock to real in linked groups, because an order from the mock means nothing to a real ledger: _identity and stores_,
_catalogue and content_, _checkout, orders, earnings and refunds_, then single modules. Built in Part B.

## 7. Review rules for a solo engineer

Nobody else reads the code every day, so these replace a second pair of eyes.

**Rule 1.** Every change to the **ledger, payments, payouts, escrow, sign-in or campaign money** needs all four before it is merged:

1. Tests that fail without it, including a repeat and two at once.
2. A review by a **second AI model**, not the one that wrote it, with the spec's prompt: "Act as a payments security reviewer. Find
   double-credit, race condition, rounding, idempotency and authorisation bugs in this diff. Give a failing test for each issue."
   The answer is pasted into the pull request, with what was done about each point.
3. All checks green. Never a skipped test.
4. The **owner's sign-off** on a half-page in plain words: what changes for whose money, an example in naira, what could go wrong, how to undo it.

**Rule 2.** The same for: a migration that touches those tables; permissions; secrets; anything that shows personal data.

**Rule 3.** Everything else: checks green, contract followed, the diff read by the engineer. AI-written code is read line by line.

**Rule 4.** Nobody changes production data by hand. A correction is an adjustment by two people in the panel.

**Outside reviews** (book them early; each is a stop, not advice):

| Checkpoint                 | When                                         | Who                                                 | What they look at                                              | Allow     |
| -------------------------- | -------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------- | --------- |
| **1. Ledger design**       | Before step 4 starts                         | Accountant **and** an independent payments engineer | `ledger-design.md`, `data-model.md`, the answer to D-01        | 1–2 weeks |
| **2. Money code**          | End of step 4, **before it goes to staging** | The same two                                        | Ledger, provider messages, payouts, refunds, the tests         | 1–2 weeks |
| **3. Money extensions**    | End of step 5                                | Payments engineer                                   | Escrow, renewals, campaign budget, what changed since 2        | 1 week    |
| **4. Before private beta** | Step 8                                       | Accountant and payments engineer                    | All money code, a full test week reconciled to the kobo        | 1–2 weeks |
| **5. Break-in test**       | Step 8, before public launch                 | A professional firm                                 | API, app, panel, cloud. No critical or high finding stays open | 2–3 weeks |
| **6. Law**                 | Before each step that needs it               | Lawyer                                              | `open-decisions.md`, section 3                                 | 2–4 weeks |

Checkpoints 1, 2 and 4 need about 3 to 6 weeks of waiting in all. Plan steps 5 to 7's work that isn't money (search, chat, reviews) into those gaps.

"Staging" in checkpoint 2 means the shared test server with the provider's test mode. Until then the money code runs only on the engineer's
machine and in CI.

## 8. The riskiest points

| Risk                                                        | What to do                                                                                                  |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| D-01 is answered late, or "no"                              | Ask now. Do steps 2 and 3 first; step 7's search, chat and reviews can fill a gap                           |
| One person: illness, or leaving                             | Everything in the repository, `docs/backend` kept true, a second person holds the keys, small pull requests |
| The provider pays twice, or an answer is lost               | Our own reference on each transfer; ask before sending again; run reconciliation every night                |
| Two things at once (last item, last budget, double tap)     | Locks in the database, tests with 100 at once                                                               |
| The mock hid something real: slow, doubled or late messages | Test with the provider's test mode from the first week of step 4                                            |
| Codes don't arrive                                          | Two SMS providers and WhatsApp; watch the share that arrives, by network                                    |
| AI writes convincing but wrong money code                   | Rule 1, and property tests that don't share its assumptions                                                 |
| 171 tables at once                                          | Make each module's tables in its own step, not all in the first migration                                   |
