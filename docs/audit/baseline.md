# Baseline before the final front-end pass (Stage 0)

Date: 2026-12-22. Code: `7c67d40` (same as the default branch). No app code was changed.
Machine: cloud container, 4 cores, no phone and no Android emulator.

## Checks

| Check                        | Result                                                                             | Time                         |
| ---------------------------- | ---------------------------------------------------------------------------------- | ---------------------------- |
| `pnpm typecheck`             | Clean, all 6 packages                                                              | 31 s                         |
| `pnpm lint`                  | 0 errors, 7 warnings (5 mobile, 2 mocks: unused names in tests and fixtures)       | 23 s                         |
| Mobile tests (iOS + Android) | 2,188 of 2,188 pass                                                                | about 25 min, run in 8 parts |
| Mock server tests            | 671 of 672 pass. One timed out under load (`search-server.test.ts:210`, 5 s limit) |                              |
| Admin tests                  | 159 of 159 pass                                                                    | 174 s                        |
| Web tests                    | 76 of 76 pass                                                                      | 9 s                          |

The timed-out test passed in an earlier run: it is slow, not wrong (finding T-02). Three of the 8 mobile
parts also printed "a worker process has failed to exit gracefully": some tests leave timers running.

**App test coverage** (mobile only): lines 81.2%, statements 79.8%, functions 75.2%, branches 71.9%.
Lowest areas (lines): app lock 18%, referrals 62%, collections 68%, profile 69%, stores 72%,
search 74%. `LockScreen.tsx`, `biometrics.ts` and `imports/import-file.ts` have 0%.

There is no CI: nothing runs these checks on a push (`.github` does not exist).

## Console at start-up and on each tab

The web build of the app was walked as a guest, a buyer, a seller, a student and an ambassador, over
100 different routes, with every module on, and as the buyer and the seller with every module off.
**0 page errors and 0 console errors.** The only messages are two web-only warnings (`expo-notifications`
and `expo-file-system` have no web version). The admin panel (29 sections shown to a super-admin): 0 errors, 0 warnings.
Native-only warnings (Android and iOS) were **not** checked: that needs a device.

## Start-up and size

| Measure                                            | Value                                                             |
| -------------------------------------------------- | ----------------------------------------------------------------- |
| Cold start on a low-end Android phone              | **Not measured** (needs an emulator or a phone)                   |
| Install size on Android                            | **Not measured** (needs an EAS build)                             |
| Scrolling at 60 fps                                | **Not measured** (same)                                           |
| Android JavaScript bundle (Hermes, mocks included) | 14.1 MB, 6.0 MB zipped (9.6 MB in the F13 review, with mocks off) |
| iOS JavaScript bundle                              | 14.2 MB                                                           |
| Stand-in only: web build to Welcome, no slowdown   | 1.1 s                                                             |
| Stand-in only: same, CPU slowed 4 times / 6 times  | 3.5 s / 4.6 s                                                     |

The stand-in runs in desktop Chromium from a local server. It is useful for before/after comparison, **not** as
a phone figure. The spec's budgets are: cold start under 3 s on a mid-range Android, install under 60 MB.

**To measure the missing rows:** open Android Studio, start the Pixel emulator, and share the computer with
this session (Claude desktop app → Settings → Claude Code → Remote Control).

## Public web (Lighthouse 12, mobile profile, production build, one run each)

| Page    | Performance | Accessibility | Best practices | SEO | Largest paint | Blocking time | Layout shift | Weight  |
| ------- | ----------- | ------------- | -------------- | --- | ------------- | ------------- | ------------ | ------- |
| Home    | 93          | 100           | 100            | 100 | 2.3 s         | 220 ms        | 0.062        | 202 KiB |
| Store   | 95          | 100           | 100            | 100 | 2.9 s         | 60 ms         | 0.062        | 285 KiB |
| Product | 90          | 100           | 100            | 100 | 2.9 s         | 250 ms        | 0.062        | 246 KiB |
| Profile | 96          | 100           | 100            | 100 | 1.8 s         | 210 ms        | 0.048        | 213 KiB |

Lighthouse gives no score for the 404 page, because it answers 404 (correct).
Cover images come from a demo image host, so image timing will change with the real one.

## Admin panel

| Measure                                             | Value                                              |
| --------------------------------------------------- | -------------------------------------------------- |
| Sign-in page, no slowdown                           | 0.23 s                                             |
| Sign-in page, CPU slowed 4 times and a slow 4G line | 2.6 s                                              |
| Second sign-in step to Home                         | 0.84 s                                             |
| JavaScript                                          | 1,063 kB in one file (294 kB zipped), no splitting |

## Size of the front end

| What                                   | Count                                                 |
| -------------------------------------- | ----------------------------------------------------- |
| App routes                             | 164                                                   |
| Shared app components                  | 30                                                    |
| Release flags                          | 32 (all off by default)                               |
| Admin routes                           | 57, in 29 menu sections (31 with the two campus ones) |
| Public web pages                       | 6                                                     |
| Contract: operations / paths / schemas | 535 / 464 / 970                                       |
| Contract operations marked "proposed"  | 470                                                   |
| Mock server routes                     | 530                                                   |
| TypeScript                             | about 265,800 lines                                   |

## Part 1 flows, timed by a script (web build, 150 ms server delay)

The script taps without reading or thinking, so the taps are exact but **the seconds are a floor, not a person's
time**. A real timing on a phone is still owed.

| Flow                                            | Taps             | Script time | Spec target                       |
| ----------------------------------------------- | ---------------- | ----------- | --------------------------------- |
| Get started → verified account                  | 4, plus the code | 3.4 s       | under 90 s                        |
| Get started → Home, buyer with interests        | 8                | 6.9 s       |                                   |
| Buy → payment page, first purchase              | 3                | 2.8 s       | two taps (finding U-08)           |
| Payment done → content open                     | 1                | 1.3 s       | under 3 s                         |
| Sale on Home → Earnings with payout information | 1                | 0.9 s       | seen at once                      |
| Library → report form open                      | 3                | 3.3 s       | reported in 3 taps (finding U-09) |

The seller flow was scripted only as far as the seller agreement. It is covered to the end by the app's
`launch-flow` test. It was not timed to a published product.

## Baseline screenshots

`docs/screenshots/audit/before/`: 67 app screens and 5 web pages in light and dark, 15 admin pages (the
panel is light only). See its `README.md`. They come from the web build, so they show layout, spacing and copy, not
Android text rendering, motion or haptics.

## The four flows after Stage 4 (2026-12-23)

Same script, same machine, one flow at a time, on the build before Stage 4 and after it. A script types and taps faster
than a person: compare the two columns, not the seconds with the targets.

| Flow                                                | Before                     | After                      |
| --------------------------------------------------- | -------------------------- | -------------------------- |
| Buyer: Get started to verified account              | 4 taps and the code, 3.2 s | 4 taps and the code, 3.1 s |
| Buyer: Get started to Home                          | 8 taps, 6.7 s              | 8 taps, 6.6 s              |
| First purchase: Buy to the payment page             | 3 taps, 2.8 s              | 3 taps, 2.8 s              |
| Paid to the content open                            | 1.2 s                      | 1.2 s                      |
| Seller: Get started to the first product's editor   | 11 taps, 10.3 s            | 11 taps, 10.4 s            |
| Seller: Get started to the Publish button, no files | 14 taps, 13.1 s            | 14 taps, 13.2 s            |
| Seller: a sale on Home to Earnings                  | 1 tap, 1.0 s               | 1 tap, 1.4 s               |
| Library to the open report form                     | 3 taps, 3.9 s              | 3 taps, 3.8 s              |

- No flow got longer in taps. The seconds are within the script's normal spread (Home to Earnings gave 1.3 and 1.4 s on
  the two builds in another run). Stage 4 made screens easier to read and find, not these flows shorter.
- Choosing and uploading a file, and the final Publish, can't run in the browser build: they need a phone or an emulator.

The closing figures, measured again at the end of Stage 6, are in `final-report.md`.
