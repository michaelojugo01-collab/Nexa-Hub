# F10 performance: what was measured, and how to measure on a phone

Part 8 budgets: **lists scroll at 60 fps with 500 items on a mid-range Android phone**, search
**under 300 ms (p95) on 50,000 products** (that one is the real backend's), reads under 400 ms.

## What was done for smooth lists

- Every list is a FlashList (v2, cell recycling). Product grids are 2 columns; every card has
  the same height (the title always takes two lines, one-line type label), and store rows are a
  fixed height (`h-20`), so cells don't re-measure while scrolling.
- Lists and grids load the server's **small** image (`image.small`, 400×300) through
  `expo-image` (memory and disk cache). The 1200×900 cover is only for the product page.
- The next page (20 items) is requested when the buyer is about one screen from the end
  (`onEndReachedThreshold = 1`, about 5 rows), so a page is usually there before it's needed.
- Old searches are cancelled (AbortSignal) instead of finishing in the background.

## Measured in the cloud container (2026-11-29)

No phone or emulator is attached here, so these are **stand-ins, not the budget measurement**.

**Both bundles build** (`expo export`, Hermes bytecode, mocks included): Android 8.28 MB,
iOS 8.09 MB.

**The pretend search server, 5,000 products, Node 22** (V8; Hermes on a phone is several
times slower, and the real backend replaces all of this):

| Call                                                 | Time       |
| ---------------------------------------------------- | ---------- |
| First request (builds the catalogue and index, once) | 152 ms     |
| Home (`/v1/discover/home`)                           | p95 5 ms   |
| Search, 10 mixed queries (synonyms, typos)           | p95 16 ms  |
| Search with category, max price and price sort       | p95 4 ms   |
| Category browse (no query)                           | p95 2.5 ms |
| Trending page                                        | p95 3 ms   |
| Suggestions                                          | p95 13 ms  |

**The app's web build in headless Chromium**, 393×852, **CPU throttled 4×** (DevTools
"mid-tier mobile") and **Fast 3G** (562 ms RTT, 1.4 Mbps), mock API at 800 ms per request
(`EXPO_PUBLIC_MOCK_DELAY_MS`). React Native Web, not the native renderer.

| Screen             | App ready → first results |
| ------------------ | ------------------------- |
| Search (`q=pack`)  | 2.1 s                     |
| Category (fashion) | 2.7 s                     |
| Trending (See all) | 1.7 s                     |

These include the 800 ms mock latency and the one-time 5,000-product index build on the
throttled CPU. (Loading the web JavaScript itself over Fast 3G took ~25 s; a phone has the
bundle installed, so that part doesn't apply.)

Scrolling the search grid to the end (499 results, all 25 pages loaded while scrolling, ~80,000
px): **2,002 frames, average 52.6 fps, median frame 16.7 ms, p95 33 ms; 84 frames over 33 ms**,
mostly while a new page was being added. Only ~14 cards were mounted at any time (recycling).

## Measuring on a mid-range Android phone (the real budget)

1. Make a **preview** build (`eas build --profile preview --platform android`, release JS,
   mocks on) and install it. Development builds run slower JS and will understate fps.
2. Dev settings → Search and discovery → choose **3G** (450–750 ms per request).
3. Open **List benchmark** (Dev settings → Search and discovery in development builds; in a
   preview build, which has no Dev settings, open `nexahub://dev/list-benchmark`; the screen
   exists only when mocks are on): it loads 500 products through the API and shows the time
   to the first page and to all 500, then **Run scroll benchmark** scrolls the real product
   grid twice and reports JS fps (average and minimum) with FlashList's suggestions.
4. For the UI thread, open the dev menu → **Perf Monitor** (development builds) or use Android
   Studio's profiler / `adb shell dumpsys gfxinfo ng.nexahub.app` on the preview build while
   scrolling Search results to 500 items.
5. Repeat on iOS (same screen). Note the phone model, OS and numbers in `docs/decisions.md`.

Not throttled by the mock: image downloads come from picsum.photos over the phone's real
network. Use Android's developer options (or a router) to throttle those too.
