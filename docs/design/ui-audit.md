# UI audit (UI/UX polish, Phase 1)

Date: 2026-12-03. State audited: after the Phase 1 tokens (dark and light themes, Nexa Bogle
for interface text, weight classes mapped to Nexa Bogle), before any Phase 2 component or
Phase 3 screen work. Screenshots: `docs/design/audit/before/` (360 × 800, dark unless named
`-light`).

**How the screenshots were taken.** No Android emulator can run in the cloud container, so
these come from the app's web build (Expo web + Playwright, 360 × 800 like a Samsung A-series,
mock logins). They show layout, spacing, hierarchy and copy faithfully; they do **not** show
true Android text rendering, frame rate or haptics. The red banner at the bottom of some
shots is a web-only developer warning (notifications have no web API): it is not in the app.
**Owed by the owner:** the Design tab's "Legibility 12 · 14 · 16" block and a few key screens
on a low-end Android phone (Tecno, Infinix or Samsung A), dark and light.

Impact: **H** = hurts trust or a Part 1 flow, **M** = clearly unpolished, **L** = detail.
Tags: spacing, alignment, hierarchy, consistency, state, tap target, contrast, copy, motion.

## Fixed during Phase 1 (regressions from the dark theme)

- **Chrome badges unreadable in dark** (VERIFIED, FEATURED, SELLER were white on silver):
  new colour role `onChrome` (always dark), checked against the gradient's darkest stop.
- **Native headers white in dark** (Add product, account screens, dev screens): every stack
  layout now takes themed header and background options.
- **NativeWind on web threw on the page's colour scheme**: Tailwind `darkMode: 'class'`.

## Across the app (fix once, in components, Phase 2)

| #   | Impact | Finding                                                                                                                                                                                                                                                                     | Tags                   |
| --- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| G1  | H      | **Buttons are `rounded-md` rectangles**, not pills; labels are 14–16 px Nexa Bogle with no letter spacing, so they read small and cramped. One Button change fixes ~all screens.                                                                                            | consistency, hierarchy |
| G2  | H      | **Too many equal buttons stacked** (order detail: 5 full-width buttons; product page: primary + ghost + more). Needs one primary, the rest quieter (secondary outline, ghost, or list rows).                                                                                | hierarchy              |
| G3  | H      | **Primary action is mid-page, not in the thumb zone** on product, order, report and setup screens. Product's Buy/Open must be a sticky bottom bar (flow 1: "two taps to pay").                                                                                              | hierarchy, tap target  |
| G4  | H      | **Status badges are colour + text without an icon** (PAID, IN DISPUTE, REFUNDED, WAITING FOR THE SELLER). Rule: never colour alone; add an icon per status.                                                                                                                 | contrast, consistency  |
| G5  | M      | **Screen padding is 16 (px-4) everywhere** (135 uses); the new rule is 20. Some content touches the edges (Add product's group headers "READ AND LEARN" at x = 0).                                                                                                          | spacing                |
| G6  | M      | **Weight-to-Nexa-Bogle mapping is mechanical**: every former bold is now Nexa Bogle capitals at its old size (product titles, row titles, inline emphasis). Needs the type scale per role: titles `heading`, row titles `subheading`, small labels `overline` with spacing. | hierarchy              |
| G7  | M      | **Small text overuse**: `text-xs` (12 px) appears 198 times, plus 10–11 px in the notification bell and chat bubbles. Captions in the system font are fine at 12; Nexa Bogle at 12 needs wide letter spacing (`overline`) or a step up.                                     | contrast, hierarchy    |
| G8  | M      | **Switches don't set `thumbColor`**: Android uses the system accent (often teal or green) for the thumb. "On" must be chrome or primary.                                                                                                                                    | consistency            |
| G9  | M      | **Count badges** (Requests, tab badges) use the default red: status colour used for decoration. Use primary/chrome.                                                                                                                                                         | consistency            |
| G10 | M      | **Loading is a plain spinner** in 19 places, and skeletons are flat grey blocks. Phase 2: shaped chrome-shimmer skeletons, calm pending motion.                                                                                                                             | state, motion          |
| G11 | M      | **Inputs**: the phone input draws a second outline inside the prefix box (focus ring on web, border mismatch); labels are body text, not a consistent label style; no focus transition.                                                                                     | consistency            |
| G12 | L      | Tab bar labels in Nexa Bogle 12 crowd each other at 360 px (HOME DISCOVER STORE MESSAGES PROFILE). Wider letter spacing does not fit: use icon-first tabs with smaller labels or the `overline` style at 11 with less spacing; test on a phone.                             | spacing                |
| G13 | L      | No motion anywhere except the skeleton pulse; no haptics.                                                                                                                                                                                                                   | motion                 |
| G14 | L      | 4 inline numeric styles and 7 arbitrary classes (`text-[10px]`, `max-w-[80%]`, `aspect-[4/3]`) outside tokens.                                                                                                                                                              | consistency            |

## Flow 1: sign up → first purchase

| Screen                               | Impact | Finding                                                                                                                                                                                                                                                                                                                                    | Tags                    |
| ------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| Welcome (`f1-01`)                    | H      | The top half is empty; the wordmark is plain Nexa Bogle with a tiny chrome bar. This is the brand's first impression: wordmark in Black Ops One with the one-time chrome sweep (approved place), headline larger, buttons as pills. "Dev settings" sits in the button stack (dev builds only, fine) but too close to the secondary button. | hierarchy, motion       |
| Phone (`f1-02`)                      | H      | No back button here (verify has one). Input border doubled. Helper copy fine. Primary at the bottom: good.                                                                                                                                                                                                                                 | consistency             |
| Verify (`f1-03`)                     | M      | OTP boxes good size; boxes lack the pop/shake/success states (Phase 2). "Send via WhatsApp" disabled looks like an error-grey link; resend countdown is good.                                                                                                                                                                              | state, motion           |
| Onboarding email (`f1-04`)           | M      | "STEP 1 OF 4" is a 12 px label with no progress bar here (store setup has one). Make the onboarding progress match the store setup's bar.                                                                                                                                                                                                  | consistency             |
| Home (`f1-05`)                       | M      | Good structure. Product cards: Nexa Bogle titles wrap to 2 lines with category above and store below: 4 text levels in a small card; strike-through prices touch the price. Library shortcut card is good.                                                                                                                                 | hierarchy, spacing      |
| Discover / search (`f1-06`, `f1-07`) | M      | Search field and chips are good; "181 results" and Filters fine. Cards as above.                                                                                                                                                                                                                                                           | hierarchy               |
| Store (`f1-08`)                      | M      | Verified badge now readable. Follow and Message are different styles at different sizes; share icon has no label.                                                                                                                                                                                                                          | consistency, tap target |
| Product (`f1-09`)                    | **H**  | The price and primary action are good but the action scrolls away; needs a sticky bottom bar with price + Buy. "Buyers open or download…" helper is 12 px between the actions and the description. Light theme fine.                                                                                                                       | hierarchy, tap target   |
| Library (`f1-10`)                    | L      | Clear. "…" actions are small targets (check ≥ 48 hit area); refunded row is faded and its badge has no icon.                                                                                                                                                                                                                               | tap target              |

## Flow 2: seller sign-up → first published product

| Screen                   | Impact | Finding                                                                                                                                                                           | Tags                 |
| ------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Your store (`f2-01`)     | M      | Edit/Share are a secondary + primary pair: good. "View as buyer" ghost fine. "Needs your attention" uses the warning colour with icon: correct use.                               | hierarchy            |
| Add product (`f2-02`)    | H      | Type list is long, edge-to-edge group headers (x = 0), and each card has 3 text sizes. Step label "Step 1 of 5 · Type" in body text without a progress bar (store setup has one). | spacing, consistency |
| Store setup              | M      | Has a progress bar and a close button: the model for every multi-step flow. Inputs as G11.                                                                                        | consistency          |
| Published (not captured) | M      | Product/store published = the smaller success moment (Phase 3).                                                                                                                   | motion               |

## Flow 3: first sale → first payout

| Screen              | Impact | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                      | Tags              |
| ------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Earnings (`f3-01`)  | H      | Strong content. "You made your first sale!" card uses a green border (status colour as decoration) and a "NICE!" button: this is the first-sale celebration (Black Ops One, check, confetti, haptic). "Available for payout" is the hero figure: use the premium surface + `display`/`hero` size + chrome text; Pending/Paid to date as quieter tiles. Shortcut tiles (Payouts, Statement…) are good but their labels wrap ("Bank account"). | hierarchy, motion |
| Payouts (`f3-02`)   | L      | Clean list; amounts left-aligned here but right-aligned elsewhere: pick one (right). PAID badge without icon.                                                                                                                                                                                                                                                                                                                                | alignment         |
| Analytics (`f3-03`) | M      | Card labels truncate ("CONVERSION R…", "+8.9% vs previous…"): allow two lines or shorten copy. Toggle per G8.                                                                                                                                                                                                                                                                                                                                | copy, state       |

## Flow 4: problem → resolution

| Screen                     | Impact | Finding                                                                                                                                                                                                                          | Tags                |
| -------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Order (`f4-02`)            | **H**  | Header subtitle shows the raw order id `ord_fx_c_inside`: show the reference (NXH-…) or nothing. Five stacked buttons (G2): Open in library primary; Receipt and Message as rows; Report a problem and Get help as quieter rows. | copy, hierarchy     |
| Report a problem (`f4-03`) | M      | Three taps holds. Radio rows are good targets. Disabled Send is low-contrast grey (disabled is fine) but give it the pill and keep it at the bottom.                                                                             | hierarchy           |
| My requests (`f4-04`)      | M      | Status badges need icons (G4). Long titles truncate mid-word on one line next to the amount.                                                                                                                                     | contrast, alignment |
| Orders list (`f4-01`)      | L      | Good. Chips row clipped at the right edge without a fade.                                                                                                                                                                        | spacing             |

## Other screens

| Screen                  | Impact | Finding                                                                                                               | Tags        |
| ----------------------- | ------ | --------------------------------------------------------------------------------------------------------------------- | ----------- |
| Messages                | L      | Good. Unread count badges per G9.                                                                                     | consistency |
| Notifications (empty)   | M      | Empty state is an icon in a grey circle: Phase 2 SVG illustration.                                                    | state       |
| Profile                 | L      | Clear rows. The avatar is a big white disc in dark (initials): use a chrome ring or surface fill. "BUYER" badge fine. | hierarchy   |
| Components / Design tab | –      | New. Renders both themes.                                                                                             | –           |

## Not yet reviewed (need states or a device)

Checkout and payment status (F6), content reader/player (F5), dispute detail, chat thread,
seller analytics detail pages, offline states on every screen, the largest system text size,
and Reduce Motion. These are covered in the Phase 3 screen pass and the Phase 4 checks.
