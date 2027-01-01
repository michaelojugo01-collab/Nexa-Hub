# Launch readiness tracker

The one list of what must be true before Nexa Hub goes public: the F13 work, the spec's go/no-go
checklist (Part 8) and the things with long lead times (Part 9). Keep it current: change a
status when it changes, with the date.

**Rule: do not launch payouts before identity checks work** (F13 "Watch out for"). Tier 0
sellers can receive up to ₦50,000 in total; payouts above that need a working identity vendor
behind the server's `IdentityVerifier` interface.

Owners: **Owner** (you), **Backend** (backend engineer, not hired yet), **Mobile** (the app and
admin panel), **Lawyer**, **Ops** (support, monitoring; may be you at first).
Status: `Done`, `Front end done` (works against the mocks; needs the real backend), `In progress`,
`Not started`, `Blocked` (with what blocks it), `Decision needed`.

Last updated: 2026-12-23. What exists in the app: `docs/status.md`.

## 1. F13: KYC, legal screens, data protection

| #    | Item                                                                                                     | Owner          | Status                                              | Done when                                                                                                             |
| ---- | -------------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| F13a | Legal documents served by the server with versions; DRAFT banner until reviewed                          | Mobile/Backend | Front end done                                      | `GET /v1/legal/documents` serves the lawyer's text; `draft` is false; the app shows no DRAFT banner                   |
| F13b | Acceptance logged at sign-up, on becoming a seller and on new versions (re-acceptance gate)              | Mobile/Backend | Front end done                                      | The server records document, version, time, app version and device for every acceptance; admin user detail shows them |
| F13c | Lawyer's text for terms, privacy policy, seller agreement, prohibited items                              | Lawyer/Owner   | Not started                                         | Lawyer delivers and signs off; published as v1 (or v2) on the server                                                  |
| F13d | Identity vendor chosen and contracted (Smile Identity, Dojah, Prembly, or the payment provider's checks) | Owner          | Decision needed                                     | Contract signed; sandbox keys in the backend's secrets manager (never the app)                                        |
| F13e | `IdentityVerifier` implemented for the chosen vendor (BVN, NIN, name and date-of-birth match)            | Backend        | Not started (mock only)                             | The mock's test numbers have real-vendor equivalents in sandbox; manual review and vendor-down paths tested           |
| F13f | Verification hub, Tier 1 (BVN/NIN) and Tier 2 documents in the app                                       | Mobile         | Front end done                                      | Same screens work against the real API on iOS and Android                                                             |
| F13g | KYC review queue in the admin panel (finance, super-admin)                                               | Mobile/Backend | Front end done                                      | Real cases arrive; document links are private, audited and short-lived; reveals audited                               |
| F13h | Payout limits by tier enforced by the server (go/no-go #4)                                               | Backend        | Front end done (mock enforces)                      | A seller cannot withdraw above the tier limit (spec "Done when"); test with real money in beta                        |
| F13i | Liveness / selfie check                                                                                  | Owner/Backend  | Not started (placeholder only)                      | Decide if the vendor's liveness is needed for Tier 2; if yes, its SDK added (ask first: new library)                  |
| F13j | Consents (marketing, personalisation; both off by default)                                               | Mobile/Backend | Front end done                                      | Stored per user with time; respected by the notification worker and the feed                                          |
| F13k | Analytics consent                                                                                        | Lawyer         | Decision needed                                     | Lawyer says whether behaviour analytics needs opt-in under the NDPA; if yes, add a third consent and gate `track()`   |
| F13l | Data export (pending → ready, link 15 min → expired)                                                     | Backend        | Front end done                                      | The real export contains everything the privacy policy lists, from every service                                      |
| F13m | Account deletion: blockers, OTP step-up, 30-day waiting period, Cancel deletion                          | Backend        | Front end done                                      | The real job deletes after 30 days, keeps only what the law requires, and is tested on a copy of production data      |
| F13n | NDPA 2023: does Nexa need to register with the Nigeria Data Protection Commission?                       | Lawyer/Owner   | Decision needed                                     | Written answer from the lawyer; registration filed if needed; DPO named if needed                                     |
| F13o | Minimum age for buyers and sellers                                                                       | Lawyer/Owner   | Decision needed                                     | Lawyer's answer in the terms; sign-up asks for what the answer requires (nothing is built for it yet)                 |
| F13p | Encrypted backups with point-in-time recovery, and a restore drill (go/no-go #5)                         | Backend        | Not started (out of scope for F13 front end)        | A restore drill succeeded this month (spec "Done when")                                                               |
| F13q | Secrets manager, least-privilege access, rate limiting, Cloudflare WAF                                   | Backend        | Not started                                         | All in place in production; reviewed in the pen test                                                                  |
| F13r | Penetration test (go/no-go #6)                                                                           | Owner          | Not started                                         | Booked in phase 4; no critical or high findings open (spec "Done when": no critical)                                  |
| F13s | App security review (`docs/app-security-review.md`)                                                      | Mobile         | Done; mocks left out of release builds (2026-12-23) | Android backup decision taken                                                                                         |
| F13t | Store listings' privacy policy URL                                                                       | Owner/Mobile   | Blocked: needs the domain and the lawyer's policy   | A public URL (e.g. `https://<domain>/privacy`) serving the current policy; set in App Store Connect and Play Console  |
| F13u | Student verification                                                                                     | Owner          | Front end done (R7, behind `studentMarketplace`)    | Confirmed school email domains and campus word list; the re-check when someone turns 18 decided                       |

## 2. Go / no-go checklist before public launch (spec Part 8)

| #   | Check                                                                                                            | Owner         | Status                                                                                         | Done when                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | Live payments verified end to end with real money, including refund and payout                                   | Backend/Owner | Not started (front end done, F6–F8)                                                            | One real purchase, refund and payout done in beta and checked in the ledger  |
| 2   | Ledger reconciles with the payment provider's statements for a full week of beta                                 | Backend       | Not started (ledger explorer built, Part C)                                                    | Seven days with zero unexplained differences                                 |
| 3   | Webhook replay and duplicate tests pass in production                                                            | Backend       | Not started                                                                                    | Replayed and duplicated webhooks change nothing; test run recorded           |
| 4   | Payout limits by identity tier are enforced                                                                      | Backend       | Front end done (see F13h)                                                                      | F13h done                                                                    |
| 5   | Backup restore drill succeeded this month                                                                        | Backend       | Not started (see F13p)                                                                         | F13p done within the launch month                                            |
| 6   | Penetration test: no critical or high findings open                                                              | Owner         | Not started (see F13r)                                                                         | Report received; every critical and high finding fixed and re-tested         |
| 7   | Kill switches tested: checkout, payouts and sign-ups can each be turned off                                      | Backend/Ops   | Front end done (F12 Part A)                                                                    | Each switch flipped in production-like staging and the app shows the message |
| 8   | Prohibited-category blocking verified with real examples                                                         | Owner/Ops     | Front end done; lists are placeholders                                                         | Owner approves the categories and screening words; real examples are blocked |
| 9   | Terms, privacy policy, seller agreement and prohibited items policy reviewed by a lawyer and accepted at sign-up | Lawyer/Owner  | Blocked: lawyer (F13c); acceptance built (F13b)                                                | F13c done and published; DRAFT banner gone                                   |
| 10  | Crash-free sessions above 99% in beta                                                                            | Mobile        | Not started (crash screen and reporting hooks built, nothing sent yet; the tool is not chosen) | Beta dashboard shows > 99% for the last two weeks (crash tool: ask first)    |
| 11  | 1,000 sellers with at least one live product                                                                     | Owner         | Count built (F12 Part C metrics)                                                               | The admin panel count (Part C metrics) shows 1,000                           |
| 12  | Support team and dispute process ready, with response targets agreed                                             | Owner/Ops     | Front end done (F8, F12 Part B)                                                                | Targets written down; people on rota; disputes console in use in beta        |
| 13  | App Store and Play Store listings approved                                                                       | Owner         | Not started                                                                                    | Both listings live (Play may need a 14-day closed test first, see Part 9)    |
| 14  | Monitoring and alerts on payments, payouts, errors and uptime, with someone on call                              | Backend/Ops   | Not started                                                                                    | Alerts fire in a drill and reach the on-call person                          |

### Before each release module goes on (R1 to R12, R14, R15)

All are built against the mocks and off; all are merged to the default branch. Each also needs its endpoints in the real
backend and a look on real phones. The flag names and details are in `docs/status.md`.

| Module                                  | Still needed before its flags go on                                                                                                | Owner         |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| R1 tips, pay what you want, bundles     | Money review                                                                                                                       | Owner         |
| R2 moving from another platform         | Consent texts (DRAFT); the Selar, Gumroad and Patreon presets confirmed; an email provider before `importInvites`                  | Lawyer/Owner  |
| R3 memberships, posts, broadcasts       | Money review of renewals and grace days                                                                                            | Owner         |
| R4 physical products                    | The stock rules below; listing timed on a mid-range Android                                                                        | Backend/Owner |
| R5 physical orders, couriers, WhatsApp  | Money review; who keeps the courier fee; whether couriers see the full phone number; a courier; WhatsApp Business                  | Owner         |
| R6 vendor analytics                     | Money review of the attribution rule                                                                                               | Owner         |
| R7 student marketplace                  | Money review (under-18 payout block, campus delivery); school domains; adult-details flow                                          | Owner/Lawyer  |
| R8 referrals, ambassadors               | Money review; programme terms (DRAFT)                                                                                              | Owner/Lawyer  |
| R9 services and escrow                  | Money path approved; reviews of service orders decided                                                                             | Owner         |
| R10 feed, boards, collections           | The speed rules below; feed weights and "Sponsored" decided                                                                        | Backend/Owner |
| R11 reviews and badges                  | Owner's review                                                                                                                     | Owner         |
| R12 earner levels, challenges, airdrops | Money review; a new development build (expo-media-library)                                                                         | Owner         |
| R15 events and tickets                  | **Keep off**: the owner approved the money rules on the mock; still the accountant, legal review, D-01, a door test on real phones | Owner/Lawyer  |
| R14 campaigns                           | **Keep off** until the money and legal reviews are done                                                                            | Owner/Lawyer  |

### Before physical products go on (R4, `physicalProducts`)

The mock proves the rule, not the database. Spec R4 "Done when": overselling is impossible
under 100 concurrent orders (`packages/mocks/src/__tests__/r4-physical.test.ts` runs 100 holds
against 10 in stock). The real API must:

- Reserve stock inside a database transaction with a row lock on the stock row (`SELECT … FOR
UPDATE` or an atomic `UPDATE … SET reserved = reserved + n WHERE stock - reserved >= n`),
  never read-then-write in application code.
- Release holds when payment fails or after 15 minutes (a job, plus a check at read time).
- Record every change as a stock movement in the same transaction; seller edits carry
  `expectedStock` and an Idempotency-Key.
- Run the same 100-buyers test against staging before the flag is turned on.

### Before the For You feed goes on (R10, `forYouFeed`)

The mock's 400 ms check runs in memory; it says nothing about a real database. The real API must:

- Answer `GET /v1/feed` in under 400 ms at p95, measured on staging with a realistic catalogue.
- Score with precomputed sales, trust and recency figures, not by reading orders per request.
- Fall back to trending when scoring is slow or down.
- Use viewing history only while the person's personalisation consent is on.

## 3. Start now: lead times (spec Part 9)

| Item                                                                                       | Why                                             | Lead time (verify)    | Owner        | Status      |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------- | --------------------- | ------------ | ----------- |
| Register the business (CAC) and open a business bank account                               | Payment accounts, developer accounts, contracts | Days to weeks         | Owner        | Not started |
| Flutterwave live account with Transfers; Paystack as backup                                | No live money without them                      | Days to weeks         | Owner        | Not started |
| Apple Developer Program (organisation account needs a D-U-N-S number)                      | iOS builds and the App Store                    | Days to about 2 weeks | Owner        | Not started |
| Google Play Console (new accounts may need a ~14-day closed test)                          | Android release                                 | At least 2 to 3 weeks | Owner        | Not started |
| Meta business verification and WhatsApp Business API number                                | Order message templates                         | 1 to 3 weeks          | Owner        | Not started |
| SMS provider with sender ID registration and DND route                                     | OTP delivery                                    | Days                  | Owner        | Not started |
| Identity (KYC) vendor contract                                                             | Payout limits and fraud control (F13d)          | Days to weeks         | Owner        | Not started |
| Domain, email sending domain (SPF, DKIM), cloud accounts with budget alerts                | Receipts, notifications, hosting, privacy URL   | Days                  | Owner        | Not started |
| Lawyer: terms, privacy, seller agreement, prohibited items, NDPA registration, minimum age | Required before launch (F13c, F13n, F13o)       | 2 to 4 weeks          | Owner/Lawyer | Not started |
| Hire or contract the backend engineer (ideally a mobile engineer too)                      | Every "Backend" row above waits on this         | 2 to 6 weeks          | Owner        | Not started |

### Accounts and keys the backend needs

Backend Phase 0. "Step" is the backend's build step (`docs/backend/architecture.md`, 6). Everything in the company's name. Keys go
straight into the secrets manager, never into a chat or a file in the repository. Campaign views are checked by a person until the four
social apps are approved, so those can come last; ask early, because the reviews take weeks.

| Account or key                                             | For                             | Needed by                                          | Owner    | Status                                             |
| ---------------------------------------------------------- | ------------------------------- | -------------------------------------------------- | -------- | -------------------------------------------------- |
| GitHub: repository private, default branch protected       | Everything                      | Step 1                                             | Owner    | Not started                                        |
| Expo (EAS) organisation, and its access token for push     | App builds, push                | Step 1–2                                           | Owner    | In progress (builds work from the owner’s account) |
| Firebase project (FCM) and an Apple push key (APNs)        | Push                            | Step 2                                             | Owner    | Not started                                        |
| Cloudflare: domain, WAF, R2, Stream, Access                | Everything public, files, video | Step 1                                             | Owner    | Not started                                        |
| Render (or Railway)                                        | Staging                         | Step 1                                             | Owner    | Not started                                        |
| AWS, with a second account for backups                     | Production                      | Step 1; live before launch                         | Owner    | Not started                                        |
| Sentry                                                     | Errors                          | Step 1                                             | Owner    | Not started                                        |
| Outside uptime check and phone alerts                      | Knowing it is down              | Before beta                                        | Engineer | Not started                                        |
| Termii or Africa’s Talking, with the sender ID             | Codes, security messages        | Step 2                                             | Owner    | Not started                                        |
| Meta: business verification, WhatsApp number and templates | Codes, order updates            | Step 2; templates by step 6                        | Owner    | Not started                                        |
| Resend or Amazon SES, with the sending domain              | Receipts, security emails       | Step 2                                             | Owner    | Not started                                        |
| Smile ID, Dojah or Prembly: test, then live                | Identity checks                 | Step 2                                             | Owner    | Not started                                        |
| Flutterwave: test, then live with Transfers                | Paying and payouts              | Step 4                                             | Owner    | Not started                                        |
| Paystack: test, then live                                  | The second payment provider     | Step 4                                             | Owner    | Not started                                        |
| Courier partner’s API (D-64)                               | Delivery prices and tracking    | Step 6                                             | Owner    | Not started                                        |
| A service that suggests listings from a photo (D-68)       | Optional                        | Step 3 or later                                    | Owner    | Not started                                        |
| **TikTok** developer app                                   | Campaign view counts            | Step 7; app review first                           | Owner    | Not started                                        |
| **YouTube** Data API key (Google Cloud project)            | Campaign view counts            | Step 7; higher limits on request                   | Owner    | Not started                                        |
| **Instagram** app (Meta for Developers)                    | Campaign view counts            | Step 7; app review and business verification first | Owner    | Not started                                        |
| **X** developer app                                        | Campaign view counts            | Step 7; reading posts is paid                      | Owner    | Not started                                        |
| Outside reviewers: ledger design, then a security test     | Review checkpoints              | Before step 4; before launch                       | Owner    | Not started                                        |

## 4. Open decisions that block launch items

- Support contact (email, WhatsApp or both) shown in Help.
- Part 9 #1: how funds are held and paid out (provider and fintech lawyer).
- Part 9 #12: tier limits. Defaults in use, **not final**: Tier 0 ₦50,000 in total, Tier 1
  ₦5,000,000 per calendar month, Tier 2 no Nexa limit (`docs/decisions.md`, F13).
- Identity vendor (F13d), analytics consent (F13k), NDPA registration (F13n), minimum age (F13o),
  liveness (F13i), Android backups (security review #11).
