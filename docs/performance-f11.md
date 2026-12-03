# F11 performance: what was measured, and how to measure on a phone

Part 8 budgets that apply to analytics: **API reads under 400 ms (p95)**, **lists scroll at
60 fps with 500 items** (the products table), **cold start under 3 s** on a mid-range Android
phone, **install under 60 MB**. F11's own "done when": dashboard totals match the ledger to the
kobo (tested for every range; see `packages/mocks/src/__tests__/analytics-server.test.ts` and
`apps/mobile/src/app-tests/analytics-flow.test.tsx`).

## What was done to keep it fast

- Each widget, chart, breakdown and block is its own query: a slow or failing one never holds
  up the others, and old ranges are cancelled (AbortSignal) when the seller changes range.
- Previous data stays on screen while a new range loads (`keepPreviousData`); there is no
  blank flash between ranges.
- Lists (overview grid, sections, products table) are FlashList v2. The products table pages
  20 rows at a time from the server and loads the next page half a screen before the end.
- Funnel, breakdown, drop-off and heatmap are plain views (no chart library); only line and
  stacked charts use react-native-gifted-charts. The heatmap is 168 small views, no SVG.

## Measured in the cloud container (2026-12-03)

No phone or emulator is attached here, so these are **stand-ins, not the budget measurement**.

**Both bundles build** (`expo export`, Hermes bytecode, mocks included): Android **8.92 MB**,
iOS **8.74 MB** (F10: 8.28 / 8.09 MB; the difference also includes Chat and F11 session A).

**The pretend analytics server, busy seller (12 months, Adaeze), Node 22.** Each endpoint
called for 7 days, 30 days, 90 days, 12 months and all time, six times each:

| Call                          | Slowest first call | p95 of repeats |
| ----------------------------- | ------------------ | -------------- |
| Very first call (builds data) | 25 ms              | –              |
| Summary (8 widgets)           | 72 ms              | 13 ms          |
| Timeseries (net earnings)     | 11 ms              | 13 ms          |
| Breakdown (gross by product)  | 1 ms               | 1 ms           |
| Customers                     | 5 ms               | 5 ms           |
| Funnel                        | 5 ms               | 4 ms           |
| Sources                       | 8 ms               | 7 ms           |
| Heatmap                       | 2 ms               | 1 ms           |
| Products table (20 rows)      | 5 ms               | 5 ms           |
| One product                   | 6 ms               | 6 ms           |
| Insights                      | 3 ms               | 3 ms           |

Hermes on a phone is several times slower than Node, and the real backend replaces all of this
with pre-computed rollups; the 400 ms budget is the real API's to meet.

**Not measured here:** frame rate and cold start on a phone, and the products table at 500
rows (the busiest mock seller has far fewer products).

## Measuring on a mid-range Android phone (the real budget)

1. Make a **preview** build (`eas build --profile preview --platform android`, mocks on).
2. Sign in as Adaeze. Open Store → Analytics; with the **Perf Monitor** (development build)
   or `adb shell dumpsys gfxinfo ng.nexahub.app` (preview build), switch ranges 7 days → 12
   months → All time and scroll the overview, Traffic, Timing and Products.
3. Time "tap Analytics → first figures on screen" with Dev settings → Search and discovery →
   **3G** mock speed.
4. Repeat on iOS. Note the phone model, OS and numbers in `docs/decisions.md`.

## UI polish, Phase 4 (2026-12-03): the whole app

Budgets: **60 fps**, **cold start under 3 s** on a mid-range Android phone, **install under
60 MB**. Still no phone here: below is what the container can measure, what was fixed, and
what the owner measures on a phone.

### Measured here

|                                               | Before Phase 4         | After                                      |
| --------------------------------------------- | ---------------------- | ------------------------------------------ |
| Android JS bundle (Hermes bytecode, mocks on) | 9.1 MB                 | **8.8 MB**                                 |
| iOS JS bundle                                 | 8.9 MB                 | 8.9 MB                                     |
| Bundled assets (both platforms)               | 1.7 MB (Android alone) | **0.8 MB**                                 |
| Native modules autolinked (Android)           | 41                     | 41 (no new native code in the polish work) |

Our fonts are small: Nexa Bogle 20 KB, Black Ops One 78 KB (subset). Ionicons is 390 KB.

### Fixed

- **1.2 MB we never used is gone from Android:** expo-router loads `expo-symbols` and
  `@expo/ui` when they are installed (they were, as optional peers), which bundled a 975 KB
  Material Symbols font and their code. `metro.config.js` leaves them unresolved, and
  expo-router's own try/catch skips them. Neither is linked natively, so install size only
  changes through the bundle.
- **Nothing animates on the JS thread:** every animation is Reanimated on the UI thread
  (transform and opacity, no width or colour animations); there is no `Animated` from React
  Native, no `LayoutAnimation`, and the one scroll listener is throttled to 200 ms.
- **Lists:** FlashList v2 everywhere; the entrance fade runs only in the first 600 ms after a
  list gets data and only for the first 6 rows, so recycled cells never animate while
  scrolling. Skeleton shimmer runs off one shared clock. React Compiler memoises rows.
- **Celebrations** are 28 small views on the UI thread, once, and only when decorative motion
  is on.

### Found, not changed (decisions for the owner)

1. **The mock server ships in every build** (~0.5 MB of source in the bundle): `client.ts`
   imports `@nexa/mocks` directly and only starts it in mock mode. It costs no work at start
   in a real build but adds bundle size. Fix it when `apps/api` arrives and the client is
   rewired: load the mock wiring from one module only mock builds include.
2. **`inlineRequires` is off** (Expo's default). Turning it on in `metro.config.js` usually
   shortens cold start with this many modules (2,958) because each module is set up when first
   used, not at launch. It changes start-up order, so measure it on a phone (cold start before
   and after) rather than turning it on blind.
3. **`css-tree` (about 285 KB of source)** comes in through react-native-qrcode-svg's SVG-logo
   support, which we don't use. Removing it needs a patch to that library; not worth it yet.
4. **zod (about 800 KB of source)** is the largest of our own libraries. `zod/mini` is smaller
   but changes every schema; only worth it if the bundle becomes the cold-start problem.

### On a phone (owed, with the F11 numbers above)

1. Preview build (`eas build --profile preview`, mocks off and on), both platforms.
2. **Install size:** the store's download and install size (Play Console → App size; App Store
   Connect → App file sizes). Budget 60 MB.
3. **Cold start:** `adb shell am start -W -n ng.nexahub.app/.MainActivity` (TotalTime), five
   runs after `am force-stop`, median; iOS: Xcode Organizer launch time or a stopwatch from tap
   to Home content. Budget 3 s. Then try `inlineRequires: true` and repeat.
4. **60 fps:** `adb shell dumpsys gfxinfo ng.nexahub.app reset`, then scroll Home, Discover,
   a store, Library, Orders and Messages, open a sheet, buy something (celebration) and run
   `dumpsys gfxinfo` again: janky frames under 5 %. iOS: Instruments → Animation Hitches.
   With Reduce Motion on and off.
