# Onboarding and the new-user experience — Phase 1: audit and flow map

Date: 2026-12-10. Status: **approved (D1–D7). Phases 2–5 built** (see `docs/decisions.md`,
"Onboarding Phase 2" to "Phase 5"). Phase 5 added the funnel events, Dev settings → Onboarding
and the Library ⋯ → Report a problem shortcut. **Still owed: timing the targets on a real phone**
(Dev settings → Onboarding → Funnel timer; steps in `docs/decisions.md`, 2026-12-17).

Sources:

- the spec: Part 1 "Four flows that must feel perfect"; the F1, F2, F4, F5, F6, F7, F9 and
  F13 cards;
- `CLAUDE.md` (with the Design rules), `docs/decisions.md` and `docs/design/ui-audit.md`;
- a walk-through of the app in mock mode as a brand-new user (phone `0809 111 2233`, unknown
  to the mocks), on the Expo web build at 360 × 800.

**How the numbers were made.** Taps are counted from the code paths and the walk-through;
typing is not counted as taps. Seconds are **estimates** for a first-time user on a phone.
They include reading, typing and a few seconds of mock or network delay. The owner still
needs to time them on a real phone. The automated walk-through took 34 s from Welcome to
Home, with 0.8 s of mock delay per call, but a script doesn't read or think.

---

## 1. Today's journeys

### 1a. New buyer: install → first purchase

| #   | Screen                                           | Taps                  | Est. s    | Notes                                                                     |
| --- | ------------------------------------------------ | --------------------- | --------- | ------------------------------------------------------------------------- |
| 1   | Welcome                                          | 1 (Get started)       | 4         | Two actions only. Nothing can be seen without an account.                 |
| 2   | Phone                                            | 1 (Send code)         | 10        | Typing the number.                                                        |
| 3   | Code (OTP)                                       | 0 (Android auto-read) | 12        | SMS wait. iOS users type 6 digits (≈ 8 s more).                           |
| 4   | Before you start: Terms + Privacy (F13)          | 2 (tick, Create)      | 8         | **Verified account exists here: ≈ 34 s** (target < 90 s ✓).               |
| 5   | Add your email (step 1 of 4)                     | 1 (Skip)              | 4         | The first question after sign-up is optional, and asked before any value. |
| 6   | Name + username (step 2 of 4)                    | 1 (Continue)          | 15        | Live check is good. The name is required.                                 |
| 7   | Add a photo (step 3 of 4)                        | 1 (Skip)              | 3         |                                                                           |
| 8   | What are you into? (step 4 of 4)                 | 1–4                   | 8         | Up to 3 interests.                                                        |
| 9   | Home                                             | —                     | —         | Same Home for everyone; no welcome, no next step.                         |
| 10  | Find a product (search or rail) → product page   | 1–3                   | 20        |                                                                           |
| 11  | Buy → buy sheet → Pay → hosted page Pay → status | 3                     | 25        | First Buy: nothing says how paying, delivery or refunds work.             |
|     | **Total to first purchase**                      | **≈ 12–17**           | **≈ 110** | Spec: "two taps to pay" ✓ (Buy, Pay).                                     |

### 1b. New seller: install → first published product → shared

The same steps 1–9 come first (8–11 taps, ≈ 64 s). Home is the buyer Home, and nothing points
to selling.

| #   | Screen                                              | Taps                     | Est. s        | Notes                                                                  |
| --- | --------------------------------------------------- | ------------------------ | ------------- | ---------------------------------------------------------------------- |
| 10  | Store tab: "Start selling" empty state              | 2 (tab, Become a seller) | 5             | The seller has to find the Store tab alone.                            |
| 11  | Become a seller sheet (F13 ticks)                   | 3 (2 ticks, Yes)         | 15            | The fee "5% + ₦10" is **hard-coded** here (must come from the server). |
| 12  | Store intro → Store setup 1/4: name + link          | 2                        | 15            | The slug follows the name ✓.                                           |
| 13  | Store setup 2/4: category + bio                     | 2                        | 15            | Category isn't prefilled.                                              |
| 14  | Store setup 3/4: photos                             | 1 (Next / skip)          | 5–40          |                                                                        |
| 15  | Store setup 4/4: review → Publish                   | 1                        | 5             |                                                                        |
| 16  | Store is live                                       | 1 (Go to dashboard)      | 4             | The main button is **Share store**, but the store is still empty.      |
| 17  | Dashboard → Add product → type picker               | 2                        | 20            | 13 types in a long list; no help choosing; no ideas.                   |
| 18  | Product 1/4: title, description, category, price    | 2                        | 50            | Minimum "₦100" is **hard-coded** in the editor.                        |
| 19  | Product 2/4: content (pick a file, wait for upload) | 2                        | 30–90         | Depends on the file and the network.                                   |
| 20  | Product 3/4: cover                                  | 2                        | 20            |                                                                        |
| 21  | Product 4/4: visibility, rights tick, Publish       | 2                        | 15            |                                                                        |
| 22  | Product is live → Share product                     | 1                        | 10            | No advice on where sharing works.                                      |
|     | **Total sign-up → published product**               | **≈ 30**                 | **≈ 4–6 min** | Spec target < 5 min: **only just, and only with a small file.**        |

### 1c. Buyer who later becomes a seller

Rows 10–22 of 1b, from wherever they are. The only entries are the Store tab and Profile →
"Start selling". There is no reminder after a half-finished setup: a seller who leaves
during product setup only finds the draft in the Store tab's product list.

---

## 2. Where a new person gets stuck, confused or scared

**Before sign-up**

- **No way to look around.** A phone number is the price of seeing anything. Product and
  store links already open signed out, but the tabs don't (route guard in
  `app/_layout.tsx`).
- **No referral or invite code field anywhere.** The F3 fallback ("ask for the code in
  onboarding") is missing.

**First run**

- **Email comes first** (step 1 of 4), before name and value. It's optional, but it reads
  like a requirement.
- **Bug (to confirm and fix in Phase 2):** right after onboarding, Profile showed "YOUR NAME"
  and a "Y" avatar, although the name and username were saved. Profile appears to read an
  older `/v1/me`.
- **No intent.** Everyone lands on the buyer Home. A seller has to discover the Store tab,
  and nothing on Home says "you can sell".
- **Home has no first step:** no welcome, no "try this".

**Selling**

- **Two separate progress bars** (store 4 steps, product 4 steps) and a "live" moment in the
  middle that pushes **Share** before the store has a product.
- **Type picker:** 13 types with no "what will you sell?" help and no ideas for people who
  don't know where to start.
- **Category isn't carried over** from store to product.

**Money (the scary part)**

- **The fee** is in the Become a seller sheet as hard-coded text, then not again until a sale.
  It isn't on the price field, where the seller sets the price.
- **Pending vs available:** the first Earnings visit shows three numbers and a date with no
  explanation of the hold period.
- **Payouts:** weekly payouts, the bank account (only a PayoutReminder card) and the
  **Tier 0 cap (₦50,000 cumulative, from F13)** are discovered at payout time, not before.
  Identity verification is only reached from the Store tab.
- **Refunds:** buyers learn the window only when they report a problem. Nothing at the first
  Buy says "you're protected".
- **Hard-coded policy:** fee text (BecomeSellerSheet) and the minimum price (ProductEditor)
  break "the server decides money, fees, limits and policy text". These get fixed in this
  work.

**Permissions**

- Push is already asked in context (after the first purchase or sale) ✓.
- Photos (store images, covers) and camera (identity check) go straight to the OS prompt.
  There's no soft-ask first.

---

## 3. Proposed journeys

### 3a. New buyer

| #   | Screen                                                                                                                 | Taps        | Est. s    | Change                                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ----------- | --------- | ----------------------------------------------------------------------------------------------- |
| 1   | Welcome: wordmark + one chrome sweep, tagline, value line                                                              | 1           | 4         | Third action **Look around first** (guest, _if approved_).                                      |
| 2–4 | Phone → code → Terms (unchanged)                                                                                       | 3           | 30        | **Verified account ≈ 34 s**, unchanged.                                                         |
| 5   | **What brings you to Nexa?** Buy / Sell / Both (+ "I'm a student")                                                     | 1           | 4         | New, one tap. Referral link below it.                                                           |
| 6   | Name + username                                                                                                        | 1           | 15        | Moved up to step 1.                                                                             |
| 7   | Interests (up to 3) → Finish or Skip                                                                                   | 1–4         | 8         | Photo and email leave the flow and move to the checklist and Profile.                           |
| 8   | Home, personalised by interests, with a **Welcome card** (search, follow a store, open a trending product)             | —           | —         | New inline card, not a pop-up.                                                                  |
| 9   | Product → **Buy → "How buying works" trust sheet (first time only)** → Got it, continue → buy sheet → Pay → hosted Pay | 4           | 35        | +1 tap, once in a lifetime.                                                                     |
|     | **Total to first purchase**                                                                                            | **≈ 12–15** | **≈ 100** | **−2 taps, about −10 s.** Email and photo are gone from the flow; the one trust sheet is added. |

With guest browsing (if approved), the purchase can come **before** sign-up: browse → Buy →
sign-up (4 taps, ≈ 34 s) → straight back to the same buy sheet.

### 3b. New seller: "Launch your store in 5 minutes"

| #   | Screen                                                                                                                          | Taps     | Est. s            | Change                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------- | ------------------------------------------------------------------------------------ |
| 1–4 | Welcome → phone → code → Terms                                                                                                  | 4        | 34                | Unchanged.                                                                           |
| 5   | What brings you to Nexa? → **I want to sell**                                                                                   | 1        | 4                 | New.                                                                                 |
| 6   | Name + username                                                                                                                 | 1        | 15                |                                                                                      |
| 7   | **What will you sell first?** Friendly tiles from the product types, plus "Need ideas?" sheet                                   | 1        | 8                 | New. Pre-selects the product type and category.                                      |
| 8   | Seller agreement + prohibited items (F13 ticks, as built)                                                                       | 3        | 12                | Same sheet, now a step in the flow. The fee line comes from the server.              |
| 9   | **Step 1 of 3 · Your store:** name (prefilled from their name), link (from the name), category (prefilled), bio optional → Next | 1        | 15                | Store photos move to the checklist. The store's 4 steps become 1 screen.             |
| 10  | **Step 2 of 3 · Your first product:** the F4 editor with the type preset: details → content → cover → publish                   | 7        | 120–180           | The type picker is skipped. The price field shows the server's fee and minimum.      |
| 11  | **Step 3 of 3 · Share:** success moment, then Share with where-it-works tips ("Post it on your WhatsApp status")                | 1        | 10                | Store and product come live together. One share, not two.                            |
| —   | "Finish later" on every step → Home with the checklist showing where they stopped                                               | —        | —                 | Drafts are saved (F4 autosave).                                                      |
|     | **Total sign-up → published product**                                                                                           | **≈ 20** | **≈ 3.5–4.5 min** | **−10 taps, about −60 to −90 s.** Fits the 5-minute target with room for the upload. |

### 3c. Buyer who becomes a seller later

Profile → Start selling, or the Store tab → **the same fast path from step 7**: what will you
sell → agreement → store → product → share. The checklist appears on Home and in the Store
tab after it.

### 3d. Diagram

```mermaid
flowchart TD
  W[Welcome<br/>Get started · I have an account · Look around first*] -->|Get started| P[Phone] --> O[Code] --> T[Terms + Privacy · F13]
  W -->|Look around first*| G[Guest Home / Discover / search / stores / products]
  G -->|Buy · Follow · Sell · Library| P
  T --> I{What brings you to Nexa?<br/>+ I'm a student · referral code}
  I --> N[Name + username]
  N -->|Buy| IN[Interests · up to 3] --> H[Home + Welcome card]
  N -->|Sell or Both| WS[What will you sell first?<br/>+ Need ideas? sheet]
  WS --> SA[Seller agreement · F13] --> S1[1/3 Your store] --> S2[2/3 Your first product] --> S3[3/3 Share + success]
  S3 --> HS[Home + seller checklist]
  S1 & S2 -.->|Finish later| HS
  G -.->|after sign-up: back to where they were*| G2[Same screen, same action]
  H -->|first Buy| TS[How buying works · once] --> B[Buy sheet → Pay → status → Library]
  classDef proposed stroke-dasharray: 4 3
  class G,G2 proposed
```

`*` Guest browsing needs the owner's yes: it changes the F1 route guard.

---

## 4. What I plan to build

### 4a. New or changed screens and sheets

| Screen or sheet                          | Where                                                             | Phase | Notes                                                                                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Welcome (rework)                         | `(auth)/welcome`                                                  | 2     | Wordmark with one chrome sweep, tagline, value line, three actions.                                                                                         |
| Guest browsing + sign-up prompt sheet    | tabs + `SignUpPromptSheet`                                        | 2     | **If approved.** Reason-specific copy (Buy, Follow, Sell, Library), returns to the same place.                                                              |
| Intent screen "What brings you to Nexa?" | `(onboarding)/intent`                                             | 2     | Buy / Sell / Both, "I'm a student" chip (behind `studentMarketplace`), referral link.                                                                       |
| Referral code sheet                      | from the intent screen                                            | 2     | Prefilled from `?ref=`. Behind `referrals` (R8); see decision D3.                                                                                           |
| Onboarding order                         | `(onboarding)`                                                    | 2     | Intent → name + username → interests (buyers). Email and photo leave the flow and move to the checklist and Profile; their onboarding screens were removed. |
| Welcome card on Home                     | Home                                                              | 2     | Inline, 3 things to try, dismissible, completes from server state.                                                                                          |
| "What will you sell first?"              | `seller/launch` step 0                                            | 3     | Tiles from `GET /v1/product-types`, grouped.                                                                                                                |
| Product ideas sheet                      | from step 0 and the type picker                                   | 3     | `GET /v1/onboarding/product-ideas?category=`.                                                                                                               |
| Launch flow with one progress header     | `seller/launch`                                                   | 3     | Store (1 screen) → product (F4 editor, preset) → share. "Finish later" everywhere.                                                                          |
| Share step with tips                     | end of the launch flow                                            | 3     | Tips come from the server (part of the explainers source).                                                                                                  |
| Seller setup checklist card              | Home, Store tab, Profile                                          | 3     | 8 items, progress ring, completes from server state, shrinks, disappears after the first payout.                                                            |
| "How buying works" trust sheet           | first Buy                                                         | 4     | Once, then straight to the buy sheet. Also in Help.                                                                                                         |
| Concept explainer sheet ("i")            | everywhere                                                        | 4     | One component, 8 explainers, text and numbers from the server.                                                                                              |
| Guidance system                          | `lib/guidance/`                                                   | 4     | GuidanceManager + Tooltip, Spotlight, InlineTip, ExplainerSheet, NewDot.                                                                                    |
| Permission soft-asks                     | photos, camera                                                    | 4     | Same pattern as the F9 push card.                                                                                                                           |
| Empty states pass                        | Library, Earnings, Messages, Following, Orders, Analytics, Search | 4     | Each says what will appear and gives one action.                                                                                                            |
| Announcement card                        | by screen, by flag                                                | 4     | `GET /v1/announcements`. Inline, dismissible, one at a time.                                                                                                |
| Help and tips hub                        | Profile → Help                                                    | 4     | Guides, Replay tips, Show setup guide, Contact support (placeholder).                                                                                       |
| Dev "Onboarding" panel                   | Dev settings                                                      | 5     | Reset, jump to a step, show the guidance queue, switch user type.                                                                                           |

### 4b. Seller checklist items (each completes from server state)

| Item                       | Done when (server field)                      | One line of why                                 | Button             |
| -------------------------- | --------------------------------------------- | ----------------------------------------------- | ------------------ |
| ✓ Create your account      | always (never starts at 0%)                   | —                                               | —                  |
| Set up your store          | the store exists                              | "Your shop window and your link."               | Continue setup     |
| Publish your first product | `liveProducts ≥ 1`                            | "Something to sell."                            | Add a product      |
| Share your store link      | a share is recorded (POST /v1/events `share`) | "Most first sales come from your own contacts." | Share              |
| Add your bank account      | a payout account exists                       | "So we can pay you every week."                 | Add bank account   |
| Turn on sale alerts        | push token registered + sales channel on      | "Know the moment you sell."                     | Turn on (soft-ask) |
| Verify your identity       | tier ≥ 1                                      | "Raise your payout limit above {server limit}." | Verify             |
| Get your first sale        | `sales ≥ 1` (celebration when it happens)     | "Share again: it's the fastest way."            | Share              |

Buyers get no checklist; they get the Home Welcome card (search, follow a store, open a
trending product). "Add your email" and "Add a photo" appear as optional items for both, in
Profile.

### 4c. Tips: the final list (10)

| id                      | Screen              | Type      | Trigger                             | Audience    | Text (draft)                                                                               |
| ----------------------- | ------------------- | --------- | ----------------------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| `store-first-product`   | Store tab           | spotlight | First visit with 0 products         | seller, new | "Add your first product here."                                                             |
| `share-whatsapp-status` | Share sheet         | tooltip   | First open                          | seller      | "Post it on your WhatsApp status: it's where most first buyers come from." (server text)   |
| `library-first-item`    | Library             | tooltip   | First item                          | buyer       | "Your purchases live here." + "You can read it offline" only if the item allows downloads. |
| `earnings-pending`      | Earnings            | spotlight | First visit                         | seller      | "Pending becomes available on {date from server}." + opens the explainer                   |
| `hide-amounts`          | Earnings            | tooltip   | Second visit                        | seller      | "Tap the eye to hide amounts when others can see your screen."                             |
| `analytics-estimated`   | Analytics           | tooltip   | First Estimated badge on screen     | seller      | "Estimated numbers are close but not exact. Money is always exact."                        |
| `search-filters`        | Search results      | tooltip   | First search with 10+ results       | all         | "Narrow it down by type, price or category."                                               |
| `follow-store`          | Store page          | tooltip   | Second store visited, not following | buyer       | "Follow to see their new products on Home."                                                |
| `notification-prefs`    | Notifications inbox | tooltip   | First visit with 3+ items           | all         | "Choose what you hear about here."                                                         |
| `messages-tab`          | Messages tab        | new dot   | Until first open                    | all         | Dot only; inline card on first open: "Chat with sellers and buyers here."                  |

Rules (built into the GuidanceManager, with tests):

- at most 1 tip per screen visit and 2 per session;
- never over a sheet, toast, keyboard or modal;
- never in sign-in, OTP, checkout, payment, identity verification or an upload in progress;
- a tip waits for the screen to settle (after the entrance animation, 600 ms);
- dismissed means never again, saved on the server and cached on the phone;
- a cooldown between tips (proposed 60 s).

Spotlight is used for 2 tips only: `store-first-product` and `earnings-pending`.

### 4d. Concept explainers (one sheet component, text from the server)

The Nexa fee · pending vs available and the hold period · weekly payouts and the minimum ·
refunds and disputes (the window) · identity tiers and limits · "Estimated" analytics ·
public vs unlisted · why content is watermarked.

### 4e. Feature announcements

One inline card per flag, on its screen. Example: `tips` (R1) on the product page; `memberships`
(R3) on the Messages tab. The list comes from `GET /v1/announcements`. Dismissed state is kept
in onboarding state.

### 4f. Lifecycle notifications (F9 catalogue, mocked only)

| Event                      | When                                        | Channel      | Text (draft)                                                   |
| -------------------------- | ------------------------------------------- | ------------ | -------------------------------------------------------------- |
| `onboarding.draft_waiting` | Day 1 after a draft product is left         | push + inbox | "Your draft “{title}” is almost ready. Finish it in a minute." |
| `onboarding.draft_waiting` | Day 3 (same event, second send, then stop)  | push + inbox | "Your store is one step from selling."                         |
| `onboarding.setup_left`    | Day 2 after becoming a seller with no store | inbox only   | "2 steps left to open your store."                             |

All respect opt-outs. None use SMS (SMS stays for security and payouts).

### 4g. Proposed endpoints (marked "proposed" in `openapi.yaml` and `decisions.md`)

| Endpoint                                     | What                                                                                                                                                                                                                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/me/onboarding`                      | `intent`, `student`, `referralCode`, `answers` (first product type and category), `checklist[]` (id, done, doneAt, plus `limitKobo` etc. from the server), `dismissedTips[]`, `seenSheets[]` (trust sheet), `dismissedAnnouncements[]`, `completedGuides[]`, `welcomeCard` state. |
| `PATCH /v1/me/onboarding`                    | Sets intent, student, referral code and answers, and records dismissals and seen sheets. It **cannot** mark checklist items done: they come from server state only.                                                                                                               |
| `GET /v1/onboarding/product-ideas?category=` | Ideas per category, written for Nigeria (`{ data, nextCursor }`).                                                                                                                                                                                                                 |
| `GET /v1/announcements`                      | Announcements by flag: `{ id, flag, screen, title, body, action }`.                                                                                                                                                                                                               |
| `GET /v1/explainers`                         | Explainers, guides, share tips and the trust sheet, with the server's numbers filled in (fee, hold days, refund window, minimum payout, tier limits, minimum price). Only if no endpoint already serves these.                                                                    |

No others. Events go through the existing `POST /v1/events` via `track()`.

---

## 5. Decisions for the owner

| #   | Question                                                                                                                                                                            | My recommendation                                                                                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | **Guest browsing** ("Look around first"): open Home, Discover, search, stores and product pages signed out; sign-up only on Buy, Follow, Sell or Library; return to the same place. | **Yes.** It's half there already: link pages open signed out. It saves SMS on curious visitors and puts value first. Chat, Library, Orders and the Store tab stay signed-in only.                      |
| D2  | Merge store setup (4 steps) into one screen, with photos moved to the checklist.                                                                                                    | **Yes.** It's the biggest saving in the 5-minute flow. The F2 store-photo step stays in Edit store.                                                                                                    |
| D3  | Store the referral code while `referrals` (R8) is off.                                                                                                                              | Save it as `referralCode` in `PATCH /v1/me/onboarding`; the server keeps it and applies it when R8 turns on. The app shows the field only when the flag is on, but always keeps a `?ref=` from a link. |
| D4  | Email and photo leave the sign-up flow (checklist and Profile only).                                                                                                                | **Yes.** Receipts still go to the phone and the in-app inbox, and the email reminder stays on Profile.                                                                                                 |
| D5  | Spotlight on exactly 2 moments: the Store tab's first product, and Earnings pending vs available.                                                                                   | **Yes.** Everything else is a tooltip or inline card.                                                                                                                                                  |
| D6  | Fix the two hard-coded policy values (fee text, minimum ₦100) by reading them from the server.                                                                                      | **Yes.** It's required by the principles.                                                                                                                                                              |
| D7  | The brief names "BBH Bogle". The app's interface font is **Nexa Bogle** (our build of it).                                                                                          | No change: Nexa Bogle stays.                                                                                                                                                                           |

**No new libraries.** Tooltips, spotlight, the progress ring and the chrome sweep are built
with Reanimated, react-native-svg and expo-linear-gradient, which are already installed.

**Targets after the change (estimates):**

- sign-up to verified account: ≈ 34 s, unchanged (target 90 s);
- seller sign-up to first product: ≈ 3.5–4.5 min, down from 4–6 (target 5 min);
- buyer sign-up to first purchase: ≈ 100 s, down from 110;
- problem reported: 5 taps today from Profile (Orders, the order, Report a problem, a
  reason, Send), measured in the UI pass. The spec says 3. This work doesn't make it worse;
  a shortcut from the Library item's menu (2 taps: ⋯, Report) is worth a separate look.
