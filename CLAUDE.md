# Nexa Hub — project rules

Nigerian creator/seller marketplace for **iOS and Android** (one Expo codebase; web is only for
public links and admin later). Source of truth: `docs/NEXA_HUB_Build_Specification.pdf`
and `packages/api-contract/openapi.yaml`. Never invent features or endpoints. Decisions go in
`docs/decisions.md`. Expo-specific guidance: `apps/mobile/AGENTS.md`.

## Stack and layout (pnpm workspaces, `node-linker=hoisted`)

| Path                     | What                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `apps/mobile`            | Expo + TypeScript (strict) + Expo Router. Routes in `src/app/`, everything else outside it |
| `apps/web`               | Next.js public pages (F3): read-only, server-rendered, no checkout or sign-in              |
| `apps/api`, `apps/admin` | Not started                                                                                |
| `packages/api-contract`  | `openapi.yaml` → generated types (`src/generated/`) + thin typed client + shared rules     |
| `packages/mocks`         | Mock backend (fixtures, fake API), shared by the app, the web and tests                    |
| `packages/ui`            | Design tokens (colours, spacing, radius, type) + Tailwind preset + `formatKobo`            |
| `packages/config`        | Shared ESLint, Prettier, tsconfig; `site.ts` = domain and store IDs (ONE placeholder file) |

App libraries: TanStack Query, Zustand, react-hook-form + zod, NativeWind, FlashList, expo-image,
expo-network, expo-linear-gradient, @expo/vector-icons, expo-dev-client, expo-secure-store,
expo-local-authentication, expo-image-picker, @hookform/resolvers, expo-image-manipulator,
expo-clipboard, expo-sharing, expo-file-system, react-native-svg, react-native-qrcode-svg,
expo-document-picker, expo-video, expo-audio, react-native-pdf (+ react-native-blob-util),
expo-screen-capture, expo-web-browser, expo-print, expo-notifications, expo-device,
react-native-gifted-charts (F11 charts; uses react-native-svg and expo-linear-gradient), expo-haptics
(only via `lib/haptics.ts`). Local native module:
`apps/mobile/modules/sms-retriever` (Android). Web libraries: next, tailwindcss 3 (+ postcss,
autoprefixer), vitest, @playwright/test. **No new libraries without asking first.**

Commands (root): `pnpm dev` (development build, see `docs/dev-build.md`), `pnpm dev:go` (Expo Go), `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm generate:api`.
Add app packages with `npx expo install <pkg>` inside `apps/mobile` (in the cloud container the proxy
blocks Expo's version API: use `EXPO_OFFLINE=1 npx expo install <pkg>`, which uses the SDK's
bundled versions). Typed routes (`apps/mobile/.expo/types/router.d.ts`, gitignored) are regenerated
by Metro: after adding a route, run `npx expo start` once (any port) before `pnpm typecheck`.

## Status (what exists, so a new session can pick up)

Front ends done against the mocks: **F0–F11 and Chat** (chat is the owner's addition).
**In progress: UI/UX polish** (owner's brief, 2026-12-03; four phases, stop for review after
each). Phase 1 done (brand black/white/chrome, Nexa Bogle + Black Ops One via `AccentText`,
light/dark tokens, Design tab, `docs/design/ui-audit.md`). Phase 2 done (`useMotion`,
`lib/haptics.ts` + Profile → Vibration, polished components on the Components screen).
Phase 3 done (20 px edges, `Screen footer` thumb-zone actions, `StepProgress`, list entrance
via `useEntrance`, Celebration/SuccessMark/PendingPulse moments, web pages on Nexa Bogle;
copy proposals waiting in `docs/decisions.md`). Phase 4 done (raw-value lint, every text
through `Text` with a size cap, accessibility scans, 1.2 MB less on Android, "Design rules"
below). Owed by the owner: phone measurements (`docs/performance-f11.md`), the copy proposals,
the purchase/first-sale moments on real phones.
Paused: **F12 Admin panel** (`apps/admin`, not started; brief summarised in
`docs/decisions.md`): show the plan and wait for approval, then build Part A only and stop.
F11 phone measurements are still owed (`docs/performance-f11.md`).
**Owner's reminder (2026-11-30): build the For You feed later** (R10 "Discovery feed and featured
placement": For You on Home, user events, rule-based scoring, featured slots). Raise it whenever
the next module is being chosen; it is not built yet (F10 has no recommendation engine). No real backend yet (`apps/api` not started): everything runs
on `packages/mocks`. Work happens on Claude branches; the repo's default branch is
`claude/expo-react-native-setup-seo81t`. Every module's decisions, defaults ("not final") and
proposed endpoints are in `docs/decisions.md` (newest first); try-it notes per module in
`README.md`; screenshots in `docs/screenshots/` (F11: `f11/`). Mock logins (OTP `123456`): Adaeze
`0803 123 4567` (busy seller), Chidi `0805 555 0000` (buyer with orders, refunds, chats), Amaka
`0807 777 0000` (seller, no sales), Tunde `0806 666 0000` (seller, one sale), Ngozi
`0804 444 0000` (buyer over the refund limit).

## Engineering rules

- Money is integer **kobo** (`amountKobo`), never a decimal. NGN only. Format with `formatKobo`/`PriceText`.
- The app never decides money or access. It only shows what the server returns. No client-side
  price/fee/total maths (`app-tests/no-money-maths.test.ts` checks). The fee rule lives only in
  the mock server (`packages/mocks/src/orders/fees.ts`).
- **Never trust the app or the payment redirect.** A payment worked only when the server says the
  order is paid/fulfilled; a redirect back to the app only means "go and ask the server".
- **No payment provider secret keys in the app, ever.** The backend starts transactions.
- Every money-related change gets tests and the owner's review before merging.
- Earnings (F7): every amount, balance, fee, date and status comes from the server; never add,
  subtract or sum amounts in the app (not even a list). Show figures only through
  `features/earnings/Amount.tsx`. Bank account numbers are masked (•••• 1234) except on the
  confirm step, and never logged or stored. Changing the payout account needs an OTP step-up.
  No "wallet" wording (Part 9 #1 is open): all F7 text lives in `features/earnings/copy.ts`.
- Refunds (F8): the server decides eligibility (7-day window, "substantially used", one request
  per order, abuse limits), the amount (full price only) and every outcome. The app shows the
  server's `allowed`/`message`/`can*` flags and never works these out (a source scan checks).
  Never show or hint at the abuse limit. A dispute is an **order timeline with notes, not a
  chat**. Admin decisions are Dev settings tools until the admin panel exists.
- Notifications (F9): one event bus in the server; its worker picks recipients, channels and
  text from the catalogue (`NOTIFICATION_CATALOGUE` in `rules.ts` = `x-catalogue` in the
  contract; a test keeps them equal). The app never uses the catalogue: it registers the device,
  shows the inbox (`/notifications`, the bell on Home) and handles taps through
  `features/notifications/targets.ts`. Ask for push permission only in context (after the first
  purchase or first sale), our card first, the OS prompt only after Yes. SMS only for security
  and payouts. "Hide amounts" also hides chat previews.
- Chat (owner's addition, all endpoints proposed): the **Messages tab is chat** (buyers and
  sellers); notifications are not there. The server decides who can message whom (first
  contact is a request, except buyer → store), flags risky messages (paying outside the app,
  phone numbers, links) and rate limits; the app has no rules of its own and never shows phone
  numbers or emails (scans check). Sends use a `clientMessageId` and the outbox
  (`features/chat/outbox.ts`); polling until the backend has WebSocket/SSE.
- Search and discovery (F10): ranking, typo correction, synonyms, trending and facets are server
  work; the app sends the query and filters (prices in kobo) and shows results in the server's
  order, never filtering or re-ranking. Home is server-driven: render known section types in
  order, skip unknown ones (`features/home/home-items.ts`). Search state lives in the route
  (`features/search/search-params.ts`). Only public, live content in any list. The mock
  catalogue (5,000 products, `EXPO_PUBLIC_MOCK_CATALOGUE_SIZE`) and synonyms live in
  `packages/mocks/src/search/`; tests use 0 unless they opt in (see `discovery-catalogue.test.tsx`).
- Seller analytics (F11): every value, change, rate, share, heat level and chart point is the
  server's; `features/analytics` only formats (`format.ts`, `@nexa/ui`) and draws (a source
  scan forbids sums, divisions, percentages, rounding). Metrics are money (from the F7 entries,
  equal to Earnings to the kobo), record or estimated (badge "Estimated", never mixed into
  money). Buyers: first name + masked reference only. Behaviour events go through `track()`
  → `lib/events/queue.ts` (POST /v1/events, no personal data); pass `src` when opening a
  product or store. Charts: react-native-gifted-charts inside `ChartFrame` (server summary +
  "View as table"); Jest uses a stand-in chart.
- Every list endpoint is cursor-paginated: `{ data, nextCursor }`.
- Every screen handles **loading, empty, error and offline** states.
- **Build for iOS and Android equally.** Check every change on both: tests run per platform
  (`jest-expo/ios` + `jest-expo/android`), both bundles must build, and platform-specific code uses
  `Platform.select` or `.ios.tsx`/`.android.tsx` files with both sides implemented.
- Release modules (R1–R13) go behind feature flags: `useFeatureFlag(key)` from `src/lib/flags.ts`.
- No secrets in the app. `EXPO_PUBLIC_*` values are public.
- Never hand-edit `packages/api-contract/src/generated/`. Change `openapi.yaml`, run `pnpm generate:api`.
- No hard-coded colours or sizes in components (lint): see "Design rules" below. Use the
  components in `src/components` (all shown on the Components screen); add one only when two
  screens need it.
- Nothing touching the ledger, payouts, auth or webhooks merges without tests and a human review.

## Design rules (UI/UX polish, 2026-12; lint and tests enforce the starred ones)

Brand and type

- Black, white and chrome only, plus muted status colours. A status always has an icon and
  words (`Badge`), never colour alone. Count badges are primary contrast, not red.
- Interface text is **Nexa Bogle** (capitals, one weight): `font-display` + a type class
  (`text-title`, `text-heading`, `text-subheading`, `text-label`, `text-overline`). Long and
  user-written text is the system font (`text-body-lg`, `text-body`, `text-body-sm`,
  `text-caption`). Hierarchy comes from size, case, spacing and colour. **No font weights**\*.
- **Black Ops One only through `AccentText`/`AccentWordmark`**\*, 24 px and up, in four places:
  wordmark, welcome headline, purchase success, first sale.
- **All text through `Text` from `@/components`**\* (React Native's `Text` is lint-blocked): it
  caps the phone's text size per style (`typeScale.maxScale`). Give a `variant`, or size
  classes in `className`.

Tokens\*

- No raw colours (`#…`, `rgb(…)`), no raw sizes in style objects, no arbitrary classes
  (`text-[10px]`, `max-w-[80%]`). Use token classes, `useTheme().colors`, or `spacing` /
  `radius` / `layout` / `typeScale` from `@nexa/ui`. Missing a shape? Add a token to the
  preset (`aspect-4/3`, `max-w-4/5`). Pixel sizes that are data (image export, Open Graph)
  get a one-line `eslint-disable` with the reason.

Layout

- Screens: `Screen` (20 px edges, `px-5`). Content never touches the edges. Two-column grids
  pad by column (`lib/grid.ts`); rails start at 20.
- **One primary action, in the thumb zone:** `Screen footer` (or `BottomBar`) pins it to the
  bottom above the keyboard. Secondary actions are `secondary` or `ghost` buttons in content.
- Headers: native stack header, `ItemHeader`, `AuthHeader`, or a `font-display text-title`
  title with `accessibilityRole="header"`. Back and close are `IconButton`.
- Multi-step flows use `StepProgress`. Quick tasks go in a `Sheet`; full tasks push a screen.
- Every screen designs loading (shaped `Skeleton`), empty (`EmptyState`), error and offline
  (`ErrorState`).

Motion and haptics

- Motion only through `useMotion()` (Reanimated, UI thread, transform and opacity). Reduce
  Motion: crossfades only. Lists: `Appear index={entrance(i)}` with `useEntrance(ready)` (first
  6 items, 30 ms apart, only on first show; **nothing animates while scrolling**).
- Moments: `Celebration` (purchase success, first sale), `SuccessMark` (published),
  `PendingPulse` (processing, pending, in review). Nothing waits for an animation.
- Haptics only through `lib/haptics.ts` (tap, selection, success, error); never on scroll.

Accessibility\*

- Everything pressable has a role and a name (label or visible text) and a 48-point touch
  area (`IconButton`, `min-h-12`, or `hitSlop`) (`app-tests/a11y-rules.test.ts`).
- Text and controls meet 4.5:1 (3:1 for non-text) in both themes (`contrast.test.ts`).
- Decorative drawings are hidden from screen readers; the words next to them carry the meaning.

Copy

- Plain and warm, sentence case in body text. Propose copy changes as a list for the owner;
  never change legal text.

## Conventions

- Files: components `PascalCase.tsx`; hooks `use-thing.ts`; other modules `kebab-case.ts`;
  screen code in `src/features/<area>/`, route files only re-export it.
- Every component takes `testID` and has accessibility labels. testIDs are `kebab-case`
  (`home-error-retry`).
- Query keys only from `src/lib/api/query-keys.ts`; one hook per endpoint (`use-discover-home.ts`).
- Errors: API calls only throw `ApiError { status, code, message }`. `code` is UPPER_SNAKE
  (`NOT_FOUND`, `NETWORK_ERROR`). Screens show `ErrorState` (offline variant when offline) with retry;
  show the server's `message`, never raw exceptions. Background refresh failures → toast, keep data.
- Auth: use `api` (attaches the token, refreshes once on 401) for user endpoints and `publicApi`
  for OTP/refresh/logout. Session data only via `lib/auth/secure-storage.ts` (expo-secure-store);
  never AsyncStorage. Write `/v1/me` results with `applyMe()` so the store and cache agree.
  Never compute roles or access client-side (`isSeller()` only reads `user.roles`).
- Logging: `logger.sensitive()` for codes, tokens and phone numbers (prints only in mock mode).
- Mocks: fixtures and the fake API in `packages/mocks`, reused by tests. App:
  `EXPO_PUBLIC_USE_MOCKS=true`; web: `USE_MOCKS=true`. App-only mock bits (secure-store
  persistence, Dev settings switches) stay in `apps/mobile/src/mocks`.
- Products: types are data (`GET /v1/product-types`); never name a type in screen code. One
  Product model with a content mode. File uploads only through `features/products/upload`
  (the `Uploader` interface). Public product responses never include links or file URLs.
- Library (F5): ask `GET /v1/library/{id}/access` on every open; never decide access. Signed
  URLs live only in the access query (`use-content-access.ts`): never on disk, in logs or in
  react-native-pdf's cache. Files go through `features/library/content.ts`; downloads only into
  the app's documents folder (`downloads.ts`). Reader/player screens call `useSecureScreen`.
  Never promise that screenshots or recording are impossible.
- Checkout (F6): one idempotency key per buy attempt (and expected price) and per Pay tap; the
  hosted checkout only through `features/checkout/payment-browser.ts`; after it, always the
  status screen (`/orders/[id]/status`). Open orders are kept and re-checked (`open-orders.ts`);
  push (F9) calls `handleOrderUpdate(orderId)`. Analytics through `lib/analytics.ts`.
- Mocks: one pretend server per area in `packages/mocks/src/<area>/server.ts` (auth, stores,
  products, library, orders, earnings, disputes, notifications, chat, search), wired in
  `apps/mobile/src/lib/api/client.ts` and reset together with the auth mock. Fixtures with
  relative dates live in `packages/mocks/src/fixtures/` (F8 orders: `refunds.ts`). Dev settings
  has tools per area (advance time, payouts, admin decides, chargebacks, notification log, chat
  replies). `packages/mocks` has its own Vitest tests for the rules.
- Testing gotchas: expo-router's `renderRouter` uses fake timers (advance with
  `jest.advanceTimersByTimeAsync` inside `act`); wait ~600 ms before pressing inside a Sheet;
  `jest.mock` factories may only use variables named `mock…` (types too); router state leaks
  between `renderRouter` calls in one file, so keep flow files small and split them when a
  test starts rendering blank; zustand selectors must not build new arrays (infinite renders).
- Web: pages stay cacheable (no cookies/headers/searchParams on the server; read `?ref` and
  the platform in client islands). Client JS only for the banner, buttons, ref box and
  analytics. Images through `next/image`. Metadata and JSON-LD built in `src/lib/seo.ts`.

## Workflow

- One module at a time. Restate the goal, list screens, states, endpoints and what is out of scope,
  then **wait for approval** before building.
- Contract first: update `openapi.yaml`, generate, build against mocks, then the real API.
- Small commits, one working step each. Run `pnpm typecheck && pnpm lint && pnpm test` before every commit.
