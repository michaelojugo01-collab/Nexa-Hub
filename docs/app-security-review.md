# App security review (F13)

Date: 2026-12-03. Scope: the phone app (`apps/mobile`, iOS and Android), with notes on the
admin panel and the mocks where they reach the app. A review of the code and a release
bundle, not a penetration test. Re-run it before the first store build that talks to the
real API (`apps/api` is not started).

Status words: **OK**: checked, nothing to do. **Fixed**: a quick fix in this module (commit
"F13 security review"). **Before launch**: must be done before the first public release.
**Owner**: needs a decision.

## Summary

| #   | Area                                       | Result                               |
| --- | ------------------------------------------ | ------------------------------------ |
| 1   | Secrets in the release bundle              | OK                                   |
| 2   | Mock backend shipped in the release bundle | **Before launch**                    |
| 3   | Tokens and session storage                 | OK                                   |
| 4   | Sensitive data in logs and analytics       | OK                                   |
| 5   | BVN / NIN handling (F13)                   | OK (tested)                          |
| 6   | Production debug switches and dev screens  | **Fixed**                            |
| 7   | Deep links                                 | **Fixed** (dev routes); OK otherwise |
| 8   | Notification targets                       | OK                                   |
| 9   | Payment browser allow-list                 | **Fixed**                            |
| 10  | Dependency audit                           | OK for the app; tooling notes below  |
| 11  | Android backups                            | **Owner**                            |
| 12  | Screenshots of sensitive screens           | OK                                   |

## 1. Secrets in the release bundle: OK

- Built a production Android bundle the way EAS's `production` profile does
  (`EXPO_PUBLIC_USE_MOCKS=false`, `EXPO_PUBLIC_API_URL=https://api.nexahub.ng`,
  `npx expo export --platform android`, Hermes bytecode, 9.6 MB) and scanned its strings for
  provider secret keys (`sk_live`, `sk_test`), private keys, AWS, Google and Slack key
  patterns. **None found.**
- Source scan: no secret-looking literals in `src/`, `app.json` or `eas.json`. The only
  build-time values are the `EXPO_PUBLIC_*` ones in `src/lib/config.ts`, all public by design
  (API URL, mock switches).
- The backend starts payments; the app never holds a provider key (CLAUDE.md rule).

How to repeat: the commands above, then
`strings <bundle>.hbc | grep -iE "sk_live|sk_test|BEGIN (RSA|EC|PRIVATE)|AKIA|AIza|xox[bp]-"`.

## 2. Mock backend in the release bundle: before launch

`src/lib/api/client.ts` imports `@nexa/mocks` statically. In a release build the mock is
switched off (`config.useMocks` is `false`, so nothing runs), but Metro still bundles it: the
release bundle contains the fixtures (names such as "Adaeze Okafor"), the F13 test ID numbers
(`22200000007`), the mock admin password (`nexa-admin`) and the mock checkout page. None of
these is a real secret, and none of it is reachable, but it is dead weight and invites
questions in a store review or a teardown.

Fix (before the first build against the real API): load the mocks only in mock builds, e.g.
a Metro resolver rule that maps `@nexa/mocks` (and `src/mocks/*`) to a small stub when
`EXPO_PUBLIC_USE_MOCKS !== 'true'`, with the few runtime constants the app uses
(`MOCK_CHECKOUT_ORIGIN`, `MOCK_OTP_CODE` in Dev settings) moved behind the same switch. Add a
CI step that builds the release bundle and fails if it finds `nexa-admin` or `22200000`.
Not done now because it touches how every area's mock is wired (earlier modules), and the
owner asked for no refactors unless needed.

## 3. Tokens and session storage: OK

- Access token, refresh token, its expiry and the cached user live only in the OS keychain /
  keystore through `src/lib/auth/secure-storage.ts` (expo-secure-store). No AsyncStorage in
  the app code (only a comment saying so).
- `api` refreshes once on 401 and signs out locally if the refresh fails; `publicApi` is used
  for OTP, refresh and logout.
- The admin panel keeps its token in memory only (no localStorage; idle sign-out 15 min).

## 4. Sensitive data in logs and analytics: OK

- `logger.info` / `logger.warn` print only in development builds (`__DEV__`).
  `logger.sensitive` (codes, tokens, phone numbers) prints only in mock mode; release builds
  have mocks off. No `console.*` calls in app code outside the logger and analytics debug
  print (also mock-only).
- Behaviour events (`track()` → `lib/events/queue.ts`) carry ids, sources and scrubbed facts
  only (`scrub()` removes phone numbers and emails), with a random per-install id.
- Signed URLs (library files, statements, the data export, KYC documents in the panel) are
  used once and never logged or written to disk; downloaded copies of exports are deleted
  after the share sheet closes.

## 5. BVN / NIN handling: OK (tested)

- The number and date of birth live only in the Tier 1 screen's state. They are cleared when
  the screen loses focus, when the app goes to the background and as soon as they are sent.
  After that only the server's masked number is shown.
- Sent through one function (`features/verification/tier1-request.ts`), not a TanStack
  mutation (its cache would keep the variables). Never logged, tracked or persisted.
- Tests: `features/verification/__tests__/Tier1Screen.test.tsx` checks the number is in none
  of: the query cache, the mutation cache, the keychain, files on disk, console output or the
  event queue. `app-tests/kyc-number-rules.test.ts` scans the verification feature for
  logging, analytics, storage, zustand and react-hook-form.
- The mock keeps the full number only in memory for manual-review cases (for the admin
  reveal, audited, 60 s) and a one-way hash to spot reuse; neither is persisted.

## 6. Production debug switches and dev screens: fixed

- Dev settings and the component gallery already redirected to Home in release builds, and
  their Profile rows only show in development.
- **Fixed:** the notification log (`/dev/notifications`) had no release guard. It now
  redirects Home unless the build is a development or mock build (the list benchmark already
  did this).
- Release builds have `__DEV__` false (no dev menu, no logger output); the EAS `production`
  profile sets `EXPO_PUBLIC_USE_MOCKS=false`.

## 7. Deep links: fixed (dev routes); OK otherwise

- `src/lib/incoming-link.ts` only rewrites our own domain and `nexahub://` links; anything
  unknown opens Home; slugs and usernames are validated.
- **Fixed:** links to `/dev/...` open Home in release builds (they previously passed through
  to the route, which then relied on the screen's own guard).
- App routes reached by link still go through the auth and seller guards, and every action
  that matters is checked by the server (step-up for payout account changes and deletion).
- Tests: `app-tests/security-review.test.ts`, `lib/__tests__/incoming-link.test.ts`.

## 8. Notification targets: OK

`features/notifications/targets.ts` maps a push or inbox target to a route from a fixed list
of types, URL-encodes ids and sends anything unknown or incomplete to `/notifications`. The
payload can't name an arbitrary route or URL.

## 9. Payment browser allow-list: fixed

- Before: the app opened whatever `checkoutUrl` the API returned in the in-app browser.
- **Fixed:** `openHostedCheckout` only opens `https` URLs whose host is in
  `site.paymentCheckoutHosts` (`packages/config/site.ts`, **placeholder** until the provider
  is chosen: Paystack and Flutterwave hosted checkout) and only with our own
  `nexahub://checkout/return` link. Anything else is refused and the buyer goes to the status
  screen, which asks the server. Lookalike hosts, `http`, `user@host` and other schemes are
  refused (tests in `app-tests/security-review.test.ts`).
- Unchanged and still true: a redirect back only means "ask the server"; the app never
  decides a payment worked.

## 10. Dependency audit: OK for the app; tooling notes

`pnpm audit --prod` (2026-12-03): 1 critical, 6 moderate, all in **build and test tooling**,
none in the app's runtime bundle:

- critical: `cross-spawn` < 7.1.0 (command injection on **Windows** when spawning batch files)
  via `expo` → `@expo/cli` → `@expo/spawn-async`. Affects developer machines running the CLI
  on Windows, not users.
- moderate: `minimatch` via `@expo/fingerprint`, `glob` via Jest. Denial-of-service and
  pattern issues in build tools.

Action: take the Expo SDK patch release that carries the fixed versions when it ships
(`npx expo install --fix`); re-run the audit before each store build.

## 11. Android backups: owner decision

`android.allowBackup` is not set, so Android's default (on) applies: app files (library
downloads, the mock state in mock builds, cached analytics queue) can go into the user's
Google backup. Tokens are safe (keystore-encrypted, not restorable on another device).
Recommendation: set `allowBackup: false` (or exclude the downloads folder) before launch so
paid files don't leave the device through backups. Needs the owner's yes because it also
stops users' app data being restored on a new phone.

## 12. Screenshots of sensitive screens: OK

The reader, players and file screens (F5) and the BVN/NIN screen (F13) call
`useSecureScreen`: Android sets FLAG_SECURE; iOS can't block screenshots, so it shows a notice
(F13 has its own wording). We never promise that screenshots are impossible.

## Not covered

Certificate pinning (decide with the backend; it complicates provider and CDN changes),
jailbreak / root detection, the backend's own security (WAF, rate limits, backups: out of
scope for F13), and a third-party penetration test (recommended before payouts go live, see
`docs/launch-readiness.md`).
