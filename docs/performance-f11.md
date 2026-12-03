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
