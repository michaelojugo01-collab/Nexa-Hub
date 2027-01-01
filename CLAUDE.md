# Nexa Hub — project rules

Nigerian creator/seller marketplace for **iOS and Android** (one Expo codebase; web is only for
public links and admin later). Source of truth: `docs/NEXA_HUB_Build_Specification.pdf`
and `packages/api-contract/openapi.yaml`. Never invent features or endpoints. Decisions go in
`docs/decisions.md`. Expo-specific guidance: `apps/mobile/AGENTS.md`.

## Stack and layout (pnpm workspaces, `node-linker=hoisted`)

| Path                    | What                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `apps/mobile`           | Expo + TypeScript (strict) + Expo Router. Routes in `src/app/`, everything else outside it |
| `apps/web`              | Next.js public pages (F3): read-only, server-rendered, no checkout or sign-in              |
| `apps/admin`            | Admin panel (F12): Vite + React + React Router, desktop-first, never indexed               |
| `apps/api`              | NestJS API and worker: a frame without business logic. Start: `docs/backend/README.md`     |
| `packages/api-contract` | `openapi.yaml` → generated types (`src/generated/`) + thin typed client + shared rules     |
| `packages/mocks`        | Mock backend (fixtures, fake API), shared by the app, the web and tests                    |
| `packages/ui`           | Design tokens (colours, spacing, radius, type) + Tailwind preset + `formatKobo`            |
| `packages/config`       | Shared ESLint, Prettier, tsconfig; `site.ts` = domain and store IDs (ONE placeholder file) |

App libraries: TanStack Query, Zustand, react-hook-form + zod, NativeWind, FlashList, expo-image,
expo-network, expo-linear-gradient, @expo/vector-icons, expo-dev-client, expo-secure-store,
expo-local-authentication, expo-image-picker, @hookform/resolvers, expo-image-manipulator,
expo-clipboard, expo-sharing, expo-file-system, react-native-svg, react-native-qrcode-svg,
expo-document-picker, expo-video, expo-audio, react-native-pdf (+ react-native-blob-util),
expo-screen-capture, expo-web-browser, expo-print, expo-notifications, expo-device,
react-native-gifted-charts (F11 charts; uses react-native-svg and expo-linear-gradient), expo-haptics
(only via `lib/haptics.ts`), expo-crypto (the device ID), expo-media-library (R12, add-only, Save to photos),
expo-camera (R15 check-in), expo-brightness and expo-keep-awake (the ticket screen), @noble/ed25519 (signed tickets). Local native module:
`apps/mobile/modules/sms-retriever` (Android). Web libraries: next, tailwindcss 3 (+ postcss,
autoprefixer), vitest, @playwright/test. Admin libraries (F12): react-router, @tanstack/react-table,
@tanstack/react-query, react-hook-form + zod, Radix primitives (shadcn-style components in the repo),
class-variance-authority, clsx, tailwind-merge, lucide-react, vite, jsdom, Testing Library; `jiti`
runs the mock server. API libraries: @nestjs/*, prisma + @prisma/client + @prisma/adapter-pg, pg, bullmq, ioredis, ajv,
ajv-formats, nestjs-pino (pino, pino-http), @sentry/nestjs (a hook, nothing is sent), zod, vitest, jiti. **No new libraries without asking first.**

Commands (root): `pnpm dev` (development build, see `docs/dev-build.md`), `pnpm dev:go` (Expo Go), `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm generate:api`,
`pnpm check:api` (generated types are fresh), `pnpm lint:api` (the contract's rules), `pnpm docs:api` (its pages, in
`packages/api-contract/dist/`; `--serve` shows them), `pnpm check:secrets`,
`pnpm mock:server` (shared mock on :4010; the admin panel: `pnpm --filter @nexa/admin dev`).
API (`docs/backend/README.md`): `docker compose up -d --wait` starts everything, `pnpm api:reset` (**empties** the local database and
fills it with sample data), `pnpm api:smoke`, `pnpm api:setup` once, then `pnpm api:up` and `pnpm api:dev`; `pnpm check:audit` (known
holes in packages).
Add app packages with `npx expo install <pkg>` inside `apps/mobile` (in the cloud container the proxy
blocks Expo's version API: use `EXPO_OFFLINE=1 npx expo install <pkg>`, which uses the SDK's
bundled versions). Typed routes (`apps/mobile/.expo/types/router.d.ts`, gitignored) are regenerated
by Metro: after adding a route, run `npx expo start` once (any port) before `pnpm typecheck`.

## Status

The final front-end pass is finished: read `docs/audit/final-report.md` (what is open, the Phase 0 list), then
`docs/status.md` for what exists, what is dark behind flags and what is owed.

- Front ends are done against the mocks: F0–F13, Chat, the onboarding redesign and release modules R1–R12
  and R14 (all behind flags, off). R15 (events and tickets) is built on its branch, waiting for the owner's money review. R13 isn't built. The backend's plan and frame are
  ready (Phase 0: `docs/backend/`, `apps/api`); nothing in it is built yet, and every app starts on the mock.
- **Never switch `campaigns` on** before its money and legal reviews. Money reviews still owed are in
  `docs/status.md` and `docs/launch-readiness.md`.
- Work happens on Claude branches; the default branch is `claude/expo-react-native-setup-seo81t`. Merge to it
  only on the owner's word.
- Mock logins (OTP `123456`): Adaeze `0803 123 4567` (busy seller), Chidi `0805 555 0000` (buyer with orders,
  refunds, chats), Amaka `0807 777 0000` (seller, no sales), Tunde `0806 666 0000` (seller, one sale), Ngozi
  `0804 444 0000` (buyer over the refund limit), Kemi `0809 888 0000` (busy physical seller), Tolu
  `0802 222 0000` (ambassador, UNILAG), Halima `0808 888 0000` (ambassador, buyer).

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
- Admin (F12): `/admin/v1` (tag Admin). The server enforces the role on every call (FORBIDDEN_ROLE);
  the panel only hides what `me.permissions`/`me.sections` don't allow and never compares role
  names (a scan checks). Every change takes a reason (10–500) and `expectedVersion`, through
  `ReasonDialog` (typed name for the most serious), and is audited. Personal data masked; reveals
  need a reason, are audited, shown 60 s. The ledger is never edited from the panel (two-person
  adjustments, Part C). Never indexed; idle sign-out 15 min; no secrets, no localStorage. Tables use
  `DataTable` + `useUrlState` (state in the URL). Tests: Vitest against `createMockBackend()`.
  Part B (`packages/mocks/src/admin/part-b.ts`): products are screened against the admin lists
  (PROHIBITED_CATEGORY, screening words hold a listing for review); a rejected listing goes back
  to unpublished with the moderator's note (`OwnProduct.review`, shown by the app, never
  decided there); a new prohibited category queues live listings, never takes them down; reserved
  names come from the admin list; a name claim is filed by one admin and decided by another;
  Nexa decides only escalated disputes, the server refunds the full price.
  Part C (`packages/mocks/src/admin/part-c.ts`): the ledger is a journal projected from the
  earnings mock (`earnings/ledger.ts`, idempotent balanced postings; a property test keeps it
  equal to Earnings to the kobo); payout actions and adjustments run in the earnings mock;
  adjustments need a second admin (super-admin above ₦500,000, 7-day expiry); the seller sees
  the server's `notice`, never the admin's reason; Home's Featured section comes from live slots.
- Referrals (R8): flags `referrals`, `ambassadors`, `affiliateLeaderboard` (all off = no trace;
  routes through `flagRoute`). Commission, bonuses, review, ranks and badges are the server's
  (`packages/mocks/src/referrals/`); the app only shows them (`no-referral-maths.test.ts`). R8
  money is earnings entries (`referral`, `ambassador`), so F7, payouts and the ledger agree. A
  blocked referral gets a neutral message that never names the signal. Terms before the first
  share. A refused code never blocks sign-up. Demo data only with `seedReferrals`.
  Buyers with R8 pay get Earnings, payouts and identity checks too: the server decides
  (`mayBePaid`), the app asks through `usePayAccess()`; never gate these on `isSeller`.
- Events and tickets (R15, `docs/r15-spec.md`): flags `events`, `eventTransfers`, `eventEarlyPayouts` (off = no trace). Prices, discounts, fees,
  totals, places left, promo codes and refunds are the server's (`packages/mocks/src/events/`; `no-event-maths.test.ts`). Places are held for
  15 minutes and never oversold. The QR token is signed by the server and its version goes up on every transfer. An online event's join link is
  never in public data, pages or shares; holders ask with `POST …/join`. Check-in (`features/events/door`): the offline list is encrypted on
  the phone and deleted after the event; the server decides who was first. Early payouts never pass Nexa's reserve.
- KYC, legal, privacy (F13): the server decides tiers, limits, verification results and which
  documents must be accepted; the app only shows them. **BVN/NIN**: only in the Tier 1 screen's
  state (cleared on blur, background and send), sent through `tier1-request.ts` (no TanStack
  mutation, no react-hook-form), never logged, tracked or stored, masked afterwards,
  `useSecureScreen` (a scan and tests check). Legal text only from the server, with a version;
  DRAFT banner until the lawyer delivers. The identity vendor sits behind the server's
  `IdentityVerifier` (no vendor code in the app). Deletion and payout account changes use
  `features/auth/StepUpOtp.tsx`. Hosted checkout opens only on `site.paymentCheckoutHosts`.
- Every list endpoint is cursor-paginated: `{ data, nextCursor }`.
- Every screen handles **loading, empty, error and offline** states. Offline requests fail at once
  (`lib/api/query-client.ts`): every mutation shows its error; only the chat outbox and uploads retry.
- Pop-ups use `Sheet` or `AppModal`, never React Native's `Modal` (they close while the app is
  locked). Anything new kept on the phone goes on the list in `lib/auth/local-files.ts` or
  `clearSession()` (tests check). A route of a closed module goes through `flagRoute`; a new top-level
  route goes in `lib/incoming-link.ts` and the reserved names (a test checks).
- An action that moves money or stock needs the `Idempotency-Key` in the contract and in
  `KEYED_ACTIONS` (`packages/api-contract/src/attempts.ts`); the client adds it. Pay only through
  `features/checkout/pay.ts`.
- **Build for iOS and Android equally.** Check every change on both: tests run per platform
  (`jest-expo/ios` + `jest-expo/android`), both bundles must build, and platform-specific code uses
  `Platform.select` or `.ios.tsx`/`.android.tsx` files with both sides implemented.
- Release modules (R1–R13) go behind feature flags: `useFeatureFlag(key)` from `src/lib/flags.ts`.
- No secrets in the app. `EXPO_PUBLIC_*` values are public.
- Release builds leave out the mocks, Dev settings and the pretend checkout (`release-stubs.js`). A new runtime
  import from `@nexa/mocks` needs a stand-in in `src/mocks/release/`; check with
  `pnpm --filter @nexa/mobile check:release-bundle`.
- CI (`.github/workflows/ci.yml`, `docs/ci.md`) runs all of this on every push. Mock tests check every answer against
  `openapi.yaml` (`contract-setup.ts`): a mismatch means the contract or the mock is wrong, so fix that, not the check.
- `AppStatusGate` (`GET /v1/app-status`) covers the app for maintenance or a forced update. Crashes go only through
  `lib/crash-reports.ts` (cleaned, nothing personal; `docs/crash-reporting.md`). Admin pages are lazy (`router.tsx`).
- Icons: `import Ionicons from '@expo/vector-icons/Ionicons'`, never the whole package (a test refuses it). Opening the
  camera or photos somewhere new: name the use in `app.json` too (a test checks).
- A module whose flag is off answers 404 `FEATURE_OFF` (`featureOff()` in the mocks). Never run Prettier on
  `openapi.yaml`: it rewrites the whole file.
- A rule with a number in it (limits, days, hours, prices) is the server's sentence: `useRule(id)` / `RuleNote`
  (`Explainers.rules`); the panel's come with `me.rules`. A test scans for typed-in numbers.
- Links out of the app only through `lib/open-external.ts` (https only).
- Never hand-edit `packages/api-contract/src/generated/`. Change `openapi.yaml`, run `pnpm generate:api`.
- No hard-coded colours or sizes in components (lint): see "Design rules" below. Use the
  components in `src/components` (all shown on the Components screen); add one only when two
  screens need it.
- Nothing touching the ledger, payouts, auth or webhooks merges without tests and a human review.

## Backend rules (`apps/api`; plan and review rules in `docs/backend/architecture.md`)

- **Contract first.** `openapi.yaml` changes before code. Requests and answers are checked against it; types are generated
  (`src/generated/`), never written a second time by hand. What the mock does, and its tests, is the behaviour to match.
- **Money is integer kobo, and only the ledger moves it.** Balances are sums of entries; entries are added, never changed or
  deleted. No other module writes money tables. The ledger design is a **draft**: no money code before decision D-01 and the
  outside review of `ledger-design.md`.
- **Everything that moves money or stock is idempotent:** the `Idempotency-Key`, stored with its answer in the same transaction, and safe
  against a repeat and two at once. Jobs too: any job can run twice.
- **Webhooks are verified and replay-safe:** check the signature on the raw body, store the event ID once, then ask the provider. The
  message itself never proves a payment.
- **No secrets in code, logs, tests or prompts.** Settings only through `ENV` (`src/config/env.ts` and `.env.example`, a test compares
  them). Logs hold IDs, never phone numbers, codes, tokens, BVN/NIN, bank numbers, names or request bodies.
- **Every ledger, payment, payout, sign-in, escrow and campaign-money change** needs tests, a review by a second AI model, green checks and
  the **owner's sign-off** before it merges, plus the outside review checkpoints (`architecture.md`, 7). Also migrations of those
  tables, permissions and personal data.
- **Every release module is behind its flag**, checked by the server on every call (404 `FEATURE_OFF`). Seeds and migrations leave flags off.
- A module never touches another module's tables. Providers sit behind one interface each, with a pretend version for tests.
- Stubs refuse (`STUBS`, 501), and production doesn't start while one is left. Never make a stub let things through.
- Sample data never has ledger entries, balances or payments. `api:reset` runs only against this machine.
- **Mock or real:** 19 parts in `packages/api-contract/src/modules.ts` (a test covers every path; a new path may need a rule there). App: Dev
  settings; panel: the MOCK badge; website: `REAL_MODULES`. All start on the mock. Production builds are always real: never weaken those checks.

## Design rules (UI/UX polish, 2026-12; lint and tests enforce the starred ones)

Brand and type

- Black, white and chrome only, plus muted status colours. A status always has an icon and
  words (`Badge`), never colour alone. Count badges are primary contrast, not red.
- Interface text is **Nexa Bogle** (capitals, one weight): `font-display` + a type class
  (`text-title`, `text-heading`, `text-subheading`, `text-label`, `text-overline`). Long and
  user-written text is the system font (`text-body-lg`, `text-body`, `text-body-sm`,
  `text-caption`). Hierarchy comes from size, case, spacing and colour. **No font weights**\*.
- **Black Ops One only through `AccentText`/`AccentWordmark`**\*, 24 px and up, in five places:
  wordmark, welcome headline, purchase success, first sale, level-up (R12).
- **All text through `Text` from `@/components`**\* (React Native's `Text` is lint-blocked): it
  caps the phone's text size per style (`typeScale.maxScale`). Give a `variant`, or size
  classes in `className`.

Tokens\*

- No raw colours (`#…`, `rgb(…)`), no raw sizes in style objects, no arbitrary classes
  (`text-[10px]`, `max-w-[80%]`). Use token classes, `useTheme().colors`, or `spacing` /
  `radius` / `layout` / `typeScale` from `@nexa/ui`. Missing a shape? Add a token to the
  preset (`aspect-4/3`, `max-w-4/5`, `w-rail`, `w-chat-card`, `w-post-card`, `max-h-sheet-list`). Spacing classes stop at 40 (160 px): `w-56` does nothing
  (a test refuses it). Switches only through `Toggle`. Pixel sizes that are data (image export, Open Graph)
  get a one-line `eslint-disable` with the reason.

Layout

- Screens: `Screen` (20 px edges, `px-5`). Content never touches the edges. Two-column grids
  pad by column (`lib/grid.ts`); rails start at 20.
- **One primary action, in the thumb zone:** `Screen footer` (or `BottomBar`) pins it to the
  bottom above the keyboard. Secondary actions are `secondary` or `ghost` buttons in content.
- Headers: one bar, `ScreenHeader` (the native stack header, `ItemHeader` and `TopBar` draw it too), `AuthHeader`
  for sign-up, or a `font-display text-title` title with `accessibilityRole="header"` on tabs. A test checks. Back
  and close are `IconButton`.
- Chip rows: `ChipRow` (one line, opens on the chosen chip). Grouped rows: `ListGroup` + `ListItem` (Store tab,
  Profile): a new module's entry is a row in its group, never a new card.
- Multi-step flows use `StepProgress`. Quick tasks go in a `Sheet`; full tasks push a screen.
- One of each (a test checks): `EventTimeline` (what happened), `ProgressBar`, `DetailRow`/`EditRow`
  (summaries), `OrderCard` with the words in `features/orders/status.ts` (any order in a list), `lib/share.ts`
  and `QrCard` (sharing). Store badges: checks, level, Top referrer, student; at most two on cards.
- Every screen designs loading (shaped `Skeleton`), empty (`EmptyState`), error and offline (`ErrorState
error={…}`: it picks offline, not found or try again). A closed module or dead link: `NotAvailableScreen`.
- An inbox opens on the first tab with work: `useWorkTab`.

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

## Onboarding rules (owner's brief, 2026-12-10; `docs/design/onboarding.md`)

- No swipe-through feature tour before sign-up. Teach by doing: inline cards, one tip at a time.
- Value first: every question must earn its place; anything optional is skippable and leaves
  the flow (email and photo live on Profile and the checklist, D4).
- Targets must not get worse: sign-up to verified account under 90 s; seller sign-up to first
  published product under 5 min; a problem reported in 3 taps.
- Never interrupt sign-in, OTP, checkout, payment, identity verification or an upload.
- The server decides money, fees, limits, policy text, what is "done" and whether a card
  shows (`GET/PATCH /v1/me/onboarding`, proposed). The app only draws and sends answers or
  dismissals (`dismiss: ['card:welcome']`).
- Guests (D1) browse Home, Discover, search, stores and products. Buy, Follow, Sell, Messages,
  Library and Profile ask for an account through `promptSignUp(reason, returnTo)` or
  `GuestGate`; `ReturnToHandler` brings them back and the route finishes the action
  (`?buy=1`, `?follow=1`).
- Order after the code: terms (F13) → "What brings you to Nexa?" (one tap; student chip
  behind `studentMarketplace`; referral field behind `referrals`, but a `?ref=` code is always
  sent, D3) → name and username → interests (buyers). Sellers go to `/seller/launch`.
- Seller fast path (`features/launch`): "What will you sell first?" → one-screen store →
  first product preset → Share, under one `LaunchHeader` (Step n of 3, "Finish later" flushes
  the draft and goes Home). Every "become a seller" entry opens it. Ideas, share tips, the
  fee line and the minimum price come from the server.
- The setup checklist (`SetupChecklist`, Home, Store tab, Profile → Show setup guide) only
  draws the server's `checklist`: items tick from server state, never by tapping; the app
  never counts progress. When it shows, the welcome card doesn't.
- Buyer trust and help (Phase 4): teaching text, numbers, guides, tips and the trust sheet
  come only from `GET /v1/explainers` (`useExplainers`); concepts open through `InfoButton`.
  Tips are server data drawn by one engine: `lib/guidance/rules.ts` decides (1 per visit,
  2 per session, cooldown, settle, never over a sheet/toast/keyboard, never in blocked
  flows), `GuidanceHost` shows floating ones, `InlineTip`/`useDotTip` the rest. A screen
  calls `useGuideScreen(screen)` + `useTipWhen(...)` and wraps the target in `GuideTarget`;
  new sheets block tips automatically (`Sheet`). OS permissions: our card first
  (`PermissionPrimer`, push uses F9's card). Announcements: `AnnouncementCard screen=…`,
  one per screen, by flag, one new one a day; `useAttention()` holds them back behind a payment problem or the checklist. Help: `/account/help`.
- After `updateMe` use `applyMe()` (store and cache agree). No tour, tooltip or illustration
  libraries without asking.

## Screenshots rule (owner; every module, every changed screen)

- After building or changing screens, run the app on an Android emulator (and an iOS simulator if
  available) and take real screenshots: `adb exec-out screencap -p`, `xcrun simctl io booted screenshot`,
  or Playwright for the web pages and the admin panel. Phone size around 360×800 dp. The cloud container
  has no Android emulator (no KVM): use an attached computer or Expo's cloud simulators with the owner's
  go-ahead; the Expo web build in Chromium is a fallback the owner accepts.
- Capture every new or changed screen and each important state (loading, empty, filled, error, offline,
  busy, success), in light and dark.
- Save them in `docs/screenshots/<module>/` with numbered names (`01-refer-empty-light.png`) and a
  `README.md` gallery with a one-line caption per image (what it shows, which state).
- Check each image against the Design rules (spacing, alignment, fonts, colours, cut-off text, overlaps)
  and fix what's wrong before showing it.
- Share after each step (plan approved, each screen group, the end): list the paths and say which to look
  at first.
- If nothing can be run, stop and say what needs starting (e.g. "open Android Studio and start the Pixel
  emulator"). Never skip screenshots silently.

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
  products, library, orders, earnings, disputes, notifications, chat, search, analytics, admin),
  wired once in `createMockBackend()` (`packages/mocks/src/backend.ts`; used by
  `apps/mobile/src/lib/api/client.ts`, the shared mock server and tests) and reset together with the auth mock. Fixtures with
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
