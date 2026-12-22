# R14 — Clipping and UGC campaigns

**Module card, in the Part 4 format. NOT in `docs/NEXA_HUB_Build_Specification.pdf`:** the PDF leaves
content campaigns out on purpose ("What is deliberately left out"). The owner added this module on
2026-12-22 and approved the plan (D1–D18, blocked topics) the same day. Everything here is
**proposed**; every number is a **default, not final**.

|               |                                                                                         |
| ------------- | --------------------------------------------------------------------------------------- |
| **R14**       | Release: not scheduled · Built dark · Two parts, the owner reviews after each           |
| **Covers**    | Clipping (per 1,000 views), UGC (per 1,000 views), UGC (fixed fee per video)            |
| **Flags**     | `campaigns` (main), `brandAccounts`, `campaignApiVerification` (both need the main one) |
| **Builds on** | F6, F7, F8, F9, F12, F13, R6, R12; Part B also R7 (under 18) and R8 (linked accounts)   |

## Goal

Anyone with something to promote prepays a campaign budget. Clippers and creators post short videos
on TikTok, Instagram Reels, YouTube Shorts and X, and are paid for results out of that budget, and
never out of anything else. The server decides every amount and every view count that is paid for.

## Screens and UI

**Clippers and creators (Part A):** Get paid to post (Discover card, Profile entry, list, filters);
campaign detail (brief, requirements, examples, assets, rate, minimum and maximum, view window,
eligibility, how payment works); terms and licence; social accounts (handle, bio code, status);
submit a post; My submissions (list, detail, estimated views, rejection reason, withdraw).

**Owners (Part A):** My campaigns; create (type → brief → assets → platforms → rate and budget →
dates and eligibility → review); in review, changes asked, rejected; fund through F6; live dashboard
(basic: spent, committed, remaining, fee); pause and resume; review queue with a countdown.

**Part B:** screenshot at lock, locked and verified views, dispute, hold, payout, Earnings type
"Campaign"; full dashboard, end early, settlement and refund; brand sign-up, profile and home; admin
(campaign review, account checks, view checks, disputes, fraud, escrow, Nexa campaigns, verifiers).

Every screen has loading, empty, error and offline states. The review queue uses buttons, not
swipes: a slip would commit money.

## Campaign states

```
draft ──submit──> in_review ──approve──> awaiting_funding ──paid──> scheduled ──start──> live
  ^                 │   │                       │                 (skipped if already started)
  ├─ changes asked ─┘   └─ reject ─> rejected   │
  └────────────── unpaid for 14 days ───────────┘

live <── pause / resume ──> paused
live <── no room / room freed ──> budget_exhausted
scheduled | live | paused | budget_exhausted ── end date, owner or Nexa ──> ended
ended ── every submission final, refund issued ──> settled
```

| From             | To                                  | Who or what                         | Notes                                                        |
| ---------------- | ----------------------------------- | ----------------------------------- | ------------------------------------------------------------ |
| draft            | in_review                           | owner                               | Terms and licence accepted, blocked topics checked           |
| in_review        | awaiting_funding / rejected / draft | Nexa                                | Reject and "changes asked" carry a reason                    |
| awaiting_funding | scheduled or live                   | the **server** verifies the payment | Never the redirect                                           |
| awaiting_funding | draft                               | timer, 14 days                      | Must be reviewed again                                       |
| scheduled        | live                                | timer, start date                   |                                                              |
| live             | paused, and back                    | owner or Nexa                       | No new posts while paused; a pause by Nexa is lifted by Nexa |
| live             | budget_exhausted                    | server                              | What is left can't cover one more full payout                |
| budget_exhausted | live                                | server                              | A reservation was released                                   |
| any funded state | ended                               | timer (end date), owner, Nexa       | Early end is Part B, with settlement                         |
| ended            | settled                             | server                              | Part B                                                       |

`rejected` and `settled` are final. Paused, exhausted and ended only stop **new** posts. Posts already
submitted are still decided, tracked and paid: an owner can't dodge paying by pausing or ending.

## Submission states

```
submitted ─checks─> pending_owner ─approve─> approved_tracking ─7 days─> views_locked ─> verified
                       │  │  └─reject─> rejected ──dispute, 3 days──┐        verified ─> earnings_pending ─> paid
                       │  └─48 h, or owner escalates─> escalated <──┘        verified ─> not_qualified (₦0)
                       └─clipper─> withdrawn
escalated ─Nexa─> approved_tracking | rejected (final) | voided
approved_tracking | views_locked | verified | earnings_pending ─fraud or post deleted─> voided
```

| Timer                   | Default                   | Then                                                 |
| ----------------------- | ------------------------- | ---------------------------------------------------- |
| Owner decides           | 48 hours (reminder at 36) | `escalated`: Nexa decides                            |
| View window             | 7 days from posting       | `views_locked`; from the approval if that came later |
| Insights screenshot (B) | 72 hours after the lock   | The reviewer decides without it                      |
| Dispute a rejection (B) | 3 days                    | The rejection is final                               |
| Hold (B)                | 3 days after `verified`   | Next weekly payout (F7)                              |

**As built:** `submitted` is passed through in the same request (the checks are instant in the mock), and
`verified` too: recording the check moves a post straight to `earnings_pending` or `not_qualified`. The
timers for the lock, the hold and the dispute run on the server.

## Backend

- **Tables:** campaigns, campaign_assets, campaign_reviews, campaign_participants, social_accounts,
  submissions, submission_events, budget_reservations, brand_accounts (B), view_checks (B).
- **Ledger:** a new account, `campaign_escrow` (per campaign owner). Funding: payments clearing →
  campaign escrow (budget) + platform revenue (fee). Part B: escrow → seller pending (earnings),
  escrow → payments clearing (refund), marketing budget → escrow (Nexa's campaigns).
- **Fee:** on top of the budget, never taken from clippers' rates. 10% (default).
- **Per-view pay:** locked views ÷ 1,000 × rate, rounded down to the kobo; ₦0 below the minimum;
  at most the maximum per submission and per creator. Fixed fee: the fee, if approved and still up.
- **Reservation:** an approval reserves the most that post could earn. The difference is released when
  someone at Nexa records the checked count (as built; the plan said at the lock). `remaining = budget − reserved − paid`, never below zero.
- **Room:** a campaign takes new posts only while what is left, less one full payout for every post
  still waiting for a decision, covers one more full payout. An approval that can't be covered is
  refused (BUDGET_EXHAUSTED).
- **ViewVerifier:** one interface; `manual` is the only provider. API providers come later behind
  `campaignApiVerification`. **Never scrape a platform**: the mock's live counts are pretend, and
  the real server shows "not counted yet" until a provider or a person supplies a number.
- **Bio code:** one time, 30 minutes, checked by a person in manual mode.

## Rules

Owner's decisions (fixed): prepaid escrow; fee on top; views lock before anything is paid; the owner
approves, Nexa is the backup and handles fraud; manual verification first; no scraping.

| #   | Rule (default, not final)                                                                                                                             |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Clippers need no store. Earnings, payout account and identity checks open to them (Part B)                                                            |
| D2  | Fee 10%; none on Nexa's own campaigns                                                                                                                 |
| D3  | The fee on unused budget is refunded in proportion                                                                                                    |
| D4  | 7-day view window, 3-day hold                                                                                                                         |
| D5  | The owner has 48 hours                                                                                                                                |
| D6  | Minimum budget ₦50,000                                                                                                                                |
| D7  | ₦50–₦5,000 per 1,000 views; fixed fee from ₦2,000                                                                                                     |
| D8  | Card up to ₦200,000 in total; bank transfer above                                                                                                     |
| D9  | Unused budget goes back to the original payment method                                                                                                |
| D10 | Campaign earnings don't count towards Earner levels                                                                                                   |
| D11 | A post deleted before the lock is void                                                                                                                |
| D12 | Submit within 24 hours of posting, inside the campaign's dates                                                                                        |
| D13 | A campaign lasts at most 90 days                                                                                                                      |
| D14 | Eligibility: Earner level, minimum followers (recorded by the reviewer), campus (R7 on)                                                               |
| D15 | Brands: verified contact plus CAC number or the contact's ID, approved before funding                                                                 |
| D16 | UGC licence: creator keeps ownership; 12 months, worldwide, non-exclusive, own channels and paid ads; no resale, no AI training; approved videos only |
| D17 | One R6 tracking link per campaign, owners with a store; total sales, not per clipper                                                                  |
| D18 | "Top clippers" tab: ranked by verified views, amounts hidden (Part B)                                                                                 |

**Blocked topics** (on top of F12's prohibited categories): investment, forex, crypto signals and
"double your money"; all betting; giveaways that ask for money or personal details; loan apps;
political campaigns; miracle cures, unapproved medicines and skin bleaching; alcohol, tobacco and
vapes; adult services; visa and job-offer schemes; exam malpractice; fake followers or engagement;
impersonating a person or brand. The server's word check only catches the obvious ones
(CAMPAIGN_TOPIC_BLOCKED); a person at Nexa reads every campaign.

## How to build it

- Contract, then the mock server with its money tests, then screens. The app never works out pay,
  reach, fee, remaining budget, deadlines or what is allowed: it shows what the server sends.
- Funding is an F6 order (type `campaign`); no second payment path. No product, no library item, no
  sale: it must never reach Earnings, levels, analytics or search.
- **Part A:** this card, contract, creation, Nexa review (Dev settings plays Nexa), funding, discovery,
  detail, social accounts, submissions, review queue. **Part B:** everything else.

## Done when

- An owner can create, get approved, fund and run a campaign; clippers verify accounts, submit and are
  paid after the lock and the hold.
- A campaign never pays more than its budget; the fee is always on top; unused budget goes back.
- Approvals, the Nexa backup, disputes and fraud voids work.
- With `campaigns` off there is no trace of any of it.

## Watch out for

- **Don't switch on Part A alone:** it can take an owner's money but not pay clippers or refund.
- **For the lawyer:** #ad and paid-partnership rules on each platform, and whether each allows pay per
  view; whether ARCON must approve these ads first; under-18s and the terms and licence; holding
  campaign money (Part 9 #1); proof that owners have the rights to their clips.
- Card chargebacks after clippers were paid (D8 is only a limit).
- Manual checks need a person for every account and every locked post. Keep early campaigns few.
- Bought views and clippers with several accounts.

## Not built

Real social APIs, scraping, real payments, a real backend, a video editor, budget top-ups, editing a
live campaign, automatic clawback after a payout, the adult-details flow for under-18s (owed by R7, F13o).
